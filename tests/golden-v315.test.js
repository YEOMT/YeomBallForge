import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {goldenContact} from '../packages/sim/golden315.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {defendFour} from '../packages/sim/four313.js';
import {battleVerdict} from '../public/impact-hud.js';
import {hasDuelResult} from '../public/end-presentation.js';
import {matchMoment} from '../packages/sim/replay.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
function fixture(lane='a',area='a',lv=20,seed=315){
  const a=createArena(['L','R'].map(id=>({...signaturePreset('sig_golden',lv-1,lane,area),id,name:id})),{seed});
  const [b,t]=a.balls,c=b.sig.adapter;
  a.tick=1;
  const f=c.s.state.v315;
  return {a,b,t,c,f};
}
function activate(c){
  c.s.zone={left:0,right:c.a.width,rightClosed:true,bottom:c.a.height,until:800};
}
function shot(c){
  const {a,b,t}=c;
  Object.assign(b,{x:t.x-b.r-t.r,y:t.y,vx:164,vy:t.vy,kx:0,ky:t.ky});
  // This fixture isolates the chosen shooter, irrespective of mirror tie.
  const f=t.sig.state.v315,ready=f.ready;
  f.ready=c.tick+1;
  const claimed=goldenContact(a,b,t,true,true,false);
  f.ready=ready;
  if(!claimed)return;
  const body={power:c.b.cl.bodyPower};
  dispatch(c.b,'contact',{body,measuredClosing:120,nx:1,ny:0,x:c.b.x,y:c.b.y,rootAttackId:'kick/'+c.b.id+'/'+c.tick});
  assert.ok(body.cancelled,'reserved body');
  a.tick+=8;
  dispatch(b,'before');
  return a.pending.pop();
}
function wall(c,offset=0,miss=false){
  const g=c.s.state.v315.goal;
  dispatch(c.b,'enemy-wall',{side:miss?'other':g.wall,time:.5,cx:g.x+offset,cy:g.y+offset});
}
function angleTest(c){
  Object.assign(c.t,{vx:-145,vy:0,kx:0,ky:0,x:55,y:120});
  c.s.state.v315.goal={x:c.a.width,y:120,wall:'right',width:80};
  const body=shot(c);
  return {turn:(Math.PI-Math.abs(Math.atan2(c.t.vy,c.t.vx)))*180/Math.PI,body,
    push:Math.hypot(c.t.kx,c.t.ky)*c.t.cl.mass/c.J};
}

test('315 golden · four real walls, exact endpoints inclusive, outside miss, no idle bounce or duplicate goal',()=>{
  for(const side of ['left','right','top','bottom'])for(const offset of [-35,35,-35.01,35.01]){
    const {a,b,t,c,f}=fixture('a','a',2);
    const vertical=['left','right'].includes(side),sign=['right','bottom'].includes(side)?1:-1;
    const edge=sign===1?a.width:0;
    assert.notEqual(f.goal.wall,t.sig.state.v315.goal.wall);
    f.goal={wall:side,x:vertical?edge:120,y:vertical?120:edge,width:70};
    Object.assign(b,{x:120,y:120});
    shot(c);
    Object.assign(t,{x:vertical?edge-sign*(t.r+.8):120+offset,y:vertical?120+offset:edge-sign*(t.r+.8),
      vx:vertical?sign*150:0,vy:vertical?0:sign*150,kx:0,ky:0});
    stepArena(a);
    const goals=Math.abs(offset)<=35?1:0;
    assert.equal(f.goals,goals);
    assert.equal(f.shot,null);
    assert.equal(a.tickEvents.filter(e=>e.kind==='golden-goal'&&e.type==='hit').length,goals);
    if(goals){
      assert.notEqual(f.goal.wall,side);
      assert.notEqual(f.goal.wall,t.sig.state.v315.goal.wall);
    }
    a.tick++;wall(c);assert.equal(f.goals,goals);
  }
});

test('315 golden · diagonal projection uses first contact rather than the clamped end of the tick',()=>{
  for(const delta of [-.05,.05]){
    const {a,b,c,f,t}=fixture('a','a',2);
    f.goal={wall:'right',x:a.width,y:120,width:70};
    Object.assign(b,{x:120,y:120});
    shot(c);
    // +45° travel. It meets the right edge after .5 units and continues
    // sliding past the top end of the net during the same simulation tick.
    Object.assign(t,{x:a.width-t.r-.5,y:154.5+delta,vx:140,vy:140,kx:0,ky:0});
    stepArena(a);
    assert.ok(t.y>155);
    assert.equal(f.goals,delta<0?1:0);
    if(f.goals)near(f.lastGoal.impactY,155+delta);
  }
});

