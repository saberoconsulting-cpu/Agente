import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { MongoClient } from 'mongodb';
import { Registry, contactSchema, controlSchema } from '../src/registry.mjs';
import { encrypt } from '../src/domain.mjs';
import { initializeMessages, saveMessage } from '../src/messages.mjs';
import { purgeCompany, purgeConnections } from '../src/purge.mjs';
import { companyOverview } from '../src/overview.mjs';

// Runs against real Postgres and Mongo: TEST_POSTGRES_URL (superuser) and TEST_MONGODB_URI.
test('permanent deletion drops the company database, role and messages and keeps only its payments', {
  skip: !process.env.TEST_POSTGRES_URL || !process.env.TEST_MONGODB_URI,
}, async () => {
  const base = process.env.TEST_POSTGRES_URL;
  const urlFor = (name, user, password) => { const url = new URL(base); url.pathname = '/' + name; if (user) { url.username = user; url.password = password; } return url.toString(); };
  const suffix = randomBytes(6).toString('hex');
  const controlName = `platform_test_control_${suffix}`;
  const tenantName = 'tenant_' + randomBytes(12).toString('hex');
  const key = 'a'.repeat(64);
  const admin = new pg.Pool({ connectionString: base });
  let registry, mongo, connections;
  try {
    await admin.query(`CREATE DATABASE "${controlName}"`);
    registry = new Registry({ CONTROL_DATABASE_URL: urlFor(controlName), PURGE_ADMIN_URL: base, PLATFORM_ENCRYPTION_KEY: key, PLATFORM_ADMIN_COMPANY_ID: 'sabero' });
    await registry.control.query(controlSchema);

    // The company's own database, exactly as createTenant builds it (minus the vector extension).
    await admin.query(`CREATE ROLE "${tenantName}" LOGIN PASSWORD 'secret' NOSUPERUSER NOCREATEDB NOCREATEROLE`);
    await admin.query(`CREATE DATABASE "${tenantName}" OWNER "${tenantName}"`);
    const tenant = new pg.Pool({ connectionString: urlFor(tenantName, tenantName, 'secret'), max: 1 });
    await tenant.query('CREATE SCHEMA agent'); await tenant.query(contactSchema);
    mongo = await new MongoClient(process.env.TEST_MONGODB_URI).connect();
    await initializeMessages(mongo.db(tenantName));
    await saveMessage(mongo.db(tenantName), { conversationId: 'c1', externalId: 'm1', direction: 'inbound', text: 'hola', contactId: 'x' }).catch(() => mongo.db(tenantName).collection('messages').insertOne({ text: 'hola' }));
    await tenant.end();

    for (const [id, name, db] of [['sabero', 'SABERO', 'tenant_' + 'b'.repeat(24)], ['acme', 'Acme', tenantName]]) {
      await registry.control.query(`INSERT INTO platform_companies(id,name,sector,database_name,encrypted_connection,mongo_database,status) VALUES($1,$2,'general',$3,$4,$3,'active')`,
        [id, name, db, encrypt(urlFor(db, tenantName, 'secret'), key)]);
    }
    await registry.control.query("INSERT INTO platform_products(company_id,product,status) VALUES('acme','agent','active')");
    await registry.control.query("INSERT INTO platform_service_credentials(company_id,product,token_hash) VALUES('acme','agent','h1')");
    await registry.control.query("INSERT INTO platform_plan_reminders(company_id,expires_at) VALUES('acme',now())");
    const request = (email, extra) => registry.control.query(
      `INSERT INTO platform_access_requests(business_name,contact_name,email,phone,origin_company_id,status,company_id,password_hash,plan,payment_reference,reviewed_by)
       VALUES('Acme','Ana',$1,'999','sabero','active','acme','scrypt:x','basic',$2,$3) RETURNING id`, [email, extra.payment, extra.by]);
    const paid = (await request('paid@acme.test', { payment: 'IZI-123', by: 'izipay' })).rows[0].id;
    const unpaid = (await request('trial@acme.test', { payment: null, by: 'trial' })).rows[0].id;
    await registry.control.query("INSERT INTO platform_access_provisioning(request_id,status,company_id) VALUES($1,'done','acme')", [unpaid]);
    // An open connection to the company database must not stop the deletion.
    await (await registry.database((await registry.control.query("SELECT * FROM platform_companies WHERE id='acme'")).rows[0])).query('SELECT 1');

    connections = purgeConnections(registry.env);
    assert.deepEqual(await purgeCompany(registry, mongo, 'acme', { confirm: 'acme' }, connections), { purged: true });

    assert.equal((await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [tenantName])).rowCount, 0, 'database dropped');
    assert.equal((await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [tenantName])).rowCount, 0, 'role dropped');
    assert.ok(!(await mongo.db().admin().listDatabases()).databases.some(item => item.name === tenantName), 'mongo database dropped');

    const requests = (await registry.control.query("SELECT id,password_hash,deleted_at,payment_reference FROM platform_access_requests WHERE company_id='acme'")).rows;
    assert.deepEqual(requests.map(row => row.id), [paid], 'only the paid request survives');
    assert.equal(requests[0].password_hash, null);
    assert.ok(requests[0].deleted_at);
    assert.equal(requests[0].payment_reference, 'IZI-123');
    for (const table of ['platform_products', 'platform_service_credentials', 'platform_plan_reminders'])
      assert.equal((await registry.control.query(`SELECT 1 FROM ${table} WHERE company_id='acme'`)).rowCount, 0, table);
    const company = (await registry.control.query("SELECT status,deleted_at,purged_at,encrypted_connection FROM platform_companies WHERE id='acme'")).rows[0];
    assert.equal(company.status, 'suspended'); assert.ok(company.deleted_at && company.purged_at); assert.equal(company.encrypted_connection, '');
    assert.ok(!(await companyOverview(registry)).items.some(item => item.id === 'acme'), 'no longer listed');

    // Repeating is harmless, and the same email can sign up again.
    assert.deepEqual(await purgeCompany(registry, mongo, 'acme', { confirm: 'acme' }, connections), { purged: true, already: true });
    await registry.control.query(`INSERT INTO platform_access_requests(business_name,contact_name,email,phone,origin_company_id) VALUES('Acme 2','Ana','paid@acme.test','999','sabero')`);
    await assert.rejects(purgeCompany(registry, mongo, 'sabero', { confirm: 'sabero' }, connections), { status: 403 });
  } finally {
    if (connections) await Promise.allSettled([connections.admin.end(), connections.control.end()]);
    await mongo?.db(tenantName).dropDatabase().catch(() => {});
    await registry?.close().catch(() => {}).finally(() => {});
    await mongo?.close().catch(() => {});
    await admin.query(`DROP DATABASE IF EXISTS "${controlName}" WITH (FORCE)`).catch(() => {});
    await admin.query(`DROP DATABASE IF EXISTS "${tenantName}" WITH (FORCE)`).catch(() => {});
    await admin.query(`DROP ROLE IF EXISTS "${tenantName}"`).catch(() => {});
    await admin.end();
  }
});
