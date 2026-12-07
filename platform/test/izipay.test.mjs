import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkoutConfig, checkoutForm, createRestToken, receivePayment, receiveRestPayment, signPayment} from '../src/izipay.mjs';
import {createHandler} from '../src/server.mjs';
import {createServer} from 'node:http';
import {createHmac} from 'node:crypto';

test('REST production uses its own credentials and accepts the production public key format', () => {
  const config = checkoutConfig({
    IZIPAY_MODE:'PRODUCTION', IZIPAY_USERNAME:'62150543',
    IZIPAY_PASSWORD_TEST:'testpassword_fixture', IZIPAY_PASSWORD_PROD:'prodpassword_fixture',
    IZIPAY_PUBLIC_KEY_PROD:'publickey_fixture', IZIPAY_HMAC_KEY_PROD:'fixture-hmac',
  });
  assert.equal(config.mode, 'PRODUCTION');
  assert.equal(config.password, 'prodpassword_fixture');
  assert.equal(config.publicKey, '62150543:publickey_fixture');
});

test('REST TEST creates a USD token and provisions only a verified test payment', async () => {
  const env = {
    IZIPAY_MODE:'TEST', IZIPAY_USERNAME:'62150543', IZIPAY_PASSWORD_TEST:'testpassword_fixture',
    IZIPAY_PUBLIC_KEY_TEST:'testpublickey_fixture', IZIPAY_HMAC_KEY_TEST:'fixture-hmac',
  };
  const config = checkoutConfig(env);
  assert.equal(config.publicKey, '62150543:testpublickey_fixture');
  const row = {id:'12345678-1234-1234-1234-123456789012', email:'test@example.test', status:'pending'};
  const orderId = row.id.replaceAll('-', '') + '-123456789abc';
  row.izipay_attempt = {site:config.site, mode:'TEST', rest:true, amount:2000, orderId};
  const token = await createRestToken(config, row, row.izipay_attempt, async (url, params) => {
    assert.match(url, /\/Charge\/CreatePayment$/);
    assert.equal(params.headers.Authorization, 'Basic '+Buffer.from('62150543:testpassword_fixture').toString('base64'));
    assert.deepEqual(JSON.parse(params.body), {amount:2000,currency:'USD',orderId,customer:{email:row.email}});
    return {ok:true,json:async()=>({status:'SUCCESS',answer:{formToken:'fixture-token'}})};
  });
  assert.equal(token, 'fixture-token');
  let jobs = 0;
  const registry = {env, control:{connect:async()=>({
    release(){},
    async query(sql) {
      if (sql.includes('FOR UPDATE')) return {rows:[row]};
      if (sql.includes("SET status='approved'")) {
        row.status = 'approved';
        return {rows:[row]};
      }
      if (sql.includes('INSERT INTO platform_access_provisioning')) jobs++;
      return {rows:[]};
    },
  })}};
  const signed = (key, overrides = {}) => {
    const raw = JSON.stringify({shopId:config.site,orderStatus:'PAID',orderCycle:'CLOSED',
      orderDetails:{orderId,mode:'TEST',orderTotalAmount:2000,orderCurrency:'USD',...overrides},
      transactions:[{operationType:'DEBIT',uuid:'fixture-id'}]});
    return {'kr-answer':raw,'kr-hash':createHmac('sha256',key).update(raw).digest('hex')};
  };
  await assert.rejects(receiveRestPayment(registry,signed(config.password),true),{status:403});
  await assert.rejects(receiveRestPayment(registry,signed(config.hmacKey,{mode:'PRODUCTION'}),true),{status:400});
  await assert.rejects(receiveRestPayment(registry,signed(config.hmacKey,{orderCurrency:'PEN'}),true),{status:409});
  assert.equal(jobs,0);
  assert.equal((await receiveRestPayment(registry,signed(config.hmacKey),true)).paid,true);
  assert.equal((await receivePayment(registry,signed(config.password))).paid,true);
  assert.equal(jobs,1);
});

test('a paid upgrade from a trial reuses the same company and queues activation once',async () => {
  const env={IZIPAY_SITE_ID:'12345678', IZIPAY_SIGNING_KEY:'fixture-key', IZIPAY_RETURN_URL:'https://example.test'};
  const id='12345678-1234-1234-1234-123456789012';
  const row={id,email:'trial@example.test',status:'active',plan:'trial',company_id:'firma-prueba',
    izipay_attempt:{plan:'basic',amount:700,mode:'TEST',site:env.IZIPAY_SITE_ID,date:'20261205120000',transaction:'X12345'}};
  let queued=0;
  const registry={env,control:{connect:async()=>({release(){},async query(sql,args){
    if(sql.includes('FOR UPDATE')) return {rows:[row]};
    if(sql.includes("SET status='approved'")) {
      assert.equal(args[2], 'basic');
      row.status='approved';
      row.plan=args[2];
      return {rows:[row]};
    }
    if(sql.includes('INSERT INTO platform_access_provisioning')) {
      assert.deepEqual(args,[id]);
      assert.match(sql,/DO UPDATE SET status='pending'/);
      queued++;
    }
    return {rows:[]};
  }})}};
  const fields={...checkoutForm(checkoutConfig(env),row),vads_operation_type:'DEBIT',vads_trans_status:'AUTHORISED',vads_result:'00'};
  fields.signature=signPayment(fields,env.IZIPAY_SIGNING_KEY);
  await receivePayment(registry,fields);
  await receivePayment(registry,fields);
  assert.equal(row.company_id,'firma-prueba');
  assert.equal(row.plan,'basic');
  assert.equal(queued,1);
});