test('315 golden · late position correction invalidates the shot before the next wall bounce',()=>{
  const {a,b,c,t,f}=fixture();
  shot(c);
  dispatch(b,'post');
  t.correctedAt=a.tick;
  a.tick++;
  dispatch(b,'before');
  assert.equal(f.shot,null);wall(c);assert.equal(f.goals,0);
});

test('315 golden · no score after expiry, relocation, death or recontact, no shot on frozen target, armor permits an unassisted one-touch',()=>{
  for(const cause of ['time','contact','teleport','forced','dead','armor','frozen']){
    const {a,t,c,f}=fixture();
    c.s.charged=true;
    if(cause==='armor')t.armor={untilTick:10};
    if(cause==='frozen')a.sig.grip39={};
    shot(c);
    if(cause==='armor'){
      assert.ok(c.s.charged&&f.shot.oneTouch);
      a.tick++;wall(c);assert.equal(f.goals,1);
      continue;
    }
    if(cause==='frozen')assert.ok(c.s.charged&&!f.shot);
    else assert.ok(!c.s.charged&&f.shot);
    a.tick+=cause==='time'?108:1;
    if(cause==='teleport')t.teleportedAt=a.tick;
    if(cause==='forced')t.correctedAt=a.tick;
    if(cause==='contact')shot(c);
    if(cause==='dead')t.hp=0;
    wall(c);
    assert.equal(f.goals,0);
  }
});

test('315 golden · A force, instep, scorer, kick, finisher, home net, zone goal and knuckle shot',()=>{
  const {a,c,f}=fixture();
  activate(c);c.s.charged=true;
  const {body,push,turn}=angleTest(c);
  assert.ok(turn>=159&&turn<=180);assert.equal(f.shot.spread,21);near(push,.30+.06+.08+.30+.12);
  near(body.signatureDirect/c.D,.08+.14+.65);
  assert.ok(!c.s.charged);assert.equal(f.ready,81);
  near(f.shot.goal.width,80+.05*a.width);
  c.s.zone=null;
  a.tick++;wall(c);
  near(a.pending[0].power*c.b.atk/c.skillUnit,.74+.15);
  assert.equal(f.goals,1);
  a.tick=81;near(angleTest(c).push,.30+.06+.08+.08+.12);
  a.tick++;wall(c);
  assert.equal(f.goals,2);
  a.tick=161;near(angleTest(c).body.signatureDirect/c.D,.08+.12+.20);
  assert.equal(a.done,false);
});

test('315 golden · B aim angle and width capped, first outside bounce only, curve stops at first wall or +24',()=>{
  const {a,b,c,f}=fixture('b','b');
  activate(c);c.s.charged=true;
  const w=f.goal.width;
  near(w/a.width,.34+.04+.04+.03);
  const {turn,push,body}=angleTest(c);
  near(push,.3);assert.ok(turn>=155&&turn<=180);assert.equal(f.shot.spread,10);near(body.signatureDirect,0);
  assert.ok(f.shot.pass&&f.shot.curve);
  const angle=()=>Math.atan2(c.t.vy,c.t.vx);
  const initial=angle();
  c.s.zone=null;
  for(let tick=10;tick<=39;tick++){a.tick=tick;dispatch(b,'before');}
  near(Math.abs(angle()-initial)*180/Math.PI,30);
  a.tick++;wall(c,0,true);wall(c,0,true);
  assert.ok(f.shot&&!f.shot.pass&&!f.shot.curve);
  a.tick++;wall(c);assert.equal(f.goals,1);
  a.tick=100;activate(c);c.s.charged=true;shot(c);
  a.tick++;wall(c,0,true);assert.equal(f.shot.curve,false);
  a.tick++;wall(c,0,true);assert.equal(f.shot,null);
  a.tick=200;c.s.zone=null;assert.ok(angleTest(c).turn>=154);assert.equal(f.shot.spread,11);
  a.tick++;wall(c,0,true);assert.equal(f.shot,null);
});

