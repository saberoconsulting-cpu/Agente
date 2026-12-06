import {signPayment} from './izipay.mjs';

export function approvedFixture(checkout, key) {
  const {signature, ...fields} = checkout;
  Object.assign(fields, {vads_operation_type: 'DEBIT', vads_result: '00', vads_trans_status: 'AUTHORISED'});
  return {...fields, signature: signPayment(fields, key)};
}

export async function interceptCheckout(page) {
  await page.route('https://secure.micuentaweb.pe/vads-payment/', route => route.fulfill({body: 'Local checkout fixture'}));
}

export async function submitCheckout(page) {
  const request = page.waitForRequest('https://secure.micuentaweb.pe/vads-payment/');
  await page.getByRole('button',{name:'Continuar a Izipay',exact:true}).click();
  const fields = Object.fromEntries(new URLSearchParams((await request).postData()));
  if (fields.vads_ctx_mode !== 'TEST' || !fields.signature) throw new Error('Expected a signed TEST checkout');
  return fields;
}

export async function postApprovedFixture(checkout, env) {
  if (checkout.vads_ctx_mode !== 'TEST' || env.IZIPAY_MODE === 'PRODUCTION' || !env.IZIPAY_SIGNING_KEY) {
    throw new Error('Local Izipay TEST configuration required');
  }
  const response = await fetch('http://127.0.0.1:5173/api/v1/platform/izipay/notification',{
    method: 'POST',
    body: new URLSearchParams(approvedFixture(checkout, env.IZIPAY_SIGNING_KEY)),
  });
  if (!response.ok) throw new Error(`Fixture notification failed (${response.status})`);
}
