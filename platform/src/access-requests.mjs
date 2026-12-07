import {isSupportedCountry,parsePhoneNumberFromString} from 'libphonenumber-js/max';
import {notificationSchema,queueNotification} from './access-notifications.mjs';
import {randomBytes, randomInt, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {checkoutConfig, checkoutForm, createRestToken, planAmounts} from './izipay.mjs';
import {planAmount} from './plans.mjs';

const derivePassword = promisify(scrypt);

export const accessRequestSchema = `CREATE TABLE IF NOT EXISTS platform_access_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_name text NOT NULL, contact_name text NOT NULL,
 email text NOT NULL, phone text NOT NULL, origin_company_id text NOT NULL REFERENCES platform_companies(id),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','active','rejected')),
 company_id text REFERENCES platform_companies(id), payment_reference text, reviewed_by text,
 reviewed_at timestamptz, activated_by text, activated_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE platform_access_requests ADD COLUMN IF NOT EXISTS phone_country text;
ALTER TABLE platform_access_requests ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE platform_access_requests ADD COLUMN IF NOT EXISTS rejection_reason text;
ALTER TABLE platform_access_requests ADD COLUMN IF NOT EXISTS password_hash text;
ALTER TABLE platform_access_requests ADD COLUMN IF NOT EXISTS plan text;
ALTER TABLE platform_access_requests ADD COLUMN IF NOT EXISTS izipay_attempt jsonb;
-- Removed requests (a company deleted for good keeps only its payments) must not block the same email from signing up again.
DROP INDEX IF EXISTS platform_access_requests_open_email;
CREATE UNIQUE INDEX IF NOT EXISTS platform_access_requests_open_email_v2 ON platform_access_requests(lower(email)) WHERE status <> 'rejected' AND deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS platform_access_provisioning (
 request_id uuid PRIMARY KEY REFERENCES platform_access_requests(id),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','done','failed')),
 company_id text, error text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO platform_access_provisioning(request_id)
 SELECT id FROM platform_access_requests WHERE status='approved' AND reviewed_by IN ('izipay','trial') AND deleted_at IS NULL
 ON CONFLICT(request_id) DO NOTHING;` + notificationSchema;
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const fields = 'id,business_name,contact_name,email,phone,phone_country,status,company_id,payment_reference,reviewed_by,reviewed_at,activated_by,activated_at,created_at,rejection_reason,plan,(izipay_attempt IS NOT NULL) AS has_izipay_checkout,(password_hash IS NOT NULL) AS has_password';
export function requestInput(body) {
  const value = {};
  for (const [key, max] of [['business_name',150],['contact_name',120],['email',254],['phone',40]]) {
    if (typeof body[key] !== 'string' || !body[key].trim() || body[key].length > max) fail(`Invalid ${key}`);
    value[key] = body[key].trim();
  }
  value.email = value.email.toLowerCase();
  if (/[\r\n#$=]/.test(value.business_name)) fail('Invalid business name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email) || !/^[+\d\s().-]+$/.test(value.phone)) fail('Invalid email or phone');
  const country=body.phone_country;
  if(country!==undefined&&(typeof country!=='string'||!isSupportedCountry(country)))fail('Invalid phone country');
  if(!country&&!value.phone.startsWith('+'))fail('International phone required');
  const parsed=parsePhoneNumberFromString(value.phone,{defaultCountry:country,extract:false});
  if(!parsed?.isValid()||parsed.ext||(country&&parsed.country!==country&&!parsed.getPossibleCountries().includes(country)))fail('Phone does not match country');
  value.phone=parsed.number;
  value.phone_country=country||parsed.country||null;
  if(body.plan!==undefined&&body.plan!==null&&body.plan!==''&&body.plan!=='trial'&&(!planAmounts.has(body.plan)||body.plan==='unlimited'))fail('Invalid plan');
  value.plan=body.plan||null;
  return value;
}
export async function submitRequest(registry, origin, body) {
  const value = requestInput(body);
  if (!value.plan) fail('Elige un plan válido.');
  if (typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 128) fail('Registration password required');
  const trial = value.plan === 'trial';
  const config = trial ? null : checkoutConfig(registry.env);
  const salt = randomBytes(16).toString('hex');
  const hash = await derivePassword(body.password, salt, 64);
  const response = {received: true};
  const control = await registry.control.connect();
  try {
    await control.query('BEGIN');
    let {rows: [row]} = await control.query(
      `INSERT INTO platform_access_requests(business_name,contact_name,email,phone,origin_company_id,phone_country,password_hash,plan)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING *`,
      [value.business_name,value.contact_name,value.email,value.phone,origin,value.phone_country,`scrypt:${salt}:${hash.toString('hex')}`,value.plan]);
    if (!row) {
      ({rows: [row]} = await control.query(
        `SELECT * FROM platform_access_requests WHERE lower(email)=$1 AND origin_company_id=$2
          AND (status='pending' OR (status='active' AND plan='trial'))
          AND deleted_at IS NULL FOR UPDATE`, [value.email, origin]));
      if (row && /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(row.password_hash || '')) {
        const [, storedSalt, storedHash] = row.password_hash.split(':');
        const supplied = await derivePassword(body.password, storedSalt, 64);
        if (!timingSafeEqual(supplied, Buffer.from(storedHash, 'hex'))) row = null;
      } else {
        row = null;
      }
    }
    if (trial) {
      if (row?.status === 'pending' && row.plan === 'trial' && !row.izipay_attempt) {
        await control.query(`UPDATE platform_access_requests SET status='approved',reviewed_by='trial',reviewed_at=now(),updated_at=now() WHERE id=$1`, [row.id]);
        await control.query('INSERT INTO platform_access_provisioning(request_id) VALUES($1) ON CONFLICT DO NOTHING', [row.id]);
      }
      await control.query('COMMIT');
      return response;
    }
    if (row) {
      if (/[\r\n#$=]/.test(row.business_name) && !row.izipay_attempt) {
        row.business_name = value.business_name;
        await control.query('UPDATE platform_access_requests SET business_name=$2 WHERE id=$1', [row.id, row.business_name]);
      }
      Object.assign(response, await openCheckout(registry, control, config, row, value.plan));
    }
    await control.query('COMMIT');
    return response;
  } catch (error) {
    await control.query('ROLLBACK');
    throw error;
  } finally {
    control.release();
  }
}

async function openCheckout(registry, control, config, row, requestedPlan) {
  const previous = row.izipay_attempt;
  // An active account is converting or renewing: every checkout is a new order, so an old payment can never be replayed.
  const renewal = row.status === 'active';
  if (!previous || previous.retryable || renewal) {
    const plan = renewal || row.plan === 'trial' ? requestedPlan : row.plan || requestedPlan;
    const attempt = {
      plan, amount: await planAmount(control, plan), ...(renewal ? {renewal: true} : {}),
      date: new Date().toISOString().slice(0, 19).replace(/\D/g, ''),
      transaction: randomInt(36 ** 6).toString(36).toUpperCase().padStart(6, '0'),
      site: config.site, mode: config.mode,
    };
    // Opening checkout again must not orphan an order the person may still be paying: keep the recent unpaid ones so a late
    // confirmation from Izipay still finds its order.
    if (previous) {
      const {history = [], formToken, ...older} = previous;
      const kept = [...history, older].filter(order => !order.paid).slice(-5);
      if (kept.length) attempt.history = kept;
    }
    if (config.rest) {
      attempt.rest = true;
      attempt.orderId = `${row.id.replaceAll('-', '')}-${randomBytes(6).toString('hex')}`;
      attempt.formToken = await createRestToken(config, row, attempt);
    }
    await control.query('UPDATE platform_access_requests SET plan=$2,izipay_attempt=$3,updated_at=now() WHERE id=$1', [row.id, renewal || row.plan === 'trial' ? row.plan : plan, attempt]);
    row.izipay_attempt = attempt;
  }
  const attempt = row.izipay_attempt;
  if (attempt.site !== config.site || attempt.mode !== config.mode || Boolean(attempt.rest) !== Boolean(config.rest)) {
    fail('El checkout pertenece a una configuración anterior.', 409);
  }
  return config.rest
    ? {embeddedCheckout: {formToken: attempt.formToken, publicKey: config.publicKey, mode: config.mode}}
    : {checkout: checkoutForm(config, row)};
}

export async function trialCheckout(registry, companyId, email, plan) {
  if (typeof companyId !== 'string' || typeof email !== 'string' || !planAmounts.has(plan) || plan === 'unlimited') fail('Elige un plan válido.');
  const config = checkoutConfig(registry.env);
  const control = await registry.control.connect();
  try {
    await control.query('BEGIN');
    // Trial or paid accounts with an end date can subscribe or renew. Accounts without an end date are never charged.
    const {rows: [row]} = await control.query(`SELECT r.*,(c.trial_expires_at<=now()) AS access_expired FROM platform_access_requests r
      JOIN platform_companies c ON c.id=r.company_id
      WHERE r.company_id=$1 AND lower(r.email)=lower($2) AND r.status='active'
        AND r.deleted_at IS NULL AND c.status='active' AND c.deleted_at IS NULL AND c.trial_expires_at IS NOT NULL
      FOR UPDATE OF r`, [companyId, email]);
    if (!row) fail('La suscripción no está disponible para esta cuenta.', 409);
    // A plan in force can only be renewed; a different plan is chosen once it ends (or when leaving the trial).
    const chosen = row.plan === 'trial' || row.access_expired ? plan : row.plan;
    const result = await openCheckout(registry, control, config, row, chosen);
    await control.query('COMMIT');
    return result;
  } catch (error) {
    await control.query('ROLLBACK');
    throw error;
  } finally {
    control.release();
  }
}
export async function listRequests(registry) {
  return { items: (await registry.control.query(`SELECT ${fields},
    (SELECT c.trial_expires_at FROM platform_companies c WHERE c.id=platform_access_requests.company_id) AS trial_expires_at,
    (SELECT p.status FROM platform_access_provisioning p WHERE p.request_id=platform_access_requests.id) AS provisioning_status,
    (SELECT jsonb_build_object('status',n.status,'decision',n.decision,'error_code',n.error_code,'sent_at',n.sent_at,'attempts',n.attempts)
      FROM platform_access_notifications n WHERE n.request_id=platform_access_requests.id AND n.decision=platform_access_requests.status) AS notification
    FROM platform_access_requests WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`)).rows };
}
export async function reviewRequest(registry, id, body) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) fail('Invalid request');
  if (!['reject','activate'].includes(body.action) || typeof body.actor !== 'string' || body.actor.length > 254) fail('Invalid review');
  const control = await registry.control.connect();
  try {
    await control.query('BEGIN');
    const row = (await control.query('SELECT * FROM platform_access_requests WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [id])).rows[0];
    if (!row) fail('Request not found',404);
    if (body.action === 'reject') {
      if (!['pending','approved'].includes(row.status) || row.reviewed_by === 'trial' || (row.izipay_attempt && !row.izipay_attempt.retryable)) fail('Request cannot be rejected',409);
      if(body.rejection_reason!==undefined && (typeof body.rejection_reason!=='string'||body.rejection_reason.length>1000))fail('Invalid rejection reason');
      await control.query(`UPDATE platform_access_requests SET status='rejected',reviewed_by=$2,reviewed_at=now(),rejection_reason=$3,updated_at=now() WHERE id=$1`, [id,body.actor,body.rejection_reason?.trim() || null]);
    } else {
      if (row.status !== 'approved' || (!row.payment_reference && row.reviewed_by !== 'trial')) fail('Payment approval is required',409);
      if (['izipay','trial'].includes(row.reviewed_by) && body.company_id !== 'auto') fail('This request uses automatic provisioning',409);
      if (body.company_id !== 'auto' && (typeof body.company_id !== 'string' || body.company_id === row.origin_company_id)) fail('Select a separate company and a valid password');
      if(!/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(row.password_hash||''))fail('Esta solicitud antigua no tiene contraseña de registro. La empresa debe registrarse de nuevo después de rechazar la solicitud anterior.',409);
      if (body.company_id === 'auto') {
        // Queue asynchronous provisioning; the worker creates the company and activates the request.
        await control.query(`INSERT INTO platform_access_provisioning(request_id) VALUES($1)
          ON CONFLICT(request_id) DO UPDATE SET status='pending',error=NULL,updated_at=now()
          WHERE platform_access_provisioning.status='failed'`, [id]);
        const queued=(await control.query(`SELECT ${fields} FROM platform_access_requests WHERE id=$1`, [id])).rows[0];
        await control.query('COMMIT');
        return queued;
      }
      const company = (await control.query(`SELECT c.* FROM platform_companies c JOIN platform_products p ON p.company_id=c.id
        WHERE c.id=$1 AND c.status='active' AND p.product='agent' AND p.status='active'`, [body.company_id])).rows[0];
      if (!company) fail('Company agent is not prepared',409);
      await ensureOwnerUser(await registry.database(company), row, company.id);
      await control.query(`UPDATE platform_access_requests SET status='active',company_id=$2,activated_by=$3,activated_at=now(),updated_at=now() WHERE id=$1`, [id,company.id,body.actor]);
    }
    const result = (await control.query(`SELECT ${fields} FROM platform_access_requests WHERE id=$1`, [id])).rows[0];
    await queueNotification(control,result);
    await control.query('COMMIT');
    return result;
  } catch (error) { await control.query('ROLLBACK'); throw error; }
  finally { control.release(); }
}

// Creates the company owner from the registration password. Never replaces an existing owner.
export async function ensureOwnerUser(pool, request, companyId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[request.id]);
    const existing = await client.query(`SELECT u.id FROM platform.agent_access_activations a JOIN agent.admin_users u ON u.id=a.user_id
      WHERE a.request_id=$1 AND u.company_id=$2 AND u.email=$3 AND u.role='owner' AND u.active=true`,[request.id,companyId,request.email]);
    if (!existing.rowCount) {
      const inserted = await client.query(`INSERT INTO agent.admin_users(company_id,email,password_hash,role,active)
        VALUES($1,$2,$3,'owner',true) ON CONFLICT DO NOTHING RETURNING id`, [companyId,request.email,request.password_hash]);
      if (!inserted.rowCount) fail('An account already exists; review it without overwriting its credentials',409);
      await client.query('INSERT INTO platform.agent_access_activations(request_id,user_id) VALUES($1,$2)',[request.id,inserted.rows[0].id]);
    }
    await client.query('COMMIT');
  } catch(error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
