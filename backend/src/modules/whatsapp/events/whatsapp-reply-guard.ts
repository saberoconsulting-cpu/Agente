import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';

const POSTGRES_UNDEFINED_TABLE = '42P01';

/**
 * "Reply at most once" for an inbound message. The claim is a single atomic insert in the shared database, so two
 * workers, a retry of the queue event or a redelivered webhook can never both start the automatic reply.
 * A claim is released only when the failure happened before anything was sent, so a retry can answer; once a reply may
 * have gone out the claim stays and the message is never answered again.
 */
@Injectable()
export class WhatsappReplyGuard {
  private readonly logger = new Logger(WhatsappReplyGuard.name);
  constructor(private readonly db: DatabaseService) {}

  async claim(providerMessageId: string, companyId: string): Promise<boolean> {
    try {
      const result = await this.db.sharedQuery('insert into whatsapp_reply_claims(provider_message_id, company_id) values($1,$2) on conflict do nothing', [providerMessageId, companyId]);
      return (result.rowCount ?? 0) > 0;
    } catch (error) {
      if ((error as { code?: string })?.code !== POSTGRES_UNDEFINED_TABLE) throw error;
      this.logger.warn('whatsapp_reply_claims is missing; duplicate-reply protection is limited to message storage. Run db:migrate:shared.');
      return true;
    }
  }

  async release(providerMessageId: string) {
    await this.db.sharedQuery('delete from whatsapp_reply_claims where provider_message_id = $1', [providerMessageId]).catch(() => undefined);
  }

  purge(days = 30) {
    return this.db.sharedQuery('delete from whatsapp_reply_claims where claimed_at < now() - make_interval(days => $1)', [days]).then(r => r.rowCount ?? 0);
  }
}
