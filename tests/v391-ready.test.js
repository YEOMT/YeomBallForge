import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';

function game(job,level=20){
  const a=createArena([
    {id:'p',...signaturePreset('sig_'+job,level-1,'a','a')},
    {id:'q',...signaturePreset('basic',0)}
  ],{seed:391,id:'ultimate'});
  const [p,q]=a.balls;
  q.hp=q.maxHp=q.initialMaxHp=p.maxHp;
  return a;
}
function advance(a,to,contact=false){
  const [p,q]=a.balls;
  while(a.tick<to){
    const touch=contact&&a.tick===to-1;
    Object.assign(p,{x:85,y:115,vx:120,vy:0,kx:0,ky:0});
    Object.assign(q,{x:touch?85+p.r+q.r:160,y:115,vx:-120,vy:0,kx:0,ky:0});
    stepArena(a);
    assert.ok(!a.done||a.tick===to);
  }
}
function state(a){
  const frame={...arenaSnapshot(a),events:[]};
  const saved=unpackFrame(packFrame(frame));
  assert.equal(saved.balls[0].signature.charged,frame.balls[0].signature.charged);
  return saved.balls[0].signature;
}
const signals=(a,type)=>a.events.filter(e=>e.sourceId==='p'&&e.kind==='transcend'&&e.type===type).map(e=>e.tick);

test('3.9.1 · a held charge outlasts two global warnings and its next windup waits for actual use',()=>{
  const a=game('brawler');
  advance(a,42);
  assert.equal(state(a).castUntil,70);
  advance(a,69);assert.equal(state(a).charged,false);
  for(const tick of [70,261,262,290,482,508]){
    advance(a,tick);assert.equal(state(a).charged,true);
  }
  assert.deepEqual(signals(a,'signature-warning'),[42]);
  assert.deepEqual(signals(a,'signature'),[]);
  advance(a,509,true);
  const release=state(a);
  assert.equal(release.charged,false);
  assert.equal(release.releasedAt,509);
  assert.deepEqual(signals(a,'signature'),[509]);
  advance(a,510);assert.equal(state(a).charged,false);
  advance(a,700);assert.deepEqual(signals(a,'signature-warning'),[42]);
  advance(a,701);assert.equal(state(a).castUntil,729);
  assert.deepEqual(signals(a,'signature-warning'),[42,701]);
  advance(a,728);assert.equal(state(a).charged,false);
  advance(a,729);assert.equal(state(a).charged,true);
  advance(a,730,true);
  assert.deepEqual(signals(a,'signature'),[509,730]);
});
test('3.9.1 · stored impulse alone, punch cooldown and no contact cannot consume a charge',()=>{
  const a=game('taichi');
  advance(a,80,true);
  assert.ok(a.balls[0].sig.state.stored);
  assert.equal(state(a).charged,true);
  advance(a,115,true);
  assert.deepEqual(signals(a,'signature'),[115]);
  const b=game('one_punch');
  advance(b,71,true);
  assert.deepEqual(signals(b,'signature'),[71]);
  advance(b,292,true);
  assert.equal(state(b).charged,true);
  assert.deepEqual(signals(b,'signature'),[71]);
});
test('3.9.1 · below Lv.20, at KO and at timeout there is no queued READY or pending warning',()=>{
  const low=game('bomb',19);
  advance(low,300);
  assert.equal(state(low).charged,undefined);
  assert.deepEqual(signals(low,'signature-warning'),[]);
  for(const limit of [59,310]){
    const a=game('balloon');
    a.limitTicks=limit;advance(a,limit);
    assert.ok(a.done);
    assert.equal(state(a).charged,false);
    assert.equal(state(a).ultimateAt,undefined);
  }
  const ko=game('taichi');
  advance(ko,100);
  ko.balls[0].hp=.1;advance(ko,101,true);
  assert.ok(ko.done);
  assert.equal(state(ko).charged,false);
  assert.deepEqual(signals(ko,'signature'),[]);
  const fresh=game('taichi');
  advance(fresh,1);assert.equal(state(fresh).charged,false);
});
