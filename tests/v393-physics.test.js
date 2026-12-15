import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {startArmor,deniesMotion} from '../packages/sim/unstoppable-v393.js';
import {signaturePreset} from '../packages/content/signature-build.js';

function duel(reverse=false){
  const builds=['sig_pure_basic','sig_pure_basic'].map((id,i)=>({...signaturePreset(id,18),id:String(i),name:id}));
  const a=createArena(reverse?builds.reverse():builds,{seed:393});
  return {a,b:a.index.get('0'),t:a.index.get('1')};
}
const place=(b,x,vx,y=120)=>Object.assign(b,{x,vx,y,vy:0,kx:0,ky:0});
const guard=(a,b)=>startArmor(a,b,'probe','once',3);
for(const reverse of [true,false])for(const dual of [true,false])test('impact conserves body hits, reverse='+reverse+' dual='+dual,()=>{
  const {a,b,t}=duel(reverse);
  place(b,100,180);place(t,137,-180);
  guard(a,b);if(dual)guard(a,t);
  const snapshot=arenaSnapshot(a),initial=b.hp;
  snapshot.balls.find(p=>p.id===b.id).superArmor.untilTick=0;
  stepArena(a);
  assert.equal(a.tickEvents.filter(e=>e.kind==='body'&&e.damage>0).length,2);
  assert.ok(b.hp<initial&&t.hp<initial);
  assert.ok(dual?b.vx<0:b.vx>0);
  assert.equal(b.vy,0);assert.ok(t.vx>0);
  assert.ok(b.flinchUntil==null||b.flinchUntil<0);
  assert.ok(Math.hypot(t.x-b.x,t.y-b.y)>=b.r+t.r-1e-8);
  assert.ok(deniesMotion(a,b,t,'kick'));
  assert.ok(!deniesMotion(a,b,b,'kick'));
  assert.ok(!guard(a,b));
  stepArena(a);assert.ok(b.armor);
  stepArena(a);assert.equal(b.armor,undefined);
  assert.ok(!deniesMotion(a,b,t,'kick')&&!guard(a,b));
});
test('wall and corner pinning cannot turn a protected motor or leave an overlap',()=>{
  for(const dual of [false,true])for(const sign of [1,-1])for(const dy of [0,4,14]){
    const {a,b,t}=duel();
    const bound=sign===1?a.width-t.r:t.r;
    place(t,bound,0,17);place(b,bound-30*sign,180*sign,17+dy);
    guard(a,b);if(dual)guard(a,t);
    stepArena(a);
    for(const o of [b,t])assert.ok(o.x>=o.r-1e-7&&o.y>=o.r-1e-7&&o.x<=a.width-o.r+1e-7);
    assert.ok(Math.hypot(b.x-t.x,b.y-t.y)>=b.r+t.r-1e-7);
    if(!dual)assert.ok(b.vx*sign>0);
  }
});
test('protected actor retains ordinary wall bounce and can still die from burning DoT',()=>{
  const {a,b,t}=duel();
  a.tick=1799;place(b,18,-190);place(t,150,160);guard(a,b);
  b.dots.set('probe',{kind:'burn',owner:t,stacks:1,power:1,next:1800,end:1801,attackId:'fire'});
  b.hp=1;
  stepArena(a);
  assert.ok(b.vx>0&&a.burning&&a.done&&b.hp===0);
  assert.ok(a.tickEvents.some(e=>e.kind==='burn'&&e.damage===1));
  assert.equal(b.armor,undefined);
});
