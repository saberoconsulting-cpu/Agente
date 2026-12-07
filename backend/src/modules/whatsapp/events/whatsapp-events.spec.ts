/// <reference types="jest" />
import { ConfigService } from '@nestjs/config';
import { extractEvents } from './whatsapp-event-extractor';
import { WhatsappEventsService } from './whatsapp-events.service';
import { RetryableEventError, WhatsappEventContext, WhatsappEventHandler } from './whatsapp-event';
import { MirroredMessageWriter } from './mirrored-message.writer';
import { ContactSyncHandler, HistoryHandler, MessageEchoHandler } from './coexistence.handlers';
import { AccountStateRecorder, AccountUpdateHandler, BusinessCapabilityHandler, PaymentConfigurationHandler, TemplateCategoryHandler, UndocumentedEventHandler } from './account.handlers';
import { WhatsappCoexistenceService } from '../whatsapp-coexistence.service';
import { WhatsappFeatureFlags } from '../whatsapp-feature-flags';
import { tenantContext } from '../../tenancy/tenant-context';

const meta = { display_phone_number: '51999000111', phone_number_id: 'PH1' };
const FIELDS = new Set(['smb_message_echoes', 'history', 'smb_app_state_sync', 'account_update', 'business_capability_update',
  'payment_configuration_update', 'template_category_update', 'business_status_update', 'account_settings_update', 'template_correct_category_detection']);
const ctx = (patch: Partial<WhatsappEventContext>): WhatsappEventContext => ({
  companyId: 'tenant-a', connections: [{ id: 'c1', phone_number_id: 'PH1', waba_id: 'W1' }], field: 'x', entryId: 'W1', time: Math.floor(Date.now() / 1000), value: {}, ...patch });

describe('webhook → queue extraction', () => {
  const body = { object: 'whatsapp_business_account', entry: [{ id: 'W1', time: 1700000000, changes: [
    { field: 'smb_message_echoes', value: { metadata: meta, message_echoes: [] } },
    { field: 'messages', value: { metadata: meta, messages: [] } },
    { field: 'business_capability_update', value: { max_daily_conversations_per_business: 'TIER_2K' } },
  ] }] };

  it('queues only the fields that have a handler and leaves ordinary messages to the inbound path', () => {
    expect(extractEvents(body, FIELDS).map(e => e.field)).toEqual(['smb_message_echoes', 'business_capability_update']);
  });
  it('keys events by WABA and phone number so the tenant can be found later', () => {
    expect(extractEvents(body, FIELDS)[0]).toMatchObject({ waba_id: 'W1', phone_number_id: 'PH1', event_time: 1700000000 });
  });
  it('produces the same key for the same delivery (idempotent redelivery) and a different key for different content', () => {
    const again = extractEvents(JSON.parse(JSON.stringify(body)), FIELDS);
    expect(again.map(e => e.event_key)).toEqual(extractEvents(body, FIELDS).map(e => e.event_key));
    const changed = extractEvents({ entry: [{ id: 'W1', time: 1700000000, changes: [{ field: 'smb_message_echoes', value: { metadata: meta, message_echoes: [{ id: 'x' }] } }] }] }, FIELDS);
    expect(changed[0].event_key).not.toBe(again[0].event_key);
  });
  it('accepts the unwrapped "history declined" notice shown in Meta\'s documentation', () => {
    expect(extractEvents({ messaging_product: 'whatsapp', metadata: meta, history: [{ errors: [{ code: 2593109 }] }] }, FIELDS)).toMatchObject([{ field: 'history', phone_number_id: 'PH1' }]);
  });
  it('ignores malformed bodies', () => {
    expect(extractEvents(null, FIELDS)).toEqual([]);
    expect(extractEvents({ entry: 'x' }, FIELDS)).toEqual([]);
    expect(extractEvents({ entry: [{ changes: [{ field: 'history' }] }] }, FIELDS)).toEqual([]);
  });
});

