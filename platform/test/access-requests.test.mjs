import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requestInput,submitRequest,reviewRequest,trialCheckout} from '../src/access-requests.mjs';
const id='12345678-1234-1234-1234-123456789012';
const application={business_name:'Tienda Ejemplo',contact_name:'Ana',email:'ANA@EJEMPLO.PE',phone:'+51 900 000 000'};
test('public applications validate contact details and discard submitted access privileges',()=>{
  const value=requestInput({...application,status:'active',role:'owner',company_id:'sabero',password:'never stored'});
  assert.equal(value.email,'ana@ejemplo.pe');
  assert.deepEqual(Object.keys(value).sort(),['business_name','contact_name','email','phone','phone_country','plan']);
  assert.equal(value.plan,null);
  assert.throws(()=>requestInput({...application,email:'not-an-email'}));
});

test('public applications accept catalogue plans and reject unknown plans',()=>{
  for(const plan of ['trial','basic','standard','pro','business']){
    assert.equal(requestInput({...application,plan}).plan,plan);
  }
  assert.throws(()=>requestInput({...application,plan:'free-admin'}),/Invalid plan/);
  assert.throws(()=>requestInput({...application,plan:'unlimited'}),/Invalid plan/);
});

test('a free trial queues provisioning without payment credentials or a payment reference', async () => {
  const statements = [];
  let row;
  const control = {
    release() {},
    async query(sql, args) {
      statements.push(sql);
      if (sql.includes('INSERT INTO platform_access_requests')) {
        if (row) return {rows:[]};
        row = {id, email:args[2], password_hash:args[6], plan:args[7], status:'pending'};
        return {rows:[row]};
      }
      if (sql.includes('FOR UPDATE')) return {rows:row?.status === 'active' ? [row] : []};
      if (sql.includes("SET status='approved'")) row.status = 'approved';
      if (sql.includes('SET plan=$2,izipay_attempt')) {
        row.plan = args[1];
        row.izipay_attempt = args[2];
      }
      return {rows:[]};
    },
  };
  const registry = {env:{},control:{connect:async()=>control}};
  const input = {...application,plan:'trial',password:'trial-password-123'};
  assert.deepEqual(await submitRequest(registry,'sabero',input),{received:true});
  assert.deepEqual(await submitRequest(registry,'sabero',input),{received:true});
  assert.equal(row.status,'approved');
  assert.equal(statements.filter(sql=>sql.includes('INSERT INTO platform_access_provisioning')).length,1);
  assert.equal(statements.some(sql=>sql.includes('SET plan=$2,izipay_attempt')),false);
  row.status = 'active';
  registry.env = {IZIPAY_SITE_ID:'12345678',IZIPAY_SIGNING_KEY:'test-key',IZIPAY_RETURN_URL:'https://example.test'};
  const upgrade = await submitRequest(registry,'sabero',{...input,plan:'basic'});
  assert.equal(upgrade.checkout.vads_amount,'700');
  assert.equal(row.plan,'trial');
  assert.equal(row.izipay_attempt.plan,'basic');
  assert.equal(row.status,'active');
});

