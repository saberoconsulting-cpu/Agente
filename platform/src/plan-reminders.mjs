import { sendBrevo, testAddress } from './access-notifications.mjs';

export const REMINDER_DAYS = 3;
export const reminderSchema = `CREATE TABLE IF NOT EXISTS platform_plan_reminders (
 company_id text NOT NULL, expires_at timestamptz NOT NULL, sent_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id, expires_at)
);`;

const label = date => new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Lima' }).format(date);

/** Emails the owner once per period when the plan (or trial) ends within REMINDER_DAYS days. */
export async function sendPlanReminders(registry, {fetcher = fetch, now = Date.now()} = {}) {
  if (registry.env.ACCESS_NOTIFICATIONS_ENABLED !== 'true') return 0;
  const { rows } = await registry.control.query(`SELECT DISTINCT ON (c.id) c.id,c.trial_expires_at AS expires_at,
      r.email,r.contact_name,r.business_name,r.plan
    FROM platform_companies c JOIN platform_access_requests r ON r.company_id=c.id AND r.status='active' AND r.deleted_at IS NULL
    WHERE c.status='active' AND c.deleted_at IS NULL AND c.trial_expires_at>now() AND c.trial_expires_at<=now()+make_interval(days=>$1)
      AND NOT EXISTS (SELECT 1 FROM platform_plan_reminders p WHERE p.company_id=c.id AND p.expires_at=c.trial_expires_at)
    ORDER BY c.id,r.activated_at DESC NULLS LAST`, [REMINDER_DAYS]);
  let sent = 0;
  for (const row of rows) {
    // Claim first so two workers never send the same reminder; release the claim if delivery fails so it is retried.
    const claim = await registry.control.query('INSERT INTO platform_plan_reminders(company_id,expires_at) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING company_id', [row.id, row.expires_at]);
    if (!claim.rowCount || testAddress(row.email)) continue;
    const end = new Date(row.expires_at);
    const payload = {decision: 'expiring', email: row.email, contact_name: row.contact_name, business_name: row.business_name,
      trial: row.plan === 'trial', days_left: Math.max(1, Math.ceil((end.getTime() - now) / 86400000)), expires_label: label(end)};
    try {
      await sendBrevo(payload, registry.env, fetcher, false, `reminder-${row.id}-${end.getTime()}`);
      sent++;
    } catch {
      await registry.control.query('DELETE FROM platform_plan_reminders WHERE company_id=$1 AND expires_at=$2', [row.id, row.expires_at]);
    }
  }
  return sent;
}
