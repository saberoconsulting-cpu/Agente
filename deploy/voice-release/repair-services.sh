#!/bin/bash
set -Eeuo pipefail
cd /opt/sabero
docker compose -f docker-compose.production.yml exec -T backend node <<'JS'
const {Client}=require('pg');
const base=process.env.PLATFORM_API_URL.replace(/\/+$/,'');
const headers={authorization:'Bearer '+process.env.PLATFORM_ADMIN_TOKEN,'content-type':'application/json'};
(async()=>{
 const found=await fetch(base+'/v1/admin/tenants/resolve-email',{method:'POST',headers,body:JSON.stringify({email:'tiyuy22@gmail.com'})}).then(r=>r.json());
 if(found.company_id!=='sabero-inmobiliario')throw Error('La empresa no coincide');
 const info=await fetch(base+'/v1/admin/tenants/'+found.company_id+'/connection',{headers}).then(r=>r.json());
 const db=new Client({connectionString:info.database_url,options:'-c search_path=agent,public'});
 await db.connect();
 const count=await db.query('select count(*)::int total,count(distinct lower(trim(name)))::int names from agent.company_services where company_id=$1',[found.company_id]);
 if(count.rows[0].total!==232||count.rows[0].names!==59)throw Error('Los datos cambiaron; limpieza cancelada: '+JSON.stringify(count.rows[0]));
 const rules=await db.query('select system_rules from agent.company_agent_settings where company_id=$1',[found.company_id]);
 if(!/INCREMENTA GROUP/i.test(rules.rows[0]?.system_rules||''))throw Error('El negocio no coincide');
 await db.query('begin');
 try{
  await db.query('create table agent.company_services_backup_20261213 as select * from agent.company_services where company_id=$1',[found.company_id]);
  await db.query('delete from agent.company_services where company_id=$1',[found.company_id]);
  await db.query('insert into agent.company_services(company_id,name,description) values($1,$2,$3),($1,$4,$5)',[
   found.company_id,'Venta de terrenos','Orientar al comprador sobre terrenos y lotes disponibles. Confirmar ubicación, características, precio y condiciones de cada proyecto antes de ofrecerlos.',
   'Captación de asesores inmobiliarios','Presentar la oportunidad para asesores independientes, capacitaciones, soporte comercial y digital, flexibilidad de horarios y crecimiento según las condiciones de cada proyecto. Comisiones anunciadas de S/5000 a S/7000 por lote vendido, sujetas a las condiciones de cada proyecto.'
  ]);
  await db.query('commit');
 }catch(e){await db.query('rollback');throw e}
 const after=await db.query('select name from agent.company_services where company_id=$1 order by name',[found.company_id]);
 console.log('Copia conservada en agent.company_services_backup_20261213. Servicios actuales:',after.rows.map(row=>row.name));
 await db.end();
})().catch(e=>{console.error(e.message);process.exit(1)});
JS
