import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { AuthTokenPayload } from '../auth/token';
import { MetaGraphClient } from './meta-graph.client';
import { WhatsappConnectionsService } from './whatsapp-connections.service';
import { WhatsappCoexistenceService } from './whatsapp-coexistence.service';
import { isPhoneReady, planNextAction } from './whatsapp-onboarding-plan';

/**
 * Checks, and repairs when it can, everything a connection needs to work: valid token, phone ready in Meta,
 * Sabero subscribed to the WABA's webhooks. Safe to call repeatedly.
 */
@Injectable()
export class WhatsappHealthService {
  constructor(private readonly graph: MetaGraphClient, private readonly connections: WhatsappConnectionsService, private readonly coexistence?: WhatsappCoexistenceService) {}

  async diagnose(user: AuthTokenPayload, id: string) {
    if (user.role !== 'owner' && user.role !== 'admin') throw new UnauthorizedException('Only admins can manage WhatsApp connections');
    const connection = await this.connections.findOwned(user.company_id, id);
    if (!connection) throw new NotFoundException('Selecciona un número de esta empresa.');

    const token = this.connections.decryptAccessToken(connection);
    await this.graph.inspectToken(token); // throws a readable error when the authorization expired or was revoked
    const phone = await this.graph.getPhone(connection.phone_number_id, token);
    const ready = isPhoneReady(phone);
    let subscribedRepaired = false;
    if (ready) subscribedRepaired = await this.graph.ensureSubscribed(connection.waba_id, token);
    if (ready && connection.status !== 'connected') await this.connections.markConnected(user.company_id, id);

    const sync = ready && this.coexistence ? await this.coexistence.startSync(user.company_id, id).catch(() => ({ status: 'failed' })) : undefined;
    const lastWebhook = (connection as { last_webhook_at?: string | null }).last_webhook_at ?? null;
    return {
      connection_id: id,
      token_valid: true,
      number_ready: ready,
      subscribed: ready,
      subscription_repaired: subscribedRepaired,
      can_send: ready,
      receiving_confirmed: Boolean(lastWebhook),
      last_webhook_at: lastWebhook,
      ...(sync && sync.status !== 'not_applicable' ? { coexistence_sync: sync.status } : {}),
      next_action: planNextAction(phone, ready),
    };
  }
}
