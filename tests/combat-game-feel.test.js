import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena, stepArena, arenaSnapshot} from '../packages/sim/arena.js';
import {COMBAT} from '../packages/content/classes.js';
import {packFrame, unpackFrame} from '../apps/server/replay-record.js';
import {REPLAY_FRAME_ENCODING, validateReplayRecord} from '../packages/replay/frame-codec.js';

function duel(first = 'basic', second = 'basic') {
  return createArena([first,second].map((classId,i) => ({id:'p'+i,classId,level:14})), {seed:48111});
}
function place(b, x, y, vx, vy) {
  Object.assign(b,{x,y,px:x,py:y,vx,vy,kx:0,ky:0,next:99999});
  b.cl.speed = Math.hypot(vx,vy);
}
function near(actual, expected, epsilon = 1e-7) {
  assert.ok(Math.abs(actual-expected) <= epsilon, `${actual} ≠ ${expected}`);
}
function headOn(speed, mass = 1, tangent = 0) {
  const a = duel(), [p,q] = a.balls;
  place(p,94,90,speed,tangent); place(q,126,90,-speed,tangent);
  p.cl.mass = mass;
  stepArena(a);
  return {a,p,q,hit:a.tickEvents.find(e => e.type === 'hit')};
}

test('head-on contact conserves momentum and dissipates only normal relative energy', () => {
  const {p,q,hit} = headOn(120,2,38);
  near(p.cl.mass*p.vx + q.cl.mass*q.vx, 120);
  near(p.vy,38); near(q.vy,38);
  assert.ok(q.vx > p.vx);
  near(q.vx - p.vx, 240*.985);
  near(hit.impactEnergy, .5*(2/3)*240**2, .1);
  assert.ok(hit.impactStrength > .65 && hit.impactStrength < 1);
});

test('doubling closing speed yields four times the energy; parallel sliding has zero', () => {
  const slow=headOn(55), fast=headOn(110), slide=headOn(0,1,190);
  near(fast.hit.impactEnergy, slow.hit.impactEnergy*4, .2);
  assert.ok(fast.hit.impactStrength > slow.hit.impactStrength);
  assert.equal(slide.hit.impactEnergy,0);
  assert.equal(slide.hit.flinchTicks,0);
  assert.ok(slide.q.x-slide.p.x>=slide.p.r+slide.q.r-.0001);
});

test('opposing motor and knockback produce one inward wall response with measured approach energy', () => {
  const a=duel(), [p,q]=a.balls;
  place(p,a.width-p.r-.15,90,-120,0); place(q,40,155,0,0);
  p.kx=160;
  stepArena(a);
  const bounce=a.tickEvents.find(e=>e.type==='wall'&&e.sourceId===p.id);
  assert.ok(bounce); near(bounce.impactEnergy, .5*40**2, .1);
  assert.equal(p.vx,-120); // The drive already pointed away from the wall.
  assert.ok(p.vx+p.kx < 0);
  const previous=p.x;
  stepArena(a);
  assert.ok(p.x<previous); assert.ok(!a.tickEvents.some(e=>e.type==='wall'));
});

test('a heavy rotating head produces asymmetric target knockback and capped opposite mount recoil', () => {
  const a=duel('mace'), [p,q]=a.balls;
  place(p,80,109,0,0); place(q,125,109,0,0); p.angle=-p.cl.spin;
  stepArena(a);
  const hit=a.tickEvents.find(e=>e.kind==='mace'&&e.type==='hit');
  assert.ok(hit?.damage>0 && hit.impulse>0 && hit.impactEnergy>0);
  assert.ok(hit.recoil>0 && hit.recoil<=22);
  assert.ok((p.kx*hit.nx+p.ky*hit.ny)<0);
  assert.ok((q.kx*hit.nx+q.ky*hit.ny)>0);
  assert.ok(hit.flinchTicks>0 && hit.flinchTicks<=4);
  assert.equal(arenaSnapshot(a).balls[1].flinchUntil,a.tick+hit.flinchTicks);
});

function queueHit(a, source, target, kind, props = {}) {
  a.pending.push({source,target,kind,power:.2,attackId:kind+a.tick,nx:1,ny:0,x:target.x-target.r,y:target.y,...props});
}
test('local flinch damps only the motor, expires on time, and resists repeated applications', () => {
  const a=duel(), [p,q]=a.balls;
  place(p,40,100,0,0); place(q,120,100,0,100);
  queueHit(a,p,q,'hero-fist',{push:150});
  stepArena(a);
  const first=a.tickEvents.find(e=>e.kind==='hero-fist');
  assert.ok(first.flinchTicks>=2); const until=q.flinchUntil;
  const y=q.y, ky=q.vy;
  queueHit(a,p,q,'hero-fist',{push:150}); stepArena(a);
  const second=a.tickEvents.find(e=>e.kind==='hero-fist');
  assert.equal(second.flinchTicks,0); assert.equal(q.flinchUntil,until);
  assert.ok(q.vy<ky && q.y>y && q.kx>0);
  while(a.tick<=until)stepArena(a);
  assert.equal(arenaSnapshot(a).balls[1].flinchUntil,undefined);
  const recovering=q.vy; stepArena(a); assert.ok(q.vy>recovering);
});

test('damage over time has no physical recoil, flinch or contact energy', () => {
  const a=duel(), [p,q]=a.balls;
  place(p,50,55,0,0); place(q,210,156,0,0);
  queueHit(a,p,q,'burn',{reactive:true});
  stepArena(a);
  const hit=a.tickEvents.find(e=>e.type==='hit');
  assert.ok(hit.damage>0);assert.equal(hit.impactEnergy,undefined);
  assert.equal(q.flinchUntil,undefined);assert.equal(p.kx,0);assert.equal(q.kx,0);
});

test('repeated simultaneous kicks saturate once and archived frames retain measured feedback', () => {
  const a=duel(), [p,q]=a.balls;
  place(p,80,100,0,0);place(q,115,100,0,0);
  for(let i=0;i<3;i++)queueHit(a,p,q,'hero-fist',{push:300,attackId:'fist'+i});
  stepArena(a);
  const events=a.tickEvents.filter(e=>e.type==='hit'&&e.kind==='hero-fist');
  near(events[0].impactEnergy,.5*q.cl.mass*(COMBAT.speedCap*.8)**2,.1);
  assert.equal(events[1].impactEnergy,0);assert.equal(events[2].impactEnergy,0);
  assert.ok(events.reduce((n,e)=>n+e.recoil,0)<=22);
  assert.ok(events.filter(e=>e.flinchTicks>0).length===1);
  const snapshot=arenaSnapshot(a);
  const record=JSON.parse(JSON.stringify({
    frameEncoding:REPLAY_FRAME_ENCODING,events:a.tickEvents,frames:[packFrame({...snapshot,events:[]})],
  }));
  assert.ok(validateReplayRecord(record).encoded);
  const decoded=unpackFrame(record.frames[0]);
  assert.equal(decoded.balls[1].flinchUntil,snapshot.balls[1].flinchUntil);
  assert.deepEqual(record.events.filter(e=>e.type==='hit').map(e=>[e.impactEnergy,e.impactStrength,e.flinchTicks,e.recoil]),
    events.map(e=>[e.impactEnergy,e.impactStrength,e.flinchTicks,e.recoil]));
});
