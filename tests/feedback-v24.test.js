import test from 'node:test';
import assert from 'node:assert/strict';
import {damageNumber,damageGroups,placeDamageLabel,retainEffect,FEEDBACK_LIMITS} from '../public/combat-feedback.js';

test('applied damage ratio determines number prominence without invented criticals',()=>{
  const event={type:'hit',kind:'body',initialMaxHp:300};
  assert.equal(damageNumber({...event,damage:0}),null);
  assert.equal(damageNumber({...event,damage:.4}).text,'−0.4');
  assert.equal(damageNumber({...event,damage:8}).size,16);
  assert.equal(damageNumber({...event,damage:18}).size,21);
  assert.equal(damageNumber({...event,damage:30}).size,31);
  assert.equal(damageNumber({...event,damage:45}).size,38);
  assert.equal(damageNumber({...event,damage:45}).critical,false);
  assert.equal(damageNumber({...event,damage:45},{width:360}).size,32);
  assert.equal(damageNumber({...event,damage:45,kind:'pressure'}).size,15);
});
test('DOT aggregation preserves exact original values; large distinct roots remain distinct',()=>{
  const events=[{type:'hit',kind:'burn',targetId:'B',tick:60,at:0,damage:.4,seq:1},{type:'hit',kind:'burn',targetId:'B',tick:63,at:50,damage:.3,seq:2},
    {type:'hit',kind:'mace',targetId:'B',tick:63,at:50,damage:35,rootAttackId:'one',seq:3},{type:'hit',kind:'mace',targetId:'B',tick:64,at:65,damage:35,rootAttackId:'two',seq:4}];
  const original=structuredClone(events),groups=damageGroups(events);
  assert.equal(groups.length,3);assert.equal(groups[0].damage,.7);assert.deepEqual(groups[0].eventIds,[1,2]);assert.deepEqual(events,original);
});
test('a large applied hit survives low-mode particle pressure and caps remain unchanged',()=>{
  const effects=[],large={type:'hit',kind:'mace',damage:40,initialMaxHp:300};
  retainEffect(effects,large,FEEDBACK_LIMITS.lowEffects);
  for(let i=0;i<200;i++)retainEffect(effects,{type:'shot',seq:i},FEEDBACK_LIMITS.lowEffects);
  assert.equal(effects.length,24);assert.ok(effects.includes(large));assert.equal(FEEDBACK_LIMITS.maxStopMs,90);assert.equal(FEEDBACK_LIMITS.stopPerSecondMs,120);
});
test('adjacent mobile damage labels have separate boxes and remain inside the arena',()=>{
  const placed=[],bounds={left:6,right:354,top:80,bottom:390};
  for(let i=0;i<8;i++)placeDamageLabel({x:180+i%2*8,y:170,width:42,height:25,bounds},placed);
  assert.ok(placed.length>=5);
  for(const [i,b]of placed.entries()){
    assert.ok(b.left>=bounds.left&&b.right<=bounds.right&&b.top>=bounds.top&&b.bottom<=bounds.bottom);
    for(const q of placed.slice(i+1))assert.ok(b.right<=q.left||b.left>=q.right||b.bottom<=q.top||b.top>=q.bottom);
  }
});
