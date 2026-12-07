import { BadRequestException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AuthTokenPayload } from '../auth/token';
import { MetaGraphClient } from './meta-graph.client';
import { RecoveryTickets } from './whatsapp-recovery-ticket';
import { WhatsappFeatureFlags } from './whatsapp-feature-flags';

/**
 * POST /{WABA_ID}/phone_numbers with migrate_phone_number=true (documented in the Graph API v27.0 reference).
 *
 * Meta does not document the preconditions of that call, and its account-model pages state that migrating a number
 * between solution partners is NOT supported in the new account model (the customer shares the existing WhatsApp
 * account instead, which the normal "Conectar mi WhatsApp" flow already handles). Therefore this is OFF by default
 * (WHATSAPP_PHONE_MIGRATION_ENABLED) and never runs automatically: it needs an explicit request from the customer's
 * owner, an authorization ticket for the destination account, and a number not already present in that account.
 * Meta itself rejects the call when the account does not own the number or the model does not allow it.
 */
@Injectable()
export class WhatsappMigrationService {
  constructor(
    private readonly graph: MetaGraphClient,
    private readonly tickets: RecoveryTickets,
    private readonly flags: WhatsappFeatureFlags,
    private readonly audit: AuditService,
  ) {}

  async migrate(user: AuthTokenPayload, input: { ticket?: unknown; waba_id?: unknown; cc?: unknown; phone_number?: unknown; verified_name?: unknown }) {
    if (user.role !== 'owner' && user.role !== 'admin') throw new UnauthorizedException('Only admins can manage WhatsApp connections');
    if (!this.flags.enabled('PHONE_MIGRATION')) {
      throw new ServiceUnavailableException('Mover un número desde otro proveedor todavía no está disponible. Comparte tu cuenta de WhatsApp existente al conectar y Sabero se suma a ella sin mover el número.');
    }
    const ticket = this.tickets.read(user, input.ticket);
    const wabaId = String(input.waba_id ?? '');
    const cc = String(input.cc ?? '');
    const phone = String(input.phone_number ?? '');
    if (!ticket.waba_ids.includes(wabaId)) throw new BadRequestException('Elige una cuenta de WhatsApp que hayas autorizado en Meta.');
    if (!/^\d{1,4}$/.test(cc) || !/^\d{4,15}$/.test(phone)) throw new BadRequestException('Escribe el código de país y el número sin el signo + ni espacios.');
    const verifiedName = typeof input.verified_name === 'string' ? input.verified_name.trim().slice(0, 100) : undefined;

    // Already in the destination account: nothing to migrate, and calling Meta would only risk an error.
    const existing = await this.graph.listPhones(wabaId, ticket.access_token);
    if (existing.some(item => (item.display_phone_number ?? '').replace(/\D/g, '') === `${cc}${phone}`)) {
      throw new BadRequestException('Ese número ya está en tu cuenta de WhatsApp. Usa «Conectar mi WhatsApp» para vincularlo.');
    }
    const { id } = await this.graph.migratePhoneNumber(wabaId, { cc, phone_number: phone, ...(verifiedName ? { verified_name: verifiedName } : {}) }, ticket.access_token);
    await this.audit.record({ companyId: user.company_id, actorType: 'admin_user', actorId: user.sub, action: 'whatsapp.number.migration_requested',
      resourceType: 'whatsapp_phone', resourceId: id, metadata: { waba_id: wabaId } });
    // The number is now in the destination account; finishing is the normal claim step (it activates/subscribes it).
    return { phone_number_id: id, waba_id: wabaId, next: 'claim' as const };
  }
}
