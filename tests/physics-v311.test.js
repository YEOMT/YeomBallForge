import assert from 'node:assert/strict';
import test from 'node:test';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {masonBodies311,masonShot311,wallCast311} from '../packages/sim/mason-walls311.js';
import {movePendulum311,constrainPendulum311} from '../packages/sim/pendulum-constraint311.js';
import {signatureObjects} from '../packages/sim/signature-primitives.js';
import {sporeDefend311} from '../packages/sim/sporearmor311.js';

const ids=['sig_mason','sig_pendulum','sig_sporearmor'];
const near=(x,y,tolerance=1e-6)=>assert.ok(Math.abs(x-y)<=tolerance,x+' versus '+y);
const build=(id,name,z='a',u='a',lane='a')=>({
  ...signaturePreset(id,19,lane.repeat(6)+u,z,3,'b'),id:name,name
});
function match(i,zone,ultimate,rival='sig_pure_basic',seed=7323){
  return createArena([build(ids[i],'owner',zone,ultimate),build(rival,'enemy',zone,ultimate)],{seed});
}

// Start from legitimate builds, then isolate one selected modifier. This keeps
// every other coefficient fixed when comparing the legal triggering action.
function fixture(i,pick='',zone='',ultimate=''){
  const a=match(i,zone||'a',ultimate||'a'),[b,t]=a.balls,c=b.sig.adapter;
  b.sig.focus=undefined; // the isolated fixture has at most one pick
  b.sig.public.augmentPicks=pick?{[Number(pick.slice(0,-1))]:pick.at(-1)}:{};
  if(zone)b.sig.zone={left:0,right:a.width,rightClosed:true,bottom:a.height};
  if(ultimate)b.sig.charged=true;
  if(i===1)c.run(c,'init');
  return c;
}
const event=()=>({x:126,y:120,nx:1,ny:0,body:{},J_actual:190,rootAttackId:'episode'});
function wall(pick='',zone='',ultimate='',custom){
  const c=fixture(0,pick,zone,ultimate),{a,b,t}=c;
  Object.assign(b,{x:24,y:24});
  Object.assign(t,{x:122,y:200,vx:0,vy:-160,...custom});
  a.tick=27;c.run(c,'before');
  const [w]=a.mason311;
  if(w){a.tick=w.activeTick;c.run(c,'before');}
  return {c,a,w,state:c.s.state.mason};
}
function ram({a,w,c},body=c.t){
  a.tick++;
  Object.assign(body,{px:w.x+8,py:w.y-45,x:w.x+8,y:w.y+60,vx:4,vy:280,kx:0,ky:0});
  masonBodies311(a);
  return {body,h:a.pending.at(-1)};
}
test('mason · telegraph, clearance, invalid activation, continuous body and end cap collision',()=>{
  const q=wall(),{a,w,c}=q;
  assert.equal(w.active,true);
  assert.equal(w.activeTick-w.spawnTick,20);
  assert.equal(w.expireTick-w.activeTick,108);
  for(const point of [[w.ax,w.ay],[w.bx,w.by]]){
    const lane=2*c.b.r+8+w.thickness/2;
    assert.ok(point.every(v=>v>=lane&&v<=a.width-lane));
  }
  const hit=wallCast311(a,w.bx+5,w.y-65,w.bx+5,w.y+65,4);
  assert.ok(hit.nx>0&&hit.ny<0&&hit.t<.5);
  near(Math.hypot(hit.x-w.bx,hit.y-w.by),8);
  assert.equal(wallCast311(a,w.bx+11,w.y-65,w.bx+11,w.y+65,4),null);
  const {body,h}=ram(q);
  assert.ok(body.vy<0&&body.y<=w.y-21);
  assert.equal(h.kind,'mason311-impact');
  assert.equal(h.attackId,w.sourceRoot);
  ram(q);assert.equal(a.pending.length,1);
  const own=wall();ram(own,own.c.b);assert.equal(own.a.pending.length,0);
  assert.ok(own.c.b.vy<0);

  const f=fixture(0);
  f.a.tick=30;f.run(f,'before');
  const preview=f.a.mason311[0];assert.ok(preview&&!preview.active);
  assert.equal(wallCast311(f.a,preview.ax,0,preview.ax,f.a.height,8),null);
  f.b.x=preview.x;f.b.y=preview.y;
  f.a.tick=preview.activeTick;f.run(f,'before');
  assert.equal(f.a.mason311.length,0);assert.ok(f.s.state.mason.retry);
});

