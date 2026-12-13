import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';
import {validateReplayRecord,createReplayFrameReader,REPLAY_FRAME_ENCODING} from '../packages/replay/frame-codec.js';

function duel(first='basic',second='basic',options={},level=1) {
  const builds=[first,second].map((id,i)=>({id:'p'+i,...signaturePreset(id,id==='basic'?0:level)}));
  return createArena(builds,{seed:12345,...options});
}
function place(b,x,y,vx=0,vy=0) {
  Object.assign(b,{x,y,px:x,py:y,vx,vy,kx:0,ky:0,next:99999});
  b.cl.speed=Math.hypot(vx,vy);
}
function near(x,y,eps=1e-6) { assert.ok(Math.abs(x-y)<=eps,x+' != '+y); }
function approach({mass=1,v=150,glance=0,prepare=()=>{}}={}) {
  const a=duel(), [p,q]=a.balls;
  place(p,98,100,v);place(q,135,100+glance,-v);
  p.cl.mass=mass;q.cl.mass=1;
  prepare(a,p,q);stepArena(a);
  return {a,p,q,c:arenaSnapshot(a).contacts?.[0]};
}
test('v3.6 court applies only to current signature duels and the two live domains share a single half-open seam',()=>{
  const a=duel('frost','bolt',{},15);
  const legacy=createArena([{id:'p'},{id:'q'}]);
  assert.deepEqual([a.width,a.height,...a.balls.map(b=>b.r)],[244,244,17,17]);
  assert.equal(legacy.width,240);
  assert.equal(duel('frost','bolt',{combatTuning:{classicLayout:true}}).width,290);
  assert.equal(duel('frost','bolt',{mode:'rumble'}).impact,undefined);
  assert.equal(createArena([{id:'p'},{id:'q'}],{combatTuning:{archived232:true}}).width,232);
  for(const b of a.balls)Object.assign(b.sig,{status:'active',until:200,startedAt:0});
  stepArena(a);
  const [l,r]=a.balls.map(b=>b.sig.zone).sort((x,y)=>x.left-y.left);
  assert.deepEqual([l.right,l.rightClosed,r.left,r.rightClosed,r.right],[122,false,122,true,244]);
  a.balls[0].sig.status='spent';stepArena(a);
  assert.equal(a.balls[1].sig.zone.left,0);assert.equal(a.balls[1].sig.zone.right,244);
});

test('Q01 one swept contact, two independent attacks, direction and asymmetric bounded rebound',()=>{
  const {a,c,p,q}=approach();
  assert.deepEqual([c.tick,c.i,c.j,c.x,c.y,c.nx,c.ny,c.paid],[1,0,1,116.5,100,1,0,3]);
  assert.equal(a.impact.contacts.length,1);
  const hits=a.tickEvents.filter(e=>e.type==='hit'&&e.bodyContact);
  assert.equal(new Set(hits.map(e=>e.rootAttackId)).size,2);
  assert.equal(c.di,c.dj);assert.equal(c.ai,false);assert.equal(c.aj,false);
  near(q.vx-p.vx,300*.985);near(q.kx,0);near(p.kx,0);
  assert.ok(approach({glance:11}).c.strength<c.strength);
  const heavy=approach({mass:2});
  assert.equal(heavy.a.impact.boostAt,1);
  assert.ok(heavy.c.dj>1.15*heavy.c.di&&heavy.c.aj&&!heavy.c.ai);
  near(heavy.p.kx,0);near(heavy.q.kx,Math.min(24,heavy.q.vx*.08));
  near(heavy.q.ky,0);assert.equal(heavy.q.wallHit,null);
  const fast=approach({mass:2,v:254});
  assert.ok(fast.q.vx+fast.q.kx<=425+1e-6);
});

test('Q02 block, prior kick, frozen body, lethal damage, warp and overlap-only correction never add a rebound',()=>{
  const shield=approach({mass:2,prepare:(a,p,q)=>Object.assign(q.sig,{guard:300,guardUntil:20})});
  assert.ok(shield.a.tickEvents.some(e=>e.type==='block'&&e.blocked>0));
  assert.ok(shield.a.tickEvents.some(e=>e.bodyContact&&e.blocked>0));
  assert.equal(shield.a.impact.boostAt,-Infinity);
  for(const prepare of [(a,p,q)=>{q.kx=-5},(a,p,q)=>{q.hp=.1},(a,p,q)=>{q.heroControl={until:9};q.x=133}]){
    const {a}=approach({mass:2,prepare});
    assert.equal(a.impact.boostAt,-Infinity);
  }
  assert.equal(approach({prepare:(a,p,q)=>{q.teleportedAt=1}}).c,undefined);
  assert.equal(approach({v:0,prepare:(a,p,q)=>{q.x=125}}).c,undefined);
});

test('Q03 first wall follows hard contact within six ticks, double-axis corner emits one actual wall and no phantom hit',()=>{
  const {a,q}=approach({mass:2,prepare:(a,p,q)=>{p.x=182;q.x=219}});
  const hp=q.hp;
  for(let i=0;i<6&&!a.tickEvents.some(e=>e.type==='wall'&&e.sourceId===q.id);i++)stepArena(a);
  assert.ok(a.tickEvents.some(e=>e.type==='wall'&&e.wallX===a.width));
  assert.equal(q.hp,hp);
  const corner=duel(),[b,t]=corner.balls;
  place(b,17.2,17.3,-175,-160);place(t,160,110);
  stepArena(corner);
  const walls=corner.tickEvents.filter(e=>e.type==='wall');
  assert.equal(walls.length,1);
  assert.deepEqual([walls[0].wallX,walls[0].wallY,walls[0].nx,walls[0].ny],[0,0,-1,-1]);
  assert.ok(b.vx>0&&b.vy>0);
  stepArena(corner);assert.ok(b.x>17&&b.y>17);
});

