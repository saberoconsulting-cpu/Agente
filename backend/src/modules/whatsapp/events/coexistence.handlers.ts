import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { MessageStore } from '../../platform/message-store.service';
import { parseEchoes, parseHistory, parseStateSync } from '../whatsapp-coexistence.parsers';
import { WhatsappConnectionsService } from '../whatsapp-connections.service';
import { ensureLeadConversation } from '../whatsapp-conversation';
import { RetryableEventError, WhatsappEventContext, WhatsappEventHandler } from './whatsapp-event';
import { MirroredMessageWriter } from './mirrored-message.writer';

/** An edit or deletion can reach us before the message it refers to; retry for this long, then give up (the message predates the connection). */
const AMEND_GRACE_SECONDS = 600;

/** smb_message_echoes: messages the business sent from the WhatsApp Business app, plus their edits and deletions. */
@Injectable()
export class MessageEchoHandler implements WhatsappEventHandler {
  readonly fields = ['smb_message_echoes'] as const;
  constructor(private readonly writer: MirroredMessageWriter, private readonly messages: MessageStore) {}

  async handle({ companyId, value, time }: WhatsappEventContext) {
    const echoes = parseEchoes(value);
    await this.writer.write(companyId, echoes.flatMap(echo => echo.kind === 'message' ? [echo.message] : []), 'echo');
    let missing = 0;
    for (const echo of echoes) {
      if (echo.kind === 'message' || (echo.kind === 'edit' && echo.text === null)) continue;
      const text = echo.kind === 'revoke' ? '[Mensaje eliminado desde el celular]' : echo.text!;
      if (!(await this.messages.amend(companyId, echo.originalId, text))) missing++;
    }
    if (missing && Date.now() / 1000 - time < AMEND_GRACE_SECONDS) throw new RetryableEventError('The edited or deleted message is not stored yet');
  }
}

/** history: chat history chunks of the 180 days before onboarding (customer consent is given on the phone). */
@Injectable()
export class HistoryHandler implements WhatsappEventHandler {
  readonly fields = ['history'] as const;
  private readonly logger = new Logger(HistoryHandler.name);
  constructor(private readonly writer: MirroredMessageWriter, private readonly connections: WhatsappConnectionsService) {}

  async handle({ companyId, connections, value }: WhatsappEventContext) {
    const parsed = parseHistory(value, value.metadata?.display_phone_number);
    const connection = connections[0];
    if (parsed.declined) {
      // Not an error: the customer chose not to share. The connection keeps working.
      await this.connections.mergeSection(companyId, connection.id, 'coexistence_sync', { history: 'declined', history_updated_at: new Date().toISOString() });
      return;
    }
    const stored = await this.writer.write(companyId, parsed.messages, 'history');
    if (parsed.progress !== undefined) {
      await this.connections.mergeSection(companyId, connection.id, 'coexistence_sync', {
        history: parsed.progress >= 100 ? 'complete' : 'in_progress', history_progress: parsed.progress, history_updated_at: new Date().toISOString(),
      });
    }
    this.logger.log(`History chunk for ${companyId}: ${stored}/${parsed.messages.length} new messages`);
  }
}

/** smb_app_state_sync: contacts added, edited or removed in the WhatsApp Business app. */
@Injectable()
export class ContactSyncHandler implements WhatsappEventHandler {
  readonly fields = ['smb_app_state_sync'] as const;
  constructor(private readonly db: DatabaseService) {}

  async handle({ companyId, value }: WhatsappEventContext) {
    // Removing a contact in the phone app never deletes the Sabero lead or its conversation.
    for (const contact of parseStateSync(value)) {
      if (contact.action === 'add') await ensureLeadConversation(this.db, companyId, contact.phone, contact.name);
    }
  }
}
