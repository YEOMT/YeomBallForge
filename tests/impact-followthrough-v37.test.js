import test from 'node:test';
import assert from 'node:assert/strict';
import {flightDuration,readableOpacity,releasePose,EffectAfterglow} from '../public/impact-followthrough.js';
import {feedbackFor} from '../public/combat-feedback.js';
import {hitPose,drawContact} from '../public/impact-render.js';
import {ClarityFeed} from '../public/clarity-feed.js';
import * as names from '../packages/sim/attack-names.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,arenaSnapshot} from '../packages/sim/arena.js';
import {drawLink} from '../public/signature-ink.js';

const hit=(seq,tick,extra={})=>({seq,tick,eventId:'follow:'+seq,matchId:'follow',sourceId:'a',targetId:'b',
  attackId:'root:'+seq,rootAttackId:'root:'+seq,type:'hit',kind:'body',impactKind:'body',
  x:110,y:100,nx:1,ny:0,damage:15,initialMaxHp:300,sourceClassId:'mace',abilityRevision:8,...extra});
const contact=revision=>({type:'contact',abilityRevision:revision,contact:{paid:3},impactStrength:.8,nx:1,ny:0});

test('v3.7 damage stays readable and fades smoothly to zero even with motion reduced',()=>{
  assert.deepEqual([flightDuration(false,7),flightDuration(true,7)],[560,740]);
  assert.deepEqual([flightDuration(false,8),flightDuration(true,8)],[780,980]);
  for(const duration of [780,980]){
    assert.equal(readableOpacity(0,duration),1);
    assert.equal(readableOpacity(duration*.4,duration),1);
    let last=1;
    for(let t=0;t<=duration;t++){
      const alpha=readableOpacity(t,duration);
      assert.ok(alpha>=0&&alpha<=last);last=alpha;
    }
    assert.ok(readableOpacity(duration*.7,duration)>.45);
    assert.ok(readableOpacity(duration*.9,duration)<.1);
    assert.equal(readableOpacity(duration,duration),0);
  }
});

test('v3.7 physical hit compresses, releases and flashes locally while retaining old replay response',()=>{
  const old=feedbackFor(contact(7)),modern=feedbackFor(contact(8));
  assert.equal(old.duration,106);
  assert.equal(modern.stopMs,old.stopMs);
  assert.equal(modern.shake,old.shake);
  assert.ok(modern.squash>old.squash&&modern.squash<=.24);
  const h={...modern,at:100,turn:.2};
  assert.ok(hitPose(h,null,100,false).sx<.81);
  assert.ok(hitPose(h,null,160,false).flash>.25);
  assert.ok(hitPose(h,null,240,false).sx>1);
  const settled=hitPose(h,null,310,false);
  assert.deepEqual([settled.sx,settled.sy,settled.flash,settled.x,settled.y],[1,1,0,0,0]);
  const reduced=hitPose(h,null,160,true);
  assert.deepEqual([reduced.sx,reduced.sy,reduced.rotation,reduced.x,reduced.y],[1,1,0,0,0]);
  assert.ok(reduced.flash>0&&reduced.flash<hitPose(h,null,160,false).flash);
  const dry=feedbackFor({...contact(8),contact:{paid:0}});
  assert.equal(dry.stopMs,0);assert.equal(dry.shake,0);assert.ok(dry.squash<=.04);
  assert.equal(releasePose({...modern,at:0},300).flash,0);
});

test('v3.7 light direct skills get a small victim response without promoting burn or pull into heavy damage',()=>{
  const e=hit(1,1,{kind:'shard',impulse:0,signal:{phase:'impact',weight:0},sourceClassId:'crystal'});
  const f=feedbackFor(e);
  assert.equal(f.light,true);assert.ok(f.squash>0&&f.squash<=.04);
  assert.equal(f.stopMs,0);assert.equal(f.shake,0);
  const burn=feedbackFor({...e,kind:'burn',impactKind:'dot',damage:180});
  assert.equal(burn.squash,0);assert.equal(burn.stopMs,0);
  const pull=feedbackFor({...e,impulse:-110});
  assert.equal(pull.squash,0);assert.equal(pull.stopMs,0);
});