test('Q04 real wall-launch root pays once, normal wall does not, fire still charges',()=>{
  const a=duel('crimson'),[b,t]=a.balls;
  const launch=()=>{place(b,17.1,110,-180);b.kx=-120;
    b.wallHit={source:t,nx:-1,ny:0,at:0,until:30,attackId:'one',power:.5};};
  place(t,145,155);launch();stepArena(a);
  assert.equal(b.charge,1);
  const hits=()=>a.tickEvents.filter(e=>e.kind==='wallslam'&&e.damage>0);
  assert.equal(hits().length,1);assert.equal(hits()[0].impactOriginTick,0);
  assert.equal(hits()[0].rootAttackId,'one');assert.equal(hits()[0].wallContact,true);
  launch();stepArena(a);assert.equal(hits().length,0);
  assert.equal(a.events.filter(e=>e.type==='wall').length,2);
});

test('Q05 retain the measured .020 passive mace turn, without introducing tracking on other classes',()=>{
  function angle(id,prepare=()=>{}){
    const a=duel(id),[b,t]=a.balls;
    place(b,80,65,175);place(t,80,190);prepare(a,b);stepArena(a);
    return Math.atan2(b.vy,b.vx);
  }
  near(angle('mace'),.020);near(angle('frost'),0);
  near(angle('mace',(_,b)=>{b.flinchUntil=1}),0);
  near(angle('mace',(_,b)=>{b.dashUntil=1;b.cl.dashSpeed=175}),0);
});

test('Q06 wall assists use independent contact time, global 300-tick lock and 5 degree cap even while burning',()=>{
  function both(a,t,prepare=()=>{}){
    const [b,c]=a.balls;
    a.tick=t-1;
    place(b,17.1,55,-150);place(c,a.width-17.1,190,150);
    prepare(a,b,c);stepArena(a);return [b,c];
  }
  const a=duel();
  near(both(a,299)[0].vy,0);
  const [p,q]=both(a,300,ar=>{ar.lastDuelDamage=299});
  near(Math.atan2(p.vy,p.vx),Math.PI/36);near(Math.hypot(p.vx,p.vy),150*.99);near(q.vy,0);
  assert.equal(a.impact.adjusted,300);
  near(both(a,599)[0].vy,0);assert.ok(both(a,600)[0].vy>0);
  near(both(duel('beam'),300,(_,b)=>{b.charge=1})[0].vy,0);
  near(both(duel(),300,(_,b)=>{b.kx=-8})[0].vy,0);
  const burn=duel();burn.burning=true;
  const b=both(burn,2000)[0];near(Math.atan2(b.vy,b.vx),Math.PI/36);
  const dots=duel(),[x,y]=dots.balls;
  x.dots.set('dot',{owner:y,kind:'burn',power:.1,next:298,end:301,stacks:1,attackId:'dot'});
  both(dots,298);assert.equal(dots.lastDuelDamage,298);
  assert.ok(both(dots,300)[0].vy>0);
  const {a:touch}=approach();
  near(both(touch,300)[0].vy,0);assert.ok(both(touch,301)[0].vy>0);
});

test('Q06 no damage during cooldown still updates contact clock; touches up to five ticks apart form one group',()=>{
  const {a,p,q}=approach();
  function repeat(t){
    a.tick=t-1;
    for(const b of [p,q])b.flinchUntil=-1;
    place(p,98,100,150);place(q,135,100,-150);stepArena(a);
  }
  repeat(6);assert.equal(a.impact.last,1);
  repeat(12);assert.equal(a.impact.last,12);
  assert.equal(a.impact.contacts.at(-1).paid,0);
  assert.equal(a.tickEvents.some(e=>e.type==='hit'),false);
  assert.equal(arenaSnapshot(a,{sinceTick:6}).contacts.length,1);
  assert.equal(arenaSnapshot(a,{sinceTick:12}).contacts,undefined);
});

test('terminal, live, compressed, cached and old replay contacts are bounded and deterministic',async()=>{
  const fatal=()=>approach({prepare:(a,p,q)=>{q.hp=.01}}).a;
  const a=fatal();assert.ok(a.done);
  const frame={...arenaSnapshot(a),events:[]};
  assert.deepEqual(frame.contacts,arenaSnapshot(fatal()).contacts);
  const packed=packFrame(frame);assert.deepEqual(unpackFrame(packed).contacts,frame.contacts);
  const record={frames:[packed],frameEncoding:REPLAY_FRAME_ENCODING,events:[]};
  const reader=createReplayFrameReader(record,{inflate:unpackFrame});
  assert.deepEqual((await reader.get(0)).contacts,frame.contacts);reader.close();
  const contact=frame.contacts[0];
  for(const changed of [{tick:0},{j:0},{nx:2},{paid:4},{speed:Infinity},{x:-1},{di:854},{garbage:5}]){
    const bad={...frame,contacts:[{...contact,...changed}]};
    assert.throws(()=>packFrame(bad));
    assert.throws(()=>validateReplayRecord({frames:[bad],events:[]}));
  }
  assert.throws(()=>packFrame({...frame,contacts:[contact,contact,contact]}));
  const old={...frame,width:240,height:240};delete old.contacts;
  assert.deepEqual(unpackFrame(packFrame(old)).width,240);
});
