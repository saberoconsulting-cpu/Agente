import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { AuthService } from '../auth/auth.service';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../database/database.service';
import { OAuthTokenCryptoService } from '../security/oauth-token-crypto.service';
import { AuthTokenPayload } from '../auth/token';
import { TenantService } from '../tenancy/tenant.service';
import { tenantContext } from '../tenancy/tenant-context';
import { WhatsappAssetRegistry } from './whatsapp-asset-registry.service';
import { StoredMetaIds } from './whatsapp-meta-ids';
import { translateMetaError } from './whatsapp-meta-errors';
import { graphApiVersion, jsSdkVersion } from './meta-api-version';

export type WhatsappSignupMode = 'new' | 'coexistence' | 'wame' | 'legacy_migration' | 'reconnect';

export type WhatsappConnection = {
  signup_mode?: WhatsappSignupMode | null;
  messaging_account_id?: string | null;
  /** Limits, restrictions and payment state Meta reported (see WhatsappAccountStateRepository). */
  account_state?: Record<string, unknown> | null;
  id: string;
  company_id: string;
  meta_app_id: string | null;
  waba_id: string;
  phone_number_id: string;
  display_phone_number: string | null;
  verified_name: string | null;
  status: string;
  scopes: string[];
  token_type: string | null;
  token_expires_at: string | null;
  connected_at: string | null;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
};

const signupColumns = "metadata->>'signup_mode' as signup_mode, metadata->>'messaging_account_id' as messaging_account_id, metadata->'account_state' as account_state";

type StoredWhatsappConnection = WhatsappConnection & {
  metadata?: { signup_mode?: WhatsappSignupMode; messaging_account_id?: string; coexistence_sync?: Record<string, unknown> };
  encrypted_access_token: string;
};

