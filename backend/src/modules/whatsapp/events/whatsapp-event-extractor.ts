import { createHash } from 'crypto';
import { NewEvent } from './whatsapp-event-queue';

/**
 * Splits a Meta webhook body into one queue event per change of the given fields. Pure and deterministic: the same
 * delivery always yields the same key, which is what makes redelivery idempotent.
 */
export function extractEvents(body: unknown, fields: ReadonlySet<string>, extras: Record<string, unknown> = {}): NewEvent[] {
  const events: NewEvent[] = [];
  const root = body as { entry?: any[]; history?: unknown; metadata?: unknown } | null;
  const push = (field: string, entryId: string | undefined, time: number | undefined, value: Record<string, any>, identity?: string) => {
    // An inbound message is identified by its own id, so redelivery inside a differently grouped body is still the same event.
    const key = createHash('sha256').update(identity ?? `${field}|${entryId ?? ''}|${time ?? ''}|${JSON.stringify(value)}`).digest('hex');
    events.push({
      event_key: key, field, waba_id: entryId ?? null, phone_number_id: typeof value?.metadata?.phone_number_id === 'string' ? value.metadata.phone_number_id : null,
      event_time: time ?? null, payload: { field, entry_id: entryId, time, value, ...extras },
    });
  };
  if (!root || typeof root !== 'object') return events;
  // Meta's own example of the "history declined" notice has no entry/changes wrapper; accept it too.
  if (!root.entry && root.history && root.metadata && fields.has('history')) push('history', undefined, undefined, root as Record<string, any>);
  for (const entry of Array.isArray(root.entry) ? root.entry : []) {
    const time = Number(entry?.time);
    for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
      if (change?.field === 'messages' && fields.has('messages') && change.value && typeof change.value === 'object') {
        const entryId = typeof entry.id === 'string' ? entry.id : undefined;
        const at = Number.isFinite(time) ? time : undefined;
        const { messages, statuses, ...rest } = change.value;
        // One event per message: each is processed, retried and de-duplicated on its own.
        for (const message of Array.isArray(messages) ? messages : []) {
          if (message?.id && message?.from) push('messages', entryId, at, { ...rest, messages: [message] }, `message|${message.id}`);
        }
        if (Array.isArray(statuses) && statuses.length) push('messages', entryId, at, { ...rest, statuses });
        continue;
      }
      if (typeof change?.field === 'string' && fields.has(change.field) && change.value && typeof change.value === 'object') {
        push(change.field, typeof entry.id === 'string' ? entry.id : undefined, Number.isFinite(time) ? time : undefined, change.value);
      }
    }
  }
  return events;
}
