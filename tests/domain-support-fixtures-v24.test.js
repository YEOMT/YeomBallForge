import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoArena} from '../packages/sim/demo.js';
import {stepArena} from '../packages/sim/arena.js';
import {prepareDomainDemo} from '../packages/sim/domains.js';
import {setupLegacySupportFixture} from '../tools/domain-v24-fixtures-legacy-support.mjs';
const ids=['seed','hourglass','star','captor','rewind','mason','morph','phoenix','cards','decoy','mycelium','vampire','mimic','portal'];

test('support fixtures disclose initial prerequisites and do not inject domain hits or alter HP ceilings',()=>{
 for(const id of ids)for(const level of [18,19,20]){
  const a=createDemoArena(id,{awakening:true,signatureFixture:true,level,seed:24077});
  const hp=a.balls.map(b=>b.maxHp),state=a.balls.map(b=>b.domainState.status);
  assert.equal(setupLegacySupportFixture(a,id,level),true);
  assert.deepEqual(a.balls.map(b=>b.maxHp),hp,id);assert.deepEqual(a.balls.map(b=>b.domainState.status),state,id);
  assert.equal(a.tick,0);assert.ok(a.demo.setup.length>=4);assert.equal(a.balls[0].level+1,level);
  assert.ok(a.objects.every(o=>!o.domainId&&!o.awakeningId&&!o.domain));
  assert.ok(a.balls.every(b=>b.hp<=b.maxHp&&b.hp>0));
 }
});

test('every support profile demonstrates a real domain damage or healing result through the ordinary engine',()=>{
 for(const id of ids){
  // These are selected legal grade scenarios, not a claim that every position
  // or every grade hits: higher-grade arcs can miss this same stationary target.
  const level=id==='decoy'?19:18,a=createDemoArena(id,{awakening:true,signatureFixture:true,level,seed:24077});
  setupLegacySupportFixture(a,id,level);a.limitTicks=600;prepareDomainDemo(a,{both:false});
  let amount=0,firstTick=Infinity;
  for(let i=0;i<600&&!a.done;i++){
   stepArena(a);
   for(const e of a.tickEvents)if(e.sourceId===a.balls[0].id&&e.domainId&&['hit','heal'].includes(e.type)){
    amount+=(e.damage??0)+(e.healing??0);firstTick=Math.min(firstTick,e.tick);
   }
  }
  assert.ok(amount>0,id+' must affect actual HP');assert.ok(firstTick>=19,id+' respects activation warning');
  assert.ok(a.balls.every(b=>[b.x,b.y,b.hp,b.vx,b.vy].every(Number.isFinite)),id);
 }
});