@Injectable()
export class WhatsappConnectionsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: ConfigService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly crypto: OAuthTokenCryptoService,
    @Optional() private readonly tenants?: TenantService,
    @Optional() private readonly registry?: WhatsappAssetRegistry,
  ) {}

  getEmbeddedSignupConfig(authorization: string | AuthTokenPayload | undefined) {
    const requester = this.requester(authorization);
    const appId = this.metaAppId();
    const configId = this.config.get<string>('WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID')
      || this.config.get<string>('META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID');
    const secret = this.config.get<string>('META_APP_SECRET');

    return {
      app_id: appId,
      config_id: configId || null,
      // Version of the browser SDK only; server-side Graph calls use META_GRAPH_API_VERSION.
      sdk_version: jsSdkVersion(this.config),
      enabled: Boolean(appId && configId && secret),
      // Number configured on the server (env) instead of Embedded Signup: it already sends and receives.
      server_configured: this.serverNumberAllowed(requester.company_id) && Boolean(
        (this.config.get<string>('META_ACCESS_TOKEN') || this.config.get<string>('WHATSAPP_ACCESS_TOKEN') || this.config.get<string>('WHATSAPP_TOKEN'))
        && (this.config.get<string>('META_PHONE_NUMBER_ID') || this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID')),
      ),
      missing: [
        appId ? null : 'META_APP_ID',
        configId ? null : 'WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID',
        secret ? null : 'META_APP_SECRET',
      ].filter(Boolean),
    };
  }

  async listForAuthorization(authorization: string | AuthTokenPayload | undefined) {
    const requester = this.requester(authorization);
    const result = await this.db.query<WhatsappConnection>(
      `select id, company_id, meta_app_id, waba_id, phone_number_id,
              display_phone_number, verified_name, status, scopes, token_type,
              token_expires_at, connected_at, revoked_at, created_at, updated_at, ${signupColumns}
       from whatsapp_connections
       where company_id = $1
       order by created_at desc`,
      [requester.company_id],
    );
    return result.rows;
  }

  async upsertConnected(input: {
    authorization?: string | AuthTokenPayload;
    metaAppId?: string;
    wabaId: string;
    phoneNumberId: string;
    displayPhoneNumber?: string;
    verifiedName?: string;
    accessToken: string;
    scopes?: string[];
    tokenType?: string;
    tokenExpiresAt?: string;
    status?: 'pending' | 'connected';
    mode?: WhatsappSignupMode;
    messagingAccountId?: string;
    /** Validated identifiers and where each came from (see buildMetaIds). */
    metaIds?: StoredMetaIds;
  }) {
    const requester = this.requester(input.authorization);
    this.assertAdmin(requester.role);

    if (!input.wabaId || !input.phoneNumberId || !input.accessToken) {
      throw new BadRequestException('waba_id, phone_number_id and access_token are required');
    }

    const encryptedToken = this.crypto.encryptJson({
      access_token: input.accessToken,
      stored_at: new Date().toISOString(),
    });

    const result = await this.db.query<WhatsappConnection>(
      `insert into whatsapp_connections (
         company_id, meta_app_id, waba_id, phone_number_id, display_phone_number,
         verified_name, encrypted_access_token, scopes, token_type, token_expires_at,
         status, connected_at, revoked_at, metadata
       )
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, case when $11 = 'connected' then now() else null end, null, $12::jsonb)
       on conflict (company_id, phone_number_id)
       do update set
         meta_app_id = excluded.meta_app_id,
         waba_id = excluded.waba_id,
         display_phone_number = excluded.display_phone_number,
         verified_name = excluded.verified_name,
         encrypted_access_token = excluded.encrypted_access_token,
         scopes = excluded.scopes,
         token_type = excluded.token_type,
         token_expires_at = excluded.token_expires_at,
         status = excluded.status,
         connected_at = excluded.connected_at,
         revoked_at = null,
         disconnect_reason = null,
         metadata = whatsapp_connections.metadata || excluded.metadata,
         updated_at = now()
       returning id, company_id, meta_app_id, waba_id, phone_number_id,
                 display_phone_number, verified_name, status, scopes, token_type,
                 token_expires_at, connected_at, revoked_at, created_at, updated_at, ${signupColumns}`,
      [
        requester.company_id,
        input.metaAppId || null,
        input.wabaId,
        input.phoneNumberId,
        input.displayPhoneNumber || null,
        input.verifiedName || null,
        encryptedToken,
        input.scopes || [],
        input.tokenType || null,
        input.tokenExpiresAt || null,
        input.status || 'connected',
        JSON.stringify({
          signup_mode: input.mode,
          messaging_account_id: input.messagingAccountId ?? (input.mode ? null : undefined),
          meta_ids: input.metaIds,
        }),
      ],
    );

    const connection = result.rows[0];
    await this.registry?.claim({
      phoneNumberId: connection.phone_number_id, wabaId: connection.waba_id, companyId: requester.company_id,
      displayPhoneNumber: connection.display_phone_number, verifiedName: connection.verified_name, mode: input.mode,
    });
    await this.audit.record({
      companyId: requester.company_id,
      actorType: 'admin_user',
      actorId: requester.sub,
      action: input.status === 'pending' ? 'whatsapp.connection.pending' : 'whatsapp.connection.connected',
      resourceType: 'whatsapp_connection',
      resourceId: connection.id,
      metadata: {
        waba_id: connection.waba_id,
        phone_number_id: connection.phone_number_id,
        status: connection.status,
      },
    });

    return connection;
  }

  async completeEmbeddedSignup(input: {
    authorization?: string | AuthTokenPayload;
    code: string;
    mode?: WhatsappSignupMode;
    wabaId?: string;
    messagingAccountId?: string;
    phoneNumberId?: string;
  }) {
    const requester = this.requester(input.authorization);
    this.assertAdmin(requester.role);

    if (typeof input.code !== 'string' || !input.code.trim()) {
      throw new BadRequestException('Vuelve a autorizar la conexión en Meta para obtener un c?digo válido.');
    }
    const mode = input.mode ?? 'new';
    if (!['new', 'coexistence', 'wame', 'legacy_migration', 'reconnect'].includes(mode)) {
      throw new BadRequestException('Selecciona un tipo de conexión de WhatsApp válido.');
    }
    if (input.wabaId && input.messagingAccountId && input.wabaId !== input.messagingAccountId) {
      throw new BadRequestException('Meta devolvió cuentas diferentes. Selecciona de nuevo la cuenta y el número.');
    }

    const token = await this.exchangeCode(input.code);
    const scopes = await this.inspectToken(token.access_token);
    this.assertRequiredScopes(scopes);

    const resolved = await this.resolveWhatsAppAssets({
      accessToken: token.access_token,
      wabaId: input.messagingAccountId ?? input.wabaId,
      phoneNumberId: input.phoneNumberId,
    });
    return this.withPhoneLock(resolved.phoneNumberId, async () => {
      const existing = await this.findActiveByPhoneNumberId(resolved.phoneNumberId);
      if (existing && existing.company_id !== requester.company_id) {
        throw new ConflictException('Este número ya está vinculado a otra empresa.');
      }

      this.assertServerPhoneOwner(resolved.phoneNumberId, requester.company_id);
      if (this.registry && (await this.registry.decide(resolved.phoneNumberId, requester.company_id)).decision === 'conflict') {
        throw new ConflictException('Este número ya está vinculado a otra empresa.');
      }
      if (mode === 'reconnect' && !existing && !this.isServerPhone(resolved.phoneNumberId)) {
        const previous = await this.db.query(
          'select 1 from whatsapp_connections where company_id = $1 and phone_number_id = $2',
          [requester.company_id, resolved.phoneNumberId],
        );
        if (!previous.rowCount) {
          throw new BadRequestException('Elige el número que ya usabas con Sabero. Para vincular otro, selecciona su tipo de conexión.');
        }
      }
      const phone = resolved.phone;
      if ((mode === 'coexistence' && phone?.is_on_biz_app === false) ||
          (mode === 'legacy_migration' && phone?.is_on_biz_app === true)) {
        throw new BadRequestException('El número seleccionado no corresponde a este flujo. Elige Coexistence si lo usas en la aplicación WhatsApp Business.');
      }
      const ready = this.phoneReady(phone, mode);
      if (!ready && existing) {
        throw new ConflictException('Meta todavía no confirma el número. Conservamos la conexión activa. Termina la vinculación en Meta y vuelve a autorizar.');
      }
      await this.subscribeApp(resolved.wabaId, token.access_token);

      return this.upsertConnected({
        authorization: input.authorization,
        metaAppId: this.metaAppId(),
        wabaId: resolved.wabaId,
        phoneNumberId: resolved.phoneNumberId,
        displayPhoneNumber: resolved.displayPhoneNumber || undefined,
        verifiedName: resolved.verifiedName || undefined,
        accessToken: token.access_token,
        scopes,
        tokenType: token.token_type || 'bearer',
        tokenExpiresAt: token.expires_in
          ? new Date(Date.now() + token.expires_in * 1000).toISOString()
          : undefined,
        status: ready ? 'connected' : 'pending',
        mode: phone?.is_on_biz_app === true ? 'coexistence' : mode,
        messagingAccountId: input.messagingAccountId ?? (mode === 'wame' ? resolved.wabaId : undefined),
      });
    });
  }

  private withPhoneLock<T>(phoneNumberId: string, work: () => Promise<T>) {
    return this.tenants ? this.db.sharedLock(`whatsapp-phone:${phoneNumberId}`, work) : work();
  }

  private isServerPhone(phoneNumberId: string) {
    return phoneNumberId === (this.config.get<string>('META_PHONE_NUMBER_ID') || this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID'));
  }

  private assertServerPhoneOwner(phoneNumberId: string, companyId: string) {
    if (this.isServerPhone(phoneNumberId) && !this.serverNumberAllowed(companyId)) {
      throw new ConflictException('Este número pertenece a otra empresa.');
    }
  }

  async registerPhone(authorization: AuthTokenPayload, id: string, pin?: unknown) {
    this.assertAdmin(authorization.role);
    if (pin !== undefined && (typeof pin !== 'string' || !/^\d{6}$/.test(pin))) {
      throw new BadRequestException('El PIN debe contener exactamente seis dígitos.');
    }
    const initial = await this.db.query<StoredWhatsappConnection>(
      `select * from whatsapp_connections where id=$1 and company_id=$2
       and status in ('pending','connected') and revoked_at is null`, [id, authorization.company_id]);
    if (!initial.rows[0]) throw new NotFoundException('WhatsApp connection not found');
    return this.withPhoneLock(initial.rows[0].phone_number_id, async () => {
      this.assertServerPhoneOwner(initial.rows[0].phone_number_id, authorization.company_id);
      const existing = await this.findActiveByPhoneNumberId(initial.rows[0].phone_number_id);
      if (existing && existing.company_id !== authorization.company_id) {
        throw new ConflictException('Este número ya está vinculado a otra empresa.');
      }
      const result = await this.db.query<StoredWhatsappConnection>(
        `select * from whatsapp_connections where id=$1 and company_id=$2
         and status in ('pending','connected') and revoked_at is null`, [id, authorization.company_id]);
      const connection = result.rows[0];
      if (!connection) throw new NotFoundException('WhatsApp connection not found');
      const accessToken = this.decryptAccessToken(connection);
      const scopes = await this.inspectToken(accessToken);
      this.assertRequiredScopes(scopes);
      await this.assertPhoneBelongsToWaba(connection.waba_id, connection.phone_number_id, accessToken);
      let phone = await this.fetchPhoneNumber(connection.phone_number_id, accessToken);
      const mode = connection.metadata?.signup_mode;
      if (!this.phoneReady(phone, mode)) {
        if (connection.status === 'connected' || mode === 'coexistence' || mode === 'wame' || mode === 'reconnect') {
          throw new BadRequestException('Meta todavía no confirma el número. Completa la autorización de la cuenta existente y vuelve a comprobar.');
        }
        // Business-app numbers must never be passed to /register (coexistence).
        if (phone.is_on_biz_app !== false) {
          throw new BadRequestException('Meta aún no confirma el tipo de número. Completa la vinculación en Meta y vuelve a comprobar.');
        }
        if (typeof pin !== 'string') throw new BadRequestException('Elige un PIN de seis dígitos para activar el número en Meta.');
        try {
          const registered = await axios.post<{ success?: boolean }>(
            `https://graph.facebook.com/${this.graphVersion()}/${connection.phone_number_id}/register`,
            { messaging_product: 'whatsapp', pin },
            { headers: { Authorization: `Bearer ${accessToken}` }, timeout: 30000 },
          );
          if (registered.data.success !== true) throw new BadRequestException('Meta no confirmó el registro del número.');
        } catch (error) {
          // Do not expose the provider error: it may echo PINs or credentials.
          throw new BadRequestException('Meta no pudo registrar el número. Comprueba el PIN, la verificación del teléfono y los permisos. La conexión sigue pendiente.');
        }
        phone = await this.fetchPhoneNumber(connection.phone_number_id, accessToken);
      }
      if (!this.phoneReady(phone, mode)) {
        throw new BadRequestException('Meta está procesando el registro. Conserva el mismo PIN y vuelve a comprobar en unos instantes.');
      }
      await this.subscribeApp(connection.waba_id, accessToken);
      const updated = await this.db.query<WhatsappConnection>(
        `update whatsapp_connections set status='connected', connected_at=coalesce(connected_at,now()), updated_at=now()
         where id=$1 and company_id=$2 and status in ('pending','connected') and revoked_at is null
         returning id,company_id,meta_app_id,waba_id,phone_number_id,display_phone_number,verified_name,
         status,scopes,token_type,token_expires_at,connected_at,revoked_at,created_at,updated_at, ${signupColumns}`, [id, authorization.company_id]);
      if (!updated.rows[0]) throw new ConflictException('La conexión cambió durante el registro. Actualiza el estado.');
      await this.audit.record({ companyId: authorization.company_id, actorType: 'admin_user', actorId: authorization.sub,
        action: 'whatsapp.connection.registered', resourceType: 'whatsapp_connection', resourceId: id,
        metadata: { phone_number_id: connection.phone_number_id } });
      return updated.rows[0];
    });
  }

  async checkRouting(authorization: AuthTokenPayload, id: string) {
    this.assertAdmin(authorization.role);
    const { rows } = await this.db.query<StoredWhatsappConnection>(
      `select * from whatsapp_connections where id::text=$1 and company_id=$2
        and status='connected' and revoked_at is null`, [id, authorization.company_id],
    );
    const connection = rows[0];
    if (!connection) throw new NotFoundException('Selecciona un número conectado de esta empresa.');
    const token = this.decryptAccessToken(connection);
    this.assertRequiredScopes(await this.inspectToken(token));
    const root = `https://graph.facebook.com/${this.graphVersion()}`;
    const options = { headers: { Authorization: `Bearer ${token}` }, timeout: 15000 };
    try {
      const { data } = await axios.get<{ roles?: string[]; is_standby?: boolean }>(
        `${root}/${connection.phone_number_id}/routing_roles`, options,
      );
      if (!Array.isArray(data.roles)) return { status: 'unavailable' };
      return { status: 'configured', roles: data.roles, is_standby: data.is_standby === true };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const metaError = error.response?.data?.error;
        if (metaError?.code === 100 && /conversation routing is not enabled/i.test(metaError.message ?? '')) {
          return { status: 'not_configured' };
        }
        if ([10, 190, 200].includes(metaError?.code)) {
          throw this.metaRequestError(error, 'Meta no permitió verificar el enrutamiento.');
        }
      }
      return { status: 'unavailable' };
    }
  }

  private phoneReady(phone: { status?: string; is_on_biz_app?: boolean; platform_type?: string } = {}, mode?: WhatsappSignupMode) {
    return (mode === 'coexistence' || phone.is_on_biz_app === true)
      ? phone.platform_type === 'CLOUD_API'
      : phone.status === 'CONNECTED';
  }

  async revoke(authorization: string | AuthTokenPayload | undefined, id: string, reason?: string) {
    const requester = this.requester(authorization);
    this.assertAdmin(requester.role);

    const result = await this.db.query<WhatsappConnection>(
      `update whatsapp_connections
       set status = 'revoked',
           revoked_at = now(),
           disconnect_reason = $3,
           updated_at = now()
       where id = $1 and company_id = $2
       returning id, company_id, meta_app_id, waba_id, phone_number_id,
                 display_phone_number, verified_name, status, scopes, token_type,
                 token_expires_at, connected_at, revoked_at, created_at, updated_at, ${signupColumns}`,
      [id, requester.company_id, reason || null],
    );

    if (!result.rowCount) throw new NotFoundException('WhatsApp connection not found');
    // The number is only released in the ledger (recoverable later); nothing is removed from Meta.
    await this.registry?.release(requester.company_id, result.rows[0].phone_number_id);

    await this.audit.record({
      companyId: requester.company_id,
      actorType: 'admin_user',
      actorId: requester.sub,
      action: 'whatsapp.connection.revoked',
      resourceType: 'whatsapp_connection',
      resourceId: id,
      metadata: { reason: reason || null },
    });

    return result.rows[0];
  }

  async findActiveByPhoneNumberId(phoneNumberId: string) {
    return this.findActiveBy('phone_number_id', phoneNumberId);
  }

  /** Webhooks that only carry the WABA id (account_update). */
  async findActiveByWabaId(wabaId: string) {
    return this.findActiveBy('waba_id', wabaId);
  }

  /**
   * Finds the live connection of a number or WABA. The shared ledger names the owning company, so this is one indexed
   * lookup plus one tenant query. Only numbers the ledger does not know yet (connected before it existed) fall back to
   * scanning tenants, and are then written to the ledger so the scan happens once.
   */
  private async findActiveBy(column: 'phone_number_id' | 'waba_id', value: string, statuses: string[] = ['connected']) {
    if (!this.tenants) return this.findActiveInCurrentDatabase(column, value, statuses);
    const hinted = await this.registry?.ownerCompany(column === 'phone_number_id' ? { phoneNumberId: value } : { wabaId: value }).catch(() => null);
    if (hinted) {
      await this.tenants.ensure(hinted, true);
      const connection = await tenantContext.run({ companyId: hinted }, () => this.findActiveInCurrentDatabase(column, value, statuses));
      if (connection) return connection;
    }
    const ids = new Set([this.tenants.defaultCompanyId, ...await this.tenants.activeCompanyIds()]);
    let match: StoredWhatsappConnection | null = null;
    for (const companyId of ids) {
      if (companyId === hinted) continue;
      await this.tenants.ensure(companyId, true);
      const connection = await tenantContext.run({ companyId }, () => this.findActiveInCurrentDatabase(column, value, statuses));
      if (!connection) continue;
      if (match && match.company_id !== connection.company_id) {
        throw new ConflictException('WhatsApp phone number is linked to multiple companies');
      }
      match = connection;
    }
    if (match && this.registry) {
      await this.registry.claim({ phoneNumberId: match.phone_number_id, wabaId: match.waba_id, companyId: match.company_id,
        displayPhoneNumber: match.display_phone_number, verifiedName: match.verified_name, mode: match.metadata?.signup_mode ?? null }).catch(() => undefined);
    }
    return match;
  }

  private async findActiveInCurrentDatabase(column: 'phone_number_id' | 'waba_id', value: string, statuses: string[] = ['connected']) {
    const result = await this.db.query<StoredWhatsappConnection>(
      `select *
       from whatsapp_connections
       where ${column} = $1 and status = any($2::text[]) and revoked_at is null
       limit 2`,
      [value, statuses],
    );
    // A WABA may hold several numbers of the same company; a phone number must have exactly one owner.
    const ambiguous = column === 'phone_number_id'
      ? result.rows.length > 1
      : result.rows.length > 1 && result.rows[0].company_id !== result.rows[1].company_id;
    if (ambiguous) {
      throw new ConflictException('WhatsApp phone number is linked to multiple companies');
    }
    return result.rows[0] || null;
  }

  /** Company that owns the number/WABA an event is about (connected or still pending activation), or null. */
  async resolveEventCompany(asset: { phoneNumberId?: string; wabaId?: string }) {
    const statuses = ['connected', 'pending'];
    const found = asset.phoneNumberId
      ? await this.findActiveBy('phone_number_id', asset.phoneNumberId, statuses)
      : asset.wabaId ? await this.findActiveBy('waba_id', asset.wabaId, statuses) : null;
    return found?.company_id ?? null;
  }

  /** Live connections of the current tenant that an event applies to: one number, or every number of a WABA. */
  async listByAsset(companyId: string, asset: { phoneNumberId?: string; wabaId?: string }) {
    const result = await this.db.query<StoredWhatsappConnection>(
      `select * from whatsapp_connections
       where company_id = $1 and revoked_at is null and status in ('connected','pending','disabled')
         and (($2::text is not null and phone_number_id = $2) or ($2::text is null and $3::text is not null and waba_id = $3))`,
      [companyId, asset.phoneNumberId ?? null, asset.wabaId ?? null]);
    return result.rows;
  }

  /**
   * The WhatsApp number configured on the server (env) belongs to the platform owner only.
   * Client companies must link their own number; they never fall back to it.
   */
  serverNumberAllowed(companyId?: string) {
    const owner = this.config.get<string>('PLATFORM_ADMIN_COMPANY_ID')
      || this.config.get<string>('COMPANY_ID') || 'sabero';
    return !companyId || companyId === owner;
  }

  async findOwned(companyId: string, id: string) {
    const result = await this.db.query<StoredWhatsappConnection>(
      `select * from whatsapp_connections where id::text = $1 and company_id = $2 and revoked_at is null
       and status in ('pending','connected')`, [id, companyId]);
    return result.rows[0] || null;
  }

  /** Proof that Meta really reaches us for this number (shown by the connection check). Never throws. */
  async markActivity(companyId: string, phoneNumberId: string, message = false) {
    await this.db.query(`update whatsapp_connections set last_webhook_at = now()${message ? ', last_message_at = now()' : ''}
       where company_id = $1 and phone_number_id = $2 and revoked_at is null`, [companyId, phoneNumberId]).catch(() => undefined);
  }

  /** Merges keys into one section of the connection metadata (e.g. coexistence_sync) without touching the rest of it. */
  async mergeSection(companyId: string, id: string, section: string, patch: Record<string, unknown>) {
    await this.db.query(
      `update whatsapp_connections
       set metadata = jsonb_set(metadata, array[$3::text], coalesce(metadata->$3::text, '{}'::jsonb) || $4::jsonb), updated_at = now()
       where id = $1 and company_id = $2`, [id, companyId, section, JSON.stringify(patch)]);
  }

  /** Meta removed our access (partner removed / account offboarded). The row is kept so the number stays recoverable. */
  async markDisabled(companyId: string, id: string, reason: string) {
    await this.db.query(`update whatsapp_connections set status = 'disabled', disconnect_reason = $3, updated_at = now()
       where id = $1 and company_id = $2 and status in ('pending','connected')`, [id, companyId, reason.slice(0, 200)]);
  }

  async markConnected(companyId: string, id: string) {
    await this.db.query(
      `update whatsapp_connections set status='connected', connected_at=coalesce(connected_at,now()), updated_at=now()
       where id=$1 and company_id=$2 and revoked_at is null`, [id, companyId]);
  }

  async findActiveForCompany(companyId: string, phoneNumberId?: string) {
    const result = await this.db.query<StoredWhatsappConnection>(
      `select *
       from whatsapp_connections
       where company_id = $1 and status = 'connected' and revoked_at is null
       and ($2::text is null or phone_number_id = $2)
       order by connected_at desc
       limit 1`,
      [companyId, phoneNumberId ?? null],
    );
    return result.rows[0] || null;
  }

  decryptAccessToken(connection: StoredWhatsappConnection) {
    const payload = this.crypto.decryptJson<{ access_token?: string }>(connection.encrypted_access_token);
    if (!payload.access_token) throw new Error('WhatsApp connection token is invalid');
    return payload.access_token;
  }

  private requester(authorization: string | AuthTokenPayload | undefined) {
    if (authorization && typeof authorization !== 'string') return authorization;
    const token = authorization?.replace(/^Bearer\s+/i, '') || '';
    return this.auth.verifyAccessToken(token);
  }

  private assertAdmin(role: string) {
    if (role !== 'owner' && role !== 'admin') {
      throw new UnauthorizedException('Only admins can manage WhatsApp connections');
    }
  }

  private async exchangeCode(code: string) {
    const clientId = this.metaAppId();
    const clientSecret = this.config.get<string>('META_APP_SECRET');
    if (!clientId || !clientSecret) {
      throw new BadRequestException('Meta app credentials are not configured');
    }

    try {
      const response = await axios.get<{
        access_token?: string;
        token_type?: string;
        expires_in?: number;
      }>(`https://graph.facebook.com/${this.graphVersion()}/oauth/access_token`, {
        params: {
          client_id: clientId,
          client_secret: clientSecret,
          code,
        },
        timeout: 15000,
      });

      if (!response.data.access_token) {
        throw new BadRequestException('Meta did not return an access token');
      }

      return {
        access_token: response.data.access_token,
        token_type: response.data.token_type,
        expires_in: response.data.expires_in,
      };
    } catch (error) {
      throw this.metaRequestError(error, 'Meta no acept? el c?digo de autorización. Inicia de nuevo la conexión.');
    }
  }

  private async inspectToken(accessToken: string) {
    try {
      const response = await axios.get<{
        data?: {
          expires_at?: number;
          data_access_expires_at?: number;
          is_valid?: boolean;
          app_id?: string;
          scopes?: string[];
        };
      }>(`https://graph.facebook.com/${this.graphVersion()}/debug_token`, {
        params: {
          input_token: accessToken,
          access_token: `${this.metaAppId()}|${this.config.get<string>('META_APP_SECRET') || ''}`,
        },
        timeout: 15000,
      });

      const info = response.data.data;
      const expired = [info?.expires_at, info?.data_access_expires_at]
        .some(expiry => expiry && expiry * 1000 <= Date.now());
      if (!info?.is_valid || expired) {
        throw new BadRequestException('La autorización de Meta venció o dejó de ser válida. Reconecta el número.');
      }
      if (info.app_id !== this.metaAppId()) {
        throw new BadRequestException('El token corresponde a otra aplicación de Meta. Revisa la configuración de Embedded Signup de Sabero.');
      }

      return info.scopes || [];
    } catch (error) {
      throw this.metaRequestError(error, 'Could not validate Meta token');
    }
  }

  private assertRequiredScopes(scopes: string[]) {
    const required = ['whatsapp_business_management', 'whatsapp_business_messaging'];
    const missing = required.filter((scope) => !scopes.includes(scope));
    if (missing.length) {
      throw new BadRequestException(`Autoriza de nuevo la cuenta con estos permisos de Meta: ${missing.join(', ')}`);
    }
  }

  private async resolveWhatsAppAssets(input: {
    accessToken: string;
    wabaId?: string;
    phoneNumberId?: string;
  }) {
    if (typeof input.wabaId !== 'string' || !/^\d+$/.test(input.wabaId)
        || typeof input.phoneNumberId !== 'string' || !/^\d+$/.test(input.phoneNumberId)) {
      throw new BadRequestException('Selecciona una cuenta de WhatsApp y un número autorizados en la ventana de Meta.');
    }

    const phone = await this.fetchPhoneNumber(input.phoneNumberId, input.accessToken);
    await this.fetchWaba(input.wabaId, input.accessToken);
    await this.assertPhoneBelongsToWaba(input.wabaId, input.phoneNumberId, input.accessToken);

    return {
      wabaId: input.wabaId,
      phoneNumberId: input.phoneNumberId,
      displayPhoneNumber: phone.display_phone_number || null,
      verifiedName: phone.verified_name || null,
      phone,
    };
  }

  private async fetchPhoneNumber(phoneNumberId: string, accessToken: string) {
    try {
      const response = await axios.get<{
        id?: string;
        display_phone_number?: string;
        verified_name?: string;
        status?: string;
        is_on_biz_app?: boolean;
        platform_type?: string;
      }>(`https://graph.facebook.com/${this.graphVersion()}/${phoneNumberId}`, {
        params: {
          fields: 'id,display_phone_number,verified_name,status,is_on_biz_app,platform_type',
          access_token: accessToken,
        },
        timeout: 15000,
      });

      if (response.data.id !== phoneNumberId) {
        throw new BadRequestException('Meta phone number validation failed');
      }

      return response.data;
    } catch (error) {
      throw this.metaRequestError(error, 'Meta no permitió comprobar el número. Confirma que pertenece al portafolio seleccionado y que lo compartiste.');
    }
  }

  private async assertPhoneBelongsToWaba(wabaId: string, phoneNumberId: string, accessToken: string) {
    let after: string | undefined;
    do {
      const response = await axios.get<{
        data?: { id: string }[];
        paging?: { cursors?: { after?: string }; next?: string };
      }>(`https://graph.facebook.com/${this.graphVersion()}/${wabaId}/phone_numbers`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        params: { fields: 'id', limit: 100, ...(after ? { after } : {}) },
        timeout: 15000,
      }).catch(error => { throw this.metaRequestError(error, 'Meta no permitió consultar los números de la cuenta. Revisa los permisos y vuelve a autorizarla.'); });
      if (response.data.data?.some(phone => phone.id === phoneNumberId)) return;
      const next = response.data.paging?.next ? response.data.paging.cursors?.after : undefined;
      if (next === after) break;
      after = next;
    } while (after);
    throw new BadRequestException('El número no pertenece a la cuenta seleccionada. En Meta, comparte la cuenta que contiene el número.');
  }

  private async fetchWaba(wabaId: string, accessToken: string) {
    try {
      const response = await axios.get<{ id?: string }>(
        `https://graph.facebook.com/${this.graphVersion()}/${wabaId}`,
        {
          params: {
            fields: 'id,name',
            access_token: accessToken,
          },
          timeout: 15000,
        },
      );

      if (response.data.id !== wabaId) {
        throw new BadRequestException('Meta WABA validation failed');
      }
    } catch (error) {
      throw this.metaRequestError(error, 'Meta no permitió consultar la cuenta seleccionada. Comparte la cuenta existente desde el portafolio que la administra.');
    }
  }

  private async subscribeApp(wabaId: string, accessToken: string) {
    try {
      const response = await axios.post<{ success?: boolean }>(
        `https://graph.facebook.com/${this.graphVersion()}/${wabaId}/subscribed_apps`,
        null,
        {
          params: { access_token: accessToken },
          timeout: 15000,
        },
      );
      if (response.data.success !== true) {
        throw new BadRequestException('Meta no confirmó la suscripción del webhook. Revisa la configuración de WhatsApp de la aplicación.');
      }
    } catch (error) {
      throw this.metaRequestError(error, 'Meta no pudo suscribir el webhook de esta cuenta. Revisa los permisos de la aplicación y vuelve a conectar.');
    }
  }

  private metaRequestError(error: unknown, fallback: string) {
    return translateMetaError(error, fallback);
  }

  private metaAppId() {
    return this.config.get<string>('META_APP_ID')
      || this.config.get<string>('FACEBOOK_APP_ID')
      || '1086951707051587';
  }

  private graphVersion() {
    return graphApiVersion(this.config);
  }
}