test('mason · 18 modifiers, A/B installations and finite C shatter',()=>{
  const base=wall(),{w}=base;
  const lifetime=q=>q.w.expireTick-q.w.activeTick;
  for(const l of [3,12])near(wall(l+'a').w.length/w.length,1.05);
  for(const l of [6,15])near(wall(l+'a').w.remainingDurability/w.remainingDurability,1.10);
  near(lifetime(wall('9a'))-lifetime(base),10);
  near(wall('3b').w.damage/w.damage,1.05);
  near(wall('15b').w.damage/w.damage,1.08);
  near(wall('6b').w.restitution-w.restitution,.08);
  near(ram(wall('9b')).h.push-ram(base).h.push,.05*base.c.J);
  near(Math.abs(ram(wall('12b')).body.heading-ram(wall()).body.heading),Math.PI/30);
  near(wall('3c').w.activeTick,w.activeTick-4);
  near(wall('6c').state.ready,base.state.ready-9);
  const bad={x:166,y:194,vx:0,vy:160};
  assert.ok(!wall('','', '',bad).w&&wall('9c','','',bad).w);
  const fast=wall('12c'),until=fast.state.ready;
  fast.a.tick=fast.w.expireTick;fast.c.run(fast.c,'before');
  assert.equal(fast.state.ready,until-10);
  near(wall('15c').w.activeTick,w.activeTick-2);
  near(wall('15c').state.ready,base.state.ready-6);
  const fort=wall('','a'),twin=wall('','b');
  assert.ok(fort.w.length>w.length&&fort.w.length<=80);
  assert.equal(twin.a.mason311.length,2);
  const second=twin.a.mason311[1];
  assert.ok(!second.active&&second.activeTick>twin.w.activeTick);
  twin.a.tick=second.activeTick;twin.c.run(twin.c,'before');
  assert.equal(second.active,true);
  assert.equal(second.sourceRoot,twin.w.sourceRoot);
  near(second.damage+twin.w.damage,w.damage);
  for(const zone of ['','a']){
    const baseline=wall('',zone);
    near(wall('18a',zone).w.remainingDurability-baseline.w.remainingDurability,zone?.15*wall().w.remainingDurability:0);
    near(lifetime(wall('18c',zone))-lifetime(baseline),zone?12:0);
    near(ram(wall('18b',zone)).h.push-ram(baseline).h.push,zone?.08*base.c.J:0);
  }
  const immortal=wall('','','a');
  assert.ok(immortal.w.remainingDurability>w.remainingDurability&&immortal.w.damage>w.damage&&lifetime(immortal)>lifetime(base));
  for(const nearTarget of [false,true]){
    const q=wall('','','c');
    if(nearTarget)Object.assign(q.c.t,{x:q.w.x,y:q.w.y+30});
    q.a.tick=q.w.expireTick;q.c.run(q.c,'before');q.c.run(q.c,'before');
    assert.equal(q.a.pending.length,Number(nearTarget));
    assert.equal(q.a.mason311.length,0);
  }
});

test('mason · mirror has one charge, pierce passes, normal projectile spends a bounce or expires',()=>{
  const {a,w,c}=wall('','','b');
  function shoot(options){
    const o={owner:c.t,vx:0,vy:240,r:4,hit:new Set(),...options};
    const intercepted=masonShot311(a,o,w.x,w.y-70,w.x,w.y+50);
    return {...o,intercepted};
  }
  assert.equal(shoot({pierce:true}).intercepted,false);
  assert.ok(shoot({reflected:1}).cancelled);
  const reflected=shoot();
  assert.equal(reflected.owner,c.b);assert.equal(reflected.reflected,1);assert.ok(reflected.vy<0);
  const [saved]=signatureObjects({tick:a.tick,sig:{objects:[{...reflected,ownerId:c.t.id,root:{id:'bolt'}}]}});
  assert.equal(saved.ownerId,c.t.id);
  assert.equal(saved.damageOwnerId,c.b.id);
  assert.ok(shoot().cancelled);
  const bounce=shoot({bounces:1});assert.ok(bounce.vy<0);assert.equal(bounce.bounces,0);
});

test('mason · extended wall must keep its exit lane when the domain closes',()=>{
  for(const unsafe of [true,false]){
    const {a,w,c}=wall('18c','a');
    assert.ok(w.checkOnExit);
    if(unsafe)w.ax=0;
    c.b.sig.zone=null;
    a.tick++;
    c.run(c,'before');
    assert.equal(w.checkOnExit,false);
    assert.equal(a.mason311.includes(w),!unsafe);
  }
});

