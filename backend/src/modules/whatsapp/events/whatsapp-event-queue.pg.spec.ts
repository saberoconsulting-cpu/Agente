/// <reference types="jest" />
import { Pool } from 'pg';
import { readFileSync } from 'fs';
import { join } from 'path';
import { WhatsappEventQueue } from './whatsapp-event-queue';

// Real PostgreSQL integration. Runs only when WHATSAPP_QUEUE_TEST_URL is set (a throwaway database).
const url = process.env.WHATSAPP_QUEUE_TEST_URL;
(url ? describe : describe.skip)('WhatsappEventQueue on PostgreSQL', () => {
  let pool: Pool; let queue: WhatsappEventQueue;
  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 10 });
    await pool.query('drop table if exists whatsapp_event_queue, whatsapp_asset_registry, whatsapp_connections');
    await pool.query('create table whatsapp_connections (phone_number_id text, waba_id text, company_id text, revoked_at timestamptz, status text, display_phone_number text, verified_name text, connected_at timestamptz, updated_at timestamptz)');
    await pool.query(readFileSync(join(__dirname, '../../../../prisma/shared/001_whatsapp_asset_registry.sql'), 'utf8'));
    await pool.query(readFileSync(join(__dirname, '../../../../prisma/shared/002_whatsapp_event_queue.sql'), 'utf8'));
    queue = new WhatsappEventQueue({ sharedQuery: (sql: string, p?: unknown[]) => pool.query(sql, p) } as any);
  });
  afterAll(() => pool.end());
  beforeEach(() => pool.query('truncate whatsapp_event_queue'));
  const ev = (key: string) => ({ event_key: key, field: 'history', payload: { secret: 'text' }, waba_id: 'W', phone_number_id: 'P' });

  it('ignores duplicate deliveries, also when sent concurrently', async () => {
    const counts = await Promise.all(Array.from({ length: 8 }, () => queue.enqueue([ev('k1'), ev('k2')])));
    expect(counts.reduce((a, b) => a + b, 0)).toBe(2);
  });
  it('parallel workers never receive the same event', async () => {
    await queue.enqueue(Array.from({ length: 200 }, (_, i) => ev('k' + i)));
    const batches = await Promise.all(Array.from({ length: 6 }, () => queue.claim(50)));
    const ids = batches.flat().map(e => e.id);
    expect(ids.length).toBe(200);
    expect(new Set(ids).size).toBe(200);
  });
  it('retries with backoff, goes dead after 6 attempts and wipes the payload when finished', async () => {
    await queue.enqueue([ev('a'), ev('b')]);
    const [a, b] = await queue.claim(10);
    await queue.complete(a.id);
    expect((await pool.query('select payload from whatsapp_event_queue where id=$1', [a.id])).rows[0].payload).toEqual({});
    await queue.fail(b.id, 1, 'boom');
    expect(await queue.claim(10)).toHaveLength(0); // backoff: not ready yet
    await pool.query("update whatsapp_event_queue set run_at = now() where id=$1", [b.id]);
    expect((await queue.claim(10))[0].attempts).toBe(2);
    await queue.fail(b.id, 6, 'final');
    const row = (await pool.query('select status,payload from whatsapp_event_queue where id=$1', [b.id])).rows[0];
    expect(row).toEqual({ status: 'dead', payload: {} });
  });
  it('recovers events whose worker crashed (expired lease)', async () => {
    await queue.enqueue([ev('x')]);
    const [x] = await queue.claim(1);
    expect(await queue.claim(1)).toHaveLength(0);
    await pool.query("update whatsapp_event_queue set locked_until = now() - interval '1 minute' where id=$1", [x.id]);
    expect((await queue.claim(1))[0].id).toBe(x.id);
  });
  it('purges only old finished rows', async () => {
    await queue.enqueue([ev('old'), ev('new')]);
    const [o, n] = await queue.claim(10);
    await queue.complete(o.id); await queue.complete(n.id);
    await pool.query("update whatsapp_event_queue set processed_at = now() - interval '5 days' where id=$1", [o.id]);
    expect(await queue.purge()).toBe(1);
  });
});