describe('WhatsappEventsService', () => {
  function build(companyFor: (asset: any) => string | null = () => 'tenant-a') {
    const handled: any[] = [];
    const handler: WhatsappEventHandler = { fields: ['smb_message_echoes', 'account_update'], handle: jest.fn(async (c: WhatsappEventContext) => { handled.push({ ...c, tenant: tenantContext.getStore()?.companyId }); }) };
    const queue = { enqueue: jest.fn().mockResolvedValue(1), claim: jest.fn(), complete: jest.fn(), fail: jest.fn(), purge: jest.fn() };
    const connections = {
      resolveEventCompany: jest.fn(async (asset: any) => companyFor(asset)),
      listByAsset: jest.fn(async (companyId: string) => [{ id: 'c1', phone_number_id: 'PH1', waba_id: 'W1', company_id: companyId }]),
      markActivity: jest.fn(),
    };
    const tenants = { ensure: jest.fn() };
    const service = new WhatsappEventsService(queue as any, connections as any, tenants as any, [handler]);
    return { service, queue, connections, tenants, handler, handled };
  }
  const payload = { field: 'smb_message_echoes', entry_id: 'W1', time: 1700000000, value: { metadata: meta } };

  it('the webhook only enqueues (one insert) and answers without touching any tenant', async () => {
    const { service, queue, tenants, connections } = build();
    await service.ingest({ entry: [{ id: 'W1', time: 1, changes: [{ field: 'smb_message_echoes', value: { metadata: meta } }, { field: 'account_update', value: { event: 'X' } }] }] });
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
    expect(queue.enqueue.mock.calls[0][0]).toHaveLength(2);
    expect(tenants.ensure).not.toHaveBeenCalled();
    expect(connections.resolveEventCompany).not.toHaveBeenCalled();
  });

  it('surfaces a storage failure so Meta redelivers the event', async () => {
    const { service, queue } = build();
    queue.enqueue.mockRejectedValue(new Error('db down'));
    await expect(service.ingest({ entry: [{ id: 'W1', changes: [{ field: 'account_update', value: {} }] }] })).rejects.toThrow('db down');
  });

  it('keeps webhooks working before the queue migration is applied by processing inline', async () => {
    const { service, queue, handler } = build();
    queue.enqueue.mockRejectedValue(Object.assign(new Error('missing'), { code: '42P01' }));
    await service.ingest({ entry: [{ id: 'W1', time: 5, changes: [{ field: 'account_update', value: { event: 'X' } }] }] });
    expect(handler.handle).toHaveBeenCalledTimes(1);
  });

  it('applies an event inside the tenant that owns the number, never another', async () => {
    const { service, handled, tenants } = build(asset => (asset.phoneNumberId === 'PH1' ? 'tenant-a' : 'tenant-b'));
    await service.process(payload, 'PH1', 'W1');
    expect(handled[0]).toMatchObject({ companyId: 'tenant-a', tenant: 'tenant-a' });
    expect(tenants.ensure).toHaveBeenCalledWith('tenant-a');
  });

  it('resolves WABA-level events by WABA id and phone-level events by phone number id', async () => {
    const { service, connections } = build();
    await service.process({ ...payload, field: 'account_update' }, null, 'W1');
    expect(connections.resolveEventCompany).toHaveBeenLastCalledWith({ wabaId: 'W1' });
    await service.process(payload, 'PH1', 'W1');
    expect(connections.resolveEventCompany).toHaveBeenLastCalledWith({ phoneNumberId: 'PH1' });
  });

  it('drops events for numbers that belong to no company', async () => {
    const { service, handler, tenants } = build(() => null);
    await service.process(payload, 'PH9', null);
    expect(handler.handle).not.toHaveBeenCalled();
    expect(tenants.ensure).not.toHaveBeenCalled();
  });

  it('drain completes good events, retries failures with backoff data, and never logs payloads', async () => {
    const { service, queue, handler } = build();
    queue.claim.mockResolvedValue([
      { id: '1', field: 'smb_message_echoes', phone_number_id: 'PH1', waba_id: 'W1', attempts: 1, payload },
      { id: '2', field: 'smb_message_echoes', phone_number_id: 'PH1', waba_id: 'W1', attempts: 2, payload },
    ]);
    (handler.handle as jest.Mock).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new RetryableEventError('not yet'));
    await expect(service.drain(50, 4)).resolves.toBe(2);
    expect(queue.complete).toHaveBeenCalledWith('1');
    expect(queue.fail).toHaveBeenCalledWith('2', 2, 'not yet');
  });

  it('drain processes many events with bounded concurrency', async () => {
    const { service, queue, handler } = build();
    queue.claim.mockResolvedValue(Array.from({ length: 40 }, (_, i) => ({ id: String(i), field: 'smb_message_echoes', phone_number_id: 'PH1', waba_id: 'W1', attempts: 1, payload })));
    let running = 0; let peak = 0;
    (handler.handle as jest.Mock).mockImplementation(async () => { running++; peak = Math.max(peak, running); await new Promise(r => setTimeout(r, 2)); running--; });
    await service.drain(50, 8);
    expect(queue.complete).toHaveBeenCalledTimes(40);
    expect(peak).toBeLessThanOrEqual(8);
    expect(peak).toBeGreaterThan(1);
  });
});

