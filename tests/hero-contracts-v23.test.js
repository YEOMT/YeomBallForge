import test from 'node:test';
import assert from 'node:assert/strict';
import {requestHeroSpawn,flushHeroSpawns,heroBudgetUsage,heroContractMetrics,applyHardControl,isMotionFrozen,interactionAllowed,reflectOwnership,firstValidContact,queueAtomicSwap,flushAtomicSwaps,sweptCircleCapsuleTOI,legalHeroPosition} from '../packages/sim/hero-contracts.js';
const arena=(n=3)=>{const balls=Array.from({length:n},(_,i)=>({id:'p'+i,alive:true,hp:100,r:10,x:30+i*50,y:70,vx:20,vy:-5,cl:{},immunity:new Map()}));return {id:'test',seed:9,tick:0,width:400,height:250,inset:0,balls,index:new Map(balls.map(b=>[b.id,b])),objects:[],heroProxies:[],serial:0,done:false};};
const req=(a,b,kind,count=1,extra={})=>requestHeroSpawn(a,b,{kind,count,key:'attack',commit:()=>Array.from({length:count},()=>({owner:b,expires:a.tick+60})),...extra});
test('spawn reservations grant all first devices before repeat owners and do not spend rejected intents',()=>{
 const a=arena(30);let spent=0;for(const b of a.balls)assert.ok(req(a,b,'field',1,{commit:()=>{spent++;return [{owner:b,expires:60}];}}));flushHeroSpawns(a);assert.equal(a.objects.length,30);assert.equal(spent,30);
 const b=a.balls[0];assert.ok(req(a,b,'field',1,{commit:()=>{spent++;return [{owner:b,expires:80}];}}));assert.equal(requestHeroSpawn(a,b,{kind:'field',key:'different',commit:()=>[]}),false);flushHeroSpawns(a);assert.equal(spent,30);
 a.objects.pop();a.tick=5;flushHeroSpawns(a);assert.equal(spent,30);a.tick=6;flushHeroSpawns(a);assert.equal(spent,31);assert.equal(heroContractMetrics(a).owners[b.id].maxWait,6);
});
test('atomic pairs never consume half an attack and replacement reuses capacity without deleting foreign entities',()=>{
 const a=arena();for(let i=0;i<119;i++)a.objects.push({id:'old'+i,owner:a.balls[1],field:false,expires:90});let spent=0;
 req(a,a.balls[0],'projectile',2,{commit:()=>{spent++;return [{},{ }];}});flushHeroSpawns(a);assert.equal(spent,0);a.objects.pop();a.tick=6;flushHeroSpawns(a);assert.equal(a.objects.length,120);assert.equal(spent,1);
 a.objects=Array.from({length:30},(_,i)=>({id:'device'+i,owner:a.balls[i===0?0:1],field:true,expires:90}));
 req(a,a.balls[0],'field',1,{replaceIds:['device0'],commit:()=>[{kind:'anvil',expires:40}]});flushHeroSpawns(a);assert.equal(a.objects.length,30);assert.equal(a.objects.at(-1).kind,'anvil');
 req(a,a.balls[0],'field',1,{replaceIds:['device2']});flushHeroSpawns(a);assert.ok(a.objects.some(x=>x.id==='device2'));assert.equal(heroContractMetrics(a).rejections['foreign-replacement'],1);
});
test('pending intents expire, die and finish without resource callbacks; physical collider volumes include legacy weapons',()=>{
 const a=arena(30);a.objects=Array.from({length:30},(_,i)=>({id:'f'+i,owner:a.balls[i],field:true,expires:500}));let spent=0;req(a,a.balls[0],'field',1,{commit:()=>{spent++;return [{}];}});a.tick=120;flushHeroSpawns(a);assert.equal(spent,0);assert.equal(heroContractMetrics(a).pending,0);
 req(a,a.balls[0],'field');a.balls[0].alive=false;flushHeroSpawns(a);assert.equal(heroContractMetrics(a).owners.p0.cancelled,1);
 for(const b of a.balls){b.alive=true;b.cl.orbit=24;b.classId='trinity';}assert.equal(heroBudgetUsage(a).totals.proxy,90);
 req(a,a.balls[0],'proxy',1,{volumes:2,commit:()=>[{volumes:2}]});flushHeroSpawns(a);assert.equal(a.heroProxies.length,0); // 3 legacy + 2 is over owner cap.
 a.done=true;flushHeroSpawns(a);assert.equal(heroContractMetrics(a).pending,0);
});
test('seed/tick arbitration is deterministic and changes first winners across seats',()=>{
 const winners=new Set();for(let tick=0;tick<30;tick++){const a=arena(30);a.tick=tick;a.objects=Array.from({length:29},(_,i)=>({id:'f'+i,owner:{id:'external'},field:true}));for(const b of [...a.balls].reverse())req(a,b,'field');flushHeroSpawns(a);winners.add(a.objects.at(-1).owner.id);}assert.equal(winners.size,30);
 const run=()=>{const a=arena(30);for(const b of a.balls)req(a,b,'field',2);flushHeroSpawns(a);return a.objects.map(o=>o.owner.id);};assert.deepEqual(run(),run());
});
test('hard-control budget is shared across owners/families, keeps impulses and expires on absolute ticks',()=>{
 const a=arena(),b=a.balls[0];assert.equal(applyHardControl(a,b,{duration:9,ownerId:'a'}),9);assert.ok(isMotionFrozen(a,b));assert.equal(applyHardControl(a,b,{duration:15,ownerId:'b'}),0);
 b.vx+=30;b.hp-=7;a.tick=9;assert.equal(isMotionFrozen(a,b),false);assert.equal(b.vx,50);assert.equal(b.hp,93);assert.equal(applyHardControl(a,b,{duration:9,ownerId:'b'}),0);
 assert.equal(applyHardControl(a,b,{duration:15,family:'hold'}),9);a.tick=18;assert.equal(applyHardControl(a,b,{duration:15,family:'third'}),0);a.tick=129;assert.equal(applyHardControl(a,b,{duration:15}),0);a.tick=189;assert.equal(applyHardControl(a,b,{duration:15}),9);
});
test('same-tick interaction chooses earliest contact, deterministic ties, explicit tags and bounded reflection lineage',()=>{
 assert.equal(interactionAllowed('magnet',{}),false);const p={owner:{id:'maker'},tags:['metal','physical','reflectable','capturable','small','cuttable']};assert.ok(interactionAllowed('magnet',p));assert.ok(interactionAllowed('capture',p));
 assert.equal(firstValidContact([{id:'body',action:'body',toi:.1},{id:'cut',action:'cut',toi:.2}]).id,'body');assert.equal(firstValidContact([{id:'r',action:'reflect',toi:.2},{id:'c',action:'cut',toi:.2}]).id,'c');
 p.awakeningBudgetId='budget';assert.equal(interactionAllowed('capture',p),false);assert.equal(interactionAllowed('magnet',p),false);assert.ok(reflectOwnership(p,{id:'reflector',alive:true,hp:10}));assert.equal(p.creatorId,'maker');assert.equal(p.damageOwnerId,'reflector');assert.equal(p.awakeningBudgetId,'budget');assert.equal(reflectOwnership(p,{id:'again'}),false);assert.equal(interactionAllowed('capture',p),false);
});
test('swaps exchange only legal positions atomically, reset sweeps, preserve identities and block same-tick reuse',()=>{
 const a=arena(),[left,right,other]=a.balls;const before=[left.x,right.x,left.hp,right.hp,left.vx,right.vx];let results=[];
 queueAtomicSwap(a,left,left,right,{range:80,onResult:r=>results.push(r)});queueAtomicSwap(a,other,other,right,{range:150,onResult:r=>results.push(r)});flushAtomicSwaps(a);
 assert.equal(results.filter(r=>r.ok).length,1);assert.equal(results.filter(r=>!r.ok&&r.reason==='immune').length,1);for(const b of a.balls.filter(b=>b.teleportedAt===0)){assert.equal(b.px,b.x);assert.equal(b.relocatedUntil,30);}assert.equal(left.hp,before[2]);assert.equal(right.vx,before[5]);
});
test('swaps reject blocked exits, oversized/shrunk bounds and dead owners without partial mutation',()=>{
 const a=arena(),[left,right]=a.balls;const before=[left.x,left.y,right.x,right.y];a.objects.push({solid:true,x:right.x,y:right.y,r:40,field:true});let outcome;queueAtomicSwap(a,left,left,right,{onResult:r=>outcome=r});flushAtomicSwaps(a);assert.equal(outcome.reason,'no-landing');assert.deepEqual([left.x,left.y,right.x,right.y],before);
 a.objects=[];a.inset=60;queueAtomicSwap(a,left,left,right,{onResult:r=>outcome=r});flushAtomicSwaps(a);assert.equal(outcome.ok,false);a.inset=0;left.alive=false;assert.equal(queueAtomicSwap(a,left,left,right),false);
});

