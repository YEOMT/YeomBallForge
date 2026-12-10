import test from 'node:test';
import assert from 'node:assert/strict';
import {PresentationClock} from '../public/presentation.js';
import {feedbackFor} from '../public/combat-feedback.js';

const snapshot=(tick,extra={})=>({id:'duel',tick,balls:[{hp:100-tick}],events:[{seq:tick}],...extra});

test('slow recovery follows the same curve at different display refresh rates',()=>{
  const makeClock=()=>{
    const clock=new PresentationClock();
    clock.push(snapshot(0));clock.push(snapshot(12));clock.sample(0);
    clock.pulse({stopMs:50,slowMs:100,slowRate:.4},0);
    return clock;
  };
  const coarse=makeClock(),fine=makeClock();
  assert.equal(coarse.sample(50).tick,0);
  assert.equal(fine.sample(50).tick,0);
  const atEnd=coarse.sample(150);
  for(let now=60;now<=140;now+=10)fine.sample(now);
  assert.ok(Math.abs(fine.sample(150).tick-atEnd.tick)<1e-9);
  assert.ok(atEnd.tick<6&&atEnd.tick>0);
  assert.equal(coarse.ramp,null);
});

test('a display step across multiple snapshots commits their HP and events in order, once',()=>{
  const clock=new PresentationClock();
  for(const tick of [0,3,6,9])clock.push(snapshot(tick));
  assert.deepEqual(clock.sample(0).commits.map(f=>f.tick),[0]);
  const sample=clock.sample(60,{playbackRate:2});
  assert.deepEqual(sample.commits.map(f=>[f.tick,f.balls[0].hp,f.events[0].seq]),[[3,97,3],[6,94,6]]);
  assert.deepEqual(clock.sample(61).commits,[]);
  assert.deepEqual(clock.sample(100).commits.map(f=>f.tick),[9]);
});

test('KO freeze holds the final cosmetic clock and reduced motion clears the freeze and ramp',()=>{
  const clock=new PresentationClock();
  const final=snapshot(6,{done:true,outcome:{winnerId:'A',reason:'ko'}});
  clock.push(snapshot(0));clock.sample(0);clock.push(final);
  const before=clock.sample(100);
  clock.pulse(feedbackFor({type:'ko',kind:'ko'}),100);
  const during=clock.sample(150);
  assert.equal(during.effectTime,before.effectTime);
  assert.equal(during.frame,final);
  const reduced=clock.sample(175,{reduced:true});
  assert.ok(reduced.effectTime>during.effectTime);
  assert.equal(clock.hold,0);assert.equal(clock.ramp,null);
  assert.equal(reduced.frame.outcome,final.outcome);
});

test('zero damage or DOT cannot trigger a speed ramp, weak taps stay below heavy impacts',()=>{
  const light=feedbackFor({type:'hit',kind:'body',damage:3,impactGrade:1,impactStrength:.15});
  const heavy=feedbackFor({type:'hit',kind:'mace',damage:30,initialMaxHp:190,impactGrade:3,impactStrength:.8,nx:0,ny:-1});
  assert.ok(heavy.priority>light.priority&&heavy.stopMs>light.stopMs&&heavy.slowMs>0);
  assert.equal(heavy.direction,-Math.PI/2);
  for(const e of [{kind:'mace',damage:0},{kind:'burn',damage:40},{kind:'pressure',damage:40}]){
    const impact=feedbackFor({type:'hit',impactGrade:3,impactStrength:.9,...e});
    assert.equal(impact.stopMs,0);assert.equal(impact.slowMs,0);assert.equal(impact.priority,0);
  }
});
