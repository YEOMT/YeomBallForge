import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {arenaSnapshot,createArena,stepArena} from '../packages/sim/arena.js';
import {advanceSignatures,inside,LIMITS,makeContext} from '../packages/sim/signature-primitives.js';
import {runHiddenBase} from '../packages/sim/signature-hidden.js';

const ids=['gomu_pirate','muhahan'];
const make=(lv=2,p='a',q='b',zone='a',seed=32616)=>createArena(ids.map((id,i)=>({
  ...signaturePreset(id,lv-1,i?q:p,i?(zone==='a'?'b':'a'):zone),id,name:id
})),{id:'gap',seed,outcomePolicy:'ranking'});
const parts={gomu_pirate:['fist','burst'],muhahan:['pull','push','barrier']};

test('signature-only profiles keep their identity and both attack without any card',()=>{
  const a=make(),damage=new Set(),displayed=new Set();
  assert.deepEqual(arenaSnapshot(a).balls.map(b=>b.classId),ids);
  assert.ok(a.balls.every(b=>!b.sig.picks.length&&!b.sig.domain&&!b.sig.ultimate));
  while(!a.done){
    stepArena(a);
    for(const e of a.tickEvents)if(e.type==='hit'&&e.abilityId&&e.damage>0){
      assert.equal(e.abilityId,'v3:'+e.sourceId+':base:a');
      damage.add(e.sourceId);
    }
    for(const o of arenaSnapshot(a).objects)if(!o.warning)displayed.add(o.part);
  }
  assert.deepEqual(damage,new Set(ids));
  assert.deepEqual(displayed,new Set(Object.values(parts).flat()));
});

test('compression follows real wall contacts, and a missed piston gets no recoil or second blow',()=>{
  for(const dodge of [false,true]){
    const a=make(),[b,e]=a.balls,hits=[];
    const m={emit(){},hit(_a,_b,_e,kind){hits.push(kind);}};
    Object.assign(b,{x:30,y:100,kx:0,ky:0,next:10});
    Object.assign(e,{x:122,y:100});
    const run=(tick,events=[])=>{
      a.tick=tick;
      runHiddenBase(makeContext(a,b,e,m).select(b.sig.base),events);
      advanceSignatures(a,m);
    };
    for(const t of [1,2,3])run(t,[{kind:'wall'}]);
    run(10);
    const piston=a.sig.objects[0];
    assert.equal(piston.r,14);assert.equal(piston.part,'fist');
    assert.equal(piston.x2,160);assert.equal(piston.angle,0);
    if(dodge)e.y=20;
    for(let t=11;t<=30;t++)run(t);
    assert.deepEqual(hits,dodge?[]:['signature-piston','signature-piston-burst']);
    assert.equal(b.kx,dodge?0:-122);
  }
});

test('a ward only rejects inward velocity while armed and in its own half',()=>{
  const a=make(),[e,b]=a.balls,hits=[];
  const m={emit(){},hit(_a,_b,_e,kind){hits.push(kind);}};
  b.sig.zone={id:'test',left:0,right:a.width/2,rightClosed:false,bottom:a.height,until:40};
  const ctx=makeContext(a,b,e,m).select(b.sig.base);
  ctx.spawn({kind:'ward',barrier:true,domain:true,x:90,y:60,r:28,delay:6,life:8,damage:4,pierce:true});
  const pass=(t,x,vx)=>{
    a.tick=t;
    Object.assign(e,{x,y:60,vx,vy:50,kx:0,ky:0});
    advanceSignatures(a,m);
    assert.equal(e.vy,50);
    return e.vx;
  };
  assert.equal(pass(4,112,-110),-110);
  assert.equal(pass(6,a.width/2,-110),-110);
  assert.equal(pass(7,112,90),90);
  assert.equal(pass(8,112,0),0);
  assert.equal(hits.length,0);
  assert.ok(pass(9,112,-110)>0);
  assert.equal(pass(10,112,-110),-110); // broken wards cannot catch a second entry
  assert.equal(pass(14,112,-110),-110);
  assert.deepEqual(hits,['signature-ward']);
});

test('both new classes preserve releasedAt, root budgets and geometry on deterministic playback',()=>{
  const seen=new Set();
  function battle(p,q,zone,seed){
    const a=make(20,p,q,zone,seed),hash=createHash('sha256'),totals=new Map();
    while(!a.done){
      stepArena(a);
      const f=arenaSnapshot(a);
      if(a.tick===69)assert.ok(f.balls.every(b=>b.signature.releasedAt==null));
      if(a.tick===70)assert.ok(f.balls.every(b=>b.signature.releasedAt===70));
      assert.ok(!a.eventOverflow);
      for(const o of f.objects){
        assert.ok(parts[o.ownerId].includes(o.part));
        assert.ok([o.vx,o.vy,o.angle,o.r,o.x,o.y].every(Number.isFinite));
        assert.equal(o.warning,o.readyAt>f.tick);
        const b=a.index.get(o.ownerId);
        if(o.domainId){
          assert.equal(o.domainId,b.sig.zone.id);
          assert.ok(inside(b.sig.zone,o));
        }
        if(!o.warning)seen.add(o.abilityId);
      }
      for(const e of a.tickEvents){
        if(e.type!=='hit'||!e.abilityId)continue;
        assert.equal(e.procDepth,1);
        const total=(totals.get(e.rootAttackId)??0)+e.damage;
        const limit=e.abilityId.includes(':20:')?LIMITS.finisherDamage:e.domainId?LIMITS.domainDamage:LIMITS.maxDamagePerRoot;
        assert.ok(total<=limit*a.index.get(e.sourceId).sig.damageScale+.5,e.abilityId); // displayed to one decimal place
        totals.set(e.rootAttackId,total);
      }
      hash.update(JSON.stringify(f));
    }
    assert.ok(a.outcome.winnerId&&a.tick<=2400&&!a.sig.objects.length);
    return hash.digest('hex');
  }
  for(const [i,p] of [...'abc'].entries())for(const zone of 'ab'){
    const args=[p,'bca'[i],zone,32616+i];
    assert.equal(battle(...args),battle(...args));
  }
  const finishers=SIGNATURE_AUGMENTS.filter(p=>ids.includes(p.classId)&&p.level===20);
  const domains=SIGNATURE_DOMAINS.filter(p=>ids.includes(p.classId));
  assert.equal(finishers.length,6);assert.equal(domains.length,4);
  for(const p of [...finishers,...domains])assert.ok(seen.has(p.id),p.id);
});