function swing(pick='',zone='',theta=.32,speed=160,ult=''){
  const c=fixture(1,pick,zone,ult),{a,b}=c,v=b.sig.state.pendulum;
  v.theta=theta;v.speed=v.incoming=speed;v.omega=speed/v.L;
  const x=v.ax+Math.sin(theta)*v.L,y=v.ay+Math.cos(theta)*v.L;
  Object.assign(b,{x,y,px:x,py:y,vx:Math.cos(theta)*speed,vy:-Math.sin(theta)*speed,kx:0,ky:0});
  return {c,v,a,b};
}
function drive(pick,zone,theta=.32,speed=160){
  const {v,a,b}=swing(pick,zone,theta,speed);
  v.restore=1;
  for(let i=0;i<13;i++){a.tick++;movePendulum311(a,b);}
  return v;
}
function strike(pick,zone,theta=.10,ult){
  const q=swing(pick,zone,theta,160,ult);
  q.b.vx=0;q.b.vy=0;
  q.c.run(q.c,'contact',event());
  return {...q,h:q.a.pending[0]};
}

test('pendulum · constrained motion, all 18 augments, zone clipping and center-only bonus',()=>{
  const base=drive();
  near(swing('6b').v.L,swing().v.L*1.02);
  assert.ok(drive('12a').restore<base.restore);
  // Same energy deficit after a hit. A shorter boost must also restore speed faster.
  assert.ok(drive('12a','',0,95).omega>drive('','',0,95).omega);
  for(const pick of ['3a','6a','9a','15a'])assert.notEqual(drive(pick).theta,base.theta);
  for(const pick of ['3b','9b','12b','15b'])assert.notEqual(drive(pick,'',.42,-68).omega,drive('','',.42,-68).omega);
  near(strike('3c').h.power/strike().h.power,1.05);
  near(strike('9c').h.power/strike().h.power,1.06);
  near(strike('15c').h.power/strike().h.power,1.07);
  near(strike('9c','',.23).h.power,strike('','',.23).h.power);
  near(strike('6c').h.push-strike().h.push,.04*strike().c.J);
  assert.ok(strike('12c').b.vx>strike().b.vx);
  assert.equal(strike('3c','',.48).h,undefined);
  assert.ok(strike('','b').h.push>strike('','a').h.push);
  assert.notEqual(drive('','b').theta,drive('','a').theta);
  for(const pick of ['18a','18b']){
    near(drive(pick).theta,base.theta);
    assert.notEqual(drive(pick,'a',.43,-68).omega,drive('','a',.43,-68).omega);
  }
  near(strike('18c').h.push,strike().h.push);
  near(strike('18c','a').h.push-strike('','a').h.push,.08*strike().c.J);
});
test('pendulum · three charged attacks require real contact and keep their root',()=>{
  assert.ok(strike('','',.1,'a').h.power>strike().h.power);
  const missed=strike('','',.5,'a');assert.equal(missed.c.ult,'a');
  const q=strike('','',.1,'b');
  q.a.tick++;q.c.run(q.c,'contact',event());
  assert.equal(q.a.pending.filter(h=>h.kind==='pendulum311-echo').length,0);
  q.v.incoming*=-1;q.a.tick++;
  q.c.run(q.c,'contact',{...event(),rootAttackId:'return'});
  assert.equal(q.a.pending.filter(h=>h.kind==='pendulum311-echo').length,1);
  assert.equal(q.a.pending.find(h=>h.kind==='pendulum311-echo').attackId,'episode');
  for(const within of [true,false]){
    const z=strike('','',.1,'c');
    z.c.t.x=within?z.b.x+30:20;z.c.t.y=within?z.b.y:20;
    z.a.tick+=3;z.c.run(z.c,'step');z.c.run(z.c,'step');
    assert.equal(z.a.pending.filter(h=>h.kind==='pendulum311-resonance').length,Number(within));
  }
});

