import { randomUUID } from 'crypto';
import { DatabaseService } from '../database/database.service';
import type { PlatformService } from './platform.service';
import type { StoredMessage } from './message-store.service';

export type NewMessage = Omit<StoredMessage, 'id'> & { id?: string };

/** Message writes beyond a single insert. One contract, one implementation per store, so callers never branch on PostgreSQL vs MongoDB. */
export interface MessageMutations {
  /** Replaces the text of an already stored message. Returns false when the message is not stored. */
  amend(companyId: string, providerMessageId: string, textBody: string): Promise<boolean>;
  /** Inserts many messages, ignoring ones already stored. Returns the provider ids that were new. */
  saveMany(messages: NewMessage[]): Promise<string[]>;
}

const BATCH = 500;

function chunks<T>(items: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export class PostgresMessageMutations implements MessageMutations {
  constructor(private readonly db: DatabaseService) {}

  async amend(companyId: string, providerMessageId: string, textBody: string) {
    const result = await this.db.query('update messages set text_body=$3 where company_id=$1 and provider_message_id=$2', [companyId, providerMessageId, textBody]);
    return !!result.rowCount;
  }

  async saveMany(messages: NewMessage[]) {
    const inserted: string[] = [];
    for (const batch of chunks(messages.filter(message => message.providerMessageId), BATCH)) {
      const params: unknown[] = [];
      const rows = batch.map(message => {
        const first = params.length + 1;
        params.push(message.id || randomUUID(), message.companyId, message.conversationId, message.providerMessageId, message.direction, message.messageType,
          message.textBody ?? null, JSON.stringify({ provider: message.rawPayload ?? null, _sabero: message.presentation }), message.inboundEventId ?? null, message.createdAt || null);
        const slots = Array.from({ length: 10 }, (_, offset) => '$' + (first + offset));
        slots[9] = `coalesce(${slots[9]}::timestamptz,now())`;
        return `(${slots.join(',')})`;
      });
      const result = await this.db.query<{ provider_message_id: string }>(
        `insert into messages(id,company_id,conversation_id,provider_message_id,direction,message_type,text_body,raw_payload,inbound_event_id,created_at)
         values ${rows.join(',')} on conflict(provider_message_id) do nothing returning provider_message_id`, params);
      inserted.push(...result.rows.map(row => row.provider_message_id));
    }
    return inserted;
  }
}

export class PlatformMessageMutations implements MessageMutations {
  constructor(private readonly platform: PlatformService) {}

  async amend(_companyId: string, providerMessageId: string, textBody: string) {
    return (await this.platform.request<{ amended: boolean }>('POST', '/v1/messages/amend', { providerMessageId, textBody })).amended;
  }

  async saveMany(messages: NewMessage[]) {
    const inserted: string[] = [];
    for (const batch of chunks(messages.filter(message => message.providerMessageId), BATCH)) {
      const body = { messages: batch.map(message => ({ ...message, id: message.id || randomUUID() })) };
      inserted.push(...(await this.platform.request<{ insertedProviderIds: string[] }>('POST', '/v1/messages/bulk', body)).insertedProviderIds);
    }
    return inserted;
  }
}
