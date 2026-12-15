import test from 'node:test';
import assert from 'node:assert/strict';
import {stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {contactArena} from './archived-contact-fixture.js';

// Fix the incoming trajectory only. The real solver detects each contact,
// assigns the episode, and decides whether a hit or a miss was registered.
function fixture(kind,level=2,path='c',zone='a'){
  const a=contactArena([
    ['p','sig_'+kind,level-1,path,zone],
    ['q','basic',0]
  ],{seed:39102,id:'contact'});
  const [p,q]=a.balls;
  return {a,p,q,s:p.sig.state};
}
function place(b,x,y,vx,vy=0){
  Object.assign(b,{x,y,vx,vy,kx:0,ky:0});
}
function contact({a,p,q},speed=80,tangent=0){
  place(p,90,115,speed,tangent);
  place(q,90+p.r+q.r,115,-speed,tangent);
  stepArena(a);
}
const events=(a,kind)=>a.events.filter(e=>e.kind===kind);

function rail(ultimate,targetY){
  const f=fixture('rail',ultimate?20:2);
  const {a,p,q,s}=f;
  if(ultimate)a.tick=69;
  place(p,p.r+.1,100,-235,70);
  place(q,194,targetY,-80);
  stepArena(a);
  assert.equal(s.rail39.sliding,true);
  for(let i=0;i<20&&s.rail39.sliding;i++)stepArena(a);
  assert.equal(s.rail39.sliding,false);
  assert.equal(events(a,'rail-launch').length,1);
  if(ultimate)assert.equal(s.rail39.ult,'c');
  return f;
}
function bounce({a,p,q},i){
  place(p,i%2?a.width-p.r-.1:p.r+.1,100,i%2?230:-230,50);
  place(q,125,182,0,-80);
  stepArena(a);
  assert.ok(a.tickEvents.some(e=>e.type==='wall'&&e.sourceId==='p'));
}
test('3.9.1 · moving the target cannot steer a fixed rail launch or the flight after it',()=>{
  for(const ultimate of [false,true]){
    const left=rail(ultimate,65),right=rail(ultimate,181);
    const sample=({p,s})=>[p.x,p.y,p.vx,p.vy,s.rail39.until];
    for(let i=0;i<12;i++){
      assert.deepEqual(sample(left),sample(right));
      for(const f of [left,right]){
        assert.ok(Math.hypot(f.p.vx+f.p.kx,f.p.vy+f.p.ky)<=425.00001);
        stepArena(f.a);
      }
    }
  }
});
test('3.9.1 · one rail bank, two for C, never reset the original deadline or pay a missed ram',()=>{
  for(const ultimate of [false,true])for(const expire of [true,false]){
    const f=rail(ultimate,70),{a,s}=f,flight=s.rail39;
    const {until}=flight;
    assert.equal(events(a,'rail-launch')[0].expiresAtTick,until);
    const banks=ultimate?2:1;
    for(let i=1;i<=banks;i++){
      bounce(f,i);
      assert.equal(s.rail39,flight);
      assert.equal(flight.until,until);
    }
    if(expire){
      a.tick=until-1;
      contact(f);
    }else bounce(f,banks+1);
    assert.equal(s.rail39,null);
    assert.equal(events(a,'rail-launch').length,1);
    assert.equal(events(a,'rail-ram').length,0);
  }
});

test('3.9.1 · a returned bomb has one deadline and one explosion from the actual current owner',()=>{
  const f=fixture('bomb'),{a,p,q,s}=f;
  contact(f);
  const bomb=s.bombs39[0];
  const {frozenPower,fuseEndTick,group:{root}}=bomb;
  const bat=age=>{
    place(p,35,100,70);
    place(q,130,100,-95);
    Object.assign(bomb,{x:130-q.r-bomb.r-.1,y:100,vx:110,vy:0});
    a.tick=bomb.born+age-1;
    stepArena(a);
  };
  bat(7); // physically reflected inside the initial safety interval
  assert.equal(bomb.currentOwnerId,p.id);
  place(q,200,100,0,90);
  stepArena(a);
  bat(9);
  assert.equal(bomb.currentOwnerId,q.id);
  assert.equal(bomb.originalCreatorId,p.id);
  assert.equal(bomb.fuseEndTick,fuseEndTick);
  assert.equal(bomb.frozenPower,frozenPower);
  assert.equal(bomb.group.root,root);
  const snapshot=arenaSnapshot(a).objects.find(o=>o.id===bomb.id);
  assert.equal(snapshot.ownerId,q.id);
  assert.equal(snapshot.creatorId,p.id);
  assert.equal(snapshot.expires,fuseEndTick);
  place(p,85,100,0,85);
  place(q,204,172,0,-85);
  Object.assign(bomb,{x:120,y:100,vx:5,vy:0});
  a.tick=fuseEndTick-1;
  stepArena(a);stepArena(a);
  const hits=events(a,'bomb-blast');
  assert.equal(events(a,'bomb-retake').length,1);
  assert.equal(events(a,'bomb-explode').length,1);
  assert.equal(hits.length,1);
  assert.equal(hits[0].tick,fuseEndTick);
  assert.equal(hits[0].sourceId,q.id);
  assert.equal(hits[0].targetId,p.id);
  assert.equal(hits[0].creatorId,p.id);
  assert.equal(hits[0].rootAttackId,root.id);
  assert.equal(s.bombs39.length,0);
});
test('3.9.1 · twin charges share a budget and a missed twin cannot pay its sibling',()=>{
  const f=fixture('bomb',16,'b','b'),{p,q,a,s}=f;
  a.tick=164;
  contact(f);
  const [one,two]=s.bombs39;
  assert.ok(one&&two);
  assert.equal(one.group.root,two.group.root);
  assert.equal(one.frozenPower,two.frozenPower);
  assert.equal(one.frozenPower+two.frozenPower,one.group.base);
  assert.ok(one.blast<=17*2.8);
  for(const o of [one,two]){
    place(p,35,35,65);
    place(q,135,120,-65);
    Object.assign(o,{x:o===one?170:220,y:120,vx:0,vy:0});
    a.tick=o.fuseEndTick-1;
    stepArena(a);
  }
  const blasts=events(a,'bomb-explode');
  assert.deepEqual(blasts.map(e=>e.objectId),[one.id,two.id]);
  const hits=events(a,'bomb-blast');
  assert.equal(hits.length,1);
  assert.equal(hits[0].tick,one.fuseEndTick);
  assert.equal(hits[0].rootAttackId,one.group.root.id);
});

test('3.9.1 · Taichi C cannot spend READY without a real impulse and a fresh second contact',()=>{
  const f=fixture('taichi',20),{a,p,q,s}=f;
  a.tick=69;
  // Separating overlap provides no solver impulse.
  place(p,100,115,-100);
  place(q,126,115,100);
  stepArena(a);
  assert.ok(!s.stored);
  assert.equal(p.sig.charged,true);
  const separate=()=>{
    place(p,64,115,-75);place(q,170,115,75);
    stepArena(a);
  };
  separate();
  contact(f,40,158);
  const stored=s.stored;
  assert.ok(stored&&stored.q>0&&stored.q<1,'Taichi C must store a measured impact first');
  assert.equal(p.sig.charged,true);
  const serial=a.expansion.serial;
  contact(f,40,158);
  assert.equal(a.expansion.serial,serial);
  assert.equal(s.stored,stored);
  assert.equal(events(a,'taichi-counter').length,0);
  separate();
  contact(f,40,158);
  assert.equal(a.expansion.serial,serial+1);
  assert.equal(s.stored,null);
  assert.equal(p.sig.charged,false);
  assert.equal(events(a,'taichi-release').length,1);
  assert.equal(events(a,'taichi-counter').length,1);
  // C now rewards the return directly, preserving the measured impulse.
  assert.equal(events(a,'taichi-release')[0].q,stored.q);
  assert.equal(events(a,'taichi-counter')[0].abilityId,p.sig.ultimate.id);
});