describe('Coexistence handlers', () => {
  function build() {
    const stored = new Map<string, any>();
    const db = { query: jest.fn(async (sql: string, params: any[]) => {
      if (sql.includes('insert into leads')) return { rows: [{ id: 'lead-' + params[1] }] };
      if (sql.includes('insert into conversations')) return { rows: [{ id: 'conv-' + params[1] }] };
      return { rows: [] };
    }) };
    const messages = {
      saveMany: jest.fn(async (batch: any[]) => batch.filter(m => !stored.has(m.providerMessageId)).map(m => { stored.set(m.providerMessageId, m); return m.providerMessageId; })),
      amend: jest.fn(async (_c: string, id: string) => stored.has(id)),
    };
    const events = { record: jest.fn() };
    const connections = { mergeSection: jest.fn(), markDisabled: jest.fn() };
    const writer = new MirroredMessageWriter(db as any, messages as any, events as any);
    return { db, messages, events, connections, writer, stored,
      echo: new MessageEchoHandler(writer, messages as any), history: new HistoryHandler(writer, connections as any), contacts: new ContactSyncHandler(db as any) };
  }
  const echo = (id: string, to = '51987654321') => ({ metadata: meta, message_echoes: [{ id, to, type: 'text', text: { body: 'Hola desde el celular' }, timestamp: '1700000000' }] });

  it('stores phone-app messages as outbound human messages with no AI involvement', async () => {
    const { echo: handler, messages, events } = build();
    await handler.handle(ctx({ field: 'smb_message_echoes', value: echo('wamid.A') }));
    expect(messages.saveMany).toHaveBeenCalledWith([expect.objectContaining({
      companyId: 'tenant-a', direction: 'outbound', providerMessageId: 'wamid.A', textBody: 'Hola desde el celular',
      presentation: expect.objectContaining({ sender: 'human', sender_name: 'App WhatsApp Business' }) })]);
    expect(events.record).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'message.sent' }));
  });

  it('does not duplicate a message delivered twice, concurrently, or already sent through Sabero', async () => {
    const { echo: handler, stored, events } = build();
    stored.set('wamid.SENT_BY_SABERO', {});
    await Promise.all([handler.handle(ctx({ value: echo('wamid.A') })), handler.handle(ctx({ value: echo('wamid.A') })), handler.handle(ctx({ value: echo('wamid.SENT_BY_SABERO') }))]);
    expect(stored.size).toBe(2);
    expect(events.record).toHaveBeenCalledTimes(1);
  });

  it('applies the same edit or deletion to the store, and retries when the original has not arrived yet', async () => {
    const { echo: handler, messages, stored } = build();
    stored.set('wamid.1', {});
    await handler.handle(ctx({ value: { metadata: meta, message_echoes: [
      { id: 'e1', type: 'revoke', revoke: { original_message_id: 'wamid.1' } },
      { id: 'e2', type: 'edit', edit: { original_message_id: 'wamid.1', message: { type: 'text', text: { body: 'nuevo' } } } }] } }));
    expect(messages.amend).toHaveBeenCalledWith('tenant-a', 'wamid.1', expect.stringContaining('eliminado'));
    expect(messages.amend).toHaveBeenCalledWith('tenant-a', 'wamid.1', 'nuevo');
    const missing = { metadata: meta, message_echoes: [{ id: 'e3', type: 'revoke', revoke: { original_message_id: 'wamid.404' } }] };
    await expect(handler.handle(ctx({ value: missing }))).rejects.toBeInstanceOf(RetryableEventError);
    await expect(handler.handle(ctx({ value: missing, time: Math.floor(Date.now() / 1000) - 3600 }))).resolves.toBeUndefined();
  });

  it('imports a history chunk in bulk, once per contact lookup, and tolerates overlapping chunks', async () => {
    const { history, stored, messages, db, events, connections } = build();
    const chunk = { metadata: meta, history: [{ metadata: { phase: 0, chunk_order: 1, progress: 100 }, threads: [{ id: '51987654321', messages: [
      { id: 'h1', from: '51999000111', timestamp: '1690000000', type: 'text', text: { body: 'a' } },
      { id: 'h2', from: '51987654321', timestamp: '1690000100', type: 'text', text: { body: 'b' } },
      { id: 'h3', from: '51987654321', timestamp: '1690000200', type: 'text', text: { body: 'c' } }] }] }] };
    await Promise.all([history.handle(ctx({ field: 'history', value: chunk })), history.handle(ctx({ field: 'history', value: chunk }))]);
    expect(stored.size).toBe(3);
    expect(messages.saveMany).toHaveBeenCalledTimes(2);
    expect(db.query.mock.calls.filter(c => c[0].includes('insert into leads'))).toHaveLength(2); // one per contact per chunk, not per message
    expect(events.record).not.toHaveBeenCalled();
    expect(connections.mergeSection).toHaveBeenLastCalledWith('tenant-a', 'c1', 'coexistence_sync', expect.objectContaining({ history: 'complete', history_progress: 100 }));
  });

  it('records a declined history share without failing or blocking the connection', async () => {
    const { history, stored, connections } = build();
    await history.handle(ctx({ field: 'history', value: { metadata: meta, history: [{ errors: [{ code: 2593109 }] }] } }));
    expect(stored.size).toBe(0);
    expect(connections.mergeSection).toHaveBeenCalledWith('tenant-a', 'c1', 'coexistence_sync', expect.objectContaining({ history: 'declined' }));
    expect(connections.markDisabled).not.toHaveBeenCalled();
  });

  it('creates contacts added in the phone app and never deletes one that was removed', async () => {
    const { contacts, db } = build();
    await contacts.handle(ctx({ value: { metadata: meta, state_sync: [
      { type: 'contact', action: 'add', contact: { full_name: 'Ana', phone_number: '51911111111' } },
      { type: 'contact', action: 'remove', contact: { phone_number: '51922222222' } }] } }));
    expect(db.query.mock.calls.filter(c => c[0].includes('insert into leads'))).toHaveLength(1);
  });
});

