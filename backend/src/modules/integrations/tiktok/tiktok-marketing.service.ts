import { BadRequestException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import { DatabaseService } from '../../database/database.service';
import { TenantService } from '../../tenancy/tenant.service';
import { tenantContext } from '../../tenancy/tenant-context';
import { OAuthTokenCryptoService } from '../../security/oauth-token-crypto.service';
import { AuditService } from '../../audit/audit.service';
import { AuthTokenPayload } from '../../auth/token';

type TokenReply = { access_token: string; advertiser_ids: string[]; scope?: number[] };
type Connection = { id: string; encrypted_token: string; advertiser_ids: string[]; selected_advertiser_ids: string[]; scopes: number[]; connected_at: Date };
type WhatsappAdDraft = { request_id: string; advertiser_id: string; phone_number_id: string;
  phone_region_code: string; phone_region_calling_code: string; campaign_name: string; adgroup_name: string;
  ad_name: string; budget: number; location_ids: string[]; schedule_start_time: string; schedule_end_time: string;
  identity_id: string; video_id: string; image_id: string; ad_text: string };

@Injectable()
export class TikTokMarketingService {
  constructor(private readonly db: DatabaseService, private readonly config: ConfigService,
    private readonly tenants: TenantService, private readonly crypto: OAuthTokenCryptoService,
    private readonly audit: AuditService) {}

  private settings() {
    const appId = this.config.get<string>('TIKTOK_APP_ID')?.trim();
    const secret = this.config.get<string>('TIKTOK_APP_SECRET')?.trim();
    const redirect = this.config.get<string>('TIKTOK_REDIRECT_URI')?.trim();
    const base = this.config.get<string>('TIKTOK_API_BASE_URL')?.trim() || 'https://business-api.tiktok.com/open_api/v1.3';
    if (!appId || !secret || !redirect) throw new ServiceUnavailableException('TikTok no está configurado.');
    if (base !== 'https://business-api.tiktok.com/open_api/v1.3' || !redirect.startsWith('https://')) throw new ServiceUnavailableException('Configuración de TikTok inválida.');
    return { appId, secret, redirect, base };
  }

  async authUrl(user: AuthTokenPayload) {
    const { redirect, appId } = this.settings();
    const configured = this.config.get<string>('TIKTOK_ADVERTISER_AUTH_URL')?.trim();
    if (!configured) throw new ServiceUnavailableException('Falta la URL de autorización de TikTok.');
    let url: URL;
    try { url = new URL(configured); } catch { throw new ServiceUnavailableException('URL de autorización de TikTok inválida.'); }
    if (url.protocol !== 'https:' || url.hostname !== 'business-api.tiktok.com' || url.pathname !== '/portal/auth' ||
      url.username || url.password || url.hash || url.searchParams.get('redirect_uri') !== redirect ||
      url.searchParams.get('app_id') !== appId)
      throw new ServiceUnavailableException('La URL de TikTok no coincide con la aplicación configurada.');
    const state = randomBytes(32).toString('base64url');
    await this.db.query(`insert into tiktok_oauth_states(state_hash,company_id,user_id,expires_at)
      values($1,$2,$3,now()+interval '10 minutes')`, [this.hash(state), user.company_id, user.sub]);
    url.searchParams.set('state', state);
    return { url: url.toString() };
  }

  async callback(authCode: string, state: string) {
    if (!/^[A-Za-z0-9_-]{20,256}$/.test(state) || !authCode || authCode.length > 1024) throw new BadRequestException('Autorización de TikTok inválida.');
    const companyIds = [...new Set([this.tenants.defaultCompanyId, ...this.tenants.candidateCompanyIds(), ...await this.tenants.activeCompanyIds()])];
    for (const companyId of companyIds) {
      await this.tenants.ensure(companyId, true);
      const found = await tenantContext.run({ companyId }, () => this.db.query<{ company_id: string; user_id: string }>(
        `update tiktok_oauth_states set used_at=now() where state_hash=$1 and used_at is null and expires_at>now()
         returning company_id,user_id`, [this.hash(state)]));
      if (!found.rowCount) continue;
      const owner = found.rows[0];
      return tenantContext.run({ companyId }, async () => {
        const tokens = await this.exchange(authCode);
        const advertisers = [...new Set(tokens.advertiser_ids.filter(id => /^\d{1,30}$/.test(id)))];
        if (!advertisers.length) throw new ForbiddenException('TikTok no autorizó cuentas publicitarias.');
        await this.db.query(`insert into tiktok_marketing_connections(company_id,connected_by,encrypted_token,advertiser_ids,selected_advertiser_ids,scopes)
          values($1,$2,$3,$4::jsonb,'[]'::jsonb,$5::jsonb) on conflict(company_id) where revoked_at is null
          do update set connected_by=excluded.connected_by,encrypted_token=excluded.encrypted_token,
            advertiser_ids=excluded.advertiser_ids,selected_advertiser_ids='[]'::jsonb,scopes=excluded.scopes,connected_at=now(),updated_at=now()`,
          [companyId, owner.user_id, this.crypto.encryptJson({ access_token: tokens.access_token }), JSON.stringify(advertisers), JSON.stringify(tokens.scope || [])]);
        await this.audit.record({ companyId, actorType: 'user', actorId: owner.user_id, action: 'tiktok.connected', resourceType: 'integration', metadata: { advertiser_count: advertisers.length } });
        return { companyId };
      });
    }
    throw new BadRequestException('La autorización de TikTok venció o ya fue utilizada.');
  }

  private async exchange(authCode: string): Promise<TokenReply> {
    const { appId, secret, base } = this.settings();
    const response = await fetch(`${base}/oauth2/access_token/`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ app_id: appId, secret, auth_code: authCode }),
    });
    const body = await response.json() as { code?: number; data?: Partial<TokenReply> };
    if (!response.ok || body.code !== 0 || !body.data?.access_token || !Array.isArray(body.data.advertiser_ids))
      throw new ServiceUnavailableException('TikTok rechazó la autorización. Intenta conectar de nuevo.');
    return body.data as TokenReply;
  }

  async status(companyId: string) {
    const row = await this.connection(companyId);
    return { connected: Boolean(row), advertiser_ids: row?.advertiser_ids || [], selected_advertiser_ids: row?.selected_advertiser_ids || [], scopes: row?.scopes || [], connected_at: row?.connected_at || null,
      accounts_api: 'pending_approval', business_messaging: 'pending_approval' };
  }

  private async connection(companyId: string) {
    const result = await this.db.query<Connection>(`select id,encrypted_token,advertiser_ids,selected_advertiser_ids,scopes,connected_at
      from tiktok_marketing_connections where company_id=$1 and revoked_at is null limit 1`, [companyId]);
    return result.rows[0] || null;
  }

  async selectAdvertisers(companyId: string, userId: string, ids: unknown) {
    if (!Array.isArray(ids) || ids.length > 100 || ids.some(id => typeof id !== 'string' || !/^\d{1,30}$/.test(id)))
      throw new BadRequestException('Selecciona cuentas publicitarias válidas.');
    const row = await this.connection(companyId);
    if (!row) throw new ForbiddenException('Conecta TikTok primero.');
    const selected = [...new Set(ids as string[])];
    if (selected.some(id => !row.advertiser_ids.includes(id))) throw new ForbiddenException('Cuenta no autorizada para esta empresa.');
    await this.db.query('update tiktok_marketing_connections set selected_advertiser_ids=$3::jsonb,updated_at=now() where id=$1 and company_id=$2 and revoked_at is null',
      [row.id, companyId, JSON.stringify(selected)]);
    await this.audit.record({ companyId, actorType: 'user', actorId: userId, action: 'tiktok.accounts.selected', resourceType: 'integration', metadata: { count: selected.length } });
    return { selected_advertiser_ids: selected };
  }

  async campaigns(companyId: string, advertiserId: string, page = 1) {
    if (!/^\d{1,30}$/.test(advertiserId) || !Number.isInteger(page) || page < 1 || page > 10000) throw new BadRequestException('Cuenta o página inválida.');
    const row = await this.connection(companyId);
    if (!row || !row.selected_advertiser_ids.includes(advertiserId)) throw new ForbiddenException('Selecciona esta cuenta en tu conexión TikTok.');
    const { access_token } = this.crypto.decryptJson<{ access_token: string }>(row.encrypted_token);
    const url = new URL(`${this.settings().base}/campaign/get/`);
    url.searchParams.set('advertiser_id', advertiserId);
    url.searchParams.set('page', String(page));
    url.searchParams.set('page_size', '20');
    const response = await fetch(url, { headers: { 'Access-Token': access_token }, signal: AbortSignal.timeout(10000) });
    const body = await response.json() as { code?: number; data?: { list?: unknown[]; page_info?: unknown } };
    if (response.status === 401 || response.status === 403) throw new ForbiddenException('TikTok rechazó la autorización. Vuelve a conectar la cuenta.');
    if (!response.ok || body.code !== 0 || !Array.isArray(body.data?.list)) throw new ServiceUnavailableException('No se pudieron consultar las campañas de TikTok.');
    return { items: body.data.list, page_info: body.data.page_info || null };
  }

  /** Only numbers already routed to this tenant's WhatsApp agent can be advertised. */
  async whatsappDestinations(companyId: string) {
    const result = await this.db.query<{ phone_number_id: string; display_phone_number: string | null; verified_name: string | null }>(
      `select phone_number_id,display_phone_number,verified_name from whatsapp_connections
       where company_id=$1 and status='connected' and revoked_at is null
         and display_phone_number is not null order by connected_at desc`, [companyId]);
    return { items: result.rows.map(row => ({
      phone_number_id: row.phone_number_id,
      display_phone_number: row.display_phone_number,
      verified_name: row.verified_name,
      messaging_app_account_id: row.display_phone_number!.replace(/\D/g, ''),
    })).filter(row => /^\d{8,15}$/.test(row.messaging_app_account_id)) };
  }

  async whatsappMessageEventSets(companyId: string, advertiserId: string, phoneNumberId: string) {
    if (!/^\d{1,30}$/.test(advertiserId) || !/^\d{1,30}$/.test(phoneNumberId))
      throw new BadRequestException('Cuenta o número de WhatsApp inválido.');
    const row = await this.connection(companyId);
    if (!row || !row.selected_advertiser_ids.includes(advertiserId))
      throw new ForbiddenException('Selecciona esta cuenta en tu conexión TikTok.');
    const phones = await this.whatsappDestinations(companyId);
    const phone = phones.items.find(item => item.phone_number_id === phoneNumberId);
    if (!phone) throw new ForbiddenException('Este número de WhatsApp no está conectado a tu empresa.');
    const { access_token } = this.crypto.decryptJson<{ access_token: string }>(row.encrypted_token);
    const url = new URL(`${this.settings().base}/ctm/message_event_set/get/`);
    url.searchParams.set('advertiser_id', advertiserId);
    url.searchParams.set('messaging_app_type', 'WHATSAPP');
    url.searchParams.set('messaging_app_account_id', phone.messaging_app_account_id);
    const response = await fetch(url, { headers: { 'Access-Token': access_token }, signal: AbortSignal.timeout(10000) });
    const body = await response.json() as { code?: number; data?: { message_event_set_list?: unknown[]; matched_event_set?: unknown } };
    if (response.status === 401 || response.status === 403) throw new ForbiddenException('TikTok rechazó la autorización. Vuelve a conectar la cuenta.');
    if (!response.ok || body.code !== 0)
      throw new ServiceUnavailableException('TikTok no permitió consultar eventos CTM. Revisa el permiso CTM Event Management de la aplicación.');
    return { phone_number_id: phoneNumberId, messaging_app_account_id: phone.messaging_app_account_id,
      items: body.data?.message_event_set_list || [], matched_event_set: body.data?.matched_event_set || null };
  }

  private async tiktokPost(path: string, token: string, payload: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(`${this.settings().base}${path}`, { method: 'POST',
      headers: { 'Access-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(15000) });
    const body = await response.json() as { code?: number; message?: string; data?: Record<string, unknown> };
    if (response.status === 401 || response.status === 403) throw new ForbiddenException('TikTok rechazó la autorización. Vuelve a conectar la cuenta.');
    if (!response.ok || body.code !== 0 || !body.data)
      throw new ServiceUnavailableException(`TikTok rechazó ${path}: ${String(body.message || 'verifica acceso y configuración').slice(0, 160)}`);
    return body.data;
  }

  private validateWhatsappAd(input: WhatsappAdDraft, phone: { messaging_app_account_id: string }) {
    const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.request_id) ||
      !/^\d{1,30}$/.test(input.advertiser_id) || !/^\d{1,30}$/.test(input.phone_number_id) ||
      !/^[A-Z]{2}$/.test(input.phone_region_code) || !/^\d{1,4}$/.test(input.phone_region_calling_code) ||
      !text(input.campaign_name, 100) || !text(input.adgroup_name, 100) || !text(input.ad_name, 100) ||
      !text(input.ad_text, 100) || !text(input.identity_id, 100) || !/^\d{1,30}$/.test(input.video_id) ||
      !/^\d{1,30}$/.test(input.image_id) || !Number.isFinite(input.budget) || input.budget <= 0 ||
      !Array.isArray(input.location_ids) || input.location_ids.length < 1 || input.location_ids.length > 20 ||
      input.location_ids.some(id => typeof id !== 'string' || !/^\d{1,30}$/.test(id)) ||
      !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(input.schedule_start_time) ||
      !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(input.schedule_end_time) ||
      input.schedule_end_time <= input.schedule_start_time ||
      !phone.messaging_app_account_id.startsWith(input.phone_region_calling_code))
      throw new BadRequestException('Configuración de campaña inválida. Revisa número, presupuesto, ubicación, video y horarios.');
    return phone.messaging_app_account_id.slice(input.phone_region_calling_code.length);
  }

  /** Creates a disabled campaign first. An explicit second action is required to activate delivery. */
  async createWhatsappAdDraft(companyId: string, userId: string, input: WhatsappAdDraft) {
    if (!input || typeof input !== 'object') throw new BadRequestException('Configuración de campaña inválida.');
    const connection = await this.connection(companyId);
    if (!connection || !connection.selected_advertiser_ids.includes(input?.advertiser_id))
      throw new ForbiddenException('Cuenta TikTok no seleccionada para esta empresa.');
    const phone = (await this.whatsappDestinations(companyId)).items.find(item => item.phone_number_id === input.phone_number_id);
    if (!phone) throw new ForbiddenException('Número WhatsApp no conectado a esta empresa.');
    const localNumber = this.validateWhatsappAd(input, phone);
    const payloadHash = this.hash(JSON.stringify(input));
    return this.db.tenantLock(companyId, `tiktok-whatsapp-ad:${input.request_id}`, async () => {
      const inserted = await this.db.query<{ id: string }>(`insert into tiktok_whatsapp_ads
        (company_id,request_id,payload_hash,advertiser_id,phone_number_id,created_by)
        values($1,$2,$3,$4,$5,$6) on conflict(company_id,request_id) do nothing returning id`,
        [companyId, input.request_id, payloadHash, input.advertiser_id, input.phone_number_id, userId]);
      if (!inserted.rowCount) {
        const existing = await this.db.query(`select id,advertiser_id,phone_number_id,campaign_id,adgroup_id,ad_id,status
          ,payload_hash from tiktok_whatsapp_ads where company_id=$1 and request_id=$2`, [companyId, input.request_id]);
        if (existing.rows[0]?.payload_hash !== payloadHash) throw new BadRequestException('La solicitud ya se usó con otra configuración.');
        return existing.rows[0];
      }
      const recordId = inserted.rows[0].id;
      const { access_token } = this.crypto.decryptJson<{ access_token: string }>(connection.encrypted_token);
      try {
        const campaign = await this.tiktokPost('/campaign/create/', access_token, {
          advertiser_id: input.advertiser_id, objective_type: 'LEAD_GENERATION',
          campaign_name: input.campaign_name.trim(), budget_mode: 'BUDGET_MODE_TOTAL', budget: input.budget,
          operation_status: 'DISABLE',
        });
        if (typeof campaign.campaign_id !== 'string' && typeof campaign.campaign_id !== 'number') throw new Error('TikTok no devolvió campaign_id');
        const campaignId = String(campaign.campaign_id);
        await this.db.query('update tiktok_whatsapp_ads set campaign_id=$3,updated_at=now() where id=$1 and company_id=$2', [recordId, companyId, campaignId]);
        // A disabled parent is the spending barrier even if a child create endpoint defaults to ENABLE.
        await this.tiktokPost('/campaign/status/update/', access_token, {
          advertiser_id: input.advertiser_id, campaign_ids: [campaignId], operation_status: 'DISABLE',
        });
        const adgroup = await this.tiktokPost('/adgroup/create/', access_token, {
          advertiser_id: input.advertiser_id, campaign_id: campaignId, adgroup_name: input.adgroup_name.trim(),
          promotion_type: 'LEAD_GEN_CLICK_TO_SOCIAL_MEDIA_APP_MESSAGE', messaging_app_type: 'WHATSAPP',
          phone_region_code: input.phone_region_code, phone_region_calling_code: input.phone_region_calling_code,
          phone_number: localNumber, placement_type: 'PLACEMENT_TYPE_NORMAL', placements: ['PLACEMENT_TIKTOK'],
          location_ids: input.location_ids, budget_mode: 'BUDGET_MODE_TOTAL', budget: input.budget,
          schedule_type: 'SCHEDULE_START_END', schedule_start_time: input.schedule_start_time,
          schedule_end_time: input.schedule_end_time, optimization_goal: 'CLICK', bid_type: 'BID_TYPE_NO_BID',
          billing_event: 'CPC', pacing: 'PACING_MODE_SMOOTH', operation_status: 'DISABLE',
        });
        if (typeof adgroup.adgroup_id !== 'string' && typeof adgroup.adgroup_id !== 'number') throw new Error('TikTok no devolvió adgroup_id');
        const adgroupId = String(adgroup.adgroup_id);
        await this.db.query('update tiktok_whatsapp_ads set adgroup_id=$3,updated_at=now() where id=$1 and company_id=$2', [recordId, companyId, adgroupId]);
        const ad = await this.tiktokPost('/ad/create/', access_token, { advertiser_id: input.advertiser_id,
          adgroup_id: adgroupId, creatives: [{ ad_name: input.ad_name.trim(), identity_type: 'CUSTOMIZED_USER',
            identity_id: input.identity_id.trim(), ad_format: 'SINGLE_VIDEO', video_id: input.video_id,
            image_ids: [input.image_id], ad_text: input.ad_text.trim(), call_to_action: 'SEND_MESSAGE' }] });
        const adIds = ad.ad_ids;
        if (!Array.isArray(adIds) || !adIds.length || !/^\d{1,30}$/.test(String(adIds[0]))) throw new Error('TikTok no devolvió ad_id');
        await this.db.query("update tiktok_whatsapp_ads set ad_id=$3,status='draft',updated_at=now() where id=$1 and company_id=$2", [recordId, companyId, String(adIds[0])]);
        await this.audit.record({ companyId, actorType: 'user', actorId: userId, action: 'tiktok.whatsapp_ad.draft_created', resourceType: 'integration', metadata: { campaign_id: campaignId, adgroup_id: adgroupId, ad_id: String(adIds[0]) } });
        return { id: recordId, campaign_id: campaignId, adgroup_id: adgroupId, ad_id: String(adIds[0]), status: 'draft' };
      } catch (error) {
        await this.db.query("update tiktok_whatsapp_ads set status='uncertain',updated_at=now() where id=$1 and company_id=$2", [recordId, companyId]);
        throw error;
      }
    });
  }

  async whatsappAdDrafts(companyId: string) {
    const result = await this.db.query(`select id,advertiser_id,phone_number_id,campaign_id,adgroup_id,ad_id,status,created_at
      from tiktok_whatsapp_ads where company_id=$1 order by created_at desc limit 30`, [companyId]);
    return { items: result.rows };
  }

  async publishWhatsappAd(companyId: string, userId: string, id: string, confirmation: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id) || confirmation !== 'PUBLICAR Y ACTIVAR GASTO')
      throw new BadRequestException('Confirma explícitamente la publicación y el gasto.');
    return this.db.tenantLock(companyId, `tiktok-whatsapp-publish:${id}`, async () => {
      const result = await this.db.query<{ advertiser_id: string; phone_number_id: string; campaign_id: string; adgroup_id: string; ad_id: string; status: string }>(
        'select advertiser_id,phone_number_id,campaign_id,adgroup_id,ad_id,status from tiktok_whatsapp_ads where id=$1 and company_id=$2', [id, companyId]);
      const draft = result.rows[0];
      if (!draft || draft.status !== 'draft' || !draft.campaign_id || !draft.adgroup_id || !draft.ad_id)
        throw new BadRequestException('El anuncio no es un borrador completo.');
      const connection = await this.connection(companyId);
      if (!connection?.selected_advertiser_ids.includes(draft.advertiser_id))
        throw new ForbiddenException('La cuenta TikTok ya no está autorizada para esta empresa.');
      if (!(await this.whatsappDestinations(companyId)).items.some(item => item.phone_number_id === draft.phone_number_id))
        throw new ForbiddenException('El número de WhatsApp ya no está conectado a esta empresa.');
      const { access_token } = this.crypto.decryptJson<{ access_token: string }>(connection.encrypted_token);
      // The campaign remains disabled until the ad and ad group have been enabled successfully.
      await this.tiktokPost('/ad/status/update/', access_token, { advertiser_id: draft.advertiser_id, ad_ids: [draft.ad_id], operation_status: 'ENABLE' });
      await this.tiktokPost('/adgroup/status/update/', access_token, { advertiser_id: draft.advertiser_id, adgroup_ids: [draft.adgroup_id], operation_status: 'ENABLE' });
      await this.tiktokPost('/campaign/status/update/', access_token, { advertiser_id: draft.advertiser_id, campaign_ids: [draft.campaign_id], operation_status: 'ENABLE' });
      await this.db.query("update tiktok_whatsapp_ads set status='active',updated_at=now() where id=$1 and company_id=$2 and status='draft'", [id, companyId]);
      await this.audit.record({ companyId, actorType: 'user', actorId: userId, action: 'tiktok.whatsapp_ad.published', resourceType: 'integration', metadata: { campaign_id: draft.campaign_id, ad_id: draft.ad_id } });
      return { id, status: 'active', campaign_id: draft.campaign_id, ad_id: draft.ad_id };
    });
  }

  async comments(companyId: string, advertiserId: string, adgroupId: string, start: string, end: string, page = 1) {
    if (!/^\d{1,30}$/.test(advertiserId) || !/^\d{1,30}$/.test(adgroupId) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end ||
      !Number.isInteger(page) || page < 1 || page > 10000) throw new BadRequestException('Filtros de comentarios inválidos.');
    const row = await this.connection(companyId);
    if (!row || !row.selected_advertiser_ids.includes(advertiserId)) throw new ForbiddenException('Selecciona esta cuenta en tu conexión TikTok.');
    const { access_token } = this.crypto.decryptJson<{ access_token: string }>(row.encrypted_token);
    const url = new URL(`${this.settings().base}/comment/list/`);
    for (const [key, value] of Object.entries({ advertiser_id: advertiserId, search_field: 'ADGROUP_ID', search_value: adgroupId,
      start_time: start, end_time: end, page: String(page), page_size: '20' })) url.searchParams.set(key, value);
    const response = await fetch(url, { headers: { 'Access-Token': access_token }, signal: AbortSignal.timeout(10000) });
    const body = await response.json() as { code?: number; data?: { comments?: unknown[]; page_info?: unknown } };
    if (response.status === 401 || response.status === 403) throw new ForbiddenException('TikTok rechazó la autorización. Vuelve a conectar la cuenta.');
    if (!response.ok || body.code !== 0 || !Array.isArray(body.data?.comments)) throw new ServiceUnavailableException('No se pudieron consultar los comentarios de TikTok.');
    return { items: body.data.comments, page_info: body.data.page_info || null };
  }

  async disconnect(companyId: string, userId: string) {
    const row = await this.connection(companyId);
    if (!row) return { disconnected: true };
    const { appId, secret, base } = this.settings();
    const { access_token } = this.crypto.decryptJson<{ access_token: string }>(row.encrypted_token);
    const response = await fetch(`${base}/oauth2/revoke_token/`, { method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { 'Access-Token': access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id: appId, secret, access_token }),
    });
    const body = await response.json() as { code?: number };
    if (!response.ok || body.code !== 0) throw new ServiceUnavailableException('TikTok no confirmó la revocación. La conexión sigue activa.');
    await this.db.query('update tiktok_marketing_connections set revoked_at=now(),updated_at=now() where id=$1 and company_id=$2 and revoked_at is null', [row.id, companyId]);
    await this.audit.record({ companyId, actorType: 'user', actorId: userId, action: 'tiktok.disconnected', resourceType: 'integration' });
    return { disconnected: true };
  }

  private hash(value: string) { return createHash('sha256').update(value).digest('hex'); }
}
