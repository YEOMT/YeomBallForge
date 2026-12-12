import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_AUGMENTS,SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {LIMITS} from '../packages/sim/signature-primitives.js';
import {ULTIMATE_RULES} from '../packages/sim/signature-finishers.js';

const ids=Object.keys(SIGNATURE_CLASSES);
const {first,windup,interval,minLead}=ULTIMATE_RULES;
const list=SIGNATURE_AUGMENTS.filter(p=>p.level===20);
function run(pick,seed,pattern){
  const p={...signaturePreset(pick.classId,19,pattern,'a'),id:'p',name:'A'};
  p.augmentPicks[20]=pick.direction;
  const opponent=ids[(ids.indexOf(p.classId)+7)%ids.length];
  const q={...signaturePreset(opponent,19,'bca','b'),id:'q',name:'B'};
  const a=createArena([p,q],{id:'ultimate',seed,outcomePolicy:'ranking'});
  const row={id:pick.id,seed,pattern,opponent,casts:0,kinds:[],hits:0,damage:0,blocked:0,peakRoot:0,peakObjects:0};
  const tracks=createHash('sha256'),roots=new Set(),other=[];
  let root,warning;
  while(!a.done){
    stepArena(a);
    const [b,t]=a.balls;
    const total=[...a.sig.objects,...a.objects].filter(o=>o.owner===b);
    row.peakObjects=Math.max(row.peakObjects,total.length);
    assert.ok(total.length<=LIMITS.maxActiveObjectsPerOwner&&!a.eventOverflow&&a.tick<=2400);
    if(b.sig.cast){
      const used=b.sig.cast.root.used;
      assert.ok(Number.isFinite(used)&&used<=LIMITS.finisherDamage*b.sig.damageScale+1e-6);
      row.peakRoot=Math.max(row.peakRoot,used);
    }
    for(const ev of a.tickEvents){
      if(ev.type==='ko')row.koTick=ev.tick;
      if(ev.type==='signature-warning'&&ev.sourceId==='q')other.push(ev.tick);
      if(ev.sourceId!=='p'||ev.abilityId!==pick.id)continue;
      assert.ok(ev.rootAttackId&&ev.procDepth<=LIMITS.maxProcDepth);
      if(ev.type==='signature-warning'){
        warning=ev.tick;
        assert.equal(warning,first+roots.size*interval);
        row.warning??=ev.tick;
        assert.equal(ev.from,ev.tick+windup);
        root=ev.rootAttackId;assert.ok(!roots.has(root));roots.add(root);
      }
      if(ev.type==='signature'){
        assert.equal(ev.rootAttackId,root);
        assert.equal(ev.tick,warning+windup);
        row.release??=ev.tick;row.casts++;
      }
      if(ev.type==='signature-spawn'){
        assert.equal(ev.rootAttackId,root);
        assert.ok(ev.from>=ev.tick+minLead&&ev.expires>ev.from&&ev.expires-ev.from<=LIMITS.durationTicks);
        if(!row.kinds.includes(ev.kind))row.kinds.push(ev.kind);
      }
      if(ev.type==='hit'){
        assert.ok(roots.has(ev.rootAttackId));
        assert.ok(ev.tick>=warning+windup+minLead);
        if(ev.damage>0){row.firstHit??=ev.tick;row.lastHit=ev.tick;row.hits++;row.damage+=ev.damage;}
        row.blocked+=ev.blocked||0;
      }
    }
    if(a.tick%6===0||a.done){
      const frame=arenaSnapshot(a);
      assert.equal(frame.balls[0].signature.ultimateId,pick.id);
      const objects=frame.objects.filter(o=>o.abilityId===pick.id);
      for(const o of objects){
        assert.ok(roots.has(o.rootAttackId)&&o.ownerId==='p'&&Number.isInteger(o.wave));
        assert.equal(o.warning,a.tick<o.readyAt);
        if(o.warning)row.firstPreview??=a.tick;
      }
      tracks.update(JSON.stringify([b.hp,t.hp,b.x,b.y,t.x,t.y,objects.map(o=>[o.kind,o.x,o.y,o.r,o.readyAt,o.wave])]));
    }
  }
  assert.ok(row.casts>0&&other[0]===first&&row.kinds.length>0&&row.firstPreview);
  assert.ok(row.firstHit===undefined||row.firstPreview<row.firstHit);
  return {...row,peakRoot:+row.peakRoot.toFixed(3),damage:+row.damage.toFixed(1),blocked:+row.blocked.toFixed(1),
    ticks:a.tick,reason:a.outcome.reason,winner:a.outcome.winnerId,motionAndHp:tracks.digest('hex')};
}
const rows=[];
for(const [i,pick] of list.entries()){
  const seed=71000+i;
  const same=run(pick,seed,pick.direction);
  const mixed=run(pick,seed,'abc');
  assert.notEqual(same.motionAndHp,mixed.motionAndHp,pick.id);
  rows.push({same,mixed});
}
assert.equal(rows.length,51);
const result={scope:'51 paired Lv20 duels. Fixed opponent, seed, A domain and ultimate. Only earlier directions change. Track sampled HP, motion and ultimate geometry at six-tick intervals.',rows};
await mkdir('docs/evidence-v3.3',{recursive:true});
await writeFile('docs/evidence-v3.3/ultimate-pairs.json',JSON.stringify(result,null,2)+'\n');
console.log('PASS',rows.length,'paired Lv20 scenarios',rows.flatMap(r=>[r.same,r.mixed]).filter(r=>!r.hits).length,'with no direct ultimate damage');
