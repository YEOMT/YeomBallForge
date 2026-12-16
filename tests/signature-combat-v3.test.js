import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES,SIGNATURE_META} from '../packages/content/signature-v3.js';
import {inside,LIMITS} from '../packages/sim/signature-primitives.js';
import {DOMAIN_TIMING} from '../packages/sim/signature-domains.js';
import {ULTIMATE_RULES} from '../packages/sim/signature-finishers.js';

const build=(id,c,lv,p='abc',zone='a')=>({...signaturePreset(c,lv-1,p,zone),id,name:id});
const pair=(p,q,seed=31111)=>createArena([p,q],{id:'v3',seed,outcomePolicy:'ranking'});
test('version mixing, uncommitted decisions and incompatible revisions cannot fight',()=>{
  const p=build('p','bolt',20),q=build('q','mace',20);
  assert.throws(()=>pair(p,{...q,rulesetId:undefined}),/혼합/);
  assert.throws(()=>pair(p,{...q,abilityRevision:8}),/빌드/);
  assert.throws(()=>pair(p,{...q,pendingChoice:'augment'}),/빌드/);
  const a=pair(p,q);
  const f=arenaSnapshot(a);
  for(const [key,v] of Object.entries(SIGNATURE_META))assert.equal(f[key],v);
  p.augmentPicks[20]='c';
  assert.deepEqual(arenaSnapshot(a).balls[0].signature,f.balls[0].signature);
});
test('downgrades leave higher milestones dormant, including awakening and ultimate',()=>{
  for(const lv of [2,3,6,9,12,15,16,18,19,20]){
    const p=build('p','frost',lv);
    Object.assign(p.augmentPicks,build('q','frost',20).augmentPicks);
    p.awakeningPick='a';
    const {signature:s}=arenaSnapshot(pair(p,build('b','seed',9))).balls[0];
    assert.equal(s.picks.length,[3,6,9,12,15,18,20].filter(n=>lv>=n).length);
    assert.equal(!!s.domainId,lv>=16);
    assert.equal(!!s.ultimateId,lv===20);
  }
});
test('two active domains partition the arena and one expands without resetting its timer',()=>{
  const a=pair(build('p','mace',16),build('q','seed',16,'cab','b'));
  for(const b of a.balls)b.maxHp=b.hp=10000;
  const [late,early]=a.balls.map(b=>b.sig);
  late.offset=40;
  const {start,duration}=DOMAIN_TIMING;
  const starts=[];
  while(a.tick<start+duration+40){
    stepArena(a);
    for(const e of a.tickEvents)if(e.type==='domain-start')starts.push(e.tick);
    const zones=[late.zone,early.zone].filter(Boolean);
    if(!zones.length)continue;
    for(const x of [0,a.width/2-0.01,a.width/2,a.width/2+.01,a.width])
      assert.equal(zones.filter(z=>inside(z,{x,y:a.height})).length,1);
    if(zones.length===2)assert.ok(zones.every(z=>z.right-z.left===a.width/2));
    if(a.tick>=start+duration&&late.zone){
      assert.equal(late.zone.right-late.zone.left,a.width);
      assert.equal(late.zone.until,start+duration+40);
    }
  }
  assert.deepEqual(starts,[start,start+40]);
  assert.equal(late.status,'spent');
  assert.equal(early.status,'spent');
});
test('all 75 active finishers telegraph before the first wave or armed contact and originate from the selected ID',()=>{
  for(const c of Object.keys(SIGNATURE_CLASSES))for(const dir of 'abc'){
    const a=pair(build('p',c,20,dir),build('q','seed',12));
    const order=[];
    while(a.tick<=ULTIMATE_RULES.first+ULTIMATE_RULES.windup){
      stepArena(a);
      for(const e of a.tickEvents)if(e.abilityId==='v3:'+c+':20:'+dir&&['signature-warning','signature'].includes(e.type))
        order.push([e.type,e.tick]);
    }
    if(c==='sig_pure_basic'||c==='sig_rebound'){
      assert.deepEqual(order,[]);
      assert.equal(a.index.get('p').sig.status,'passive');
    }else if(c.startsWith('sig_')){
      assert.deepEqual(order[0],['signature-warning',42]);
      assert.ok(a.index.get('p').sig.charged||order[1]?.[1]>=70);
      assert.ok(order.length<=2);
    }else assert.deepEqual(order,[['signature-warning',42],['signature',70]],c+dir);
  }
});
test('seed 31021 includes shards created while settling hits in the object budget',()=>{
  const ids=Object.keys(SIGNATURE_CLASSES);
  const a=pair(build('A',ids[2],20,'b','a'),build('B',ids[8],20,'bca','b'),31021);
  while(!a.done){
    stepArena(a);
    for(const b of a.balls){
      const all=[...a.objects,...a.sig.objects].filter(o=>o.owner===b);
      assert.ok(all.length<=LIMITS.maxActiveObjectsPerOwner);
      assert.ok(all.filter(o=>o.field).length<=3&&all.filter(o=>!o.field).length<=6);
    }
  }
  assert.equal(a.sig.objects.length,0);
});
