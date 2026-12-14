#!/bin/bash
set -Eeuo pipefail
cd /opt/sabero
docker compose -f docker-compose.production.yml ps backend worker
docker compose -f docker-compose.production.yml logs --since=20m --tail=150 worker | grep -E 'Event messages|failed|WARN|ERROR' | tail -30 || true
docker compose -f docker-compose.production.yml exec -T backend node -e 'const {Client}=require("pg");const c=new Client({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==="false"?false:{rejectUnauthorized:false}});c.connect().then(()=>c.query("select phone_number_id,status,attempts,count(*) as events,max(last_error) as error from whatsapp_event_queue where created_at>now()-interval '\''48 hours'\'' and field='\''messages'\'' group by phone_number_id,status,attempts order by max(attempts) desc limit 20")).then(r=>{console.log(r.rows);return c.end()}).catch(e=>{console.error(e.message);process.exit(1)})'
