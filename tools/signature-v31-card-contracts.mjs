import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {contractFor} from '../packages/content/signature-contracts.js';
import {SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {augmentTrigger,signatureCooldown} from '../packages/sim/signature-augments.js';
import {DOMAIN_TIMING} from '../packages/sim/signature-domains.js';
import {ULTIMATE_RULES} from '../packages/sim/signature-finishers.js';
import {LIMITS} from '../packages/sim/signature-primitives.js';
import {signatureStyle} from '../public/signature-feedback.js';

const dir='docs/evidence-v3.1/';
const json=async path=>JSON.parse(await readFile(path+'.json','utf8'));
const [base,now,contribution,opportunities,shapes]=await Promise.all([
  Promise.all(['augments','domains','finishers'].map(n=>json('docs/evidence-v3/'+n))),
  Promise.all(['augments','domains','finishers'].map(n=>json(dir+n))),
  json(dir+'contributions'),json(dir+'opportunities'),json(dir+'shapes')
]);
const index=data=>new Map(data.flatMap(d=>d.rows).map(row=>[row.id,row]));
const before=index(base),after=index(now);
const describe=r=>r.spawned?{trigger:r.trigger,objects:r.spawned,changes:r.changed}:{
  warning:r.warning,start:r.start,objects:r.shapes,damage:r.damage,state:r.state,control:r.control?.state};
const rows=[];
for(const p of [...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS]){
  const {id,classId,level,direction}=p;
  const test=after.get(id),prior=before.get(id),visual=signatureStyle(id);
  const c=contractFor(id),metrics=contribution[id],s=opportunities[id];
  assert.ok(test&&prior&&c&&metrics&&s&&visual,id);
  assert.equal(visual.job,classId);assert.equal(visual.side,direction);assert.equal(visual.level,level);
  assert.equal(c.payoff,p.summary);
  assert.ok(c.setup&&c.counterplay&&c.feedback&&s.selected);
  const stage=level===20?'transcend':level===16?'domain':'augment';
  const triggerType=level===20?'windup':level===16?'territory':augmentTrigger(classId,level,direction);
  const cooldownTicks=level===20?ULTIMATE_RULES.interval:level===16?null:signatureCooldown(classId,level,direction);
  assert.ok(triggerType&&(level===16||cooldownTicks>0),id);
  if(stage==='augment'){
    assert.ok(test.ok&&test.spawned.length+test.changed.length>0,id);
    assert.equal(test.summary,p.summary);
    assert.equal(test.trigger,triggerType);
    assert.equal(test.cooldownTicks,cooldownTicks);
  }else{
    assert.ok(test.ok&&test.shapes.length&&test.warning>0,id);
    assert.notDeepEqual(test.state,test.control.state,id);
  }
  const values=(test.changed??[]).map(a=>a.i);
  const evidence=[];
  const add=(condition,key)=>{if(condition&&!evidence.includes(key))evidence.push(key);};
  add(metrics.blocked||values.includes(11),'blocked');
  add(metrics.healed||values.includes(8),'healed');
  add(metrics.returnedParts,'returnedParts');add(metrics.retargets,'retargets');
  add(metrics.effectiveDistance||values.some(i=>[0,1,12,13].includes(i)),'effectiveDistance');
  add(metrics.velocityChange||values.some(i=>i>=2&&i<=6),'velocityChange');
  add(metrics.slowTicks||values.includes(23),'slowTicks');add(metrics.knockback||values.includes(18),'knockback');
  add(metrics.cooldownSaved||values.includes(7),'cooldownSaved');
  add(metrics.activeFields,'activeFields');add(metrics.hits||test.damage,'hits');add(metrics.damage||test.damage,'damage');
  add(test.spawned?.length||metrics.spawns,'spawns');
  assert.ok(evidence.length,id);
  const family=({blocked:'defense',healed:'defense',returnedParts:'utility',retargets:'control',effectiveDistance:'mobility',
    velocityChange:'mobility',slowTicks:'control',knockback:'control',cooldownSaved:'utility',activeFields:'summon',
    spawns:'summon',hits:'damage',damage:'damage'})[evidence[0]];
  rows.push({...c,stage,name:p.name,summary:p.summary,family,triggerType,combatMetric:evidence,
    cooldownTicks,oncePerBattle:level===16||cooldownTicks>=2400,
    durationTicks:level===16?DOMAIN_TIMING.duration:LIMITS.durationTicks,maxActiveInstances:LIMITS.maxActiveObjectsPerOwner,
    feedback:{cue:c.feedback,label:visual.move||visual.contactLabel||p.name,contactSound:visual.sound,serverShapes:Object.keys(shapes[id]??{})},
    before:describe(prior),after:describe(test),observed:s.matchesActivated,
    naturalHits:metrics.hits,mechanicalControl:true,playerRecognition:'NOT RUN'});
}
assert.equal(rows.length,345);assert.equal(new Set(rows.map(r=>r.id)).size,345);
await writeFile(dir+'contracts.json',JSON.stringify({scope:'345 IDs. Family groups the first tracked measure. Compare actual fixture geometry and control, not different seeding as a buff. A trigger alone never passes. Player recognition is unmeasured.',rows})+'\n');
console.log('PASS',rows.length,'controls, original descriptions, triggers and visual mappings');
