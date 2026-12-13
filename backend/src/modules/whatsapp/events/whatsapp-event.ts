/** Payload of one Meta webhook change, as stored in the queue. */
export type WhatsappEventPayload = {
  field: string;
  /** entry.id: the WABA / Messaging account id. */
  entry_id?: string;
  /** entry.time (seconds). */
  time?: number;
  value: Record<string, any>;
  /** Id of the raw webhook delivery stored for audit (inbound messages link their message to it). */
  inbound_event_id?: string;
  /** Set only by our queue producer, never copied from the webhook value. */
  sentVoice?: { company: string; message: string; media: string };
};

export type WhatsappEventContext = {
  companyId: string;
  /** Connections of this company the event applies to: the one number, or every number of the WABA. Never empty. */
  connections: { id: string; phone_number_id: string; waba_id: string }[];
  field: string;
  entryId?: string;
  /** Seconds since epoch; falls back to the processing time. */
  time: number;
  value: Record<string, any>;
  inboundEventId?: string;
  sentVoice?: WhatsappEventPayload['sentVoice'];
};

/** One handler per kind of event (open/closed: a new Meta field is a new handler, nothing else changes). */
export interface WhatsappEventHandler {
  readonly fields: readonly string[];
  handle(context: WhatsappEventContext): Promise<void>;
  /**
   * Optional: the company for a number that has no connection row (the server-level number of a single-company install).
   * A handler that offers it also receives events with an empty connection list.
   */
  fallbackCompany?(phoneNumberId: string): string | null;
}

/** Nest token for the list of registered handlers. */
export const WHATSAPP_EVENT_HANDLERS = 'WHATSAPP_EVENT_HANDLERS';

/** Thrown when an event cannot be applied yet but probably will be (e.g. an edit that arrived before its message). The queue retries it. */
export class RetryableEventError extends Error {}
