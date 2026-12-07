import { Injectable, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TenantService } from '../tenancy/tenant.service';
import { ClaimDecision, RegistryEntry, evaluateClaim } from './whatsapp-onboarding-plan';

const RETENTION_DAYS = 180;

/**
 * Platform-level ledger of WhatsApp numbers. It lives in the shared database, outside any tenant, so a number's
 * history survives the deletion of the company that used it. It never stores tokens, messages or contacts.
 */
@Injectable()
export class WhatsappAssetRegistry {
  constructor(private readonly db: DatabaseService, @Optional() private readonly tenants?: TenantService) {}

  async find(phoneNumberId: string): Promise<RegistryEntry | null> {
    const { rows } = await this.db.sharedQuery<RegistryEntry>(
      `select phone_number_id, waba_id, owner_company_id, status from whatsapp_asset_registry where phone_number_id = $1`,
      [phoneNumberId]);
    return rows[0] || null;
  }

  /**
   * Company that actively owns a number or WABA, from one indexed lookup. Null when unknown or ambiguous (several
   * companies share a WABA id), in which case callers verify against the tenants instead of trusting the ledger.
   */
  async ownerCompany(asset: { phoneNumberId?: string; wabaId?: string }): Promise<string | null> {
    if (!asset.phoneNumberId && !asset.wabaId) return null;
    const { rows } = asset.phoneNumberId
      ? await this.db.sharedQuery<{ owner_company_id: string }>(
          `select owner_company_id from whatsapp_asset_registry where phone_number_id = $1 and status = 'active' and owner_company_id is not null`, [asset.phoneNumberId])
      : await this.db.sharedQuery<{ owner_company_id: string }>(
          `select distinct owner_company_id from whatsapp_asset_registry where waba_id = $1 and status = 'active' and owner_company_id is not null limit 2`, [asset.wabaId]);
    return rows.length === 1 ? rows[0].owner_company_id : null;
  }

  async decide(phoneNumberId: string, companyId: string): Promise<{ decision: ClaimDecision; entry: RegistryEntry | null }> {
    const entry = await this.find(phoneNumberId);
    const alive = entry?.owner_company_id ? await this.companyAlive(entry.owner_company_id) : false;
    return { decision: evaluateClaim(entry, companyId, alive), entry };
  }

  async companyAlive(companyId: string) {
    if (!this.tenants) return true; // without routing information, never assume an owner is gone
    if (companyId === this.tenants.defaultCompanyId) return true;
    return (await this.tenants.activeCompanyIds()).includes(companyId);
  }

  /** Records (idempotently) that a company now holds the number. Keeps who held it before. */
  async claim(input: { phoneNumberId: string; wabaId: string; companyId: string; displayPhoneNumber?: string | null;
    verifiedName?: string | null; mode?: string | null }) {
    await this.db.sharedQuery(
      `insert into whatsapp_asset_registry (phone_number_id, waba_id, owner_company_id, status, display_phone_number,
         verified_name, signup_mode, claimed_at)
       values ($1,$2,$3,'active',$4,$5,$6,now())
       on conflict (phone_number_id) do update set
         waba_id = excluded.waba_id,
         previous_company_ids = case when whatsapp_asset_registry.owner_company_id is not null
           and whatsapp_asset_registry.owner_company_id <> excluded.owner_company_id
           then array_append(whatsapp_asset_registry.previous_company_ids, whatsapp_asset_registry.owner_company_id)
           else whatsapp_asset_registry.previous_company_ids end,
         owner_company_id = excluded.owner_company_id, status = 'active',
         display_phone_number = coalesce(excluded.display_phone_number, whatsapp_asset_registry.display_phone_number),
         verified_name = coalesce(excluded.verified_name, whatsapp_asset_registry.verified_name),
         signup_mode = coalesce(excluded.signup_mode, whatsapp_asset_registry.signup_mode),
         claimed_at = now(), released_at = null, orphaned_at = null, retention_until = null, updated_at = now()`,
      [input.phoneNumberId, input.wabaId, input.companyId, input.displayPhoneNumber ?? null, input.verifiedName ?? null, input.mode ?? null]);
  }

  /** The company disconnected the number on purpose. It stays recoverable until the retention window ends. */
  async release(companyId: string, phoneNumberId: string) {
    await this.db.sharedQuery(
      `update whatsapp_asset_registry set status='released', released_at=now(),
         retention_until = now() + make_interval(days => $3), updated_at=now()
       where phone_number_id=$1 and owner_company_id=$2 and status='active'`,
      [phoneNumberId, companyId, RETENTION_DAYS]);
  }

  /** The company is being deleted: its numbers become recoverable instead of vanishing. Safe to repeat. */
  async orphanCompany(companyId: string) {
    const { rowCount } = await this.db.sharedQuery(
      `update whatsapp_asset_registry set status='orphaned', orphaned_at=now(),
         retention_until = now() + make_interval(days => $2), updated_at=now()
       where owner_company_id=$1 and status='active'`, [companyId, RETENTION_DAYS]);
    return rowCount ?? 0;
  }

  /** Drops expired, ownerless entries (retention policy). Active numbers are never touched. */
  async purgeExpired() {
    const { rowCount } = await this.db.sharedQuery(
      `delete from whatsapp_asset_registry where status in ('released','orphaned') and retention_until < now()`);
    return rowCount ?? 0;
  }
}
