import type { ReportedIds } from './whatsapp-recovery-ticket';

export type MetaIdSource = 'graph_verified' | 'reported_by_embedded_signup';

export type StoredMetaIds = {
  waba_id: string;
  phone_number_id: string;
  messaging_account_id?: string;
  waac_ids?: string[];
  business_id?: string;
  /** Where each id comes from. Ids are never derived from one another: an id is stored only if Meta gave it. */
  sources: Record<string, MetaIdSource>;
};

const numeric = (value: unknown): string | undefined => (typeof value === 'string' && /^\d+$/.test(value) ? value : undefined);

/**
 * The identifiers of a connection and how far each can be trusted.
 * - waba_id and phone_number_id were read from Graph with the customer's own token (the phone is listed under that account).
 * - messaging_account_id, waac_ids and business_id are what Embedded Signup reported; Meta documents no Graph read for
 *   them yet, so they are kept as reported and labelled that way. The messaging account id is stored only when Meta
 *   itself named it for this account (no assumed WABA = messaging account equivalence).
 */
export function buildMetaIds(verified: { wabaId: string; phoneNumberId: string }, reported?: ReportedIds): StoredMetaIds {
  const ids: StoredMetaIds = {
    waba_id: verified.wabaId, phone_number_id: verified.phoneNumberId,
    sources: { waba_id: 'graph_verified', phone_number_id: 'graph_verified' },
  };
  const messaging = reported?.messaging_account_ids.find(id => id === verified.wabaId);
  if (messaging) { ids.messaging_account_id = messaging; ids.sources.messaging_account_id = 'reported_by_embedded_signup'; }
  const waac = (reported?.waac_ids ?? []).map(numeric).filter((id): id is string => Boolean(id));
  if (waac.length) { ids.waac_ids = [...new Set(waac)]; ids.sources.waac_ids = 'reported_by_embedded_signup'; }
  const business = numeric(reported?.business_id);
  if (business) { ids.business_id = business; ids.sources.business_id = 'reported_by_embedded_signup'; }
  return ids;
}
