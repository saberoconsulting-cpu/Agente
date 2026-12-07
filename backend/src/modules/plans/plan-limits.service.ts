import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { VISION_PLANS, VisionService } from '../ai-providers/vision.service';

export type Admission = { status: 'ok' | 'limit'; first?: boolean };

/** Monthly contact allowance per plan. A contact is a WhatsApp number that writes for the first time in the calendar month. */
@Injectable()
export class PlanLimitsService {
  private readonly logger = new Logger(PlanLimitsService.name);
  private readonly ready = new Set<string>();

  constructor(private readonly db: DatabaseService, private readonly vision: VisionService) {}

  private async ensureTables(companyId: string) {
    if (this.ready.has(companyId)) return;
    await this.db.query(`create table if not exists contact_usage(
      company_id text not null, month text not null, lead_id text not null, admitted boolean not null default true,
      created_at timestamptz not null default now(), primary key(company_id, month, lead_id))`);
    this.ready.add(companyId);
  }

  /**
   * Decides whether the agent attends this contact. Contacts already attended this month keep being attended;
   * once the allowance is used, new contacts are not (and `first` tells the caller to say so once). Never blocks on errors.
   */
  async admit(companyId: string, leadId: string): Promise<Admission> {
    try {
      const { plan, period } = await this.vision.planPeriod(companyId);
      const limit = VISION_PLANS[plan].contacts;
      if (!limit) return { status: 'ok' };
      await this.ensureTables(companyId);
      const known = await this.db.query<{ admitted: boolean }>('select admitted from contact_usage where company_id=$1 and month=$2 and lead_id=$3', [companyId, period, leadId]);
      if (known.rows[0]) return { status: known.rows[0].admitted ? 'ok' : 'limit', first: false };
      const created = await this.db.query<{ admitted: boolean }>(
        `insert into contact_usage(company_id,month,lead_id,admitted)
         select $1,$2,$3,(select count(*) from contact_usage where company_id=$1 and month=$2 and admitted) < $4
         on conflict do nothing returning admitted`, [companyId, period, leadId, limit]);
      if (!created.rows[0]) return this.admit(companyId, leadId);
      return created.rows[0].admitted ? { status: 'ok' } : { status: 'limit', first: true };
    } catch (error) {
      this.logger.warn(`Contact allowance not checked: ${error instanceof Error ? error.message.slice(0, 120) : 'unknown error'}`);
      return { status: 'ok' };
    }
  }

  async usage(companyId: string) {
    const vision = await this.vision.status(companyId);
    const { plan, period } = await this.vision.planPeriod(companyId);
    await this.ensureTables(companyId);
    const counts = await this.db.query<{ attended: number; waiting: number }>(
      `select count(*) filter (where admitted)::int as attended, count(*) filter (where not admitted)::int as waiting
       from contact_usage where company_id=$1 and month=$2`, [companyId, period]);
    const limit = VISION_PLANS[plan].contacts;
    // The catalog table only exists once a company opens its catalog.
    const photos = await this.db.query<{ total: number }>('select count(*)::int as total from catalog_products where company_id=$1 and image_url is not null', [companyId]).then(result => result.rows[0]?.total ?? 0).catch(() => 0);
    return {
      plan, plan_label: VISION_PLANS[plan].label, period,
      contacts: { used: counts.rows[0]?.attended ?? 0, limit: limit || null, not_attended: counts.rows[0]?.waiting ?? 0 },
      images: { used: vision.platform_used, limit: vision.monthly_limit, own_key: vision.has_own_key },
      catalog_photos: { used: photos, limit: VISION_PLANS[plan].catalogPhotos },
    };
  }
}
