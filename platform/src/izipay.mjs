import {createHmac, timingSafeEqual} from 'node:crypto';
import {queueNotification} from './access-notifications.mjs';

export const planAmounts = new Map([
  ['basic', 700], ['standard', 1200], ['pro', 2000], ['business', 3200], ['unlimited', 4500],
]);
const currency = '840';
export const paymentError = (message, status) => Object.assign(new Error(message), {status});

export function checkoutConfig(env) {
  const {IZIPAY_SITE_ID: site, IZIPAY_SIGNING_KEY: key, IZIPAY_RETURN_URL: returnUrl} = env;
  const mode = env.IZIPAY_MODE || 'TEST';
  if (['TEST', 'PRODUCTION'].includes(mode) && env.IZIPAY_USERNAME) {
    const suffix = mode === 'TEST' ? 'TEST' : 'PROD';
    const prefix = suffix.toLowerCase();
    const username = env.IZIPAY_USERNAME;
    const password = env[`IZIPAY_PASSWORD_${suffix}`];
    const rawPublicKey = env[`IZIPAY_PUBLIC_KEY_${suffix}`];
    const hmacKey = env[`IZIPAY_HMAC_KEY_${suffix}`];
    const publicKeyFormat = mode === 'TEST' ? /^testpublickey_\S+$/ : /^(?:prod)?publickey_\S+$/;
    const matchingShop = rawPublicKey?.startsWith(`${username}:`);
    const publicKeyValue = matchingShop ? rawPublicKey.slice(username.length + 1) : rawPublicKey;
    const publicKey = `${username}:${publicKeyValue}`;
    if (!/^\d{8}$/.test(username) || !password?.startsWith(`${prefix}password_`) ||
        !publicKeyFormat.test(publicKeyValue || '') || !hmacKey) throw paymentError(`Izipay ${mode} credentials are incomplete or invalid`, 503);
    return {site: username, mode, password, publicKey, hmacKey, rest: true};
  }
  if (!/^\d{8}$/.test(site || '') || !key || !/^https:\/\//i.test(returnUrl || '') || !['TEST', 'PRODUCTION'].includes(mode)) {
    throw paymentError('Izipay is not configured', 503);
  }
  return {site, key, mode, returnUrl};
}

export async function createRestToken(config, row, attempt, fetcher = fetch) {
  const response = await fetcher('https://api.micuentaweb.pe/api-payment/V4/Charge/CreatePayment', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: `Basic ${Buffer.from(`${config.site}:${config.password}`).toString('base64')}`},
    body: JSON.stringify({amount: attempt.amount, currency: 'USD', orderId: attempt.orderId, customer: {email: row.email}}),
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw paymentError('Izipay could not open the checkout', 503);
  const data = await response.json();
  if (data.status !== 'SUCCESS' || typeof data.answer?.formToken !== 'string' || !data.answer.formToken) {
    throw paymentError('Izipay could not open the checkout', 503);
  }
  return data.answer.formToken;
}

export function signPayment(fields, key) {
  const values = Object.keys(fields).filter(name => name.startsWith('vads_')).sort().map(name => fields[name]);
  return createHmac('sha256', key).update([...values, key].join('+')).digest('base64');
}

export function checkoutForm(config, row) {
  const attempt = row.izipay_attempt;
  const fields = {
    vads_action_mode: 'INTERACTIVE',
    vads_amount: String(attempt.amount),
    vads_ctx_mode: attempt.mode,
    vads_currency: currency,
    vads_cust_email: row.email,
    vads_order_id: row.id.replaceAll('-', ''),
    vads_page_action: 'PAYMENT',
    vads_payment_config: 'SINGLE',
    vads_return_mode: 'NONE',
    vads_site_id: attempt.site,
    vads_trans_date: attempt.date,
    vads_trans_id: attempt.transaction,
    vads_url_return: config.returnUrl,
    vads_validation_mode: '0',
    vads_version: 'V2',
  };
  return {...fields, signature: signPayment(fields, config.key)};
}

export async function receivePayment(registry, fields) {
  const config = checkoutConfig(registry.env);
  if (Object.values(fields).some(value => typeof value !== 'string')) throw paymentError('Invalid payment notification', 400);
  if (config.rest) return receiveRestPayment(registry, fields);
  const received = Buffer.from(fields.signature || '');
  const expected = Buffer.from(signPayment(fields, config.key));
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw paymentError('Invalid payment signature', 403);
  if (fields.vads_site_id !== config.site || fields.vads_ctx_mode !== config.mode || fields.vads_operation_type !== 'DEBIT' ||
      !/^[a-f0-9]{32}$/.test(fields.vads_order_id || '')) throw paymentError('Unexpected payment notification', 400);

  return applyPayment(registry, {
    id: fields.vads_order_id,
    matches: attempt => !attempt.rest && attempt.transaction === fields.vads_trans_id && attempt.date === fields.vads_trans_date &&
      attempt.site === config.site && attempt.mode === config.mode && String(attempt.amount) === fields.vads_amount && fields.vads_currency === currency,
    paid: fields.vads_result === '00' && ['AUTHORISED', 'CAPTURED'].includes(fields.vads_trans_status),
    reference: fields.vads_trans_uuid || `${fields.vads_trans_date}-${fields.vads_trans_id}`,
    retryable: ['REFUSED', 'CANCELLED'].includes(fields.vads_trans_status),
  });
}

