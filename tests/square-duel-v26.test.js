import test from 'node:test';
import assert from 'node:assert/strict';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {createArena, stepArena, arenaSnapshot} from '../packages/sim/arena.js';
import {domainTick, domainOwnerAt} from '../packages/sim/domains.js';

function duel(first, second, level = 16, seed = 2510860529) {
  return createArena([first, second].map((classId, i) => {
    const form = BALL_CATALOG.find(f => f.classId === classId && f.level === level - 1);
    assert.ok(form, classId);
    return {...form, id:'p' + i, ballId:form.id};
  }), {seed, mode:'duel', outcomePolicy:'ranking'});
}
function place(b, x, y, vx=0, vy=0) {
  Object.assign(b, {x, y, px:x, py:y, vx, vy, kx:0, ky:0, next:1e6});
  b.cl.speed = Math.hypot(vx, vy);
}

test('2.6 live duels give both awakened owners equal square halves', () => {
  const a = duel('beam', 'frost', 20);
  assert.deepEqual([a.width, a.height, ...a.balls.map(b=>b.r)], [240,240,17,17]);
  a.tick = 100;
  for (const [i,b] of a.balls.entries()) {
    Object.assign(b.domainState, {status:'warning', warningAt:82, side:i?'right':'left'});
  }
  domainTick(a, {emit:()=>{}, nearby:()=>[]});
  assert.equal(domainOwnerAt(a.domain, {x:a.width/2-.01, y:100}), 'p0');
  assert.equal(domainOwnerAt(a.domain, {x:a.width/2, y:100}), 'p1');
});

test('2.6 idle assistance is bounded and preserves bounce speed, never redirects a skill or knockback', () => {
  function rebound(tick, prepare=()=>{}) {
    const a=duel('beam','frost'), [p,q]=a.balls;
    place(p,17.1,70,-172,0); place(q,90,180);
    a.tick=tick-1; prepare(a,p);
    stepArena(a);
    return p;
  }
  assert.equal(rebound(149).vy,0);
  const b=rebound(150);
  assert.ok(Math.abs(Math.atan2(b.vy,b.vx)-Math.PI/18)<1e-8);
  assert.ok(Math.abs(Math.hypot(b.vx,b.vy)-172*.99)<1e-8);
  assert.equal(rebound(150,a=>{a.lastDuelDamage=80;}).vy,0);
  assert.equal(rebound(150,(_,p)=>{p.charge=1;}).vy,0);
  assert.equal(rebound(150,(_,p)=>{p.kx=-80;}).vy,0);
  assert.equal(rebound(150,(_,p)=>{p.dashUntil=170;p.cl.dashSpeed=300;}).vy,0);
});

test('2.6 frost preserves its charge when out of reach, then pays full cooldown on a real pulse', () => {
  const a=duel('frost','beam'), [p,q]=a.balls;
  place(p,45,65); place(q,195,65); p.next=1;
  stepArena(a);
  assert.equal(p.next,39);
  assert.ok(!a.tickEvents.some(e=>e.kind==='icewave'));
  place(q,108,65);
  while(a.tick<38)stepArena(a);
  assert.equal(q.hp,q.maxHp);
  stepArena(a);
  assert.equal(p.next,39+p.cl.cooldown);
  assert.ok(a.tickEvents.some(e=>e.kind==='icewave'&&e.type==='hit'&&e.damage>0));
  assert.equal(a.lastDuelDamage,a.tick);
});

test('2.6 beam leads a crossing target once and keeps its warning direction even if the target escapes', () => {
  function fire(dodge) {
    const a=duel('beam','frost'),[p,q]=a.balls;
    place(p,45,75); place(q,160,75,0,110); p.next=1;
    stepArena(a);
    const cue=a.tickEvents.find(e=>e.kind==='beamcharge');
    assert.ok(cue.angle>0);
    if(dodge)place(q,160,30);
    while(a.tick<1+p.cl.windup)stepArena(a);
    const shot=a.tickEvents.find(e=>e.kind==='beam'&&e.type==='skill');
    assert.equal(shot.angle,cue.angle);
    return q.hp<q.maxHp;
  }
  assert.equal(fire(false),true);
  assert.equal(fire(true),false);
});

test('2.6 real mirror targets supply finite stationary velocities to predictive heroes and reproduce results', () => {
  function run(id) {
    const a=duel(id,'decoy');
    let mirror=false;
    while(!a.done) {
      stepArena(a);
      if(!mirror) {
        const o=a.objects.find(o=>o.kind==='decoy');
        if(o) {
          assert.deepEqual([o.vx,o.vy,o.kx,o.ky],[0,0,0,0]);
          mirror=true;
        }
      }
      for(const b of a.balls) {
        assert.ok([b.x,b.y,b.hp,b.vx,b.vy,b.kx,b.ky,b.aim??0,b.hero?.aim??0].every(Number.isFinite),id);
      }
    }
    assert.ok(mirror);
    return [a.outcome,arenaSnapshot(a)];
  }
  for(const id of ['gulper','one_punch','flash_draw','burrower','balloon_brawler']) {
    assert.deepEqual(run(id),run(id),id);
  }
});
