import { Injectable, Logger, Optional } from '@nestjs/common';
import { WhatsappAssetRegistry } from '../whatsapp/whatsapp-asset-registry.service';
import { DatabaseService } from '../database/database.service';
import { PlatformService } from '../platform/platform.service';

/** Stages that mean the conversation never moved forward. A contact in any other stage, or with a meeting, is a real customer and is kept. */
export const EARLY_STAGES = ['nuevo', 'calificado', 'interesado', 'seguimiento', 'perdido'];
const BATCH = 300;
const EVERY_MS = 6 * 3600 * 1000;

/**
 * Keeps the database free of stale data: once a month is over, contacts from before this month that never advanced
 * (no meeting, no proposal, no sale) and had no activity this month are deleted completely, with their messages and opportunities.
 */
@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);
  private readonly lastRun = new Map<string, number>();
  constructor(private readonly db: DatabaseService, private readonly platform: PlatformService, @Optional() private readonly waRegistry?: WhatsappAssetRegistry) {}

  /** Runs at most every few hours per company; safe to call often. */
  async purgeIfDue(companyId: string) {
    if (Date.now() - (this.lastRun.get(companyId) || 0) < EVERY_MS) return 0;
    this.lastRun.set(companyId, Date.now());
    await this.waRegistry?.purgeExpired().catch(() => this.logger.warn('WhatsApp ledger retention failed'));
    return this.purgeStaleContacts(companyId);
  }

  async purgeStaleContacts(companyId: string) {
    let total = 0;
    for (let round = 0; round < 20; round++) {
      const result = await this.db.query<{ removed: number; conversation_ids: string[] }>(
        `with stale as (
           select l.id, l.whatsapp_number from leads l
           where l.company_id = $1
             and greatest(l.updated_at,
               coalesce((select max(c.updated_at) from conversations c where c.lead_id = l.id), l.updated_at),
               coalesce((select max(m.created_at) from messages m join conversations c on c.id = m.conversation_id where c.lead_id = l.id), l.updated_at),
               coalesce((select max(o.last_activity_at) from opportunities o where o.lead_id = l.id), l.updated_at)) < date_trunc('month', now())
             and not exists (select 1 from opportunities o where o.lead_id = l.id and o.stage <> all($2::text[]))
             and not exists (select 1 from meetings t where t.lead_id = l.id and t.status = 'booked')
           order by l.updated_at limit $3),
         convs as (select c.id from conversations c where c.company_id = $1 and c.lead_id in (select id from stale)),
         d_opp as (delete from opportunities where company_id = $1 and lead_id in (select id from stale)),
         d_brief as (delete from opportunity_briefs where company_id = $1 and lead_id in (select id from stale)),
         d_follow as (delete from followups where company_id = $1 and lead_id in (select id from stale)),
         d_meet as (delete from meetings where company_id = $1 and lead_id in (select id from stale)),
         d_media as (delete from contact_media where company_id = $1 and lead_id in (select id from stale)),
         d_req as (delete from contact_outbound_requests where company_id = $1 and lead_id in (select id from stale)),
         d_ref as (delete from knowledge_references where company_id = $1 and conversation_id in (select id from convs)),
         d_msg as (delete from messages where company_id = $1 and conversation_id in (select id from convs)),
         d_out as (delete from outbound_messages where company_id = $1 and recipient in (select whatsapp_number from stale)),
         d_conv as (delete from conversations where company_id = $1 and id in (select id from convs)),
         d_lead as (delete from leads where company_id = $1 and id in (select id from stale) returning id)
         select (select count(*) from d_lead)::int as removed, array(select id from convs) as conversation_ids`,
        [companyId, EARLY_STAGES, BATCH]);
      const row = result.rows[0];
      if (!row?.removed) break;
      total += row.removed;
      if (this.platform.mongo && row.conversation_ids?.length) {
        await this.platform.request('POST', '/v1/messages/purge', { conversationIds: row.conversation_ids }).catch(() => this.logger.warn('Messages in the platform could not be purged now; they are retried next time'));
      }
      if (row.removed < BATCH) break;
    }
    if (total) this.logger.log(`Deleted ${total} stale contacts for ${companyId}`);
    return total;
  }
}
