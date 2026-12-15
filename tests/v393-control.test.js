import assert from 'node:assert/strict';
import test from 'node:test';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {applyDomainAwareSlow,movementSlow} from '../packages/sim/domain-control.js';
import {applyHardControl,isMotionFrozen,queueAtomicSwap,flushAtomicSwaps} from '../packages/sim/hero-contracts.js';
import {makeContext,advanceSignatures} from '../packages/sim/signature-primitives.js';
import {startArmor} from '../packages/sim/unstoppable-v393.js';

// Authorize a short window at Lv.18 directly in fixtures, independent of
// how each class earns it. No client payload can set this state.
function duel(job){
  const players=[job,'sig_pure_basic'].map((id,i)=>({...signaturePreset(id,18),name:id,id:String(i)}));
  const a=createArena(players,{seed:39301});
  const [b,t]=a.balls;
  Object.assign(b,{x:60,y:120,vx:172,vy:0});
  Object.assign(t,{x:130,y:120,vx:-170,vy:0});
  const protect=()=>assert.equal(startArmor(a,t,'fixture','control',8),true);
  const m={emit(){},hit(...args){a.last=args;}};
  const ctx=makeContext(a,b,t,m).select({id:'v3:'+job+':3:a',level:3});
  return {a,b,t,protect,m,ctx};
}
test('S1 · frost, slow overlap and unowned debuffs retain their own duration',()=>{
  const {a,b,t,protect,ctx}=duel('frost');
  applyDomainAwareSlow(a,t,{ticks:4,factor:.9});
  ctx.slow(t,20,.6);
  assert.equal(movementSlow(a,t),.6);
  protect();
  assert.equal(movementSlow(a,t),.9);
  applyDomainAwareSlow(a,t,{ticks:90,factor:.4,source:b});
  a.tick=5;
  assert.equal(movementSlow(a,t),1);
  a.tick=8;
  assert.equal(movementSlow(a,t),.6);
  a.tick=21;
  assert.equal(movementSlow(a,t),1);
});
test('S1 · hourglass and temporal hard control never bank a denied freeze',()=>{
  const {a,b,t,protect,ctx}=duel('hourglass');
  protect();ctx.slow(t,30,.5);
  assert.equal(movementSlow(a,t),1);
  assert.equal(applyHardControl(a,t,{duration:10,ownerId:b.id}),0);
  assert.equal(t.heroControl,undefined);
  a.tick=8;
  assert.equal(applyHardControl(a,t,{duration:12,ownerId:b.id}),12);
  assert.equal(isMotionFrozen(a,t),true);
  startArmor(a,t,'fixture','later',5);
  assert.equal(isMotionFrozen(a,t),false);
  a.tick=13;
  assert.equal(isMotionFrozen(a,t),true);
});
test('S1 · portal and atomic exchange recheck the target at commit, owner motion remains legal',()=>{
  const {a,b,t,protect,ctx}=duel('portal');
  let result;
  assert.ok(queueAtomicSwap(a,b,b,t,{onResult:r=>result=r}));
  protect();flushAtomicSwaps(a);
  assert.equal(result.reason,'super-armor');
  ctx.teleport(t,30,30);ctx.impulse(t,-40,10);ctx.launch(t,130,10,300);
  assert.deepEqual([t.x,t.y,t.kx,t.ky,t.vx,t.vy],[130,120,0,0,-170,0]);
  const own=makeContext(a,t,b,{}).select({id:'self'});
  own.impulse(t,10,2);own.teleport(t,111,111);
  assert.deepEqual([t.kx,t.ky,t.x,t.y],[10,2,111,111]);
  a.tick=8;ctx.teleport(t,30,30);ctx.impulse(t,-40,10);
  assert.deepEqual([t.x,t.y,t.kx,t.ky],[30,30,-30,12]);
});
for(const [job,kind,spec] of [
  ['gravity','gravity',{pull:10}],
  ['muhahan','blue-fold',{x2:120,y2:150,pull:10}],
  ['muhahan','gap-ward',{barrier:true}]
])test('S1 · '+kind+' field keeps its hit while armor rejects enemy motion',()=>{
  for(const enabled of [true,false]){
    const {a,b,t,protect,ctx,m}=duel(job);
    if(enabled)protect();
    ctx.spawn({kind,x:120,y:120,damage:4,field:true,r:27,...spec});
    advanceSignatures(a,m);
    assert.equal(a.last[1],b);assert.equal(a.last[2],t);
    assert.equal(a.last[3],'signature-'+kind);assert.ok(a.last[4]>0);
    assert.equal(t.kx===0&&t.ky===0&&t.vx===-170&&t.vy===0,enabled);
  }
});
test('S1 · warlord cannot constrain a protected contact or consume the throw, body damage survives',()=>{
  for(const enabled of [true,false]){
    const {a,b,t,protect}=duel('sig_warlord');
    if(enabled)protect();
    b.x=97;
    stepArena(a);
    const e=a.tickEvents.find(e=>e.kind==='body'&&e.targetId===t.id);
    assert.ok(e?.damage>0);
    assert.equal(!!a.sig.grip39,!enabled);
    assert.equal(isMotionFrozen(a,t),!enabled);
    if(enabled)assert.ok(a.tickEvents.some(e=>e.kind==='grab-cancel'&&e.cancelReason==='super-armor'));
  }
});
