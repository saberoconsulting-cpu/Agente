/// <reference types="jest" />
import { TikTokMarketingService } from './tiktok-marketing.service';

describe('TikTokMarketingService', () => {
  const companyId = 'empresa-a';
  function setup(rows: unknown[] = []) {
    const db = { query: jest.fn().mockResolvedValue({ rows, rowCount: rows.length }), tenantLock: jest.fn(async (_companyId: string, _key: string, work: () => Promise<unknown>) => work()) };
    const config = { get: jest.fn((key: string) => ({
      TIKTOK_APP_ID: '7718545075177734151', TIKTOK_APP_SECRET: 'server-only-secret',
      TIKTOK_REDIRECT_URI: 'https://agente.saberoconsulting.com/auth/tiktok/callback',
      TIKTOK_ADVERTISER_AUTH_URL: 'https://business-api.tiktok.com/portal/auth?app_id=7718545075177734151&state=your_custom_params&redirect_uri=https%3A%2F%2Fagente.saberoconsulting.com%2Fauth%2Ftiktok%2Fcallback',
    } as Record<string, string>)[key]) };
    const tenants = { defaultCompanyId: companyId, candidateCompanyIds: jest.fn().mockReturnValue([companyId]), activeCompanyIds: jest.fn().mockResolvedValue([]), ensure: jest.fn() };
    const crypto = { encryptJson: jest.fn(value => `encrypted:${JSON.stringify(value)}`), decryptJson: jest.fn(() => ({ access_token: 'server-token' })) };
    const audit = { record: jest.fn() };
    return { service: new TikTokMarketingService(db as any, config as any, tenants as any, crypto as any, audit as any), db, config, tenants, crypto, audit };
  }

  it('creates a tenant-bound OAuth state without exposing the secret', async () => {
    const { service, db } = setup();
    const result = await service.authUrl({ company_id: companyId, sub: '00000000-0000-4000-8000-000000000001' } as any);
    const url = new URL(result.url);
    expect(url.searchParams.get('state')).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(url.searchParams.get('state')).not.toBe('your_custom_params');
    expect(url.pathname).toBe('/portal/auth');
    expect(url.searchParams.get('redirect_uri')).toBe('https://agente.saberoconsulting.com/auth/tiktok/callback');
    expect(result.url).not.toContain('server-only-secret');
    expect(db.query.mock.calls[0][1][1]).toBe(companyId);
    expect(db.query.mock.calls[0][1][0]).not.toBe(url.searchParams.get('state'));
  });

  it('rejects a mismatched redirect URL before creating a state', async () => {
    const { service, db, config } = setup();
    config.get.mockImplementation((key: string) => key === 'TIKTOK_ADVERTISER_AUTH_URL'
      ? 'https://business-api.tiktok.com/portal/auth?app_id=7718545075177734151&redirect_uri=https%3A%2F%2Fother.example%2Fcallback'
      : ({ TIKTOK_APP_ID: '7718545075177734151', TIKTOK_APP_SECRET: 'secret', TIKTOK_REDIRECT_URI: 'https://agente.saberoconsulting.com/auth/tiktok/callback' } as Record<string,string>)[key]);
    await expect(service.authUrl({ company_id: companyId, sub: 'user' } as any)).rejects.toThrow();
    expect(db.query).not.toHaveBeenCalled();
  });

  it('does not query another company or an unselected advertiser', async () => {
    const { service, db } = setup([{ id: 'connection', encrypted_token: 'encrypted', advertiser_ids: ['123'], selected_advertiser_ids: [] }]);
    await expect(service.campaigns(companyId, '123')).rejects.toThrow();
    expect(db.query.mock.calls[0][1]).toEqual([companyId]);
  });

  it('rejects selecting accounts outside the provider authorization', async () => {
    const { service, db } = setup([{ id: 'connection', advertiser_ids: ['123'], selected_advertiser_ids: [] }]);
    await expect(service.selectAdvertisers(companyId, 'user', ['456'])).rejects.toThrow();
    expect(db.query).toHaveBeenCalledTimes(1);
  });

  it('consumes OAuth state once and stores only an encrypted token', async () => {
    const { service, db, crypto, audit } = setup();
    let consumed = false;
    db.query.mockImplementation(async (sql: string) => {
      if (sql.startsWith('update tiktok_oauth_states')) {
        if (consumed) return { rows: [], rowCount: 0 };
        consumed = true;
        return { rows: [{ company_id: companyId, user_id: '00000000-0000-4000-8000-000000000001' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    });
    const oldFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ code: 0, data: { access_token: 'raw-token', advertiser_ids: ['123'], scope: [1] } }) }) as any;
    try {
      await service.callback('one-time-code', 'a'.repeat(43));
      expect(crypto.encryptJson).toHaveBeenCalledWith({ access_token: 'raw-token' });
      const insert = db.query.mock.calls.find(([sql]) => sql.startsWith('insert into tiktok_marketing_connections'))!;
      expect(insert[1][2]).toContain('encrypted:');
      expect(insert[1][2]).not.toBe('raw-token');
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ companyId, action: 'tiktok.connected' }));
      await expect(service.callback('one-time-code', 'a'.repeat(43))).rejects.toThrow();
      expect(global.fetch).toHaveBeenCalledTimes(1);
    } finally { global.fetch = oldFetch; }
  });

  it('uses only the selected advertiser and a connected WhatsApp number from the same company for CTM', async () => {
    const { service, db } = setup();
    db.query.mockImplementation(async (sql: string) => sql.includes('tiktok_marketing_connections')
      ? { rows: [{ id: 'connection', encrypted_token: 'encrypted', advertiser_ids: ['123'], selected_advertiser_ids: ['123'] }], rowCount: 1 }
      : { rows: [{ phone_number_id: '999', display_phone_number: '+51 900 000 000', verified_name: 'Empresa' }], rowCount: 1 });
    await expect(service.whatsappMessageEventSets(companyId, '456', '999')).rejects.toThrow();
    await expect(service.whatsappMessageEventSets(companyId, '123', '888')).rejects.toThrow();
    const oldFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ code: 0, data: { message_event_set_list: [], matched_event_set: null } }) }) as any;
    try {
      const result = await service.whatsappMessageEventSets(companyId, '123', '999');
      expect(result.messaging_app_account_id).toBe('51900000000');
      const url = new URL((global.fetch as jest.Mock).mock.calls[0][0]);
      expect(url.pathname).toBe('/open_api/v1.3/ctm/message_event_set/get/');
      expect(url.searchParams.get('advertiser_id')).toBe('123');
      expect(url.searchParams.get('messaging_app_account_id')).toBe('51900000000');
      expect(db.query.mock.calls.every(([, params]) => params[0] === companyId)).toBe(true);
    } finally { global.fetch = oldFetch; }
  });

  it('creates a disabled WhatsApp ad and activates it only after explicit confirmation', async () => {
    const { service, db } = setup();
    db.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from tiktok_marketing_connections')) return { rows: [{ id: 'connection', encrypted_token: 'encrypted', advertiser_ids: ['123'], selected_advertiser_ids: ['123'] }], rowCount: 1 };
      if (sql.includes('from whatsapp_connections')) return { rows: [{ phone_number_id: '999', display_phone_number: '+51 900 000 000' }], rowCount: 1 };
      if (sql.startsWith('insert into tiktok_whatsapp_ads')) return { rows: [{ id: '00000000-0000-4000-8000-000000000001' }], rowCount: 1 };
      if (sql.startsWith('select advertiser_id,phone_number_id')) return { rows: [{ advertiser_id: '123', phone_number_id: '999', campaign_id: '11', adgroup_id: '22', ad_id: '33', status: 'draft' }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    });
    const oldFetch = global.fetch;
    global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => ({ code: 0, data: url.includes('campaign/create') ? { campaign_id: '11' } : url.includes('adgroup/create') ? { adgroup_id: '22' } : url.includes('ad/create') ? { ad_ids: ['33'] } : { status: 'ENABLE' } }) })) as any;
    try {
      const draft = await service.createWhatsappAdDraft(companyId, '00000000-0000-4000-8000-000000000002', {
        request_id: '00000000-0000-4000-8000-000000000003', advertiser_id: '123', phone_number_id: '999',
        phone_region_code: 'PE', phone_region_calling_code: '51', campaign_name: 'Prueba', adgroup_name: 'Grupo', ad_name: 'Anuncio',
        budget: 100, location_ids: ['1880251'], schedule_start_time: '2027-01-01 10:00:00', schedule_end_time: '2027-01-02 10:00:00',
        identity_id: 'identity', video_id: '1234', image_id: '5678', ad_text: 'Conversemos',
      });
      expect(draft.status).toBe('draft');
      const posts = (global.fetch as jest.Mock).mock.calls.map(([, options]) => JSON.parse(options.body));
      expect(posts[0].operation_status).toBe('DISABLE');
      expect(posts[1]).toMatchObject({ campaign_ids: ['11'], operation_status: 'DISABLE' });
      expect(posts[2]).toMatchObject({ messaging_app_type: 'WHATSAPP', phone_number: '900000000', operation_status: 'DISABLE' });
      expect(posts[3].creatives[0].call_to_action).toBe('SEND_MESSAGE');
      await expect(service.publishWhatsappAd(companyId, 'user', draft.id, 'wrong')).rejects.toThrow();
      expect(global.fetch).toHaveBeenCalledTimes(4);
      await service.publishWhatsappAd(companyId, 'user', draft.id, 'PUBLICAR Y ACTIVAR GASTO');
      expect((global.fetch as jest.Mock).mock.calls.slice(4).map(([url]) => url)).toEqual([
        'https://business-api.tiktok.com/open_api/v1.3/ad/status/update/',
        'https://business-api.tiktok.com/open_api/v1.3/adgroup/status/update/',
        'https://business-api.tiktok.com/open_api/v1.3/campaign/status/update/',
      ]);
    } finally { global.fetch = oldFetch; }
  });

});