test('v3.7 a superseded damage label receives a bounded fade and expires without altering damage ledger',()=>{
  const builds=['mace','frost'].map((id,i)=>({id:i?'b':'a',...signaturePreset(id,8)}));
  const frame={...arenaSnapshot(createArena(builds)),id:'follow',abilityRevision:8};
  const feed=new ClarityFeed(frame,names);
  const events=[hit(1,1),hit(2,2),hit(3,3),hit(4,4),hit(5,5)];
  const untouched=structuredClone(events);
  feed.accept({...frame,tick:1,events:events.slice(0,1)});
  assert.equal(feed.view(1,800).flights.length,1);
  feed.accept({...frame,tick:2,events:events.slice(0,2)});feed.view(2,800);
  feed.accept({...frame,tick:3,events:events.slice(0,3)});
  const displaced=feed.view(3,800).flights.find(e=>e.seq===1);
  assert.equal(displaced.retiring,true);assert.ok(displaced.opacity>.9);
  const middle=feed.view(8,800).flights.find(e=>e.seq===1);
  assert.ok(middle.opacity<displaced.opacity&&middle.opacity>0);
  feed.expire(15);assert.equal(feed.view(15,800).flights.some(e=>e.seq===1),false);
  feed.accept({...frame,tick:16,events});
  assert.ok(feed.view(16,800).flights.length<=6);
  feed.expire(75);assert.equal(feed.view(75,800).flights.length,0);
  assert.deepEqual(events,untouched);
});

test('v3.7 hit sparks persist through the release while compact ability marks reach zero alpha',()=>{
  const log=[],state={globalAlpha:1};
  const c=new Proxy(state,{get:(o,k)=>k in o?o[k]:(...args)=>log.push([k,...args]),set:(o,k,v)=>{o[k]=v;return true;}});
  const e={...contact(8),x:100,y:100,feedback:feedbackFor(contact(8))};
  assert.equal(drawContact(c,e,200,{}),true);
  assert.ok(log.length>0);
  log.length=0;drawContact(c,e,255,{});assert.equal(log.length,0);
  const cue={x:100,y:100,kind:'harvest',signal:{style:{job:'seed'}}};
  drawLink(c,cue,280,{low:true,reduced:true});
  assert.ok(state.globalAlpha<.03&&state.globalAlpha>0);
});

test('v3.7 retired small attacks fade from their last recorded image; hazard zones and warnings never linger',()=>{
  const tails=new EffectAfterglow(),owner={id:'a',alive:true};
  const shot={id:'shot',ownerId:'a',signature:true,part:'shard',kind:'spectrum',r:5,x:150,y:120,expires:40,readyAt:2};
  const previous={id:'m',tick:35,abilityRevision:8,balls:[owner],objects:[shot,
    {...shot,id:'warning',warning:true}, {...shot,id:'domain',domainId:'domain'},
    {...shot,id:'large',r:80}, {...shot,id:'ray',x2:200,y2:120},
    {...shot,id:'weapon',expires:undefined}, {...shot,id:'keep'}]};
  const next={...previous,tick:40,objects:[{...shot,id:'keep'}]};
  const before=structuredClone(previous);
  tails.capture(previous,next,1000);
  assert.equal(tails.view(1000).length,1);
  assert.equal(tails.view(1000)[0].object.id,'shot');
  assert.equal(tails.view(1000)[0].opacity,.38);
  assert.ok(tails.view(1080)[0].opacity<.2);
  assert.ok(tails.view(1150)[0].opacity<.01);
  assert.equal(tails.view(1160).length,0);
  assert.deepEqual(previous,before);
  tails.capture(previous,next,2000);tails.capture(next,{...next,id:'other',tick:41},2010);
  assert.equal(tails.view(2010).length,0);
  tails.capture(previous,{...next,abilityRevision:7},3000);assert.equal(tails.view(3000).length,0);
  tails.capture(previous,{...next,done:true},4000);assert.equal(tails.view(4000).length,0);
});

test('v3.7 attack fade queues stay bounded on simultaneous expiry and reset on a reconnect gap',()=>{
  const owner={id:'a',alive:true};
  const previous={id:'m',tick:10,abilityRevision:8,balls:[owner],objects:Array.from({length:30},(_,i)=>
    ({id:'o'+i,ownerId:'a',kind:'crescent',r:5,x:100,y:100,expires:11}))};
  const next={...previous,tick:15,objects:[]};
  for(const low of [false,true]){
    const tails=new EffectAfterglow();tails.capture(previous,next,200,{low});
    assert.equal(tails.view(200).length,low?4:10);
    tails.capture(previous,{...next,tick:50},220,{low});assert.equal(tails.view(220).length,0);
  }
});
