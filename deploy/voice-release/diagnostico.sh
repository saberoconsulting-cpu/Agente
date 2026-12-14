#!/bin/bash
set -euo pipefail
cd /opt/sabero
docker compose -f docker-compose.production.yml exec -T worker node <<'JS'
const env=process.env;
const {Pool}=require('pg');
const ssl=env.DATABASE_SSL==='false'?false:{rejectUnauthorized:true,ca:env.DATABASE_SSL_CA_FILE?require('fs').readFileSync(env.DATABASE_SSL_CA_FILE):env.DATABASE_SSL_CA};
const pool=new Pool({connectionString:env.DATABASE_URL,ssl,options:env.DATABASE_SCHEMA==='agent'?'-c search_path=agent,public':undefined});
(async()=>{
const r=await pool.query("select company_id=$1 as internal,plan,state,direction,duration_ms,elapsed_ms,round(extract(epoch from now()-created_at)) as seconds_ago from voice_jobs order by created_at desc limit 6",[env.PLATFORM_ADMIN_COMPANY_ID]);
console.log(JSON.stringify(r.rows));
console.log((await pool.query("select status,count(*) from whatsapp_event_queue where payload #>> '{value,messages,0,type}'='audio' group by status")).rows);
const res=await fetch(env.VOICE_URL+'/metrics',{headers:{Authorization:'Bearer '+env.VOICE_TOKEN}});
console.log('voice',res.status,await res.json());
const plans=await fetch(env.PLATFORM_API_URL+'/v1/admin/plans',{headers:{Authorization:'Bearer '+env.PLATFORM_ADMIN_TOKEN}});
console.log('catalogue',plans.status,(await plans.json()).plans.map(p=>[p.id,p.audio_enabled,p.audio_count]));
})().catch(e=>{console.log('failure',e.name,e.code);process.exitCode=1}).finally(()=>pool.end());
JS
docker compose -f docker-compose.production.yml logs --tail 100 voice | grep -Eo '([A-Za-z]+Error|[A-Za-z]+Exception):' | sort | uniq -c || true
