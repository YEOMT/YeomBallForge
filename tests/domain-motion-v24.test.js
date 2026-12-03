import test from 'node:test';
import assert from 'node:assert/strict';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {createArena} from '../packages/sim/arena.js';
import {domainTick,refreshDomains} from '../packages/sim/domains.js';
import {signalLegacyMotion,shapeLegacyMotion,objectLegacyMotion,tickLegacyMotion} from '../packages/sim/domain-legacy-motion.js';
const events=[];
const c={emit:(_a,type,kind,_b,_q,x,y,extra)=>events.push({type,kind,x,y,...extra}),nearby:(a,o,r,b,n)=>a.balls.filter(q=>q!==b&&q.alive&&Math.hypot(q.x-o.x,q.y-o.y)<=r).slice(0,n),unit:(x,y)=>{const n=Math.hypot(x,y)||1;return [x/n,y/n];}};
function setup(id,grade=19){
  const builds=[id,'blade'].map((classId,i)=>{const f=BALL_CATALOG.find(p=>p.classId===classId&&p.level===grade-1);return {...f,id:'b'+i,name:classId,classId,ballId:f.id,level:grade-1};});
  const a=createArena(builds,{seed:81});a.tick=100;const [b,q]=a.balls;b.x=60;b.y=100;q.x=90;q.y=100;
  b.domainState.status='warning';b.domainState.warningAt=82;domainTick(a,c);events.length=0;return {a,b,q};
}
test('beam recoil moves firing owner at Lv19 without changing the fixed aim; none at18 or after expiry',()=>{
  for(const grade of [18,19]){const {a,b}=setup('beam',grade);b.aim=.4;b.kx=b.ky=0;signalLegacyMotion(a,b,{type:'skill',kind:'beam',angle:.4},c);assert.equal(b.aim,.4);assert.equal(Math.hypot(b.kx,b.ky)>0,grade===19);a.tick=b.domainState.endsAt;domainTick(a,c);const k=b.kx;signalLegacyMotion(a,b,{type:'skill',kind:'beam',angle:.4},c);assert.equal(b.kx,k);}
});
test('bolt wall turn requires a real running dash and can occur only once per dash',()=>{
  const {a,b}=setup('bolt');b.vx=240;b.vy=0;b.dashUntil=a.tick+24;
  signalLegacyMotion(a,b,{type:'wall',nx:1,ny:0},c);assert.equal(b.vy,0);
  signalLegacyMotion(a,b,{type:'skill',kind:'dash',x:b.x,y:b.y,angle:0},c);
  signalLegacyMotion(a,b,{type:'wall',nx:1,ny:0},c);assert.notEqual(b.vy,0);const velocity=[b.vx,b.vy];
  signalLegacyMotion(a,b,{type:'wall',nx:1,ny:0},c);assert.deepEqual([b.vx,b.vy],velocity);assert.equal(b.dashUntil,a.tick+9);
});
test('ninja cross geometry depends on a real hit and keeps the saved dash origin',()=>{
  const {a,b}=setup('ninja');b.dashUntil=120;signalLegacyMotion(a,b,{type:'skill',kind:'shadowdash',x:30,y:100,angle:0},c);
  b.x=80;const e={type:'hit',kind:'shadowdash',x:90,y:100,targetId:'b1',damage:3};
  const shape=shapeLegacyMotion(a,b,e,{});assert.equal(shape.x,30);assert.equal(shape.x2,90);assert.equal(shape.segments.length,2);
  assert.equal(shapeLegacyMotion(a,b,{...e,damage:0},{}).segments,undefined);
});
test('shield return correction is bounded once and is removed immediately outside its own half',()=>{
  const {a,b,q}=setup('returner');q.x=110;q.y=116;
  const o={owner:b,returnShield:true,wallReflected:true,returning:true,x:110,y:100,vx:-300,vy:0};
  objectLegacyMotion(a,o,c);assert.equal(o.domainReturnUntil,106);assert.ok(Math.abs(Math.atan2(Math.sin(o.domainReturnAngle-Math.PI),Math.cos(o.domainReturnAngle-Math.PI)))<=.240001);
  const angle=o.domainReturnAngle;q.y=80;objectLegacyMotion(a,o,c);assert.equal(o.domainReturnAngle,angle);
  q.domainState.status='warning';q.domainState.warningAt=82;domainTick(a,c);b.domainState.side='left';q.domainState.side='right';refreshDomains(a,c);o.x=200;objectLegacyMotion(a,o,c);assert.equal(o.domainReturnUntil,-1);
});
test('gravity changes only the real core, leaves outer motion unchanged, and stops on expiry',()=>{
  const {a,b,q}=setup('gravity');const o={id:'core',owner:b,kind:'gravity',x:80,y:100,r:85};q.x=105;q.vx=0;q.vy=0;q.kx=30;q.ky=0;
  objectLegacyMotion(a,o,c);assert.ok(q.vx<0);assert.ok(q.kx<30);q.x=130;const v=q.vx;objectLegacyMotion(a,o,c);assert.equal(q.vx,v);
  a.tick=b.domainState.endsAt;domainTick(a,c);q.x=105;objectLegacyMotion(a,o,c);assert.equal(q.vx,v);
});
test('reactor focuses existing missiles without creating attacks or altering root, power and lifetime',()=>{
  const {a,b}=setup('reactor');b.aim=0;const o={id:'m',owner:b,kind:'missile',x:70,y:100,vx:Math.cos(.24)*280,vy:Math.sin(.24)*280,power:1,expires:155,rootAttackId:'salvo-1'};
  objectLegacyMotion(a,o,c);assert.ok(Math.atan2(o.vy,o.vx)<.24);assert.ok(Math.abs(Math.hypot(o.vx,o.vy)-280)<1e-6);assert.deepEqual([o.power,o.expires,o.rootAttackId],[1,155,'salvo-1']);const v=o.vy;objectLegacyMotion(a,o,c);assert.equal(o.vy,v);
});
test('chain release needs a live short tether and affects a target only once',()=>{
  const {a,b,q}=setup('chain');q.kx=q.ky=0;b.tether={target:q,until:110};tickLegacyMotion(a,b,c);assert.equal(q.kx,0);
  a.tick=108;tickLegacyMotion(a,b,c);assert.equal(q.kx,22);tickLegacyMotion(a,b,c);assert.equal(q.kx,22);assert.equal(b.tether.until,110);
});
test('titan small-form movement prepares a narrow large impact; coordinate swaps do not provide travel',()=>{
  const {a,b}=setup('titan');b.state.large=false;tickLegacyMotion(a,b,c);a.tick++;b.x+=30;b.teleportedAt=a.tick-1;tickLegacyMotion(a,b,c);assert.equal(b.domainState.motion.smallTravel,0);
  a.tick++;b.x+=28;tickLegacyMotion(a,b,c);a.tick++;b.x+=28;tickLegacyMotion(a,b,c);assert.equal(b.domainState.motion.smallTravel,56);
  b.state.large=true;const shape=shapeLegacyMotion(a,b,{targetId:'b1',x:b.x,y:b.y},{r:48});assert.equal(shape.r,65);assert.equal(shape.halfAngle,.4);assert.equal(shape.consumeSmallTravel,true);
});
