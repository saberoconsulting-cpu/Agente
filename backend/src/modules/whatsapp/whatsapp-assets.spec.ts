/// <reference types="jest" />
import { ConfigService } from '@nestjs/config';
import { BadRequestException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { buildMetaIds } from './whatsapp-meta-ids';
import { RecoveryTickets } from './whatsapp-recovery-ticket';
import { WhatsappMigrationService } from './whatsapp-migration.service';
import { WhatsappFeatureFlags } from './whatsapp-feature-flags';
import { PlatformMessageMutations, PostgresMessageMutations } from '../platform/message-mutations';

const owner = { sub: 'u1', company_id: 'a', role: 'owner' } as any;

describe('buildMetaIds', () => {
  it('stores verified ids and labels reported ones, never inventing equivalences', () => {
    const ids = buildMetaIds({ wabaId: '100', phoneNumberId: '200' }, { business_id: '300', messaging_account_ids: ['999'], waac_ids: ['400', 'x'] });
    expect(ids).toMatchObject({ waba_id: '100', phone_number_id: '200', business_id: '300', waac_ids: ['400'] });
    expect(ids.messaging_account_id).toBeUndefined(); // 999 was not named for this account
    expect(ids.sources.business_id).toBe('reported_by_embedded_signup');
    expect(ids.sources.waba_id).toBe('graph_verified');
  });
  it('keeps the messaging account id only when Meta named it for this account', () => {
    expect(buildMetaIds({ wabaId: '100', phoneNumberId: '200' }, { messaging_account_ids: ['100'], waac_ids: [] }).messaging_account_id).toBe('100');
  });
  it('works without any reported ids', () => {
    expect(buildMetaIds({ wabaId: '1', phoneNumberId: '2' })).toEqual({ waba_id: '1', phone_number_id: '2', sources: { waba_id: 'graph_verified', phone_number_id: 'graph_verified' } });
  });
});

describe('RecoveryTickets', () => {
  const crypto = { encryptJson: jest.fn((v: unknown) => JSON.stringify(v)), decryptJson: jest.fn((s: string) => JSON.parse(s)) };
  const tickets = new RecoveryTickets(crypto as any);
  it('round-trips for the same company', () => {
    expect(tickets.read(owner, tickets.issue(owner, { access_token: 't', waba_ids: ['1'], scopes: [] })).waba_ids).toEqual(['1']);
  });
  it('rejects another company, expired and garbage tickets', () => {
    const raw = tickets.issue(owner, { access_token: 't', waba_ids: [], scopes: [] });
    expect(() => tickets.read({ ...owner, company_id: 'b' }, raw)).toThrow(UnauthorizedException);
    expect(() => tickets.read(owner, JSON.stringify({ company_id: 'a', expires_at: 1 }))).toThrow(BadRequestException);
    expect(() => tickets.read(owner, 'garbage')).toThrow(BadRequestException);
    expect(() => tickets.read(owner, undefined)).toThrow(BadRequestException);
  });
});

describe('WhatsappMigrationService', () => {
  function build(flag?: string, phones: any[] = []) {
    const graph = { listPhones: jest.fn().mockResolvedValue(phones), migratePhoneNumber: jest.fn().mockResolvedValue({ id: 'P9' }) };
    const crypto = { encryptJson: (v: unknown) => JSON.stringify(v), decryptJson: (s: string) => JSON.parse(s) };
    const tickets = new RecoveryTickets(crypto as any);
    const audit = { record: jest.fn() };
    const flags = new WhatsappFeatureFlags({ get: (k: string) => (k === 'WHATSAPP_PHONE_MIGRATION_ENABLED' ? flag : undefined) } as unknown as ConfigService);
    const service = new WhatsappMigrationService(graph as any, tickets, flags, audit as any);
    return { service, graph, audit, ticket: tickets.issue(owner, { access_token: 't', waba_ids: ['W1'], scopes: [] }) };
  }
  it('is disabled by default and never calls Meta', async () => {
    const { service, graph, ticket } = build();
    await expect(service.migrate(owner, { ticket, waba_id: 'W1', cc: '51', phone_number: '999000111' })).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(graph.migratePhoneNumber).not.toHaveBeenCalled();
  });
  it('validates account, number format and duplicates before calling Meta', async () => {
    const { service, graph, ticket } = build('true', [{ display_phone_number: '+51 999 000 111' }]);
    await expect(service.migrate(owner, { ticket, waba_id: 'OTHER', cc: '51', phone_number: '999000222' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.migrate(owner, { ticket, waba_id: 'W1', cc: '+51', phone_number: '999000222' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.migrate(owner, { ticket, waba_id: 'W1', cc: '51', phone_number: '999000111' })).rejects.toBeInstanceOf(BadRequestException);
    expect(graph.migratePhoneNumber).not.toHaveBeenCalled();
  });
  it('migrates when enabled and audits it', async () => {
    const { service, graph, audit, ticket } = build('true');
    await expect(service.migrate(owner, { ticket, waba_id: 'W1', cc: '51', phone_number: '999000222' })).resolves.toEqual({ phone_number_id: 'P9', waba_id: 'W1', next: 'claim' });
    expect(graph.migratePhoneNumber).toHaveBeenCalledWith('W1', { cc: '51', phone_number: '999000222' }, 't');
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'whatsapp.number.migration_requested' }));
  });
  it('requires an admin', async () => {
    const { service, ticket } = build('true');
    await expect(service.migrate({ ...owner, role: 'agent' }, { ticket })).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('MessageMutations (PostgreSQL and MongoDB behind one contract)', () => {
  const msg = (id: string) => ({ companyId: 'a', conversationId: 'c', providerMessageId: id, direction: 'outbound', messageType: 'text', textBody: 'x', presentation: { sender: 'human' }, createdAt: '2024-01-01T00:00:00Z' } as any);
  it('Postgres: one multi-row insert per batch, conflict-safe, returns only new ids', async () => {
    const db = { query: jest.fn().mockResolvedValue({ rows: [{ provider_message_id: 'm1' }] }) };
    expect(await new PostgresMessageMutations(db as any).saveMany([msg('m1'), msg('m2'), { ...msg(''), providerMessageId: '' }])).toEqual(['m1']);
    expect(db.query).toHaveBeenCalledTimes(1);
    expect(db.query.mock.calls[0][0]).toMatch(/on conflict\(provider_message_id\) do nothing returning/);
    expect(db.query.mock.calls[0][1]).toHaveLength(20);
  });
  it('Postgres: batches large imports and amends by company + provider id', async () => {
    const db = { query: jest.fn().mockResolvedValue({ rows: [], rowCount: 1 }) };
    const m = new PostgresMessageMutations(db as any);
    await m.saveMany(Array.from({ length: 1200 }, (_, i) => msg('m' + i)));
    expect(db.query).toHaveBeenCalledTimes(3);
    expect(await m.amend('a', 'm1', 'nuevo')).toBe(true);
    expect(db.query.mock.calls[3][1]).toEqual(['a', 'm1', 'nuevo']);
  });
  it('MongoDB (platform): same contract through the platform API', async () => {
    const platform = { request: jest.fn(async (_m: string, path: string) => (path.endsWith('amend') ? { amended: false } : { insertedProviderIds: ['m1'] })) };
    const m = new PlatformMessageMutations(platform as any);
    expect(await m.saveMany([msg('m1')])).toEqual(['m1']);
    expect(await m.amend('a', 'm1', 'x')).toBe(false);
    expect(platform.request).toHaveBeenCalledWith('POST', '/v1/messages/amend', { providerMessageId: 'm1', textBody: 'x' });
  });
});

describe('Meta API versions are configured independently', () => {
  const { graphApiVersion, jsSdkVersion, graphRoot } = require('./meta-api-version');
  const cfg = (env: Record<string, string>) => ({ get: (k: string) => env[k] });
  it('defaults keep today\'s behaviour and the two versions never follow each other', () => {
    expect(graphApiVersion(cfg({}))).toBe('v25.0');
    expect(jsSdkVersion(cfg({ META_GRAPH_API_VERSION: 'v27.0' }))).toBe('v25.0');
    expect(graphApiVersion(cfg({ META_JS_SDK_VERSION: 'v27.0' }))).toBe('v25.0');
  });
  it('raises each one on its own and ignores malformed values', () => {
    expect(graphRoot(cfg({ META_GRAPH_API_VERSION: 'v27.0' }))).toBe('https://graph.facebook.com/v27.0');
    expect(jsSdkVersion(cfg({ META_JS_SDK_VERSION: 'v27.0' }))).toBe('v27.0');
    expect(graphApiVersion(cfg({ META_GRAPH_API_VERSION: 'latest' }))).toBe('v25.0');
  });
});