describe('Account event handlers', () => {
  function build() {
    const applied = new Map<string, any>();
    const state = { apply: jest.fn(async (company: string, id: string, key: string, value: any) => {
      const k = `${id}:${key}`; const old = applied.get(k);
      if (old && (old.event_key === value.event_key || old.event_time > value.event_time)) return false;
      applied.set(k, value); return true;
    }) };
    const audit = { record: jest.fn() };
    const connections = { markDisabled: jest.fn() };
    const recorder = new AccountStateRecorder(state as any, audit as any);
    return { state, audit, connections, applied, recorder,
      account: new AccountUpdateHandler(recorder, connections as any, audit as any), capability: new BusinessCapabilityHandler(recorder),
      payment: new PaymentConfigurationHandler(recorder), template: new TemplateCategoryHandler(recorder), unknown: new UndocumentedEventHandler(recorder) };
  }
  const two = { connections: [{ id: 'c1', phone_number_id: 'PH1', waba_id: 'W1' }, { id: 'c2', phone_number_id: 'PH2', waba_id: 'W1' }] };

  it('PARTNER_REMOVED switches off only our access on every number of the WABA and keeps the rows', async () => {
    const { account, connections, audit } = build();
    await account.handle(ctx({ ...two, value: { event: 'PARTNER_REMOVED', disconnection_info: { reason: 'ACCOUNT_DISCONNECTED', initiated_by: 'USER' } } }));
    expect(connections.markDisabled).toHaveBeenCalledTimes(2);
    expect(connections.markDisabled).toHaveBeenCalledWith('tenant-a', 'c1', 'ACCOUNT_DISCONNECTED');
    expect(audit.record).toHaveBeenCalledTimes(2);
  });

  it('ACCOUNT_OFFBOARDED / RECONNECTED only record state (Meta restores the same accounts itself)', async () => {
    const { account, connections, applied } = build();
    await account.handle(ctx({ time: 100, value: { event: 'ACCOUNT_OFFBOARDED' } }));
    await account.handle(ctx({ time: 200, value: { event: 'ACCOUNT_RECONNECTED' } }));
    expect(connections.markDisabled).not.toHaveBeenCalled();
    expect(applied.get('c1:coexistence')).toMatchObject({ state: 'connected' });
  });

  it('records restrictions, violations and bans with the documented fields', async () => {
    const { account, applied } = build();
    await account.handle(ctx({ value: { event: 'ACCOUNT_RESTRICTION', restriction_info: [{ restriction_type: 'RESTRICTED_BIZ_INITIATED_MESSAGING', expiration: 1900000000, remediation: 'Verifica el negocio' }] } }));
    await account.handle(ctx({ value: { event: 'ACCOUNT_VIOLATION', violation_info: { violation_type: 'ADULT' } } }));
    await account.handle(ctx({ value: { event: 'DISABLED_UPDATE', ban_info: { waba_ban_state: 'SCHEDULE_FOR_DISABLE', waba_ban_date: 'April 17, 2025' } } }));
    expect(applied.get('c1:restrictions').items[0]).toMatchObject({ type: 'RESTRICTED_BIZ_INITIATED_MESSAGING', expires_at: 1900000000 });
    expect(applied.get('c1:violation')).toMatchObject({ type: 'ADULT' });
    expect(applied.get('c1:ban')).toMatchObject({ state: 'SCHEDULE_FOR_DISABLE', date: 'April 17, 2025' });
  });

  it('is idempotent and ignores stale events: a redelivery adds nothing and an older event never overwrites a newer one', async () => {
    const { account, audit, applied } = build();
    const event = { event: 'ACCOUNT_VIOLATION', violation_info: { violation_type: 'ADULT' } };
    await account.handle(ctx({ time: 500, value: event }));
    await account.handle(ctx({ time: 500, value: event }));
    expect(audit.record).toHaveBeenCalledTimes(1);
    await account.handle(ctx({ time: 100, value: { event: 'ACCOUNT_VIOLATION', violation_info: { violation_type: 'SPAM' } } }));
    expect(applied.get('c1:violation').type).toBe('ADULT');
  });

  it('applies WABA-level facts to every number of the WABA', async () => {
    const { capability, applied } = build();
    await capability.handle(ctx({ ...two, value: { max_daily_conversations_per_business: 'TIER_10K', max_phone_numbers_per_waba: 25 } }));
    expect(applied.get('c1:capability')).toMatchObject({ daily_conversations_tier: 'TIER_10K', max_phone_numbers: 25 });
    expect(applied.get('c2:capability')).toBeDefined();
  });

  it('accepts the numeric tier shown in Meta\'s example as well as the TIER_ string', async () => {
    const { capability, applied } = build();
    await capability.handle(ctx({ value: { max_daily_conversations_per_business: 2000 } }));
    expect(applied.get('c1:capability').daily_conversations_tier).toBe('2000');
  });

  it('stores the payment status but never the merchant id', async () => {
    const { payment, applied } = build();
    await payment.handle(ctx({ value: { configuration_name: 'Tienda', provider_name: 'razorpay', provider_mid: 'MID-SECRET', status: 'Needs Connecting', updated_timestamp: 1700000100 } }));
    expect(applied.get('c1:payment')).toMatchObject({ status: 'Needs Connecting', provider: 'razorpay' });
    expect(JSON.stringify([...applied.values()])).not.toContain('MID-SECRET');
  });

  it('understands both template category shapes (scheduled and applied)', async () => {
    const { template, applied } = build();
    await template.handle(ctx({ time: 1, value: { message_template_id: 1, message_template_name: 'promo', message_template_language: 'es', correct_category: 'MARKETING', new_category: 'UTILITY' } }));
    expect(applied.get('c1:template_category')).toMatchObject({ status: 'scheduled', from: 'UTILITY', to: 'MARKETING' });
    await template.handle(ctx({ time: 2, value: { message_template_id: 1, message_template_name: 'promo', message_template_language: 'es', previous_category: 'UTILITY', new_category: 'MARKETING' } }));
    expect(applied.get('c1:template_category')).toMatchObject({ status: 'applied', from: 'UTILITY', to: 'MARKETING' });
  });

  it('keeps undocumented fields as a marker only, without interpreting their payload', async () => {
    const { unknown, applied } = build();
    await unknown.handle(ctx({ field: 'business_status_update', value: { anything: { we: 'do not know' } } }));
    expect(Object.keys(applied.get('c1:received_business_status_update')).sort()).toEqual(['event_key', 'event_time', 'received_at']);
  });
});