test('Izipay notifications authenticate the order, approve once and queue the email', async t => {
  const env = {
    IZIPAY_SITE_ID: '12345678',
    IZIPAY_SIGNING_KEY: 'test-key',
    IZIPAY_RETURN_URL: 'https://example.test/?pago=izipay',
  };
  const row = {
    id: '12345678-1234-1234-1234-123456789012',
    email: 'customer@example.test',
    status: 'pending',
    izipay_attempt: {site: '12345678', mode: 'TEST', amount: 2000, transaction: 'AB123C', date: '20261205153301'},
  };
  let approvals = 0;
  let emails = 0;
  let provisioned = 0;
  const control = {
    release() {},
    async query(sql, params) {
      if (sql.includes('FOR UPDATE')) {
        assert.equal(params[0], row.id.replaceAll('-', ''));
        return {rows: [row]};
      }
      if (sql.includes("SET status='approved'")) {
        row.status = 'approved';
        approvals++;
        return {rows: [row]};
      }
      if (sql.startsWith('INSERT INTO platform_access_notifications')) emails++;
      if (sql.startsWith('INSERT INTO platform_access_provisioning')) {
        assert.deepEqual(params, [row.id]);
        provisioned++;
      }
      return {rows: []};
    },
  };
  const registry = {env, control: {connect: async () => control}};
  const {signature: outgoingSignature, ...checkout} = checkoutForm(checkoutConfig(env), row);
  const notify = overrides => {
    const fields = {...checkout, vads_operation_type: 'DEBIT', vads_result: '00', vads_trans_status: 'AUTHORISED', ...overrides};
    return {...fields, signature: signPayment(fields, env.IZIPAY_SIGNING_KEY)};
  };
  await assert.rejects(receivePayment(registry, {...notify(), signature: outgoingSignature}), {status: 403});
  await assert.rejects(receivePayment(registry, notify({vads_amount: '700'})), {status: 409});
  await receivePayment(registry, notify({vads_trans_status: 'UNDER_VERIFICATION'}));
  assert.equal(approvals, 0);
  assert.equal(provisioned, 0);

  const server = createServer(createHandler(registry, {}));
  t.after(() => server.close());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/v1/izipay/notification`;
  for (const status of ['AUTHORISED', 'CAPTURED']) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(notify({vads_trans_status: status})),
    });
    assert.equal(response.status, 200);
  }
  assert.equal(approvals, 1);
  assert.equal(emails, 1);
  assert.equal(provisioned, 1);
});

test('a payment for an earlier order still activates the plan after checkout was opened again', async () => {
  const env = {IZIPAY_MODE:'PRODUCTION', IZIPAY_USERNAME:'12345678', IZIPAY_PASSWORD_PROD:'prodpassword_fixture',
    IZIPAY_PUBLIC_KEY_PROD:'publickey_fixture', IZIPAY_HMAC_KEY_PROD:'fixture-hmac'};
  const config = checkoutConfig(env);
  const id = '12345678-1234-1234-1234-123456789012';
  const orderA = id.replaceAll('-', '') + '-aaaaaaaaaaaa', orderB = id.replaceAll('-', '') + '-bbbbbbbbbbbb';
  const base = {rest:true, site:config.site, mode:'PRODUCTION', renewal:true, plan:'basic', amount:200};
  // Order B replaced order A when the person opened checkout a second time; A is kept in the history.
  const row = {id, email:'a@example.test', status:'active', plan:'trial', company_id:'acme',
    izipay_attempt:{...base, orderId:orderB, formToken:'tok-b', history:[{...base, orderId:orderA}]}};
  const stored = [];
  let jobs = 0;
  const registry = {env, control:{connect:async()=>({release(){}, async query(sql, args) {
    if (sql.includes('FOR UPDATE')) return {rows:[row]};
    if (sql.startsWith('UPDATE platform_access_requests SET izipay_attempt')) { row.izipay_attempt = args[1]; stored.push(args[1]); return {rows:[]}; }
    if (sql.includes("SET status='approved'")) { row.status = 'approved'; row.plan = args[2]; return {rows:[row]}; }
    if (sql.includes('INSERT INTO platform_access_provisioning')) jobs++;
    return {rows:[]};
  }})}};
  const answer = order => {
    const raw = JSON.stringify({shopId:config.site, orderStatus:'PAID', orderCycle:'CLOSED',
      orderDetails:{orderId:order, mode:'PRODUCTION', orderTotalAmount:200, orderCurrency:'USD'},
      transactions:[{operationType:'DEBIT', uuid:'uuid-' + order.slice(-4)}]});
    return {'kr-answer':raw, 'kr-hash':createHmac('sha256', config.hmacKey).update(raw).digest('hex')};
  };
  // An order that was never opened is still refused.
  await assert.rejects(receiveRestPayment(registry, answer(id.replaceAll('-', '') + '-cccccccccccc'), true), {status:409});
  assert.equal(jobs, 0);
  // The earlier order is recognised, becomes the current one and activates the plan once.
  assert.equal((await receiveRestPayment(registry, answer(orderA), true)).paid, true);
  assert.equal(row.plan, 'basic');
  assert.equal(jobs, 1);
  assert.equal(stored[0].orderId, orderA);
  assert.equal(stored[0].history.length, 1);
  assert.equal(stored[0].history[0].orderId, orderB);
  assert.equal(stored[0].formToken, undefined);
});