test('315 golden · C lock duration, shorter cooldown, retry, speed, shield, extra time and single-use wide goal',()=>{
  const {a,b,c,f}=fixture('c');
  activate(c);c.s.charged=true;shot(c);
  near(f.shot.goal.width/a.width,.34+.05+.10);
  assert.equal(f.shot.until,9+108+12+18);assert.equal(f.ready,73);
  a.tick=10;wall(c,0,true);
  dispatch(b,'before');near(c.s.state.drive,1.10);
  a.tick=46;dispatch(b,'before');near(c.s.state.drive,1);
  c.s.zone=null;
  a.tick=73;near(shot(c).signatureDirect/c.D,.1+.3);
  assert.equal(f.shot.until,81+108+12);
  near(f.shot.goal.width/a.width,.34);
  a.tick++;wall(c);near(f.shield/b.maxHp,.04);
  near(defendFour(b,{},b.maxHp),b.maxHp*.96);
  near(defendFour(b,{},b.maxHp),b.maxHp);
  a.tick=200;c.s.charged=true;near(shot(c).signatureDirect,0);
  a.tick++;wall(c);near(a.pending.at(-1).power*b.atk/c.skillUnit,.74+.55);
  a.tick+=120;near(defendFour(b,{},b.maxHp),b.maxHp);
});

function racing(left,right){
  const {a,b,t,c,f}=fixture('a','a',2);
  const g=t.sig.state.v315;
  Object.assign(f,{goals:2,goal:{wall:'right',x:a.width,y:120,width:80}});
  Object.assign(g,{goals:2,goal:{wall:'left',x:0,y:120,width:80}});
  // Isolate the simultaneous net arbitration from mirror wind-up ownership.
  f.shot={id:'left',targetId:t.id,at:1,until:109,goal:{...f.goal}};
  if(right!=null)g.shot={id:'right',targetId:b.id,at:1,until:109,goal:{...g.goal}};
  Object.assign(b,{x:b.r+(right??3),y:120,vx:-130,vy:0,kx:0,ky:0,hp:1});
  Object.assign(t,{x:a.width-t.r-left,y:120,vx:130,vy:0,kx:0,ky:0});
  a.limitTicks=2;
  a.pending.push({target:b,source:t,power:100,kind:'body'});
  stepArena(a);
  return a;
}

test('315 golden · third physical goal wins immediately over lethal damage and timeout, both HP preserved',()=>{
  const a=racing(.75,null),frame=arenaSnapshot(a);
  assert.equal(a.done,true);assert.equal(a.outcome.reason,'golden_goal');
  assert.deepEqual(a.outcome.goals,{L:3,R:2});assert.equal(a.outcome.decisionTick,2);
  assert.equal(a.outcome.winnerId,'L');assert.equal(a.results[0].id,'L');
  assert.equal(a.balls[0].hp,1);assert.equal(a.balls[1].hp,a.balls[1].maxHp);
  assert.ok(a.balls.every(b=>b.alive&&!b.kills));
  assert.equal(a.tickEvents.filter(e=>e.kind==='golden-win').length,1);
  assert.ok(!a.tickEvents.some(e=>['hit','ko'].includes(e.type)));
  assert.ok(hasDuelResult(frame));
  assert.equal(battleVerdict(frame).title,'3골 승리');assert.equal(battleVerdict(frame).knockout,false);
  assert.equal(matchMoment({reasonCode:'golden_goal',players:a.results,winnerId:'L'}).scene,'L 3골 승리');
  stepArena(a);assert.deepEqual(arenaSnapshot(a),frame);
});

test('315 golden · simultaneous valid goals use exact wall arrival then seeded order, not HP or loop order',()=>{
  for(const [left,right] of [[.5,1],[1,.5],[.5,.5]]){
    const a=racing(left,right);
    assert.deepEqual(a.outcome.goals,{L:3,R:3});
    assert.equal(a.outcome.winnerId,left===right?a.balls.find(b=>b.decisionTie===0).id:left<right?'L':'R');
    assert.equal(a.outcome.tieRule,left===right?'seeded_order':'wall_time');
  }
});

test('315 golden · two goals never replace a regular timeout or KO',()=>{
  for(const ko of [true,false]){
    const {a,b,t,f}=fixture();
    a.limitTicks=2;f.goals=2;
    Object.assign(b,{hp:1,x:50,y:50});Object.assign(t,{x:190,y:190});
    if(ko)a.pending.push({target:b,source:t,kind:'body',power:100,nx:-1,ny:0,attackId:'lethal'});
    stepArena(a);
    assert.equal(a.outcome.reason,ko?'ko':'decision_time');
    assert.equal(a.outcome.winnerId,t.id);assert.deepEqual(a.outcome.goals,{L:2,R:0});
  }
});
