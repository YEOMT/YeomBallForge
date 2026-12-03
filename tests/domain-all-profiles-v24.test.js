import test from 'node:test';
import assert from 'node:assert/strict';
import {DOMAINS} from '../packages/content/domains.js';
import {stepArena} from '../packages/sim/arena.js';
import {createDomainProfileFixture,domainPhysicalState} from '../tools/domain-v24-fixtures.mjs';

// These are disclosed prepared causal scenes. A field/sound/event by itself is
// not success: compare body motion/HP, existing object trajectories, durable
// part geometry, actual resources and recovery phases. Natural rates are a
// separate seeded match report; these tests never assert a guaranteed victory.
for(const id of Object.keys(DOMAINS))test(`${id}: all three legal domain grades change actual prepared combat against the disabled counterfactual`,()=>{
  for(const level of [18,19,20]){
    const on=createDomainProfileFixture(id,level),off=createDomainProfileFixture(id,level,{enabled:false});
    assert.equal(on.balls[0].level+1,level);assert.equal(on.balls[0].maxHp,off.balls[0].maxHp);assert.equal(on.balls[1].maxHp,off.balls[1].maxHp);assert.deepEqual(on.demo.setup,off.demo.setup);
    let changed=false,started=0;
    for(let i=0;i<600&&!on.done&&!off.done;i++){
      stepArena(on);stepArena(off);started+=on.tickEvents.filter(e=>e.type==='domain-start'&&e.sourceId===on.balls[0].id).length;
      changed||=domainPhysicalState(on)!==domainPhysicalState(off);
      assert.ok(on.balls.every(b=>[b.x,b.y,b.hp,b.r,b.vx,b.vy].every(Number.isFinite)),`${id}/Lv.${level} finite state`);
    }
    assert.equal(started,1);assert.equal(changed,true,`${id}/Lv.${level}: metadata-only effects do not pass`);
  }
});
