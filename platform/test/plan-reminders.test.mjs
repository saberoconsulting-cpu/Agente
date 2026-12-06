import test from 'node:test';
import assert from 'node:assert/strict';
import { sendPlanReminders } from '../src/plan-reminders.mjs';

const due = {id:'empresa',expires_at:new Date(Date.now()+2*86400000),email:'owner@empresa.pe',contact_name:'Ana',business_name:'Empresa',plan:'basic'};
const registry = (rows, claimed) => ({
  env:{ACCESS_NOTIFICATIONS_ENABLED:'true',BREVO_API_KEY:'k',BREVO_SENDER_EMAIL:'a@b.pe'},
  control:{async query(sql){
    if (sql.includes('SELECT DISTINCT ON')) return {rows};
    if (sql.includes('INSERT INTO platform_plan_reminders')) return {rowCount:claimed?1:0,rows:[]};
    return {rowCount:1,rows:[]};
  }},
});
const ok = async (_url, init) => { ok.bodies.push(JSON.parse(init.body)); return {ok:true,json:async()=>({messageId:'m1'})}; };
ok.bodies = [];

test('a plan ending within 3 days gets one reminder email with the days left', async () => {
  assert.equal(await sendPlanReminders(registry([due], true), {fetcher: ok}), 1);
  assert.match(ok.bodies[0].subject, /vence pronto/);
  assert.match(ok.bodies[0].textContent, /vence en 2 días/);
});
test('a reminder already sent for this period is not repeated', async () => {
  assert.equal(await sendPlanReminders(registry([due], false), {fetcher: ok}), 0);
});
test('reminders stay off unless notifications are enabled', async () => {
  const r = registry([due], true); r.env.ACCESS_NOTIFICATIONS_ENABLED = 'false';
  assert.equal(await sendPlanReminders(r, {fetcher: ok}), 0);
});
