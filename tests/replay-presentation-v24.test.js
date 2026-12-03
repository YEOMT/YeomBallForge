import test from 'node:test';
import assert from 'node:assert/strict';
import {PresentationClock,HpTrail} from '../public/presentation.js';

const snapshot=(tick,hp)=>({id:'recorded',tick,balls:[{id:'p',hp}],events:tick?[{type:'hit',seq:tick,tick,damage:10}]:[]});

test('bounded replay releases an old frame only after HP and its event commit together',()=>{
  const live=new PresentationClock(),replay=new PresentationClock({maxFrames:2});
  const before=snapshot(0,100),after=snapshot(6,90);
  for(const clock of [live,replay]){clock.push(before);clock.sample(0);clock.push(after);}
  assert.equal(replay.releaseReplayFrames(),false);
  for(const now of [25,50,75,100])assert.deepEqual(replay.sample(now),live.sample(now));
  assert.equal(replay.releaseReplayFrames(),true);assert.deepEqual(replay.frames,[after]);
  assert.equal(replay.frames[0].balls[0].hp,90);assert.equal(replay.frames[0].events[0].tick,6);
  assert.equal(live.releaseReplayFrames(),false);assert.equal(live.frames.length,2);
});

test('bounded replay preserves hitstop, playback rate and final red HP settling',()=>{
  for(const reduced of [false,true])for(const playbackRate of [.5,1,2]){
    const live=new PresentationClock(),replay=new PresentationClock({maxFrames:2}),trails=[new HpTrail(),new HpTrail()];
    for(const clock of [live,replay]){clock.push(snapshot(0,100));clock.sample(0);clock.push({...snapshot(6,0),done:true});clock.stop(80,0);}
    trails.forEach(t=>t.value('p',100,100,0));
    for(let now=20;now<=1200;now+=20){
      const expected=live.sample(now,{reduced,playbackRate}),actual=replay.sample(now,{reduced,playbackRate});
      assert.deepEqual(actual,expected);
      assert.deepEqual(trails[1].value('p',actual.frame.balls[0].hp,100,actual.effectTime),trails[0].value('p',expected.frame.balls[0].hp,100,expected.effectTime));
      if(actual.frame.tick===6)assert.equal(replay.releaseReplayFrames(),true);
    }
    assert.equal(replay.frames.length,1);assert.equal(replay.tick,6);
  }
});

test('default live buffer remains64 and replay window stays2 across recorded frames',()=>{
  const live=new PresentationClock();for(let tick=0;tick<500;tick++)live.push(snapshot(tick,100));assert.equal(live.frames.length,64);
  const replay=new PresentationClock({maxFrames:2});replay.push(snapshot(0,100));replay.sample(0);
  for(let tick=6;tick<=2400;tick+=6){replay.push(snapshot(tick,100));assert.ok(replay.frames.length<=2);replay.sample(tick*1000/60);assert.equal(replay.releaseReplayFrames(),true);assert.equal(replay.frames.length,1);}
  replay.reset();assert.equal(replay.frames.length,0);
});
