import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { isTransientMetaError, translateMetaError } from './whatsapp-meta-errors';
import { graphRoot } from './meta-api-version';

export type MetaPhone = {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  status?: string;
  is_on_biz_app?: boolean;
  platform_type?: string;
};

export type MetaTokenInfo = { scopes: string[]; wabaIds: string[]; expiresAt?: number };

const PHONE_FIELDS = 'id,display_phone_number,verified_name,status,is_on_biz_app,platform_type';
const MAX_ATTEMPTS = 3;

/**
 * Only gateway to the Meta Graph API for onboarding and recovery.
 * Reads and idempotent writes are retried a few times on throttling or temporary failures; everything else fails fast.
 */
@Injectable()
export class MetaGraphClient {
  /** Overridable in tests so retries do not wait. */
  sleep: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms));

  constructor(private readonly config: ConfigService) {}

  get appId() {
    return this.config.get<string>('META_APP_ID') || this.config.get<string>('FACEBOOK_APP_ID') || '1086951707051587';
  }

  private get root() {
    return graphRoot(this.config);
  }

  private async attempt<T>(work: () => Promise<T>, fallback: string, attempts = MAX_ATTEMPTS): Promise<T> {
    let last: unknown;
    for (let n = 1; n <= attempts; n++) {
      try {
        return await work();
      } catch (error) {
        last = error;
        if (n === attempts || !isTransientMetaError(error)) break;
        await this.sleep(300 * 2 ** (n - 1));
      }
    }
    throw translateMetaError(last, fallback);
  }

  private headers(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  exchangeCode(code: string) {
    return this.attempt(async () => (await axios.get<{ access_token?: string; expires_in?: number; token_type?: string }>(
      `${this.root}/oauth/access_token`,
      { params: { client_id: this.appId, client_secret: this.config.get<string>('META_APP_SECRET'), code }, timeout: 15000 },
    )).data, 'Meta no aceptó el código de autorización. Inicia de nuevo la conexión.');
  }

  /** Validates a token belongs to this app and returns the scopes and the WABAs the customer explicitly authorized. */
  async inspectToken(token: string): Promise<MetaTokenInfo> {
    const data = await this.attempt(async () => (await axios.get<{ data?: {
      is_valid?: boolean; app_id?: string; scopes?: string[]; expires_at?: number; data_access_expires_at?: number;
      granular_scopes?: { scope: string; target_ids?: string[] }[];
    } }>(`${this.root}/debug_token`, {
      params: { input_token: token, access_token: `${this.appId}|${this.config.get<string>('META_APP_SECRET') || ''}` },
      timeout: 15000,
    })).data.data, 'No se pudo validar la autorización de Meta.');
    const expired = [data?.expires_at, data?.data_access_expires_at].some(at => at && at * 1000 <= Date.now());
    if (!data?.is_valid || expired || data.app_id !== this.appId) {
      throw translateMetaError(undefined, 'La autorización de Meta venció o no corresponde a Sabero. Vuelve a autorizar la conexión.');
    }
    const wabaIds = (data.granular_scopes || [])
      .filter(item => item.scope === 'whatsapp_business_management')
      .flatMap(item => item.target_ids || []);
    return { scopes: data.scopes || [], wabaIds: [...new Set(wabaIds)], expiresAt: data.expires_at };
  }

  getPhone(phoneNumberId: string, token: string) {
    return this.attempt(async () => (await axios.get<MetaPhone>(`${this.root}/${phoneNumberId}`, {
      headers: this.headers(token), params: { fields: PHONE_FIELDS }, timeout: 15000,
    })).data, 'Meta no permitió comprobar el número. Confirma que lo compartiste con Sabero.');
  }

  /** All phone numbers of a WABA (follows pagination). */
  async listPhones(wabaId: string, token: string): Promise<MetaPhone[]> {
    const phones: MetaPhone[] = [];
    let after: string | undefined;
    for (let page = 0; page < 20; page++) {
      const body = await this.attempt(async () => (await axios.get<{ data?: MetaPhone[]; paging?: { cursors?: { after?: string }; next?: string } }>(
        `${this.root}/${wabaId}/phone_numbers`,
        { headers: this.headers(token), params: { fields: PHONE_FIELDS, limit: 100, ...(after ? { after } : {}) }, timeout: 15000 },
      )).data, 'Meta no permitió consultar los números de la cuenta. Vuelve a autorizarla.');
      phones.push(...(body.data || []));
      const next = body.paging?.next ? body.paging.cursors?.after : undefined;
      if (!next || next === after) break;
      after = next;
    }
    return phones;
  }

  /** Ids of the apps subscribed to the WABA's webhooks. */
  async listSubscribedAppIds(wabaId: string, token: string): Promise<string[]> {
    const body = await this.attempt(async () => (await axios.get<{ data?: { whatsapp_business_api_data?: { id?: string }; id?: string }[] }>(
      `${this.root}/${wabaId}/subscribed_apps`, { headers: this.headers(token), timeout: 15000 },
    )).data, 'Meta no permitió consultar las aplicaciones suscritas de la cuenta.');
    return (body.data || []).map(app => app.whatsapp_business_api_data?.id || app.id).filter((id): id is string => Boolean(id));
  }

  subscribeApp(wabaId: string, token: string) {
    return this.attempt(async () => {
      const response = await axios.post<{ success?: boolean }>(`${this.root}/${wabaId}/subscribed_apps`, null, {
        params: { access_token: token }, timeout: 15000,
      });
      if (response.data.success !== true) throw new Error('subscription not confirmed');
    }, 'Meta no pudo suscribir el webhook de esta cuenta. Revisa los permisos de la aplicación y vuelve a conectar.');
  }

  /** Subscribes Sabero only when it is missing, then confirms. Returns whether a subscription was created. */
  async ensureSubscribed(wabaId: string, token: string) {
    if ((await this.listSubscribedAppIds(wabaId, token)).includes(this.appId)) return false;
    await this.subscribeApp(wabaId, token);
    if (!(await this.listSubscribedAppIds(wabaId, token)).includes(this.appId)) {
      throw translateMetaError(undefined, 'Meta aceptó la suscripción pero todavía no aparece. Vuelve a comprobar en unos instantes.');
    }
    return true;
  }

  /**
   * POST /{WABA_ID}/phone_numbers?cc&phone_number&migrate_phone_number=true (Graph API reference, v27.0).
   * Only called behind the PHONE_MIGRATION feature flag; never retried, because it changes the number's account.
   */
  async migratePhoneNumber(wabaId: string, input: { cc: string; phone_number: string; verified_name?: string }, token: string) {
    return this.attempt(async () => {
      const response = await axios.post<{ id?: string }>(`${this.root}/${wabaId}/phone_numbers`, null, {
        headers: this.headers(token), params: { ...input, migrate_phone_number: true }, timeout: 30000 });
      if (!response.data.id) throw new Error('migration not confirmed');
      return { id: response.data.id };
    }, 'Meta no permitió mover este número. Comprueba que tu cuenta de WhatsApp es la titular del número y que tu proveedor actual lo liberó.', 1);
  }

  /**
   * Coexistence: asks Meta to send the WhatsApp Business app's contacts or chat history to our webhooks.
   * Meta allows each sync once per onboarding, so this is never retried automatically.
   */
  async requestAppDataSync(phoneNumberId: string, syncType: 'smb_app_state_sync' | 'history', token: string) {
    return this.attempt(async () => (await axios.post<{ request_id?: string }>(`${this.root}/${phoneNumberId}/smb_app_data`,
      { messaging_product: 'whatsapp', sync_type: syncType }, { headers: this.headers(token), timeout: 20000 })).data.request_id ?? null,
    'Meta no pudo iniciar la sincronización de datos de la app WhatsApp Business.', 1);
  }

  /** Registering with the same PIN is idempotent on Meta's side, so it is safe to retry. */
  registerPhone(phoneNumberId: string, pin: string, token: string) {
    return this.attempt(async () => {
      const response = await axios.post<{ success?: boolean }>(`${this.root}/${phoneNumberId}/register`,
        { messaging_product: 'whatsapp', pin }, { headers: this.headers(token), timeout: 30000 });
      if (response.data.success !== true) throw new Error('registration not confirmed');
    }, 'Meta no pudo registrar el número. Comprueba el PIN, la verificación del teléfono y los permisos.');
  }
}