test('continuous capsule collision catches side crossing, round endpoints and high-speed tunnelling',()=>{
 const line={x:10,y:-10,x2:10,y2:10,lineR:2};
 assert.equal(sweptCircleCapsuleTOI({x:0,y:0},{x:20,y:0},line,1),.35);
 assert.equal(sweptCircleCapsuleTOI({x:0,y:13},{x:20,y:13},line,1),.5); // exact tangent at round cap
 assert.equal(sweptCircleCapsuleTOI({x:0,y:13.1},{x:20,y:13.1},line,1),Infinity);
 assert.equal(sweptCircleCapsuleTOI({x:-1000,y:0},{x:1000,y:0},line,1),.5035);
 assert.equal(sweptCircleCapsuleTOI({x:0,y:0},{x:0,y:20},{x:-10,y:10,x2:10,y2:10,lineR:2},1),.35);
});

test('capsule sweep handles stationary, overlapping, degenerate, reversed and diagonal geometry',()=>{
 const p={x:10,y:0};assert.equal(sweptCircleCapsuleTOI(p,p,{...p,x2:10,y2:0,r:2},1),0);
 assert.equal(sweptCircleCapsuleTOI({x:0,y:0},{x:0,y:0},{...p,r:2},1),Infinity);
 assert.equal(sweptCircleCapsuleTOI({x:0,y:0},{x:20,y:0},{...p,r:2},1),.35);
 assert.equal(sweptCircleCapsuleTOI({x:0,y:0},{x:20,y:0},{x:10,y:10,x2:10,y2:-10,lineR:2},1),.35);
 const hit=sweptCircleCapsuleTOI({x:0,y:10},{x:10,y:0},{x:0,y:0,x2:10,y2:10,lineR:1},1);
 assert.ok(Math.abs(hit-(.5-Math.SQRT2/10))<1e-12);
 assert.equal(sweptCircleCapsuleTOI({x:NaN,y:0},p,p,1),Infinity);
});

test('spatial landing rejects legacy walls and owned parts; awakened budget IDs deny capture',()=>{
 const a=arena(),b=a.balls[0];a.objects=[{kind:'wallsegment',x:200,y:50,x2:200,y2:120,r:3,expires:200}];
 assert.equal(legalHeroPosition(a,b,{x:205,y:80}),false);assert.equal(legalHeroPosition(a,b,{x:215,y:80}),true);
 const shot={tags:['metal','small','capturable','reflectable','absorbable'],budgetIds:['awake-root']};
 assert.equal(interactionAllowed('capture',shot),false);assert.equal(interactionAllowed('captureOrbit',shot),false);assert.equal(interactionAllowed('magnet',shot),false);
 assert.equal(interactionAllowed('absorb',shot),true);assert.equal(interactionAllowed('absorb',{...shot,lineageDepth:1}),false);
});
