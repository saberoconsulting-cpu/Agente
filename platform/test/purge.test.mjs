import test from 'node:test';
import assert from 'node:assert/strict';
import { purgeCompany } from '../src/purge.mjs';

const DB = 'tenant_' + 'a'.repeat(24);

function harness(company = { id: 'acme', database_name: DB, mongo_database: DB, purged_at: null }) {
  const log = [];
  const registry = {
    env: { PLATFORM_ADMIN_COMPANY_ID: 'sabero' },
    pools: new Map([['acme', { end: async () => log.push('pool.end') }]]),
    control: { query: async (sql) => { log.push(sql.split(' ').slice(0, 3).join(' ')); return { rows: sql.startsWith('SELECT') ? (company ? [company] : []) : [] }; } },
  };
  const mongo = { db: name => ({ dropDatabase: async () => log.push(`mongo.drop ${name}`) }) };
  const client = { query: async sql => { log.push(`tx: ${sql}`); }, release: () => log.push('release') };
  const connections = { admin: { query: async sql => { log.push(sql); } }, control: { connect: async () => client } };
  return { registry, mongo, connections, log };
}

test('refuses without the exact id typed, and never touches the administrator company', async () => {
  const h = harness();
  await assert.rejects(purgeCompany(h.registry, h.mongo, 'acme', { confirm: 'other' }, h.connections), /confirmar/);
  await assert.rejects(purgeCompany(h.registry, h.mongo, 'sabero', { confirm: 'sabero' }, h.connections), { status: 403 });
  assert.equal(h.log.length, 0);
});

test('refuses databases the platform did not create', async () => {
  const h = harness({ id: 'acme', database_name: 'production', mongo_database: 'production', purged_at: null });
  await assert.rejects(purgeCompany(h.registry, h.mongo, 'acme', { confirm: 'acme' }, h.connections), { status: 409 });
  assert.ok(!h.log.some(line => line.includes('DROP')));
});

test('unknown company is a 404 and an already purged one is a no-op', async () => {
  await assert.rejects(purgeCompany(harness(null).registry, harness(null).mongo, 'acme', { confirm: 'acme' }, harness().connections), { status: 404 });
  const done = harness({ id: 'acme', database_name: DB, mongo_database: DB, purged_at: new Date() });
  assert.deepEqual(await purgeCompany(done.registry, done.mongo, 'acme', { confirm: 'acme' }, done.connections), { purged: true, already: true });
  assert.ok(!done.log.some(line => line.includes('DROP')));
});

test('erases database, role, messages and registry rows but keeps the payments', async () => {
  const h = harness();
  assert.deepEqual(await purgeCompany(h.registry, h.mongo, 'acme', { confirm: 'acme' }, h.connections), { purged: true });
  const text = h.log.join('\n');
  // Access is cut first, before anything is dropped.
  assert.ok(text.indexOf('UPDATE platform_companies') < text.indexOf('mongo.drop'));
  assert.ok(text.includes(`mongo.drop ${DB}`));
  assert.ok(text.includes(`DROP DATABASE IF EXISTS "${DB}" WITH (FORCE)`));
  assert.ok(text.includes(`DROP ROLE IF EXISTS "${DB}"`));
  assert.ok(text.includes('pool.end'));
  // Only unpaid requests are deleted; paid ones are anonymised of secrets and kept.
  assert.ok(text.includes('DELETE FROM platform_access_requests WHERE company_id=$1 AND payment_reference IS NULL'));
  assert.ok(!/DELETE FROM platform_access_requests WHERE company_id=\$1'?\s*$/m.test(text));
  assert.ok(text.includes('password_hash=NULL'));
  assert.ok(text.includes("encrypted_connection='',purged_at=now()"));
  assert.ok(!text.includes('DELETE FROM platform_companies'));
  assert.ok(text.includes('tx: COMMIT') && text.includes('release'));
});

test('a failure in the registry step rolls back and can be repeated', async () => {
  const h = harness();
  const client = { query: async sql => { if (sql.startsWith('DELETE FROM platform_service_credentials')) throw new Error('boom'); h.log.push(`tx: ${sql}`); }, release: () => h.log.push('release') };
  h.connections.control.connect = async () => client;
  await assert.rejects(purgeCompany(h.registry, h.mongo, 'acme', { confirm: 'acme' }, h.connections), /boom/);
  assert.ok(h.log.includes('tx: ROLLBACK') && h.log.includes('release'));
});
