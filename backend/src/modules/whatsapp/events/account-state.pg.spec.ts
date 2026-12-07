/// <reference types="jest" />
import { Pool } from 'pg';
import { WhatsappAccountStateRepository } from './account-state.repository';

const url = process.env.WHATSAPP_QUEUE_TEST_URL;
(url ? describe : describe.skip)('WhatsappAccountStateRepository on PostgreSQL', () => {
  let pool: Pool; let repo: WhatsappAccountStateRepository;
  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    await pool.query('drop table if exists whatsapp_connections');
    await pool.query("create table whatsapp_connections (id text primary key, company_id text, metadata jsonb not null default '{}', updated_at timestamptz)");
    await pool.query("insert into whatsapp_connections(id,company_id) values ('c1','a')");
    repo = new WhatsappAccountStateRepository({ query: (s: string, p?: unknown[]) => pool.query(s, p) } as any);
  });
  afterAll(() => pool.end());
  const state = async () => (await pool.query("select metadata->'account_state' s from whatsapp_connections where id='c1'")).rows[0].s;

  it('applies new state, ignores redeliveries and older events, and keeps other keys', async () => {
    expect(await repo.apply('a', 'c1', 'ban', { event_key: 'k1', event_time: 100, state: 'X' })).toBe(true);
    expect(await repo.apply('a', 'c1', 'ban', { event_key: 'k1', event_time: 100, state: 'X' })).toBe(false);
    expect(await repo.apply('a', 'c1', 'ban', { event_key: 'k0', event_time: 50, state: 'OLD' })).toBe(false);
    expect(await repo.apply('a', 'c1', 'capability', { event_key: 'k2', event_time: 10, tier: 'T' })).toBe(true);
    expect(await repo.apply('a', 'c1', 'ban', { event_key: 'k3', event_time: 200, state: 'NEW' })).toBe(true);
    expect(await state()).toMatchObject({ ban: { state: 'NEW' }, capability: { tier: 'T' } });
  });
  it('never touches another company\'s connection', async () => {
    expect(await repo.apply('b', 'c1', 'ban', { event_key: 'z', event_time: 999, state: 'LEAK' })).toBe(false);
  });
  it('concurrent identical deliveries apply once', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => repo.apply('a', 'c1', 'restrictions', { event_key: 'same', event_time: 300, items: [] })));
    expect(results.filter(Boolean)).toHaveLength(1);
  });
});
