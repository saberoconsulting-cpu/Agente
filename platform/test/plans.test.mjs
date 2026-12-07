import test from 'node:test';
import assert from 'node:assert/strict';
import {planAmount,planInput,savePlan,listPlans} from '../src/plans.mjs';

const body={name:' Pro Plus ',price:'25.5',tagline:'t',description:'d',images:150,contacts:700,catalog_photos:45,support_title:'s',support_detail:'x',highlight:true,active:true};

test('plan edits are validated and normalised',()=>{
  const value=planInput('pro',body);
  assert.equal(value.name,'Pro Plus');
  assert.equal(value.price,25.5);
  assert.equal(value.highlight,true);
  assert.throws(()=>planInput('pro',{...body,price:0}),/costar/);
  assert.throws(()=>planInput('trial',{...body,price:5}));
  assert.throws(()=>planInput('pro',{...body,images:-1}));
  assert.throws(()=>planInput('nope',body),{status:404});
  assert.equal(planInput('trial',{...body,price:0,active:false}).active,true);
});

test('checkout amount comes from the edited price, in cents',async()=>{
  const db={query:async sql=>sql.includes('FROM platform_plans WHERE id')?{rows:[{id:'pro',price:25.5,active:true}]}:{rows:[]}};
  assert.equal(await planAmount(db,'pro'),2550);
  const hidden={query:async sql=>sql.includes('FROM platform_plans WHERE id')?{rows:[{id:'pro',price:25.5,active:false}]}:{rows:[]}};
  await assert.rejects(planAmount(hidden,'pro'),{status:409});
  await assert.rejects(planAmount(db,'trial'),{status:409});
});

test('without stored rows the built-in catalogue still sells at the original prices',async()=>{
  const empty={query:async()=>({rows:[]})};
  assert.equal(await planAmount(empty,'business'),3200);
});

test('saving returns the stored plan',async()=>{
  const db={query:async sql=>sql.startsWith('UPDATE')?{rows:[{id:'pro',name:'Pro Plus'}]}:{rows:[]}};
  assert.equal((await savePlan(db,'pro',body,'admin@x')).name,'Pro Plus');
  assert.ok(Array.isArray(await listPlans(db)));
});
