import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AuthTokenPayload } from '../auth/token';
import { DatabaseService } from '../database/database.service';
import { MetaGraphClient, MetaPhone } from './meta-graph.client';
import { WhatsappAssetRegistry } from './whatsapp-asset-registry.service';
import { ConnectScenario, NextAction, SCENARIO_MODE, classifyScenario, isPhoneReady, planNextAction } from './whatsapp-onboarding-plan';
import { WhatsappCoexistenceService } from './whatsapp-coexistence.service';
import { WhatsappConnectionsService } from './whatsapp-connections.service';
import { RecoveryTicket, RecoveryTickets, ReportedIds } from './whatsapp-recovery-ticket';
import { buildMetaIds } from './whatsapp-meta-ids';

const FINISH_EVENTS = new Set(['FINISH', 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING']);
const MAX_WABAS = 20;
const REQUIRED_SCOPES = ['whatsapp_business_management', 'whatsapp_business_messaging'];

type Raw = Record<string, any>;
type Ticket = RecoveryTicket;

export type RecoveryCandidate = {
  waba_id: string;
  phone_number_id: string;
  display_phone_number: string | null;
  verified_name: string | null;
  /** available: free · yours: already yours · recoverable: left by a previous/deleted company · in_use: belongs to another live company */
  availability: 'available' | 'yours' | 'recoverable' | 'in_use';
  subscribed: boolean;
  ready: boolean;
  next_action: NextAction;
};

/**
 * Lets a customer take back (or move to another provider) a number that already exists in Meta, using only an
 * authorization granted by that customer in Meta. Nothing is re-registered unless Meta says the number needs it,
 * and no conversation or history is ever copied between companies.
 */
@Injectable()
export class WhatsappRecoveryService {
  constructor(
    private readonly graph: MetaGraphClient,
    private readonly registry: WhatsappAssetRegistry,
    private readonly connections: WhatsappConnectionsService,
    private readonly tickets: RecoveryTickets,
    private readonly audit: AuditService,
    private readonly db: DatabaseService,
    private readonly coexistence?: WhatsappCoexistenceService,
  ) {}

  /** Session info that Embedded Signup v5 posts to the page. Only ids: the customer is never asked for them. */
  /**
   * The session info is only trusted when it comes from a finished signup (Embedded Signup's FINISH events). Anything
   * else (cancelled, errored, hand-built or from an old page) is ignored and the numbers are discovered from the
   * customer's token instead. Even a finished session only names candidates: Graph decides what the number really is.
   */
  private completedSession(session: Raw | undefined): Raw | undefined {
    return typeof session?.event === 'string' && FINISH_EVENTS.has(session.event) ? session : undefined;
  }

  private sessionAccounts(session: Raw | undefined): string[] {
    const ids = [...(Array.isArray(session?.messaging_account_ids) ? session!.messaging_account_ids : []), session?.waba_id]
      .map(id => String(id ?? '')).filter(id => /^\d+$/.test(id));
    return [...new Set(ids)];
  }

  private async authorize(user: AuthTokenPayload, code: unknown) {
    this.assertOwner(user);
    if (typeof code !== 'string' || !code.trim()) {
      throw new BadRequestException('Vuelve a autorizar en Meta para obtener un código válido.');
    }
    const token = (await this.graph.exchangeCode(code)).access_token;
    if (!token) throw new BadRequestException('Meta no devolvió una autorización válida. Inténtalo de nuevo.');
    const info = await this.graph.inspectToken(token);
    const missing = REQUIRED_SCOPES.filter(scope => !info.scopes.includes(scope));
    if (missing.length) throw new BadRequestException(`Autoriza de nuevo la cuenta con estos permisos de Meta: ${missing.join(', ')}`);
    return { token, info };
  }

  private async candidatesFor(user: AuthTokenPayload, token: string, accountIds: string[]) {
    const candidates: RecoveryCandidate[] = [];
    for (const wabaId of accountIds.slice(0, MAX_WABAS)) {
      const [phones, appIds] = await Promise.all([
        this.graph.listPhones(wabaId, token),
        this.graph.listSubscribedAppIds(wabaId, token).catch(() => [] as string[]),
      ]);
      const subscribed = appIds.includes(this.graph.appId);
      for (const phone of phones) candidates.push(await this.describe(user.company_id, wabaId, phone, subscribed));
    }
    return candidates;
  }

  /** What Embedded Signup claims about the account. Kept apart from verified data (see buildMetaIds). */
  private reportedIds(session: Raw | undefined): ReportedIds {
    const list = (value: unknown) => (Array.isArray(value) ? value.map(String).filter(id => /^\d+$/.test(id)) : []);
    const business = String(session?.business_id ?? '');
    return { business_id: /^\d+$/.test(business) ? business : undefined, messaging_account_ids: list(session?.messaging_account_ids), waac_ids: list(session?.primary_waac_ids) };
  }

  /** Lists every number the customer authorized in Meta (used when Embedded Signup did not name one). */
  async discover(user: AuthTokenPayload, code: unknown) {
    const { token, info } = await this.authorize(user, code);
    if (!info.wabaIds.length) {
      throw new BadRequestException('No seleccionaste ninguna cuenta de WhatsApp en Meta. Vuelve a autorizar y comparte la cuenta que contiene tu número.');
    }
    const candidates = await this.candidatesFor(user, token, info.wabaIds);
    return { ticket: this.tickets.issue(user, { access_token: token, waba_ids: info.wabaIds, scopes: info.scopes, granted_ids: info.wabaIds }), expires_in: this.tickets.ttlSeconds, candidates };
  }

  /**
   * Single entry point for "Conectar mi WhatsApp": takes the authorization code (and the session info Embedded Signup
   * v5 posts), finds the number, works out which of the four situations applies and finishes the connection.
   * Returns choose_number only when the customer authorized several numbers and Meta did not say which one.
   */
  async connect(user: AuthTokenPayload, input: { code?: unknown; session?: Raw; pin?: unknown }) {
    const { token, info } = await this.authorize(user, input.code);
    const session = this.completedSession(input.session);
    const accountIds = this.sessionAccounts(session);
    const accounts = accountIds.length ? accountIds : info.wabaIds;
    if (!accounts.length) {
      throw new BadRequestException('Meta no indicó ninguna cuenta de WhatsApp. Vuelve a conectar y comparte la cuenta que contiene tu número.');
    }
    const data = { access_token: token, waba_ids: accounts, scopes: info.scopes, granted_ids: info.wabaIds, reported: this.reportedIds(session) };
    const ticket: Ticket = { ...data, company_id: user.company_id, expires_at: Date.now() + this.tickets.ttlSeconds * 1000 };
    const phoneId = String(session?.phone_number_id ?? '');
    if (/^\d+$/.test(phoneId)) return this.finalize(user, ticket, phoneId, input.pin);

    const candidates = await this.candidatesFor(user, token, accounts);
    if (candidates.length === 1) return this.finalize(user, ticket, candidates[0].phone_number_id, input.pin);
    if (!candidates.length) throw new BadRequestException('No encontramos números de WhatsApp en la cuenta que autorizaste. Revisa que la cuenta tenga un número.');
    return { status: 'choose_number' as const, ticket: this.tickets.issue(user, data), candidates };
  }

  /** Second step after choose_number, or a retry that supplies the PIN. */
  async claim(user: AuthTokenPayload, input: { ticket?: unknown; phone_number_id?: unknown; pin?: unknown; mode?: unknown }) {
    this.assertOwner(user);
    const ticket = this.tickets.read(user, input.ticket);
    const phoneNumberId = String(input.phone_number_id ?? '');
    if (!/^\d+$/.test(phoneNumberId)) throw new BadRequestException('Elige el número que quieres conectar.');
    return this.finalize(user, ticket, phoneNumberId, input.pin);
  }

  private async finalize(user: AuthTokenPayload, ticket: Ticket, phoneNumberId: string, pin: unknown) {
    if (pin !== undefined && pin !== '' && (typeof pin !== 'string' || !/^\d{6}$/.test(pin))) {
      throw new BadRequestException('El PIN debe contener exactamente seis dígitos.');
    }
    return this.db.sharedLock(`whatsapp-phone:${phoneNumberId}`, async () => {
      // Authority comes from Meta: the number must sit in an account this customer explicitly shared with Sabero.
      const located = await this.locate(ticket, phoneNumberId);
      const { decision } = await this.registry.decide(phoneNumberId, user.company_id);
      if (decision === 'conflict') {
        throw new ConflictException('Este número ya está conectado a otra empresa activa de Sabero. Desconéctalo allí primero.');
      }

      let phone = located.phone;
      const scenario: ConnectScenario = classifyScenario(phone, decision);
      let registered = false;
      // Register only a Cloud API number Meta reports as not active. Active, shared and WhatsApp Business app numbers never are.
      if (!isPhoneReady(phone) && planNextAction(phone, true).code === 'register_pin' && typeof pin === 'string' && pin) {
        await this.graph.registerPhone(phoneNumberId, pin, ticket.access_token);
        registered = true;
        phone = await this.graph.getPhone(phoneNumberId, ticket.access_token);
      }
      const ready = isPhoneReady(phone);
      // Subscribing a number that is not active yet is pointless; it is done when the customer completes the pending step.
      const subscribedNow = ready ? await this.graph.ensureSubscribed(located.wabaId, ticket.access_token) : false;
      const mode = SCENARIO_MODE[scenario];
      const metaIds = buildMetaIds({ wabaId: located.wabaId, phoneNumberId }, ticket.reported);

      const connection = await this.connections.upsertConnected({
        authorization: user,
        metaAppId: this.graph.appId,
        wabaId: located.wabaId,
        phoneNumberId,
        displayPhoneNumber: phone.display_phone_number,
        verifiedName: phone.verified_name,
        accessToken: ticket.access_token,
        scopes: ticket.scopes,
        tokenType: 'bearer',
        status: ready ? 'connected' : 'pending',
        mode,
        // Only when Meta itself named a messaging account for this account (Embedded Signup v5); never assumed from the WABA id.
        messagingAccountId: metaIds.messaging_account_id,
        metaIds,
      });
      await this.registry.claim({
        phoneNumberId, wabaId: located.wabaId, companyId: user.company_id,
        displayPhoneNumber: phone.display_phone_number, verifiedName: phone.verified_name, mode,
      });
      await this.audit.record({
        companyId: user.company_id, actorType: 'admin_user', actorId: user.sub,
        action: scenario === 'recovery' ? 'whatsapp.connection.recovered' : 'whatsapp.connection.connected',
        resourceType: 'whatsapp_connection', resourceId: connection.id,
        metadata: { scenario, phone_number_id: phoneNumberId, waba_id: located.wabaId, decision, registered, subscribed_now: subscribedNow, history_transferred: false },
      });
      if (scenario === 'coexistence' && ready) await this.coexistence?.startSync(user.company_id, connection.id).catch(() => undefined);
      return { status: ready ? 'connected' as const : 'pending' as const, scenario, connection, next_action: planNextAction(phone, ready), registered, subscribed_now: subscribedNow };
    });
  }

  private async describe(companyId: string, wabaId: string, phone: MetaPhone, subscribed: boolean): Promise<RecoveryCandidate> {
    const { decision } = await this.registry.decide(phone.id, companyId);
    return {
      waba_id: wabaId,
      phone_number_id: phone.id,
      display_phone_number: phone.display_phone_number ?? null,
      verified_name: phone.verified_name ?? null,
      availability: decision === 'conflict' ? 'in_use' : decision === 'own' ? 'yours' : decision === 'recoverable' ? 'recoverable' : 'available',
      subscribed,
      ready: isPhoneReady(phone),
      next_action: planNextAction(phone, subscribed),
    };
  }

  private async locate(ticket: Ticket, phoneNumberId: string) {
    // When the token names its target accounts, an account outside that list is not authorized, whatever the browser says.
    // When Meta sends no target_ids, the Graph read below (done with the customer's own token) is the proof.
    const granted = ticket.granted_ids ?? [];
    for (const wabaId of ticket.waba_ids.slice(0, MAX_WABAS)) {
      if (granted.length && !granted.includes(wabaId)) continue;
      const phone = (await this.graph.listPhones(wabaId, ticket.access_token)).find(item => item.id === phoneNumberId);
      if (phone) return { wabaId, phone };
    }
    throw new BadRequestException('Ese número no pertenece a las cuentas que autorizaste en Meta. Vuelve a autorizar compartiendo la cuenta que lo contiene.');
  }

  private assertOwner(user: AuthTokenPayload) {
    if (user.role !== 'owner' && user.role !== 'admin') throw new UnauthorizedException('Only admins can manage WhatsApp connections');
  }
}
