#!/bin/bash
set -Eeuo pipefail
cd /opt/sabero
docker compose -f docker-compose.production.yml exec -T backend node <<'JS'
const {Client}=require('pg');
const base=process.env.PLATFORM_API_URL.replace(/\/+$/,'');
const headers={authorization:'Bearer '+process.env.PLATFORM_ADMIN_TOKEN,'content-type':'application/json'};
(async()=>{
 const found=await fetch(base+'/v1/admin/tenants/resolve-email',{method:'POST',headers,body:JSON.stringify({email:'tiyuy22@gmail.com'})}).then(r=>r.json());
 if(!found.company_id)throw Error('Empresa no localizada');
 const company=found.company_id;
 const info=await fetch(base+'/v1/admin/tenants/'+encodeURIComponent(company)+'/connection',{headers}).then(r=>r.json());
 if(!info.database_url)throw Error('Conexión no disponible');
 const db=new Client({connectionString:info.database_url,options:'-c search_path=agent,public'});
 await db.connect();
 const totals=await db.query('select count(*)::int total,count(distinct lower(trim(name)))::int names from agent.company_services where company_id=$1',[company]);
 const groups=await db.query('select name,count(*)::int count from agent.company_services where company_id=$1 group by name order by count(*) desc,name limit 25',[company]);
 const rules=await db.query('select left(system_rules,850) rules from agent.company_agent_settings where company_id=$1',[company]);
 console.log(JSON.stringify({company,totals:totals.rows[0],groups:groups.rows,rules:rules.rows[0]?.rules},null,2));
 await db.end();
})().catch(e=>{console.error(e.message);process.exit(1)});
JS
