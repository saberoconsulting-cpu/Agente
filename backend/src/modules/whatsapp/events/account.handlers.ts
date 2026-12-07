import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { AuditService } from '../../audit/audit.service';
import { WhatsappConnectionsService } from '../whatsapp-connections.service';
import { WhatsappAccountStateRepository } from './account-state.repository';
import { WhatsappEventContext, WhatsappEventHandler } from './whatsapp-event';

/**
 * Records one account-level fact on every connection the event applies to (a WABA can hold several numbers) and writes
 * one audit entry, only when the change was actually new. Shared by the handlers below (DRY).
 */
@Injectable()
export class AccountStateRecorder {
  constructor(private readonly state: WhatsappAccountStateRepository, private readonly audit: AuditService) {}

  async record(ctx: WhatsappEventContext, key: string, value: Record<string, unknown> & { event_key: string }, auditAction?: string) {
    const stamped = { ...value, event_time: ctx.time };
    let applied = false;
    for (const connection of ctx.connections) {
      applied = (await this.state.apply(ctx.companyId, connection.id, key, stamped)) || applied;
    }
    if (applied && auditAction) {
      await this.audit.record({ companyId: ctx.companyId, actorType: 'system', action: auditAction, resourceType: 'whatsapp_connection',
        resourceId: ctx.connections[0]?.id, metadata: { waba_id: ctx.entryId ?? ctx.connections[0]?.waba_id, ...value } });
    }
    return applied;
  }
}

/** account_update: connection lifecycle (partner removed, offboarded/reconnected) and Meta restrictions, violations and bans. */
@Injectable()
export class AccountUpdateHandler implements WhatsappEventHandler {
  readonly fields = ['account_update'] as const;
  private readonly logger = new Logger(AccountUpdateHandler.name);
  constructor(private readonly recorder: AccountStateRecorder, private readonly connections: WhatsappConnectionsService, private readonly audit: AuditService) {}

  async handle(ctx: WhatsappEventContext) {
    const event = String(ctx.value.event || '');
    const key = `${ctx.time}:${event}`;
    switch (event) {
      case 'PARTNER_REMOVED': {
        // The customer removed Sabero (or left Coexistence). Only our access is switched off; the number stays recoverable in Meta and in the ledger.
        const reason = String(ctx.value.disconnection_info?.reason || 'PARTNER_REMOVED');
        for (const connection of ctx.connections) {
          await this.connections.markDisabled(ctx.companyId, connection.id, reason);
          await this.audit.record({ companyId: ctx.companyId, actorType: 'system', action: 'whatsapp.connection.partner_removed', resourceType: 'whatsapp_connection',
            resourceId: connection.id, metadata: { reason, initiated_by: ctx.value.disconnection_info?.initiated_by ?? null } });
        }
        return;
      }
      case 'ACCOUNT_OFFBOARDED':
      case 'ACCOUNT_RECONNECTED':
        // Meta restores the same accounts by itself after a device change; sends fail meanwhile. Nothing is deleted or re-registered.
        await this.recorder.record(ctx, 'coexistence', { event_key: key, state: event === 'ACCOUNT_OFFBOARDED' ? 'offboarded' : 'connected' }, `whatsapp.connection.${event.toLowerCase()}`);
        return;
      case 'ACCOUNT_RESTRICTION': {
        const items = (Array.isArray(ctx.value.restriction_info) ? ctx.value.restriction_info : []).slice(0, 20)
          .map((item: Record<string, unknown>) => ({ type: String(item.restriction_type ?? ''), expires_at: Number(item.expiration) || null, remediation: typeof item.remediation === 'string' ? item.remediation.slice(0, 500) : null }));
        await this.recorder.record(ctx, 'restrictions', { event_key: key, items }, 'whatsapp.account.restricted');
        return;
      }
      case 'ACCOUNT_VIOLATION':
        await this.recorder.record(ctx, 'violation', { event_key: key, type: String(ctx.value.violation_info?.violation_type ?? 'UNKNOWN') }, 'whatsapp.account.violation');
        return;
      case 'DISABLED_UPDATE':
        await this.recorder.record(ctx, 'ban', { event_key: key, state: String(ctx.value.ban_info?.waba_ban_state ?? 'UNKNOWN'), date: String(ctx.value.ban_info?.waba_ban_date ?? '') }, 'whatsapp.account.ban_update');
        return;
      default:
        this.logger.debug(`account_update ${event || 'without event'} has no handler`);
    }
  }
}

