import { Injectable } from '@nestjs/common';
import { MetaGraphClient } from './meta-graph.client';
import { WhatsappConnectionsService } from './whatsapp-connections.service';
import { WhatsappFeatureFlags } from './whatsapp-feature-flags';

/** Meta: contacts and history can be requested only during the 24 hours after onboarding, once each, contacts first. */
const SYNC_WINDOW_MS = 24 * 3600 * 1000;
const STEPS = [
  { key: 'contacts', syncType: 'smb_app_state_sync' },
  { key: 'history', syncType: 'history' },
] as const;

export type SyncStatus = 'not_applicable' | 'disabled' | 'expired' | 'requested' | 'partial' | 'failed';

/**
 * Starts the WhatsApp Business app data sync (contacts, then history) for a number onboarded through Coexistence.
 * Incoming data is handled by the history / smb_app_state_sync event handlers, not here. Each step is requested at
 * most once (Meta allows it only once); a failed step can be retried inside the window, and one step failing never
 * blocks the other or the connection. The customer's consent to share history is given on the phone: if declined,
 * Meta answers with error 2593109 and the history handler records it.
 */
@Injectable()
export class WhatsappCoexistenceService {
  constructor(
    private readonly connections: WhatsappConnectionsService,
    private readonly graph: MetaGraphClient,
    private readonly flags: WhatsappFeatureFlags,
  ) {}

  async startSync(companyId: string, connectionId: string): Promise<{ status: SyncStatus }> {
    if (!this.flags.enabled('COEXISTENCE_SYNC')) return { status: 'disabled' };
    const connection = await this.connections.findOwned(companyId, connectionId);
    if (!connection || connection.metadata?.signup_mode !== 'coexistence' || connection.status !== 'connected') return { status: 'not_applicable' };

    const done = (connection.metadata?.coexistence_sync ?? {}) as Record<string, unknown>;
    const pending = STEPS.filter(step => !done[`${step.key}_request_id`]);
    if (!pending.length) return { status: 'requested' };

    const connectedAt = connection.connected_at ? Date.parse(connection.connected_at) : Date.now();
    if (Date.now() - connectedAt > SYNC_WINDOW_MS) {
      await this.connections.mergeSection(companyId, connectionId, 'coexistence_sync', { window: 'expired' });
      return { status: 'expired' };
    }

    const token = this.connections.decryptAccessToken(connection);
    let succeeded = 0;
    for (const step of pending) {
      try {
        const requestId = await this.graph.requestAppDataSync(connection.phone_number_id, step.syncType, token);
        await this.connections.mergeSection(companyId, connectionId, 'coexistence_sync', {
          [`${step.key}_request_id`]: requestId ?? 'accepted', [`${step.key}_requested_at`]: new Date().toISOString(), [`${step.key}_error`]: null,
        });
        succeeded++;
      } catch (error) {
        await this.connections.mergeSection(companyId, connectionId, 'coexistence_sync', {
          [`${step.key}_error`]: error instanceof Error ? error.message.slice(0, 200) : 'error',
        });
      }
    }
    return { status: succeeded === pending.length ? 'requested' : succeeded ? 'partial' : 'failed' };
  }
}
