import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES,SIGNATURE_AUGMENTS} from '../packages/content/signature-v3.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {ULTIMATE_RULES} from '../packages/sim/signature-finishers.js';

// Remove only the selected ultimate from a control arena. Even its level,
// attributes, other six directions and opponent are unchanged.
function play(pick,seed,control){
  const p={...signaturePreset(pick.classId,19,'abc','b'),id:'p',name:'A'};
  p.augmentPicks[20]=pick.direction;
  const q={...signaturePreset('mace',18,'cab','a'),id:'q',name:'B'};
  const a=createArena([p,q],{seed,id:'control',outcomePolicy:'ranking'});
  if(control)a.balls[0].sig.ultimate=null;
  const log={damage:0,shapes:[],casts:0};
  while(!a.done&&a.tick<ULTIMATE_RULES.first+ULTIMATE_RULES.interval-1){
    stepArena(a);
    for(const e of a.tickEvents){
      if(e.abilityId!==pick.id||e.sourceId!=='p')continue;
      if(e.type==='signature-warning')log.warning=e.tick;
      if(e.type==='signature')log.casts++;
      if(e.type==='signature-spawn')log.shapes.push(e.kind);
      if(e.type==='hit')log.damage+=e.damage;
    }
  }
  log.damage=+log.damage.toFixed(1);
  log.state=a.balls.map(b=>[b.hp,b.x,b.y,b.vx,b.vy].map(n=>+n.toFixed(2)));
  return log;
}
const rows=[];
for(const pick of SIGNATURE_AUGMENTS.filter(p=>p.level===20)){
  const base=41000+Object.keys(SIGNATURE_CLASSES).indexOf(pick.classId)*100;
  let seed=base,test=play(pick,seed,false);
  while(!test.damage&&seed<base+25)test=play(pick,++seed,false);
  assert.equal(test.warning,42,pick.id);
  assert.equal(test.casts,1,pick.id);
  assert.ok(test.shapes.length&&test.damage>0,pick.id);
  assert.deepEqual(play(pick,seed,false),test);
  const control=play(pick,seed,true);
  assert.equal(control.casts+control.shapes.length+control.damage,0);
  assert.notDeepEqual(control.state,test.state);
  rows.push({id:pick.id,summary:pick.summary,seed,attempts:seed-base+1,ok:true,...test,control});
}
assert.equal(rows.length,51);
await mkdir('docs/evidence-v3.2',{recursive:true});
await writeFile('docs/evidence-v3.2/finishers.json',JSON.stringify({scope:'First cast, first hitting seed in a bounded search. Control disables only the ultimate. Not a hit-rate sample.',rows},null,2)+'\n');
console.log('PASS',rows.length,'first-cast controls');