export async function receiveRestPayment(registry, fields, fromBrowser = false) {
  const config = checkoutConfig(registry.env);
  if (!config.rest) throw paymentError('Izipay REST is not enabled', 403);
  const raw = fields['kr-answer'];
  const hash = fields['kr-hash'];
  if (typeof raw !== 'string' || typeof hash !== 'string' || !/^[a-f0-9]{64}$/i.test(hash)) {
    throw paymentError('Invalid payment notification', 400);
  }
  const expected = createHmac('sha256', fromBrowser ? config.hmacKey : config.password).update(raw).digest();
  if (!timingSafeEqual(Buffer.from(hash, 'hex'), expected)) throw paymentError('Invalid payment signature', 403);
  let answer;
  try { answer = JSON.parse(raw); }
  catch { throw paymentError('Invalid payment notification', 400); }
  const order = answer?.orderDetails;
  const transaction = answer?.transactions?.[0];
  if (answer?.shopId !== config.site || order?.mode !== config.mode || !/^[a-f0-9]{32}-[a-f0-9]{12}$/.test(order?.orderId || '')) {
    throw paymentError('Unexpected payment notification', 400);
  }
  const paid = answer.orderStatus === 'PAID' && transaction?.operationType === 'DEBIT' && typeof transaction.uuid === 'string' && !!transaction.uuid;
  return applyPayment(registry, {
    id: order.orderId.slice(0, 32),
    matches: attempt => attempt.rest && attempt.site === config.site && attempt.mode === config.mode &&
      attempt.orderId === order.orderId && attempt.amount === order.orderTotalAmount && order.orderCurrency === 'USD',
    paid,
    reference: transaction?.uuid,
    retryable: answer.orderStatus === 'UNPAID' && answer.orderCycle === 'CLOSED',
  });
}

async function applyPayment(registry, {id, matches, paid, reference, retryable}) {
  const control = await registry.control.connect();
  try {
    await control.query('BEGIN');
    const {rows: [row]} = await control.query('SELECT * FROM platform_access_requests WHERE id=$1::uuid FOR UPDATE', [id]);
    let attempt = row?.izipay_attempt;
    if (attempt && !matches(attempt)) {
      // The confirmation can be for an earlier order of the same account (checkout was opened again meanwhile): make it the current one.
      const older = (attempt.history || []).find(matches);
      if (older) {
        const {history = [], formToken, ...current} = attempt;
        attempt = {...older, history: [...history.filter(order => order !== older), current].slice(-5)};
        await control.query('UPDATE platform_access_requests SET izipay_attempt=$2,updated_at=now() WHERE id=$1', [row.id, attempt]);
        row.izipay_attempt = attempt;
      }
    }
    if (!attempt || !matches(attempt)) throw paymentError('Payment does not match the order', 409);

    // An active account is charged only for an order opened as a renewal and not yet paid, so notification replays do nothing.
    const chargeable = row.status === 'pending' || (row.status === 'active' && (row.plan === 'trial' || (attempt.renewal && !attempt.paid)));
    if (chargeable && !row.deleted_at) {
      if (paid) {
        const {rows: [approved]} = await control.query(
          `UPDATE platform_access_requests SET status='approved',payment_reference=$2,reviewed_by='izipay',
            izipay_attempt=jsonb_set(izipay_attempt,'{paid}','true'),
            plan=coalesce($3,plan),reviewed_at=now(),updated_at=now() WHERE id=$1 RETURNING *`, [row.id, reference, attempt.plan ?? null]);
        await control.query(`INSERT INTO platform_access_provisioning(request_id) VALUES($1)
          ON CONFLICT(request_id) DO UPDATE SET status='pending',error=NULL,updated_at=now()
          WHERE platform_access_provisioning.status IN ('done','failed')`, [row.id]);
        await queueNotification(control, approved);
      } else if (retryable) {
        await control.query(`UPDATE platform_access_requests
          SET izipay_attempt=jsonb_set(izipay_attempt,'{retryable}','true'),updated_at=now() WHERE id=$1`, [row.id]);
      }
    }
    await control.query('COMMIT');
  } catch (error) {
    await control.query('ROLLBACK');
    throw error;
  } finally {
    control.release();
  }
  return {received: true, paid};
}
