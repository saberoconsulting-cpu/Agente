import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { EventsService } from '../../events/events.service';
import { MessageStore } from '../../platform/message-store.service';
import { ParsedMessage } from '../whatsapp-coexistence.parsers';
import { ensureLeadConversation } from '../whatsapp-conversation';

export const APP_SENDER_NAME = 'App WhatsApp Business';

/**
 * Writes messages that happened outside Sabero (sent from the phone app, or imported history) into the CRM.
 * One lead/conversation lookup per contact and one bulk insert per batch, on PostgreSQL or MongoDB alike. Keyed by
 * Meta's message id, so a message seen twice (retries, overlapping chunks, or already sent through Sabero) is stored once.
 */
@Injectable()
export class MirroredMessageWriter {
  constructor(private readonly db: DatabaseService, private readonly messages: MessageStore, private readonly events: EventsService) {}

  /** Returns how many messages were new. */
  async write(companyId: string, parsed: ParsedMessage[], source: 'echo' | 'history'): Promise<number> {
    if (!parsed.length) return 0;
    const conversations = new Map<string, { leadId: string; conversationId: string }>();
    for (const phone of new Set(parsed.map(message => message.contactPhone))) {
      conversations.set(phone, await ensureLeadConversation(this.db, companyId, phone));
    }
    const inserted = new Set(await this.messages.saveMany(parsed.map(message => ({
      companyId, conversationId: conversations.get(message.contactPhone)!.conversationId, providerMessageId: message.id,
      direction: message.direction, messageType: message.type, textBody: message.text, rawPayload: message.raw, createdAt: message.timestamp,
      presentation: message.direction === 'outbound'
        ? { sender: 'human' as const, sender_name: APP_SENDER_NAME, ...(message.attachment ? { attachment: message.attachment } : {}) }
        : { sender: 'contact' as const, ...(message.attachment ? { attachment: message.attachment } : {}) },
    }))));
    // Only genuinely new phone-app messages raise a CRM event. Neither source ever reaches the AI agent.
    if (source === 'echo') {
      for (const message of parsed.filter(item => inserted.has(item.id))) {
        await this.events.record({ companyId, eventType: 'message.sent', aggregateType: 'whatsapp', aggregateId: message.id,
          payload: { recipient: message.contactPhone, sender: 'whatsapp_business_app', lead_id: conversations.get(message.contactPhone)!.leadId } });
      }
    }
    return inserted.size;
  }
}
