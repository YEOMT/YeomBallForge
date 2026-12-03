import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoArena} from '../packages/sim/demo.js';
import {stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {prepareDomainDemo,refreshDomains} from '../packages/sim/domains.js';
import {domainKineticAim,domainKineticBounce,domainKineticHit,domainKineticInflateStart,domainKineticInflation} from '../packages/sim/domain-hero-kinetics.js';
const c={emit:()=>{}};
function fixture(id,level=19){
 const a=createDemoArena(id,{awakening:true,signatureFixture:true,level,seed:901});a.limitTicks=600;
 const[b,q]=a.balls;Object.assign(b,{x:90,px:90,y:108,py:108,vx:0,vy:0,kx:0,ky:0});
 Object.assign(q,{x:140,px:140,y:108,py:108,vx:0,vy:0,kx:0,ky:0,next:9999});b.cl.speed=q.cl.speed=0;
 prepareDomainDemo(a,{both:false});return a;
}
function step(a,n,observer=()=>{}){for(let i=0;i<n&&!a.done;i++){stepArena(a);observer(a.tickEvents,a);}}

test('unreflected flash hit and corner-free wall jump do not get the advanced cross paths',()=>{
 for(const id of ['flash_draw','wall_runner']){
  const a=fixture(id),[b,q]=a.balls;
  if(id==='wall_runner'){Object.assign(b,{x:15,px:15,y:20,py:20,vy:20});b.hero.wallReady=true;Object.assign(q,{x:80,px:80,y:170,py:170});}
  const warnings=[];step(a,150,events=>{for(const e of events)if(e.type==='domain-action'&&e.action==='warning')warnings.push({e,corners:b.hero.corners,bounces:b.hero.bounces});});
  assert.ok(warnings.length>0,id+' must exercise the real ordinary hit');
  assert.equal(id==='flash_draw'?warnings[0].bounces:warnings[0].corners,0,id);
  assert.equal(warnings[0].e.segments,undefined,id+' cannot claim an unearned cross');
 }
});

test('a real flash wall reflection earns one subsequent fixed warning direction',()=>{
 const a=fixture('flash_draw'),[b,q]=a.balls;Object.assign(b,{x:240,px:240,heading:0});Object.assign(q,{x:50,px:50,y:35,py:35});
 const events=[];step(a,380,es=>events.push(...es.filter(e=>e.sourceId===b.id)));
 const ready=events.find(e=>e.kind==='domain-draw-return-ready'),follow=events.find(e=>e.kind==='domain-draw-followup');
 assert.ok(ready,'the integrator must actually bounce');assert.ok(follow&&follow.tick>ready.tick,'the next attack consumes it');
 const warning=events.find(e=>e.tick===follow.tick&&e.phase==='draw-warning');assert.equal(warning.angle,follow.angle);
 assert.ok(warning.waypoints?.length,'the physical path comes from that same locked warning');
 // A later physical bounce may have earned another turn during the long run.
 domainKineticAim(a,b,'draw-warning',c);b.hero.aim=0;domainKineticAim(a,b,'draw-warning',c);assert.equal(b.hero.aim,0,'the earned turn is not reusable');
});

test('an actual wall-run corner changes the next jump warning, never a corner-free run',()=>{
 const a=fixture('wall_runner'),[b,q]=a.balls;Object.assign(b,{x:15,px:15,y:108,py:108,vy:20});b.hero.wallReady=true;Object.assign(q,{x:100,px:100,y:170,py:170});
 const events=[];step(a,100,es=>events.push(...es.filter(e=>e.sourceId===b.id)));
 const ready=events.find(e=>e.kind==='domain-corner-ready'),follow=events.find(e=>e.kind==='domain-corner-followup');
 assert.ok(ready&&ready.corners>0);assert.ok(follow&&follow.tick>ready.tick);
 const warning=events.find(e=>e.tick===follow.tick&&e.phase==='jump-warning');assert.equal(warning.angle,follow.angle);assert.ok(warning.waypoints?.length);
});

test('a real balloon air hit earns a larger next physical inflation and snapshot radius',()=>{
 const a=fixture('balloon_brawler'),b=a.balls[0];let ready=false,maximum=0,ordinaryMaximum=0,secondCycle=false;
 step(a,320,(events)=>{if(events.some(e=>e.kind==='domain-air-return-ready'))ready=true;if(events.some(e=>e.kind==='domain-inflate-followup'))secondCycle=true;
  if(b.hero.phase==='inflate'){if(b.domainState.kinetics?.airCurrent){maximum=Math.max(maximum,b.r);assert.equal(arenaSnapshot(a).balls.find(q=>q.id===b.id).r,b.r);}else ordinaryMaximum=Math.max(ordinaryMaximum,b.r);}
 });
 assert.ok(ready&&secondCycle,'applied air-dash damage must precede the second inflation');
 assert.ok(maximum>ordinaryMaximum&&maximum>b.hero.baseR*1.25);assert.ok(maximum<=b.hero.baseR*1.32+1e-8);
});

test('kinetic rewards reject fake bounces, zero/reactive damage, wrong territory, low grade and expiration',()=>{
 const a=fixture('balloon_brawler'),[b,q]=a.balls;step(a,20);b.hero.phase='air-dash';
 const hit={source:b,target:q,heroPrimary:true,kind:'balloon_brawler',attackId:'air-test'};
 domainKineticHit(a,hit,0,c);domainKineticHit(a,{...hit,reactive:true},5,c);assert.ok(!b.domainState.kinetics?.airReady);
 domainKineticHit(a,hit,5,c);domainKineticInflateStart(a,b,c);b.hero.phase='inflate';assert.ok(domainKineticInflation(a,b,1.25)>1.25);
 domainKineticInflateStart(a,b,c);assert.equal(domainKineticInflation(a,b,1.25),1.25,'one cycle only');
 b.domainState.kinetics.airCurrent=true;b.domainState.grade=18;assert.equal(domainKineticInflation(a,b,1.25),1.25);b.domainState.grade=19;
 const other=q.domainState;other.status='active';other.startTick=a.tick;other.endsAt=499;other.anchor={x:230,y:108};refreshDomains(a,c);b.x=220;assert.equal(domainKineticInflation(a,b,1.25),1.25,'no change outside owned half');
 b.x=90;b.domainState.status='spent';assert.equal(domainKineticInflation(a,b,1.25),1.25,'end restores the ordinary radius');
 const f=fixture('flash_draw'),fb=f.balls[0];step(f,20);fb.hero.phase='draw';fb.hero.bounces=1;fb.x=100;fb.y=100;domainKineticBounce(f,fb,c);assert.ok(!fb.domainState.kinetics?.flashReady,'a center waypoint is not a wall');
});