test('an expired trial can open checkout for a paid plan on the same company', async () => {
  const row = {id,email:'owner@example.test',plan:'trial',status:'active',company_id:'empresa'};
  const control = {
    release(){},
    async query(sql,args){
      if (sql.includes('FOR UPDATE OF r')) {
        assert.match(sql,/trial_expires_at<=now\(\)/);
        return {rows: args[0]===row.company_id && args[1]===row.email ? [row] : []};
      }
      if (sql.includes('SET plan=$2,izipay_attempt')) {
        assert.equal(args[1],'trial');
        row.izipay_attempt=args[2];
      }
      return {rows:[]};
    },
  };
  const registry={env:{IZIPAY_SITE_ID:'12345678',IZIPAY_SIGNING_KEY:'test-key',IZIPAY_RETURN_URL:'https://example.test'},
    control:{connect:async()=>control}};
  await assert.rejects(trialCheckout(registry,'otra-empresa',row.email,'pro'),{status:409});
  await assert.rejects(trialCheckout(registry,row.company_id,row.email,'trial'),{status:400});
  const result=await trialCheckout(registry,row.company_id,row.email,'business');
  assert.equal(result.checkout.vads_amount,'3200');
  assert.equal(row.izipay_attempt.plan,'business');
  assert.equal(row.status,'active');
});
test('country selection validates shared prefixes and saves an international number',()=>{
  const canada=requestInput({...application,phone:'416 555 0123',phone_country:'CA'});
  assert.equal(canada.phone,'+14165550123');
  assert.equal(canada.phone_country,'CA');
  assert.throws(()=>requestInput({...application,phone:'+14165550123',phone_country:'US'}));
  assert.throws(()=>requestInput({...application,phone:'123',phone_country:'PE'}));
  assert.throws(()=>requestInput({...application,phone:'+51912345678',phone_country:'XX'}));
});
test('registration creates a signed Izipay checkout and reuses it only with the original password',async()=>{
  const env={IZIPAY_SITE_ID:'12345678',IZIPAY_SIGNING_KEY:'fixture-key',IZIPAY_RETURN_URL:'https://example.test/?pago=izipay'};
  let row;
  const control={release(){},query:async (sql,args)=>{
    if(sql.includes('INSERT INTO platform_access_requests') && !row){
      row={id,email:args[2],password_hash:args[6],plan:args[7]};
      return {rows:[row]};
    }
    if(sql.includes('FOR UPDATE')) return {rows:[row]};
    return {rows:[]};
  }};
  const registry={env,control:{connect:async()=>control}};
  const input={...application,plan:'pro',password:'company-password-123'};
  const original=await submitRequest(registry,'sabero',input);
  assert.equal(original.checkout.vads_amount,'2000');
  assert.equal(original.checkout.vads_currency,'840');
  assert.equal(original.checkout.vads_ctx_mode,'TEST');
  assert.ok(original.checkout.signature);
  assert.match(row.password_hash,/^scrypt:/);
  assert.deepEqual(await submitRequest(registry,'sabero',{...input,plan:'basic'}),original);
  assert.deepEqual(await submitRequest(registry,'sabero',{...input,password:'incorrect-password'}),{received:true});
});
function reviewHarness(row) {
  let updated=false, tenantTouched=false, released=false;
  const control={query:async (sql,params)=>{
    if(sql.includes('FOR UPDATE')) return {rows:[row]};
    if(sql.startsWith('UPDATE')) {updated=true;return {rows:[]};}
    if(sql.includes('SELECT id,business_name')) return {rows:[row]};
    return {rows:[]};
  },release(){released=true;}};
  const registry={control:{connect:async()=>control},database:async()=>{tenantTouched=true;throw new Error('Unexpected tenant access');}};
  return {registry,state:()=>({updated,tenantTouched,released})};
}
test('pending requests cannot activate accounts even when a company and credentials are supplied',async()=>{
  const h=reviewHarness({status:'pending'});
  await assert.rejects(reviewRequest(h.registry,id,{action:'activate',actor:'admin@test.pe',company_id:'cliente',password_hash:'x'}),/Payment approval/);
  assert.deepEqual(h.state(),{updated:false,tenantTouched:false,released:true});
});
test('administrators cannot approve a payment manually',async()=>{
  const h=reviewHarness({status:'pending'});
  await assert.rejects(reviewRequest(h.registry,id,{action:'approve',actor:'admin@test.pe',payment_confirmed:true,payment_reference:'receipt'}),/Invalid review/);
  assert.equal(h.state().updated,false);
});
test('an approved business cannot be placed in the administrator company',async()=>{
  const h=reviewHarness({status:'approved',payment_reference:'receipt',origin_company_id:'sabero'});
  await assert.rejects(reviewRequest(h.registry,id,{action:'activate',actor:'admin@test.pe',company_id:'sabero',password_hash:'scrypt:'+'a'.repeat(32)+':'+'b'.repeat(128)}),/separate company/);
  assert.equal(h.state().tenantTouched,false);
});

test('automatic activation queues an approved request using its saved payment reference',async()=>{
  const row={status:'approved',payment_reference:'receipt',password_hash:'scrypt:'+'a'.repeat(32)+':'+'b'.repeat(128)};
  const h=reviewHarness(row);
  const control=await h.registry.control.connect();
  const query=control.query;
  const statements=[];
  control.query=async (sql,params)=>{
    statements.push({sql,params});
    return query(sql,params);
  };
  const result=await reviewRequest(h.registry,id,{action:'activate',actor:'admin@test.pe',company_id:'auto'});
  assert.equal(result.status,'approved');
  assert.deepEqual(statements.find(({sql})=>sql.includes('INSERT INTO platform_access_provisioning'))?.params,[id]);
  assert.equal(statements.at(-1).sql,'COMMIT');
  assert.deepEqual(h.state(),{updated:false,tenantTouched:false,released:true});
});