test('pendulum · weak kicks, portal correction, zero speed restart and bounded 40-second oscillation',()=>{
  const {a,b,v}=swing('','',0,0);
  const anchor=[v.ax,v.ay,v.L];
  let swings=0,last=0,peak=0;
  for(let i=0;i<2400;i++){
    const x=b.x,y=b.y;
    a.tick++;movePendulum311(a,b,i>500&&i<580?.52:1);
    if(i===400){b.x=15;b.y=13;b.teleportedAt=a.tick;}
    if(i===840){b.kx=35;b.ky=-24;}
    constrainPendulum311(a);
    const d=Math.hypot(b.x-v.ax,b.y-v.ay);
    assert.equal(v.motion,'swing');near(d,v.L);
    assert.ok(Math.abs(v.theta)<=.68&&Math.hypot(b.x-x,b.y-y)<=425/60+.001);
    if(Math.abs(v.theta)>.20&&Math.sign(v.theta)!==last){swings++;last=Math.sign(v.theta);}
    peak=Math.max(peak,Math.abs(v.theta));
  }
  assert.ok(peak>.35&&swings>=22&&swings<50,JSON.stringify({peak,swings}));
  assert.deepEqual([v.ax,v.ay,v.L],anchor);
});

function shield(pick='',zone='',ultimate='',offset=0){
  const c=fixture(2,pick,zone,ultimate),{a,b,t}=c,state=c.s.state.spore;
  a.tick=8;b.x=100;b.y=122;t.x=134+offset;t.y=122;
  const h={source:t,target:b,kind:'body',x:117,y:122,attackId:'contact'};
  const blocked=12-sporeDefend311(a,h,12);
  c.run(c,'hurt',{h,amount:12-blocked});c.run(c,'step');
  return {a,b,c,state,h,blocked,cloud:state.clouds[0],mark:state.marks[0]};
}

test('sporearmor · defensive cloud reopens at tick 151, not tick 150',()=>{
  const {a,c,h,state}=shield();
  assert.equal(state.ready-a.tick,151);
  a.tick+=150;c.run(c,'step');
  c.run(c,'hurt',{h,amount:9});
  assert.equal(state.clouds.length,0);
  a.tick++;c.run(c,'hurt',{h,amount:9});
  assert.equal(state.clouds.length,1);
  assert.equal(state.ready-a.tick,151);
});

test('sporearmor · finite direct defense, 18 augments, both domains and no recursive triggers',()=>{
  const base=shield();
  assert.ok(base.blocked>0&&base.blocked<12);
  for(const k of ['burn','poison','wallslam','spore311-dot','spore311-bloom']){
    const c=fixture(2);
    const h={...base.h,source:c.t,target:c.b,kind:k,reactive:true};
    assert.equal(sporeDefend311(c.a,h,10),10);
    c.run(c,'hurt',{h,amount:9});
    assert.equal(c.s.state.spore.clouds.length,0);
  }
  assert.equal(shield('','','',75).mark,undefined);
  for(const [k,r] of [['3a',1.05],['9a',1.06],['15a',1.08]])near(shield(k).mark.base/base.mark.base,r);
  near(shield('6a').mark.until-base.mark.until,8);
  const condensed=shield('12a');
  for(let i=1;i<=120;i++){condensed.a.tick++;condensed.c.run(condensed.c,'step');}
  assert.equal(condensed.a.pending.length,4);
  near(condensed.a.pending[3].power/condensed.a.pending[0].power,1.07);
  for(const k of ['3b','15b'])near(shield(k).blocked/base.blocked,1.05);
  near(shield('6b').state.ready,base.state.ready-8);
  near(shield('9b').state.guardAt,base.state.guardAt-8);
  near(shield('12b').blocked-base.blocked,12*.04);
  near(shield('3c').cloud.until-base.cloud.until,8);
  near(shield('6c').cloud.r/base.cloud.r,1.05);
  near(shield('9c').cloud.until-base.cloud.until,10);
  const echo=shield('12c');
  echo.a.tick=echo.cloud.until;echo.c.run(echo.c,'step');
  assert.ok(echo.state.scatter);assert.equal(echo.state.clouds.length,0);assert.equal(echo.a.pending.length,1);
  assert.equal(echo.a.pending[0].kind,'spore311-scatter');
  near(echo.a.pending[0].power*echo.c.b.atk,echo.cloud.each*.15);
  echo.c.run(echo.c,'step');assert.equal(echo.a.pending.length,1);
  near(shield('15c').state.ready-base.state.ready,-10);
  const spores=shield('','a'),shell=shield('','b');
  near(spores.mark.base/base.mark.base,1.15);
  assert.ok(shell.mark.base<base.mark.base&&shell.blocked>base.blocked);
  near(shield('18a').mark.base,base.mark.base);
  near(shield('18a','a').mark.base/base.mark.base,1.25);
  near(shield('18b').blocked,base.blocked);
  near(shield('18b','a').blocked/base.blocked,1.06);
  near(shield('18c').cloud.r,base.cloud.r);
  near(shield('18c','a').cloud.r/base.cloud.r,1.13);
});
test('sporearmor · charge A requires exposure, B does not negate a hit, C caps two marks and one budget',()=>{
  const a=shield('','','a',75);
  assert.equal(a.c.ult,'a');a.c.t.x=129;a.c.run(a.c,'step');
  assert.equal(a.c.ult,undefined);
  for(let i=1;i<=120;i++){a.a.tick++;a.c.run(a.c,'step');}
  assert.equal(a.a.pending.filter(h=>h.kind==='spore311-bloom').length,1);
  assert.equal(a.a.pending.filter(h=>h.kind==='spore311-dot').length,4);
  assert.equal(new Set(a.a.pending.map(h=>h.attackId)).size,1);
  const b=shield('','','b');
  assert.ok(b.blocked<12&&b.blocked>shield().blocked);
  assert.equal(sporeDefend311(b.a,b.h,12),12);
  const c=shield('','','c');
  assert.equal(c.state.clouds.length,2);assert.equal(c.state.marks.length,2);
  near(c.mark.base*2/shield().mark.base,1.15);
  c.c.run(c.c,'step');assert.equal(c.state.marks.length,2);
  c.c.run(c.c,'end');assert.equal(c.state.marks.length+c.state.clouds.length,0);
});

