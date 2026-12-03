import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoArena} from '../packages/sim/demo.js';
import {stepArena} from '../packages/sim/arena.js';
import {prepareDomainDemo,domainTick} from '../packages/sim/domains.js';
import {domainBurrowTrack,domainBurrowAim,domainCueBankHit,domainCueAim,domainBeamRelease,signalLegacyMotion} from '../packages/sim/domain-legacy-motion.js';
const c={emit:()=>{}};
function setup(id,level=19){const a=createDemoArena(id,{domain:true,level});const [b,q]=a.balls;prepareDomainDemo(a,{both:false});a.tick=19;b.domainState.status='warning';b.domainState.warningAt=1;domainTick(a,c);return {a,b,q};}
test('missed bolt dash still leaves an independently warned fixed electrical path',()=>{
 const a=createDemoArena('bolt',{domain:true,level:18,seed:900}),[b,q]=a.balls;
 b.charge=1;b.aim=0;b.next=24;q.x=240;q.y=180;q.cl.speed=0;q.vx=q.vy=0;q.domainState.status='locked';
 const events=[];for(let i=0;i<100;i++){stepArena(a);events.push(...a.tickEvents);}
 assert.ok(events.some(e=>e.type==='skill'&&e.kind==='dash'));
 assert.equal(events.some(e=>e.type==='hit'&&e.kind==='dash'),false);
 const warning=events.find(e=>e.type==='domain-action'&&e.action==='warning'&&e.sourceId===b.id);
 assert.ok(warning);assert.ok(warning.x2>warning.x);assert.equal(warning.y2,warning.y);
 assert.ok(events.some(e=>e.type==='domain-action'&&e.action==='resolve'&&e.sourceId===b.id));
});
test('only a fully charged mace wall impact creates a domain shock, ordinary wall damage remains',()=>{
 for(const charge of [0,1,3]){
  const a=createDemoArena('mace',{domain:true,level:18,seed:900}),[b]=a.balls;b.state.wallCharge=charge;
  const events=[];for(let i=0;i<110;i++){stepArena(a);events.push(...a.tickEvents);}
  assert.ok(events.some(e=>e.type==='hit'&&e.kind==='wallslam'),'real wall collision '+charge);
  assert.equal(events.some(e=>e.type==='domain-action'&&e.action==='warning'&&e.sourceId===b.id),charge===3);
  assert.equal(events.find(e=>e.type==='hit'&&e.kind==='wallslam').wallFullyCharged,charge===3);
 }
});
test('burrow exit improvement requires actual travel; swaps, Lv18 and expired domains do not earn it',()=>{
 for(const level of [18,19]){
  const {a,b,q}=setup('burrower',level);b.hero.root='travel';b.hero.aim=0;b.hero.stage=0;b.x=40;b.y=100;q.x=150;q.y=125;q.vx=0;q.vy=30;
  domainBurrowTrack(a,b);a.tick++;b.x=70;b.teleportedAt=a.tick-1;assert.equal(domainBurrowTrack(a,b),false);
  a.tick++;b.x=98;domainBurrowTrack(a,b);a.tick++;b.x=126;assert.equal(domainBurrowTrack(a,b),level===19);
  const direction=domainBurrowAim(a,b,q,c);assert.equal(direction>0,level===19);assert.ok(direction<=.18);
  a.tick=b.domainState.endsAt;assert.equal(domainBurrowTrack(a,b),false);assert.equal(domainBurrowAim(a,b,q,c),0);
 }
});
test('a real positive bank hit earns only the next bounded cue aim, no extra cue or homing',()=>{
 const {a,b,q}=setup('cue_master');b.x=50;b.y=100;q.x=120;q.y=100;q.vx=0;q.vy=70;b.hero.aim=0;
 const o={kind:'hero-cue',owner:b,creatorId:b.id,bounces:0,x:65,y:100,hp:20};a.objects.push(o);
 const h={source:b,target:q,kind:'hero-cue',heroPrimary:true,heroEntity:o,attackId:'bank-1'};
 domainCueBankHit(a,h,4,c);domainCueAim(a,b,q,c);assert.equal(b.hero.aim,0);
 o.bounces=1;domainCueBankHit(a,h,0,c);domainCueAim(a,b,q,c);assert.equal(b.hero.aim,0);
 domainCueBankHit(a,h,4,c);domainCueAim(a,b,q,c);assert.ok(b.hero.aim>0&&b.hero.aim<=.2618);assert.equal(a.objects.filter(p=>p.kind==='hero-cue').length,1);
 b.hero.aim=0;domainCueBankHit(a,h,4,c);domainCueAim(a,b,q,c);assert.equal(b.hero.aim,0,'same bank root cannot re-earn');
 domainCueBankHit(a,{...h,attackId:'bank-2'},4,c);a.tick=b.domainState.endsAt;domainCueAim(a,b,q,c);assert.equal(b.hero.aim,0);
});
test('beam fires its warned fixed width at release, preserves ordinary hits and never adds an uncharged or expired axis',()=>{
 const {a,b,q}=setup('beam',18);b.x=50;b.y=100;q.x=150;q.y=126;b.next=a.tick+36;
 const hits=[],context={emit:()=>{},hit:(...args)=>hits.push(args)};
 domainBeamRelease(a,b,[],context);assert.equal(hits.length,0);
 signalLegacyMotion(a,b,{type:'skill',kind:'beamcharge',x:50,y:100,angle:0,r:200,beamR:9,rootAttackId:'charge'},context);
 b.x=70;b.y=150;b.aim=1;domainBeamRelease(a,b,[],context);
 assert.equal(hits.length,1);assert.equal(hits[0][5].y,100);assert.equal(hits[0][6].domainId,b.domainState.id);assert.equal(b.domainState.motion.beamAxis,null);
 signalLegacyMotion(a,b,{type:'skill',kind:'beamcharge',x:50,y:100,angle:0,r:200,beamR:9,rootAttackId:'charge2'},context);
 domainBeamRelease(a,b,[q],context);assert.equal(hits.length,1,'ordinary beam hit is not duplicated');
 signalLegacyMotion(a,b,{type:'skill',kind:'beamcharge',x:50,y:100,angle:0,r:200,beamR:9,rootAttackId:'charge3'},context);
 a.tick=b.domainState.endsAt;domainBeamRelease(a,b,[],context);assert.equal(hits.length,1);
});
