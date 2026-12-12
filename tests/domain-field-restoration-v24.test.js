import test from 'node:test';
import assert from 'node:assert/strict';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {prepareDomainDemo} from '../packages/sim/domains.js';
import {trackDomainObjectUpgrade} from '../packages/sim/domain-restoration.js';
const profile={wallsegment:'mason',lighttrail:'trail',mycelium:'mycelium',watercurrent:'current',decoy:'decoy'};
function scene(kind,{tagged=true,ended=false,extraOnly=false}={}){
 const build=(classId,id)=>{const f=BALL_CATALOG.find(f=>f.classId===classId&&f.level===19);return {...f,ballId:f.id,id};};
 const a=createArena([build(profile[kind],'owner'),build('elastic','target')],{combatTuning:{classicLayout:true},seed:2477,limitTicks:700}),[b,q]=a.balls;
 for(const [i,p]of a.balls.entries()){Object.assign(p,{x:50+i*150,px:50+i*150,y:110,py:110,vx:0,vy:0,kx:0,ky:0,next:1e6});p.cl.speed=0;}
 prepareDomainDemo(a);for(let i=0;i<19;i++)stepArena(a);a.objects=[];
 const base={x:100,y:110,x2:180,y2:110,r:2,power:kind==='lighttrail'?.7:undefined,expires:650,budgetIds:[],awakeningId:undefined,awakeningRoot:undefined};
 let extra={x2:240};
 if(kind==='wallsegment'){Object.assign(base,{x:140,y:75,x2:140,y2:145,r:3});extra={y:55,y2:185,armAt:0};q.x=q.px=151;if(extraOnly)q.y=q.py=180;}
 if(kind==='watercurrent'){Object.assign(base,{x:140,x2:undefined,y2:undefined,r:65,currentPower:1,forceScale:1});extra={r:85,currentPower:1.5,angle:0,releases:[{targetId:q.id,at:a.tick+1,done:false}]};q.x=q.px=extraOnly?215:170;}
 if(kind==='lighttrail'||kind==='mycelium')q.x=q.px=extraOnly?220:160;
 if(kind==='decoy'){Object.assign(base,{x:120,x2:undefined,y2:undefined,r:12,hp:24,maxHp:24});extra={r:13.2,hp:33.6,maxHp:33.6};}
 const o={...base,...(tagged?extra:kind==='watercurrent'?{angle:0,releases:extra.releases}:kind==='wallsegment'?{armAt:0}:{}),id:'fixture-field',kind,owner:b,creatorId:b.id,damageOwnerId:b.id,field:true,born:0,rootAttackId:'fixture-field',hit:new Set()};
 if(tagged){Object.assign(o,{awakeningId:b.awakeningState.id,awakeningRoot:b.awakeningState.root,budgetIds:[b.awakeningState.root]});trackDomainObjectUpgrade(o,{...base});}
 a.objects.push(o);if(kind==='mycelium')a.objects.push({...o,id:'next-node',x:180,y:110,x2:undefined,y2:undefined,domainBase:undefined,awakeningId:undefined,awakeningRoot:undefined,budgetIds:[]});
 if(ended){b.domainState.endsAt=a.tick;b.awakeningState.activeUntil=a.tick;}
 return {a,b,q,o};
}
for(const kind of ['wallsegment','lighttrail','mycelium','watercurrent'])for(const ended of [false,true])test(`${kind} keeps real ordinary damage ${ended?'after domain expiry':'across the other half'}`,()=>{
 const tagged=scene(kind,{ended}),plain=scene(kind,{tagged:false,ended});
 stepArena(tagged.a);stepArena(plain.a);
 const actual=tagged.q.maxHp-tagged.q.hp,expected=plain.q.maxHp-plain.q.hp;
 assert.ok(expected>0,'ordinary contact must actually hit');assert.equal(actual,expected,'tagging cannot cancel an ordinary hit');
 assert.equal(tagged.q.kx,plain.q.kx);assert.equal(tagged.q.ky,plain.q.ky);
 assert.equal(tagged.q.slowUntil,plain.q.slowUntil);assert.equal(tagged.q.slowFactor,plain.q.slowFactor);
});
test('watercurrent keeps its stronger force only while field and target remain in its owner region',()=>{
 const upgraded=scene('watercurrent'),plain=scene('watercurrent',{tagged:false});
 for(const s of [upgraded,plain]){s.q.x=s.q.px=130;s.o.releases=[];}
 stepArena(upgraded.a);stepArena(plain.a);assert.ok(upgraded.q.kx>plain.q.kx);
});
for(const kind of ['wallsegment','lighttrail','watercurrent'])test(`${kind} added-only extent does not hit or move a target across the border`,()=>{
 const {a,q}=scene(kind,{extraOnly:true});const before={hp:q.hp,x:q.x,y:q.y};stepArena(a);
 assert.equal(q.hp,before.hp);assert.equal(q.x,before.x);assert.equal(q.y,before.y);assert.equal(q.kx,0);assert.equal(q.ky,0);
});
for(const expiresDuringWait of [false,true])test(`decoy queued return keeps ordinary provenance ${expiresDuringWait?'when its domain expires before firing':'across the opposing domain'}`,()=>{
 function run(tagged){const {a,b,q}=scene('decoy',{tagged});if(expiresDuringWait)b.domainState.endsAt=a.tick+10;
  a.objects.push({id:'incoming',kind:'crescent',owner:q,creatorId:q.id,damageOwnerId:q.id,field:false,x:200,y:110,vx:-360,vy:0,r:5,power:.2,born:a.tick,expires:a.tick+100,hit:new Set(),maxTargets:1,reflected:0,rootAttackId:'incoming',tags:['physical','metal','small','reflectable','capturable','absorbable']});
  let queued=false,fired=false;for(let i=0;i<80;i++){stepArena(a);queued||=!!b.state.mirrorReturns?.length;fired||=a.tickEvents.some(e=>e.type==='shot'&&e.kind==='mirror-return');}
  return {damage:q.maxHp-q.hp,queued,fired};}
 const actual=run(true),normal=run(false);assert.ok(normal.queued&&normal.fired&&normal.damage>0);assert.ok(actual.queued&&actual.fired);assert.equal(actual.damage,normal.damage);
});