test('six · real mirrors, capsules against rope, portals, steel, grabs, no illegal overlap or stale mark after KO',()=>{
  for(const [idx,rival] of [[0,ids[0]],[1,ids[1]],[2,ids[2]],[1,'sig_warlord'],[1,'portal'],
    [0,'sig_golden_spin'],[0,'cue_master'],[0,ids[1]],[2,'crimson']]){
    for(const [z,seed] of [['a',0],['b',3]]){
      const a=match(idx,z,'c',rival,seed);
      while(!a.done){
        stepArena(a);
        for(const b of a.balls){
          assert.ok(b.x>=b.r-.001&&b.y>=b.r-.001&&b.x<=a.width-b.r+.001&&b.y<=a.height-b.r+.001);
          const p=b.sig.state.pendulum;
          if(p?.motion==='swing')near(Math.hypot(b.x-p.ax,b.y-p.ay),p.L);
          else if(p)assert.ok(['held','flight','return'].includes(p.motion)&&Number.isFinite(b.x+b.y+b.vx+b.vy));
          for(const w of a.mason311??[])if(w.active){
            const dx=b.x-w.x,dy=b.y-w.y;
            const d=Math.max(-w.length/2,Math.min(w.length/2,dx*w.tx+dy*w.ty));
            assert.ok(Math.hypot(dx-w.tx*d,dy-w.ty*d)>=b.r+w.thickness/2-.001);
          }
        }
      }
      assert.ok(!a.eventOverflow&&a.tick<=2400);
      const state=arenaSnapshot(a).balls[0].six;
      if(idx===2)assert.equal(state.clouds.length+state.marks.length,0);
      if(idx===0)assert.equal(state.walls.length,0);
      if(idx===1)assert.ok(Number.isFinite(state.angle+state.omega));
    }
  }
});

test('sporearmor · a paid outgoing contact can trigger the smaller cloud, sharing cooldown with defense',()=>{
  const c=fixture(2),{b,a,t}=c;
  const contact={x:(t.x+b.x)/2,y:(t.y+b.y)/2};
  // A unilateral, already accepted body line (no reciprocal payment).
  // Dispatch through the real hit ledger, never by calling the cloud helper.
  c.m.hit(a,b,t,'body',b.cl.bodyPower,b,contact);
  stepArena(a);
  const events=a.tickEvents.filter(e=>e.kind==='spore311-cloud');
  assert.equal(events.length,1);assert.equal(events[0].trigger,'body');
  const [cloud]=c.s.state.spore.clouds;
  assert.ok(cloud.r<shield().cloud.r);
  c.m.hit(a,t,b,'body',t.cl.bodyPower,t,contact);
  stepArena(a);
  assert.equal(c.s.state.spore.clouds.length,1);
  assert.equal(c.s.state.spore.clouds[0],cloud);
  assert.equal(a.tickEvents.filter(e=>e.kind==='spore311-cloud').length,0);
});