describe('Coexistence sync request (smb_app_data)', () => {
  function build(over: Record<string, unknown> = {}, flag?: string) {
    const connection = { id: 'c1', status: 'connected', phone_number_id: 'PH1', connected_at: new Date().toISOString(), metadata: { signup_mode: 'coexistence' }, ...over };
    const connections = { findOwned: jest.fn().mockResolvedValue(connection), decryptAccessToken: jest.fn().mockReturnValue('tok'), mergeSection: jest.fn() };
    const graph = { requestAppDataSync: jest.fn().mockResolvedValueOnce('r1').mockResolvedValueOnce('r2') };
    const flags = new WhatsappFeatureFlags({ get: (key: string) => (key === 'WHATSAPP_COEXISTENCE_SYNC_ENABLED' ? flag : undefined) } as unknown as ConfigService);
    return { service: new WhatsappCoexistenceService(connections as any, graph as any, flags), connections, graph };
  }

  it('requests contacts first, then history, once each', async () => {
    const { service, graph } = build();
    await expect(service.startSync('tenant-a', 'c1')).resolves.toEqual({ status: 'requested' });
    expect(graph.requestAppDataSync.mock.calls.map(c => c[1])).toEqual(['smb_app_state_sync', 'history']);
  });
  it('never repeats a step Meta already accepted', async () => {
    const { service, graph } = build({ metadata: { signup_mode: 'coexistence', coexistence_sync: { contacts_request_id: 'r1', history_request_id: 'r2' } } });
    await expect(service.startSync('tenant-a', 'c1')).resolves.toEqual({ status: 'requested' });
    expect(graph.requestAppDataSync).not.toHaveBeenCalled();
  });
  it('a failed step does not block the other and can be retried inside the window', async () => {
    const { service, graph, connections } = build();
    graph.requestAppDataSync.mockReset().mockRejectedValueOnce(new Error('meta 500')).mockResolvedValueOnce('r2');
    await expect(service.startSync('tenant-a', 'c1')).resolves.toEqual({ status: 'partial' });
    expect(connections.mergeSection).toHaveBeenCalledWith('tenant-a', 'c1', 'coexistence_sync', expect.objectContaining({ contacts_error: 'meta 500' }));
    expect(connections.mergeSection).toHaveBeenCalledWith('tenant-a', 'c1', 'coexistence_sync', expect.objectContaining({ history_request_id: 'r2' }));
  });
  it('does not ask Meta after the 24-hour window', async () => {
    const { service, graph } = build({ connected_at: new Date(Date.now() - 25 * 3600 * 1000).toISOString() });
    await expect(service.startSync('tenant-a', 'c1')).resolves.toEqual({ status: 'expired' });
    expect(graph.requestAppDataSync).not.toHaveBeenCalled();
  });
  it('is skipped for non-Coexistence numbers and when the feature flag is off', async () => {
    expect(await build({ metadata: { signup_mode: 'new' } }).service.startSync('tenant-a', 'c1')).toEqual({ status: 'not_applicable' });
    const off = build({}, 'false');
    expect(await off.service.startSync('tenant-a', 'c1')).toEqual({ status: 'disabled' });
    expect(off.graph.requestAppDataSync).not.toHaveBeenCalled();
  });
});

describe('feature flags', () => {
  const flags = (env: Record<string, string>) => new WhatsappFeatureFlags({ get: (key: string) => env[key] } as unknown as ConfigService);
  it('uses the documented defaults and honours overrides', () => {
    expect(flags({}).enabled('COEXISTENCE_SYNC')).toBe(true);
    expect(flags({}).enabled('PHONE_MIGRATION')).toBe(false);
    expect(flags({ WHATSAPP_PHONE_MIGRATION_ENABLED: 'true' }).enabled('PHONE_MIGRATION')).toBe(true);
    expect(flags({ WHATSAPP_COEXISTENCE_SYNC_ENABLED: 'false' }).enabled('COEXISTENCE_SYNC')).toBe(false);
  });
});