/** business_capability_update: messaging and phone-number limits of the account. Accepts both documented spellings of the tier. */
@Injectable()
export class BusinessCapabilityHandler implements WhatsappEventHandler {
  readonly fields = ['business_capability_update'] as const;
  constructor(private readonly recorder: AccountStateRecorder) {}

  async handle(ctx: WhatsappEventContext) {
    const tier = ctx.value.max_daily_conversations_per_business;
    await this.recorder.record(ctx, 'capability', {
      event_key: `${ctx.time}`,
      daily_conversations_tier: tier == null ? null : String(tier),
      max_phone_numbers: ctx.value.max_phone_numbers_per_waba ?? ctx.value.max_phone_numbers_per_business ?? null,
    }, 'whatsapp.account.capability_update');
  }
}

/** payment_configuration_update: Payments API gateway connected / disconnected / active. The merchant id is never stored. */
@Injectable()
export class PaymentConfigurationHandler implements WhatsappEventHandler {
  readonly fields = ['payment_configuration_update'] as const;
  constructor(private readonly recorder: AccountStateRecorder) {}

  async handle(ctx: WhatsappEventContext) {
    const v = ctx.value;
    const updated = Number(v.updated_timestamp) || ctx.time;
    await this.recorder.record({ ...ctx, time: updated }, 'payment', {
      event_key: `${updated}:${v.status}`, status: String(v.status ?? ''), provider: String(v.provider_name ?? ''), configuration: String(v.configuration_name ?? '').slice(0, 100),
    }, 'whatsapp.account.payment_update');
  }
}

/** template_category_update: Meta changed (or will change in 24 h) the category of a template, which affects its price. Handles both documented shapes. */
@Injectable()
export class TemplateCategoryHandler implements WhatsappEventHandler {
  readonly fields = ['template_category_update'] as const;
  constructor(private readonly recorder: AccountStateRecorder) {}

  async handle(ctx: WhatsappEventContext) {
    const v = ctx.value;
    const impending = v.correct_category !== undefined && v.previous_category === undefined;
    await this.recorder.record(ctx, 'template_category', {
      event_key: `${ctx.time}:${v.message_template_id}:${v.new_category}:${v.correct_category ?? v.previous_category ?? ''}`,
      template: String(v.message_template_name ?? ''), language: String(v.message_template_language ?? ''),
      from: String((impending ? v.new_category : v.previous_category) ?? ''), to: String((impending ? v.correct_category : v.new_category) ?? ''),
      status: impending ? 'scheduled' : 'applied',
    }, 'whatsapp.template.category_update');
  }
}

/**
 * Fields Meta can deliver but whose payload is not documented in the pages we could verify
 * (business_status_update, account_settings_update, template_correct_category_detection). They are kept as a marker only:
 * no behaviour is guessed from an unknown shape. When Meta documents them, add a dedicated handler.
 */
@Injectable()
export class UndocumentedEventHandler implements WhatsappEventHandler {
  readonly fields = ['business_status_update', 'account_settings_update', 'template_correct_category_detection'] as const;
  constructor(private readonly recorder: AccountStateRecorder) {}

  async handle(ctx: WhatsappEventContext) {
    const digest = createHash('sha256').update(JSON.stringify(ctx.value)).digest('hex').slice(0, 16);
    await this.recorder.record(ctx, `received_${ctx.field}`, { event_key: digest, received_at: new Date().toISOString() });
  }
}
