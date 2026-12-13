import { createHash } from 'crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { TenantService } from '../../tenancy/tenant.service';
import { tenantContext } from '../../tenancy/tenant-context';
import { WhatsappConnectionsService } from '../whatsapp-connections.service';
import { WHATSAPP_EVENT_HANDLERS, WhatsappEventHandler, WhatsappEventPayload } from './whatsapp-event';
import { extractEvents } from './whatsapp-event-extractor';
import { QueuedEvent, WhatsappEventQueue } from './whatsapp-event-queue';

const POSTGRES_UNDEFINED_TABLE = '42P01';

/**
 * Receives the webhook fields that are not inbound messages, queues them, and later applies them with the matching
 * handler inside the owning tenant. Queueing is a single insert, so the webhook answers Meta immediately whatever the
 * load; processing is retried with backoff and is idempotent (event key + idempotent handlers).
 */
@Injectable()
export class WhatsappEventsService {
  private readonly logger = new Logger(WhatsappEventsService.name);
  private readonly handlers = new Map<string, WhatsappEventHandler>();

  constructor(
    private readonly queue: WhatsappEventQueue,
    private readonly connections: WhatsappConnectionsService,
    private readonly tenants: TenantService,
    @Inject(WHATSAPP_EVENT_HANDLERS) handlers: WhatsappEventHandler[],
  ) {
    for (const handler of handlers) for (const field of handler.fields) this.handlers.set(field, handler);
  }

  handles(field: string) { return this.handlers.has(field); }

  /** Webhook side. Throws if the event could not be stored, so Meta redelivers it (it retries for up to 7 days). */
  async ingest(body: unknown, extras: { inbound_event_id?: string } = {}): Promise<number> {
    const events = extractEvents(body, new Set(this.handlers.keys()), extras);
    if (!events.length) return 0;
    try {
      return await this.queue.enqueue(events);
    } catch (error) {
      if ((error as { code?: string })?.code !== POSTGRES_UNDEFINED_TABLE) throw error;
      // The shared queue table is not installed yet (migration not applied): keep the webhook working by processing inline.
      this.logger.warn('whatsapp_event_queue is missing; processing events inline. Run db:migrate:shared.');
      for (const event of events) await this.process(event.payload as WhatsappEventPayload, event.phone_number_id ?? null, event.waba_id ?? null);
      return events.length;
    }
  }

  async queueSentVoice(company: string, phone: string, contact: string, message: string, media: string) {
    // Use the same FIFO key as the customer's next message. Only IDs go into this queue.
    await this.queue.enqueue([{
      event_key: createHash('sha256').update(JSON.stringify(['sentVoice',company,message])).digest('hex'),
      field: 'messages', phone_number_id: phone, payload: {
        field: 'messages', sentVoice: {company,message,media},
        value: {metadata:{phone_number_id:phone}, messages:[{from:contact,type:'audio'}]},
      },
    }]);
  }

  /** Worker side: claims a batch and processes it with bounded concurrency. Returns how many events were claimed. */
  async drain(batch = 50, concurrency = 8, audioOnly?: boolean): Promise<number> {
    const claimed = await this.queue.claim(batch, audioOnly);
    let next = 0;
    const lane = async () => {
      while (next < claimed.length) await this.settle(claimed[next++]);
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, claimed.length) }, lane));
    return claimed.length;
  }

  private async settle(event: QueuedEvent) {
    try {
      await this.process(event.payload as WhatsappEventPayload, event.phone_number_id, event.waba_id);
      await this.queue.complete(event.id);
    } catch (error) {
      // Never log the payload: it holds customer messages. The field and ids are enough to investigate.
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Event ${event.field} (attempt ${event.attempts}) failed: ${message.slice(0, 200)}`);
      await this.queue.fail(event.id, event.attempts, message);
    }
  }

  /** Applies one event in the tenant that owns the number/WABA. Events for unknown numbers are dropped. */
  async process(event: WhatsappEventPayload, phoneNumberId: string | null, wabaId: string | null) {
    const handler = this.handlers.get(event.field);
    if (!handler) return;
    const asset = phoneNumberId ? { phoneNumberId } : { wabaId: wabaId ?? undefined };
    const companyId = (await this.connections.resolveEventCompany(asset)) ?? (phoneNumberId ? handler.fallbackCompany?.(phoneNumberId) ?? null : null);
    if (!companyId) {
      this.logger.debug(`${event.field} ignored: the number is not connected to any company`);
      return;
    }
    await this.tenants.ensure(companyId);
    await tenantContext.run({ companyId }, async () => {
      const connections = await this.connections.listByAsset(companyId, asset);
      if (!connections.length && !handler.fallbackCompany) return;
      await handler.handle({
        companyId, connections: connections.map(({ id, phone_number_id, waba_id }) => ({ id, phone_number_id, waba_id })),
        field: event.field, entryId: event.entry_id, time: event.time ?? Math.floor(Date.now() / 1000), value: event.value, inboundEventId: event.inbound_event_id,
        ...(event.sentVoice ? { sentVoice: event.sentVoice } : {}),
      });
      if (phoneNumberId) await this.connections.markActivity(companyId, phoneNumberId);
    });
  }

  /** Retention of finished queue rows. */
  purge() { return this.queue.purge(); }
}
