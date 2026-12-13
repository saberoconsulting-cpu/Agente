import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { WhatsappEventContext, WhatsappEventHandler } from './whatsapp-event';
import type { WhatsappMessage, WhatsappService } from '../whatsapp.service';

/**
 * Customer messages and delivery receipts (the "messages" field), applied by the queue worker inside the owning tenant.
 * The WhatsApp service is resolved lazily because it also produces these events (it queues them), which would
 * otherwise be a circular dependency. Echoes and history never come here: they have their own handlers and never
 * reach the AI agent.
 */
@Injectable()
export class InboundMessageHandler implements WhatsappEventHandler {
  readonly fields = ['messages'] as const;
  constructor(private readonly modules: ModuleRef) {}

  private get service(): WhatsappService {
    // Imported lazily for the same reason: whatsapp.service imports the events module.
    const { WhatsappService: token } = require('../whatsapp.service') as typeof import('../whatsapp.service');
    return this.modules.get(token, { strict: false });
  }

  fallbackCompany(phoneNumberId: string) { return this.service.fallbackCompanyFor(phoneNumberId); }

  async handle(ctx: WhatsappEventContext) {
    const value = ctx.value as { metadata?: { phone_number_id?: string }; contacts?: { wa_id: string; profile?: { name?: string } }[]; messages?: any[]; statuses?: unknown[] };
    if (ctx.sentVoice) {
      if (ctx.sentVoice.company === ctx.companyId)
        await this.service.rememberVoice(ctx.companyId, ctx.sentVoice.message, ctx.sentVoice.media, value.metadata?.phone_number_id);
      return;
    }
    if (Array.isArray(value.statuses) && value.statuses.length) await this.service.applyReceipts(ctx.companyId, value.statuses);
    for (const raw of Array.isArray(value.messages) ? value.messages : []) {
      if (!raw?.id || !raw?.from) continue;
      const message: WhatsappMessage = {
        ...raw,
        phoneNumberId: value.metadata?.phone_number_id,
        contactName: value.contacts?.find(contact => contact.wa_id === raw.from)?.profile?.name?.slice(0, 150),
      };
      await this.service.receiveQueuedMessage(ctx.companyId, ctx.inboundEventId, message);
    }
  }
}
