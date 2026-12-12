import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {DOMAIN_TIMING} from '../packages/sim/signature-domains.js';

function play(pick,seed,control=false){
  const p={...signaturePreset(pick.classId,15,'abc',pick.direction),id:'p',name:'A'};
  const q={...signaturePreset(pick.id==='v3:crystal:domain:a'?'blade':'mace',14,'cab'),id:'q',name:'B'};
  const a=createArena([p,q],{seed,id:'domain',outcomePolicy:'ranking'});
  if(control)a.balls[0].sig.domain=null;
  const log={damage:0,shapes:[],activeTicks:0};
  while(!a.done&&a.tick<=DOMAIN_TIMING.start+DOMAIN_TIMING.duration){
    stepArena(a);
    const zone=a.balls[0].sig.zone;
    if(zone){
      assert.equal(zone.left,0);assert.equal(zone.right,a.width);
      log.activeTicks++;
    }
    for(const e of a.tickEvents){
      if(e.abilityId!==pick.id)continue;
      if(e.type==='domain-warning')log.warning=e.tick;
      if(e.type==='domain-start')log.start=e.tick;
      if(e.type==='domain-end')log.end=e.tick;
      if(e.type==='signature-spawn')log.shapes.push(e.kind);
      if(e.type==='hit')log.damage+=e.damage;
    }
  }
  log.damage=+log.damage.toFixed(1);
  log.state=a.balls.map(b=>[b.hp,b.x,b.y,b.vx,b.vy].map(n=>+n.toFixed(2)));
  return log;
}
const rows=[];
for(const [i,pick] of SIGNATURE_DOMAINS.entries()){
  const base=50000+i*50;
  let seed=base,test=play(pick,seed);
  while(!test.damage&&seed<base+28)test=play(pick,++seed);
  assert.ok(test.shapes.length&&test.damage>0,pick.id);
  assert.equal(test.warning,DOMAIN_TIMING.warning);
  assert.equal(test.start,DOMAIN_TIMING.start);
  assert.ok(test.end<=DOMAIN_TIMING.start+DOMAIN_TIMING.duration);
  const control=play(pick,seed,true);
  assert.equal(control.activeTicks+control.shapes.length+control.damage,0);
  assert.notDeepEqual(control.state,test.state);
  rows.push({id:pick.id,opponent:pick.id==='v3:crystal:domain:a'?'blade':'mace',seed,attempts:seed-base+1,ok:true,...test,control});
}
assert.equal(rows.length,30);
await mkdir('docs/evidence-v3.1',{recursive:true});
await writeFile('docs/evidence-v3.1/domains.json',JSON.stringify({scope:'Full-size solo domains, first hitting seed. Control disables only the domain. Not a hit-rate sample.',rows},null,2)+'\n');
console.log('PASS',rows.length,'sole-domain controls');
