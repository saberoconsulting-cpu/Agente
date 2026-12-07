import { DatabaseService } from '../database/database.service';

/** Digits only: Meta sends numbers with or without "+", and contacts must never be split by formatting. */
export function normalizePhone(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\D/g, '') : '';
}

/** Finds or creates the lead and WhatsApp conversation of a phone number (idempotent). Shared by inbound, echoes and history. */
export async function ensureLeadConversation(db: DatabaseService, companyId: string, phone: string, name?: string | null) {
  const lead = await db.query<{ id: string }>(
    `insert into leads (company_id, whatsapp_number, name)
     values ($1, $2, $3)
     on conflict (company_id, whatsapp_number)
     do update set updated_at = now(),name=coalesce(leads.name,excluded.name),status=case when leads.status='deleted' then 'new' else leads.status end
     returning id`,
    [companyId, phone, name || null],
  );
  const conversation = await db.query<{ id: string }>(
    `insert into conversations (company_id, lead_id, channel, external_id)
     select $1, $3::uuid, 'whatsapp', $2
     from leads l
     where l.company_id = $1 and l.whatsapp_number = $2
     on conflict (company_id, channel, external_id)
     do update set updated_at = now()
     returning id`,
    [companyId, phone, lead.rows[0].id],
  );
  return { leadId: lead.rows[0].id, conversationId: conversation.rows[0].id };
}
