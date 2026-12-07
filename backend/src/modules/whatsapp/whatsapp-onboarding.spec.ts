/// <reference types="jest" />
import { RecoveryTickets } from './whatsapp-recovery-ticket';
import { BadRequestException, ConflictException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import axios from 'axios';
import { MetaGraphClient } from './meta-graph.client';
import { WhatsappAssetRegistry } from './whatsapp-asset-registry.service';
import { WhatsappRecoveryService } from './whatsapp-recovery.service';
import { WhatsappHealthService } from './whatsapp-health.service';
import { evaluateClaim, planNextAction } from './whatsapp-onboarding-plan';
import { translateMetaError } from './whatsapp-meta-errors';

const metaFailure = (status: number, code?: number) =>
  Object.assign(new Error('meta'), { isAxiosError: true, response: { status, data: { error: { code } } } });

const owner = { sub: 'u1', company_id: 'new-co', role: 'owner', email: 'a@b.c' } as any;
const config = { get: (key: string) => ({ META_APP_ID: 'app-1', META_APP_SECRET: 's', META_GRAPH_API_VERSION: 'v25.0' } as Record<string, string>)[key] };

describe('claim rules', () => {
  const entry = (patch: Record<string, unknown>) => ({ phone_number_id: 'p', waba_id: 'w', owner_company_id: 'old', status: 'active', ...patch }) as any;
  it('is free when the number was never registered', () => expect(evaluateClaim(null, 'c', false)).toBe('free'));
  it('is own when the same company holds it', () => expect(evaluateClaim(entry({ owner_company_id: 'c' }), 'c', true)).toBe('own'));
  it('conflicts when another live company holds it', () => expect(evaluateClaim(entry({}), 'c', true)).toBe('conflict'));
  it('is recoverable when the owner company no longer exists', () => expect(evaluateClaim(entry({}), 'c', false)).toBe('recoverable'));
  it('is recoverable when it was released or orphaned', () => {
    expect(evaluateClaim(entry({ status: 'released' }), 'c', true)).toBe('recoverable');
    expect(evaluateClaim(entry({ status: 'orphaned', owner_company_id: 'old' }), 'c', true)).toBe('recoverable');
  });
});

describe('next action planning asks the customer for the minimum', () => {
  it('needs nothing when ready and subscribed', () => expect(planNextAction({ id: '1', status: 'CONNECTED', is_on_biz_app: false }, true).code).toBe('none'));
  it('subscribes automatically when ready but unsubscribed', () => {
    const plan = planNextAction({ id: '1', status: 'CONNECTED' }, false);
    expect(plan).toMatchObject({ code: 'subscribe', automatic: true });
  });
  it('asks for a PIN only for a cloud number that is not registered', () =>
    expect(planNextAction({ id: '1', status: 'PENDING', is_on_biz_app: false }, true)).toMatchObject({ code: 'register_pin', requires_pin: true }));
  it('never asks for a PIN for a coexistence number; it asks to confirm on the phone', () =>
    expect(planNextAction({ id: '1', is_on_biz_app: true, platform_type: 'NOT_APPLICABLE' }, true)).toMatchObject({ code: 'confirm_on_phone', requires_pin: false }));
  it('treats a coexistence number on Cloud API as ready', () =>
    expect(planNextAction({ id: '1', is_on_biz_app: true, platform_type: 'CLOUD_API' }, true).code).toBe('none'));
});

describe('Meta error translation', () => {
  it('explains a PIN mismatch from a previous provider', () =>
    expect(translateMetaError(metaFailure(400, 133005), 'x').message).toContain('PIN'));
  it('never echoes provider text', () => expect(translateMetaError(metaFailure(400, 999), 'Mensaje propio').message).toBe('Mensaje propio'));
  it('reports throttling as temporary', () => expect(translateMetaError(metaFailure(429, 4), 'x')).toBeInstanceOf(BadRequestException));
  it('reports server failures as retryable', () => expect(translateMetaError(metaFailure(503), 'x')).toBeInstanceOf(ServiceUnavailableException));
});

describe('MetaGraphClient', () => {
  afterEach(() => jest.restoreAllMocks());
  const client = () => { const c = new MetaGraphClient(config as any); c.sleep = async () => undefined; return c; };

  it('retries transient failures a controlled number of times, then succeeds', async () => {
    const get = jest.spyOn(axios, 'get').mockRejectedValueOnce(metaFailure(503)).mockRejectedValueOnce(metaFailure(429, 4))
      .mockResolvedValueOnce({ data: { id: '9', status: 'CONNECTED' } });
    await expect(client().getPhone('9', 't')).resolves.toMatchObject({ id: '9' });
    expect(get).toHaveBeenCalledTimes(3);
  });
  it('gives up after three attempts', async () => {
    const get = jest.spyOn(axios, 'get').mockRejectedValue(metaFailure(500));
    await expect(client().getPhone('9', 't')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(get).toHaveBeenCalledTimes(3);
  });
  it('does not retry permission errors', async () => {
    const get = jest.spyOn(axios, 'get').mockRejectedValue(metaFailure(403, 200));
    await expect(client().getPhone('9', 't')).rejects.toBeInstanceOf(BadRequestException);
    expect(get).toHaveBeenCalledTimes(1);
  });
  it('reads the WABAs the customer authorized from granular scopes', async () => {
    jest.spyOn(axios, 'get').mockResolvedValue({ data: { data: { is_valid: true, app_id: 'app-1', scopes: ['a'],
      granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: ['10', '11'] }, { scope: 'business_management', target_ids: ['99'] }] } } });
    await expect(client().inspectToken('t')).resolves.toMatchObject({ wabaIds: ['10', '11'] });
  });
  it('rejects tokens that belong to another app', async () => {
    jest.spyOn(axios, 'get').mockResolvedValue({ data: { data: { is_valid: true, app_id: 'other', scopes: [] } } });
    await expect(client().inspectToken('t')).rejects.toBeInstanceOf(BadRequestException);
  });
  it('subscribes only when the app is missing (idempotent) and confirms it', async () => {
    const get = jest.spyOn(axios, 'get')
      .mockResolvedValueOnce({ data: { data: [] } }) // webhook URL set but no app subscribed
      .mockResolvedValueOnce({ data: { data: [{ whatsapp_business_api_data: { id: 'app-1' } }] } });
    const post = jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true } });
    await expect(client().ensureSubscribed('10', 't')).resolves.toBe(true);
    expect(post).toHaveBeenCalledTimes(1);
    get.mockResolvedValueOnce({ data: { data: [{ whatsapp_business_api_data: { id: 'app-1' } }] } });
    await expect(client().ensureSubscribed('10', 't')).resolves.toBe(false);
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe('WhatsappAssetRegistry', () => {
  it('keeps numbers recoverable instead of deleting them when a company is deleted', async () => {
    const db = { sharedQuery: jest.fn().mockResolvedValue({ rowCount: 2, rows: [] }) };
    await expect(new WhatsappAssetRegistry(db as any).orphanCompany('gone')).resolves.toBe(2);
    const sql = db.sharedQuery.mock.calls[0][0] as string;
    expect(sql).toContain("status='orphaned'");
    expect(sql).not.toMatch(/delete/i);
  });
  it('purges only expired, ownerless entries', async () => {
    const db = { sharedQuery: jest.fn().mockResolvedValue({ rowCount: 1, rows: [] }) };
    await new WhatsappAssetRegistry(db as any).purgeExpired();
    expect(db.sharedQuery.mock.calls[0][0]).toContain("status in ('released','orphaned')");
  });
  it('treats an owner as alive when routing information is unavailable', async () => {
    const db = { sharedQuery: jest.fn().mockResolvedValue({ rows: [{ phone_number_id: 'p', waba_id: 'w', owner_company_id: 'x', status: 'active' }] }) };
    await expect(new WhatsappAssetRegistry(db as any).decide('p', 'y')).resolves.toMatchObject({ decision: 'conflict' });
  });
  it('recognises a deleted owner company through the platform registry', async () => {
    const db = { sharedQuery: jest.fn().mockResolvedValue({ rows: [{ phone_number_id: 'p', waba_id: 'w', owner_company_id: 'deleted', status: 'active' }] }) };
    const tenants = { defaultCompanyId: 'sabero', activeCompanyIds: jest.fn().mockResolvedValue(['other']) };
    await expect(new WhatsappAssetRegistry(db as any, tenants as any).decide('p', 'new-co')).resolves.toMatchObject({ decision: 'recoverable' });
  });
});

describe('WhatsappRecoveryService', () => {
  afterEach(() => jest.restoreAllMocks());

  function setup(opts: { decision?: string; phone?: Record<string, unknown>; subscribed?: string[]; wabas?: string[] } = {}) {
    const phone = { id: '201', display_phone_number: '+51 999', verified_name: 'Tienda', status: 'CONNECTED', is_on_biz_app: false, ...opts.phone };
    const graph = {
      appId: 'app-1',
      exchangeCode: jest.fn().mockResolvedValue({ access_token: 'tok' }),
      inspectToken: jest.fn().mockResolvedValue({ scopes: ['whatsapp_business_management', 'whatsapp_business_messaging'], wabaIds: opts.wabas ?? ['101'] }),
      listPhones: jest.fn().mockResolvedValue([phone]),
      listSubscribedAppIds: jest.fn().mockResolvedValue(opts.subscribed ?? []),
      getPhone: jest.fn().mockResolvedValue({ ...phone, status: 'CONNECTED' }),
      registerPhone: jest.fn().mockResolvedValue(undefined),
      ensureSubscribed: jest.fn().mockResolvedValue(true),
    };
    const registry = { decide: jest.fn().mockResolvedValue({ decision: opts.decision ?? 'recoverable', entry: null }), claim: jest.fn() };
    const connections = { upsertConnected: jest.fn().mockResolvedValue({ id: 'conn-1', status: 'connected' }) };
    const store: Record<string, unknown> = {};
    const crypto = { encryptJson: jest.fn((value: unknown) => { store.t = value; return 'ticket'; }), decryptJson: jest.fn(() => store.t) };
    const audit = { record: jest.fn() };
    const db = { sharedLock: jest.fn(async (_k: string, work: () => Promise<unknown>) => work()) };
    const service = new WhatsappRecoveryService(graph as any, registry as any, connections as any, new RecoveryTickets(crypto as any), audit as any, db as any);
    return { service, graph, registry, connections, audit, store };
  }

  it('discovers numbers from the WABAs the owner authorized, with their state', async () => {
    const { service, graph } = setup();
    const result = await service.discover(owner, 'code');
    expect(graph.listPhones).toHaveBeenCalledWith('101', 'tok');
    expect(result.candidates[0]).toMatchObject({ phone_number_id: '201', availability: 'recoverable', subscribed: false, ready: true });
    expect(result.candidates[0].next_action.code).toBe('subscribe'); // webhook URL set but app not subscribed
    expect(result.ticket).toBe('ticket');
  });

  it('refuses discovery when the owner shared no WhatsApp account', async () => {
    await expect(setup({ wabas: [] }).service.discover(owner, 'code')).rejects.toThrow('ninguna cuenta');
  });

  it('only owners/admins can recover', async () => {
    await expect(setup().service.discover({ ...owner, role: 'viewer' }, 'c')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('recovers a number of a deleted company into a new account without re-registering it', async () => {
    const { service, graph, connections, registry, audit } = setup();
    await service.discover(owner, 'code');
    const result = await service.claim(owner, { ticket: 'ticket', phone_number_id: '201' });
    expect(graph.registerPhone).not.toHaveBeenCalled();
    expect(graph.ensureSubscribed).toHaveBeenCalledWith('101', 'tok');
    expect(connections.upsertConnected).toHaveBeenCalledWith(expect.objectContaining({ phoneNumberId: '201', status: 'connected', mode: 'reconnect', accessToken: 'tok' }));
    expect(registry.claim).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'new-co', phoneNumberId: '201' }));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'whatsapp.connection.recovered', metadata: expect.objectContaining({ history_transferred: false }) }));
    expect(result.registered).toBe(false);
  });

  it('refuses a number held by another live company', async () => {
    const { service, connections } = setup({ decision: 'conflict' });
    await service.discover(owner, 'code');
    await expect(service.claim(owner, { ticket: 'ticket', phone_number_id: '201' })).rejects.toBeInstanceOf(ConflictException);
    expect(connections.upsertConnected).not.toHaveBeenCalled();
  });

  it('never claims a number that is not inside an authorized WABA, even if the phone id is valid', async () => {
    const { service, graph, connections } = setup();
    await service.discover(owner, 'code');
    graph.listPhones.mockResolvedValue([{ id: '999' }]);
    await expect(service.claim(owner, { ticket: 'ticket', phone_number_id: '201' })).rejects.toThrow('no pertenece');
    expect(connections.upsertConnected).not.toHaveBeenCalled();
  });

  it('rejects a recovery ticket from another company or an expired one', async () => {
    const { service, store } = setup();
    await service.discover(owner, 'code');
    await expect(service.claim({ ...owner, company_id: 'intruder' }, { ticket: 'ticket', phone_number_id: '201' })).rejects.toBeInstanceOf(UnauthorizedException);
    (store.t as any).expires_at = Date.now() - 1;
    await expect(service.claim(owner, { ticket: 'ticket', phone_number_id: '201' })).rejects.toThrow('venció');
  });

  it('registers with the PIN only when Meta reports a cloud number that is not active (migration from another provider)', async () => {
    const { service, graph } = setup({ phone: { status: 'PENDING', is_on_biz_app: false } });
    await service.discover(owner, 'code');
    const result = await service.claim(owner, { ticket: 'ticket', phone_number_id: '201', pin: '123456', mode: 'legacy_migration' });
    expect(graph.registerPhone).toHaveBeenCalledWith('201', '123456', 'tok');
    expect(result.registered).toBe(true);
  });

  it('keeps the connection pending and asks for the PIN when it is missing', async () => {
    const { service, graph, connections } = setup({ phone: { status: 'PENDING', is_on_biz_app: false } });
    graph.getPhone.mockResolvedValue({ id: '201', status: 'PENDING', is_on_biz_app: false });
    await service.discover(owner, 'code');
    const result = await service.claim(owner, { ticket: 'ticket', phone_number_id: '201' });
    expect(graph.registerPhone).not.toHaveBeenCalled();
    expect(connections.upsertConnected).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending' }));
    expect(result.next_action.code).toBe('register_pin');
  });

  it('never registers a WhatsApp Business app (coexistence) number', async () => {
    const { service, graph } = setup({ phone: { status: 'PENDING', is_on_biz_app: true, platform_type: 'NOT_APPLICABLE' } });
    graph.getPhone.mockResolvedValue({ id: '201', is_on_biz_app: true, platform_type: 'NOT_APPLICABLE' });
    await service.discover(owner, 'code');
    await service.claim(owner, { ticket: 'ticket', phone_number_id: '201', pin: '123456' });
    expect(graph.registerPhone).not.toHaveBeenCalled();
  });

  it('is idempotent: repeating a claim re-uses the same lock and writes the same records', async () => {
    const { service, connections, registry } = setup({ decision: 'own' });
    await service.discover(owner, 'code');
    await service.claim(owner, { ticket: 'ticket', phone_number_id: '201' });
    await service.claim(owner, { ticket: 'ticket', phone_number_id: '201' });
    expect(connections.upsertConnected).toHaveBeenCalledTimes(2);
    expect(registry.claim).toHaveBeenCalledTimes(2);
  });

  it('validates the PIN format', async () => {
    const { service } = setup();
    await service.discover(owner, 'code');
    await expect(service.claim(owner, { ticket: 'ticket', phone_number_id: '201', pin: '12' })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('WhatsappHealthService', () => {
  function setup(phone: Record<string, unknown>) {
    const graph = {
      inspectToken: jest.fn().mockResolvedValue({}),
      getPhone: jest.fn().mockResolvedValue({ id: '201', ...phone }),
      ensureSubscribed: jest.fn().mockResolvedValue(true),
    };
    const connections = {
      findOwned: jest.fn().mockResolvedValue({ id: 'c1', status: 'pending', phone_number_id: '201', waba_id: '101', last_webhook_at: null }),
      decryptAccessToken: jest.fn().mockReturnValue('tok'),
      markConnected: jest.fn(),
    };
    return { service: new WhatsappHealthService(graph as any, connections as any), graph, connections };
  }
  it('repairs a missing subscription and activates a ready pending connection', async () => {
    const { service, connections } = setup({ status: 'CONNECTED', is_on_biz_app: false });
    await expect(service.diagnose(owner, 'c1')).resolves.toMatchObject({ number_ready: true, subscription_repaired: true, can_send: true, receiving_confirmed: false });
    expect(connections.markConnected).toHaveBeenCalledWith('new-co', 'c1');
  });
  it('does not touch the subscription while the number is not ready', async () => {
    const { service, graph } = setup({ status: 'PENDING', is_on_biz_app: false });
    await expect(service.diagnose(owner, 'c1')).resolves.toMatchObject({ number_ready: false, next_action: { code: 'register_pin' } });
    expect(graph.ensureSubscribed).not.toHaveBeenCalled();
  });
  it('isolates tenants: a connection of another company is not found', async () => {
    const { service, connections } = setup({});
    connections.findOwned.mockResolvedValue(null);
    await expect(service.diagnose(owner, 'c1')).rejects.toThrow('de esta empresa');
  });
});

describe('connection lifecycle is separate from the company lifecycle', () => {
  function build() {
    const db = { query: jest.fn().mockResolvedValue({ rowCount: 1, rows: [{ id: 'c1', company_id: 'new-co', waba_id: 'w', phone_number_id: '201', display_phone_number: '+51', verified_name: 'T', status: 'revoked' }] }) };
    const registry = { claim: jest.fn(), release: jest.fn(), decide: jest.fn() };
    const { WhatsappConnectionsService } = jest.requireActual('./whatsapp-connections.service');
    const service = new WhatsappConnectionsService(db, config, {}, { record: jest.fn() }, { encryptJson: () => 'enc' }, undefined, registry);
    return { service, db, registry };
  }
  it('records ownership in the shared ledger when a connection is stored', async () => {
    const { service, registry } = build();
    await service.upsertConnected({ authorization: owner, wabaId: 'w', phoneNumberId: '201', accessToken: 't', mode: 'reconnect' });
    expect(registry.claim).toHaveBeenCalledWith(expect.objectContaining({ phoneNumberId: '201', companyId: 'new-co' }));
  });
  it('disconnecting only releases the number in the ledger (soft delete, no hard delete)', async () => {
    const { service, db, registry } = build();
    await service.revoke(owner, 'c1', 'user request');
    expect(registry.release).toHaveBeenCalledWith('new-co', '201');
    expect(db.query.mock.calls[0][0]).toContain("status = 'revoked'");
    expect(db.query.mock.calls[0][0]).not.toMatch(/delete from/i);
  });
});

describe('"Conectar mi WhatsApp": one flow, four scenarios detected automatically', () => {
  afterEach(() => jest.restoreAllMocks());

  function build(phone: Record<string, unknown>, decision = 'free', extra: { wabaIds?: string[]; phones?: Record<string, unknown>[] } = {}) {
    const record = { id: '201', display_phone_number: '+51 999', verified_name: 'Tienda', ...phone };
    const graph = {
      appId: 'app-1',
      exchangeCode: jest.fn().mockResolvedValue({ access_token: 'tok' }),
      inspectToken: jest.fn().mockResolvedValue({ scopes: ['whatsapp_business_management', 'whatsapp_business_messaging'], wabaIds: extra.wabaIds ?? ['101'] }),
      listPhones: jest.fn().mockResolvedValue(extra.phones ?? [record]),
      listSubscribedAppIds: jest.fn().mockResolvedValue([]),
      getPhone: jest.fn().mockResolvedValue({ ...record, status: 'CONNECTED' }),
      registerPhone: jest.fn().mockResolvedValue(undefined),
      ensureSubscribed: jest.fn().mockResolvedValue(true),
    };
    const registry = { decide: jest.fn().mockResolvedValue({ decision, entry: null }), claim: jest.fn() };
    const connections = { upsertConnected: jest.fn(async (i: any) => ({ id: 'conn-1', status: i.status, signup_mode: i.mode })) };
    const coexistence = { startSync: jest.fn().mockResolvedValue({ status: 'requested' }) };
    const crypto = { encryptJson: jest.fn(() => 'ticket'), decryptJson: jest.fn() };
    const audit = { record: jest.fn() };
    const db = { sharedLock: jest.fn(async (_k: string, work: () => Promise<unknown>) => work()) };
    const service = new WhatsappRecoveryService(graph as any, registry as any, connections as any, new RecoveryTickets(crypto as any), audit as any, db as any, coexistence as any);
    return { service, graph, registry, connections, coexistence, audit };
  }
  const session = { event: 'FINISH', phone_number_id: '201', messaging_account_ids: ['101'], is_on_biz_app: false };

  it('1. new number: asks only for a PIN, registers once, and never before Meta needs it', async () => {
    const { service, graph, connections } = build({ status: 'PENDING', is_on_biz_app: false });
    const first = await service.connect(owner, { code: 'c', session }) as any;
    expect(first).toMatchObject({ status: 'pending', scenario: 'new_number', next_action: { code: 'register_pin', requires_pin: true } });
    expect(graph.registerPhone).not.toHaveBeenCalled();
    const second = await service.connect(owner, { code: 'c2', session, pin: '123456' }) as any;
    expect(graph.registerPhone).toHaveBeenCalledTimes(1);
    expect(second).toMatchObject({ status: 'connected', scenario: 'new_number', registered: true });
    expect(connections.upsertConnected).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'new', status: 'connected' }));
  });

  it('2. WhatsApp Business app number: Coexistence, no register, no PIN, starts the contact/history sync', async () => {
    const { service, graph, coexistence } = build({ status: 'CONNECTED', is_on_biz_app: true, platform_type: 'CLOUD_API' });
    const result = await service.connect(owner, { code: 'c', session: { ...session, is_on_biz_app: true }, pin: '123456' }) as any;
    expect(result).toMatchObject({ status: 'connected', scenario: 'coexistence', registered: false });
    expect(graph.registerPhone).not.toHaveBeenCalled();
    expect(coexistence.startSync).toHaveBeenCalledWith('new-co', 'conn-1');
  });

  it('2b. Coexistence still waiting for the phone: pending with the confirm-on-phone instruction, no sync yet', async () => {
    const { service, coexistence } = build({ status: 'PENDING', is_on_biz_app: true, platform_type: 'NOT_APPLICABLE' });
    const result = await service.connect(owner, { code: 'c', session }) as any;
    expect(result).toMatchObject({ status: 'pending', scenario: 'coexistence', next_action: { code: 'confirm_on_phone' } });
    expect(coexistence.startSync).not.toHaveBeenCalled();
  });

  it('3. previous client (company deleted, new e-mail): recovered with the Meta authorization, never re-registered', async () => {
    const { service, graph, registry, audit } = build({ status: 'CONNECTED', is_on_biz_app: false }, 'recoverable');
    const result = await service.connect(owner, { code: 'c', session }) as any;
    expect(result).toMatchObject({ status: 'connected', scenario: 'recovery' });
    expect(graph.registerPhone).not.toHaveBeenCalled();
    expect(graph.ensureSubscribed).toHaveBeenCalled();
    expect(registry.claim).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'new-co' }));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'whatsapp.connection.recovered', metadata: expect.objectContaining({ history_transferred: false }) }));
  });

  it('4. customer of another provider (shared account, number already active): connects without migration, PIN or register', async () => {
    const { service, graph } = build({ status: 'CONNECTED', is_on_biz_app: false });
    const result = await service.connect(owner, { code: 'c', session }) as any;
    expect(result).toMatchObject({ status: 'connected', scenario: 'existing_account', registered: false });
    expect(graph.registerPhone).not.toHaveBeenCalled();
    expect(graph.ensureSubscribed).toHaveBeenCalledWith('101', 'tok');
  });

  it('reads Embedded Signup v5 ids (messaging_account_ids) and keeps the old waba_id as a fallback', async () => {
    const v5 = build({ status: 'CONNECTED', is_on_biz_app: false });
    await v5.service.connect(owner, { code: 'c', session: { event: 'FINISH', phone_number_id: '201', messaging_account_ids: ['101'], primary_waac_ids: [] } });
    expect(v5.connections.upsertConnected).toHaveBeenCalledWith(expect.objectContaining({ wabaId: '101', messagingAccountId: '101' }));
    const legacy = build({ status: 'CONNECTED', is_on_biz_app: false });
    await legacy.service.connect(owner, { code: 'c', session: { event: 'FINISH', phone_number_id: '201', waba_id: '101' } });
    expect(legacy.connections.upsertConnected).toHaveBeenCalledWith(expect.objectContaining({ wabaId: '101', messagingAccountId: undefined }));
  });

  it('stores the v5 session ids it was given (business and WAAC) as reported, not verified', async () => {
    const v5 = build({ status: 'CONNECTED', is_on_biz_app: false });
    await v5.service.connect(owner, { code: 'c', session: { event: 'FINISH', phone_number_id: '201', messaging_account_ids: ['101'], business_id: '555', primary_waac_ids: ['777'] } });
    const { metaIds } = v5.connections.upsertConnected.mock.calls[0][0];
    expect(metaIds).toMatchObject({ waba_id: '101', phone_number_id: '201', business_id: '555', waac_ids: ['777'] });
    expect(metaIds.sources).toMatchObject({ waba_id: 'graph_verified', business_id: 'reported_by_embedded_signup', waac_ids: 'reported_by_embedded_signup' });
  });

  it('ignores session ids that do not come from a finished signup and discovers the number from the token', async () => {
    for (const event of [undefined, 'CANCEL', 'ERROR', 'OTHER']) {
      const run = build({ status: 'CONNECTED', is_on_biz_app: false });
      await run.service.connect(owner, { code: 'c', session: { event, phone_number_id: '999', messaging_account_ids: ['888'] } });
      expect(run.connections.upsertConnected).toHaveBeenCalledWith(expect.objectContaining({ phoneNumberId: '201', wabaId: '101' }));
    }
  });

  it('accepts the Coexistence completion event too', async () => {
    const run = build({ status: 'CONNECTED', is_on_biz_app: true, platform_type: 'CLOUD_API' });
    await run.service.connect(owner, { code: 'c', session: { event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', phone_number_id: '201', messaging_account_ids: ['101'] } });
    expect(run.connections.upsertConnected).toHaveBeenCalledWith(expect.objectContaining({ mode: 'coexistence' }));
  });

  it('Graph decides: a session claiming Coexistence for a number Graph reports as a normal cloud number is not treated as Coexistence', async () => {
    const run = build({ status: 'CONNECTED', is_on_biz_app: false });
    await run.service.connect(owner, { code: 'c', session: { ...session, is_on_biz_app: true } });
    expect(run.connections.upsertConnected).toHaveBeenCalledWith(expect.objectContaining({ mode: 'wame' }));
  });

  it('works when the Meta window was closed early (no session): finds the single authorized number from the token', async () => {
    const { service } = build({ status: 'CONNECTED', is_on_biz_app: false });
    await expect(service.connect(owner, { code: 'c' })).resolves.toMatchObject({ status: 'connected' });
  });

  it('asks which number only when several were authorized and Meta did not say', async () => {
    const { service, connections } = build({}, 'free', { phones: [{ id: '201', status: 'CONNECTED' }, { id: '202', status: 'CONNECTED' }] });
    await expect(service.connect(owner, { code: 'c' })).resolves.toMatchObject({ status: 'choose_number', candidates: [{ phone_number_id: '201' }, { phone_number_id: '202' }] });
    expect(connections.upsertConnected).not.toHaveBeenCalled();
  });

  it('refuses a session phone that is not inside the accounts the customer authorized', async () => {
    const { service, connections } = build({ status: 'CONNECTED' }, 'free', { phones: [{ id: '999' }] });
    await expect(service.connect(owner, { code: 'c', session })).rejects.toThrow('no pertenece');
    expect(connections.upsertConnected).not.toHaveBeenCalled();
  });

  it('never takes a number held by another live company', async () => {
    const { service, connections } = build({ status: 'CONNECTED' }, 'conflict');
    await expect(service.connect(owner, { code: 'c', session })).rejects.toBeInstanceOf(ConflictException);
    expect(connections.upsertConnected).not.toHaveBeenCalled();
  });

  it('is idempotent: connecting the same number twice keeps one record per company/number', async () => {
    const { service, connections, registry } = build({ status: 'CONNECTED', is_on_biz_app: false }, 'own');
    await service.connect(owner, { code: 'a', session });
    await service.connect(owner, { code: 'b', session });
    expect(connections.upsertConnected.mock.calls.every(call => call[0].phoneNumberId === '201')).toBe(true);
    expect(registry.claim).toHaveBeenCalledTimes(2); // upsert on conflict (phone_number_id): no duplicate rows
  });

  it('rejects members who are not admins and unauthorized scopes', async () => {
    const { service, graph } = build({});
    await expect(service.connect({ ...owner, role: 'viewer' }, { code: 'c' })).rejects.toBeInstanceOf(UnauthorizedException);
    graph.inspectToken.mockResolvedValue({ scopes: ['whatsapp_business_messaging'], wabaIds: ['101'] });
    await expect(service.connect(owner, { code: 'c', session })).rejects.toThrow('whatsapp_business_management');
  });
});
