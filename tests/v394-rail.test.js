import test from 'node:test';
import assert from 'node:assert/strict';
import {stepArena} from '../packages/sim/arena.js';
import {contactArena} from './archived-contact-fixture.js';

function ride(axis,sign,offset,opponent){
  const a=contactArena([['me','sig_rail',19,'a','a'],['them','sig_brawler',19,'c','b']],{seed:'rail394'});
  const [b,t]=a.balls;
  const swap=(x,y)=>axis==='x'?[x,y]:[y,x];
  [b.x,b.y]=swap(sign>0?226.9:17.1,offset);
  [b.vx,b.vy]=swap(240*sign,50);
  [t.x,t.y]=swap(sign>0?45:199,opponent);
  [t.vx,t.vy]=swap(0,130);
  stepArena(a);
  const events=kind=>a.events.filter(e=>e.kind===kind&&e.sourceId===b.id);
  const start=events('rail-slide')[0];
  assert.ok(start);
  let distance=0;
  while(b.sig.state.rail39?.sliding&&a.tick<=start.tick+30){
    const x=b.x,y=b.y;
    stepArena(a);
    const delta=Math.hypot(b.x-x,b.y-y);
    assert.ok(delta<=425/60+.00001,'must move through the solver');
    assert.ok(b.x>=b.r&&b.y>=b.r&&b.x<=244-b.r&&b.y<=244-b.r);
    if(b.sig.state.rail39?.sliding)distance+=delta;
  }
  const cue=events('rail-warning')[0],launch=events('rail-launch')[0];
  assert.equal(events('rail-warning').length,1);
  assert.equal(events('rail-launch').length,1);
  assert.equal(start.rootAttackId,cue.rootAttackId);
  assert.equal(cue.rootAttackId,launch.rootAttackId);
  assert.equal(launch.tick-cue.tick,9);
  assert.equal(launch.tick-start.tick,25);
  assert.equal(cue.durationTicks,9);
  assert.equal(events('rail-ram').length,0);
  assert.ok(distance>24&&distance<=75.001);
  const inward=-sign*(axis==='x'?launch.nx:launch.ny);
  assert.ok(inward>=Math.sin(Math.PI*40/180)-1e-6&&inward<=Math.sin(Math.PI*55/180)+1e-6);
  assert.deepEqual([launch.nx,launch.ny],[cue.nx,cue.ny]);
  assert.ok(Math.abs(launch.nx*b.vy-launch.ny*b.vx)<.01);
  // Opponent wall entries can change the global event sequence independently.
  const {seq,eventId,...trajectory}=launch;
  return {distance,trajectory,position:[b.x,b.y],velocity:[b.vx,b.vy]};
}

test('3.9.4 rail • all four walls, both corners, bounded movement, locked direction',()=>{
  for(const axis of ['x','y'])for(const sign of [-1,1])for(const start of [17.25,59,130,185,226.75]){
    const sample=ride(axis,sign,start,71);
    assert.deepEqual(ride(axis,sign,start,169),sample);
    if(start===130)assert.ok(sample.distance>65);
  }
});
