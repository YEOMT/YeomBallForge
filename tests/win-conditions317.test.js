import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {goldenContact} from '../packages/sim/golden315.js';
import {turnPhi317} from '../packages/sim/phi3132.js';
import {activeArmor,mergeArmor,deniesMotion} from '../packages/sim/unstoppable-v393.js';

const basic='sig_pure_basic',gold='sig_golden',cook='sig_daldong',steel='sig_golden_spin';
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' != '+y);
function fixture(jobs,level=20,pick='a',seed=317){
  const builds=jobs.map((id,i)=>({...signaturePreset(id,Math.min(level-1,19),pick,'a',Math.max(0,level-20),level===23?'b':undefined),id:'p'+i,name:'p'+i}));
  const a=createArena(builds,{seed,mode:jobs.length===4?'duo':'duel'});
  const [b,m,x,y]=a.balls,t=x??m;
  return {a,b,t,m,y,c:b.sig.adapter,s:b.sig.state};
}
function pose(b,x,y,vx=145,vy=0){Object.assign(b,{x,y,px:x,py:y,vx,vy,kx:0,ky:0});}
function meet(b,t){pose(b,100,120,180);pose(t,101+b.r+t.r,120,-145);}
function launch(c){
  const {a,b,t}=c;
  meet(b,t);
  const f=b.sig.state.v315;
  f.goal={wall:'right',width:76,x:a.width,y:120};
  const claim=goldenContact(a,b,t,true,true,false);
  const body={power:b.cl.bodyPower};
  dispatch(b,'contact',{body,measuredClosing:225,nx:1,ny:0,x:b.x,y:b.y,rootAttackId:'contact'},t);
  if(claim)assert.equal(body.cancelled,true);
  return claim;
}
const count=(a,kind)=>a.events.filter(e=>e.type==='skill'&&e.kind===kind).length;

test('B01 · global clock repeats across named build boundaries, not per contact',()=>{
  for(const level of [19,20,23])for(const [lane,length] of Object.entries({a:324,b:240,c:270})){
    const {a,b,t}=fixture([basic,basic],level,lane);
    for(let start=0;start<=720;start+=360)for(const offset of [0,length-1,length,359]){
      if(start+offset){a.tick=start+offset-1;pose(b,60,60);pose(t,170,170);stepArena(a);}
      const active=level>=20&&offset<length;
      assert.equal(!!activeArmor(a,b),active);
      assert.equal(deniesMotion(a,b,t,'gravity'),active);
      if(active)assert.equal(b.armor.untilTick,start+length);
    }
  }
});
test('B02 · protection cannot cancel a grip won in the gap',()=>{
  const {a,b,t}=fixture(['sig_warlord',basic]);
  a.tick=358;meet(b,t);stepArena(a);
  assert.ok(a.sig.grip39);
  stepArena(a);
  assert.ok(t.armor&&a.sig.grip39);
  while(a.tick<378)stepArena(a);
  assert.ok(!a.sig.grip39);
  assert.equal(count(a,'grab-release'),1);
});
test('D01–03 · two crossings on a single step, non-additive armor, independent masks, marker transfer and one first hit',()=>{
  const {a,b,t,y,s}=fixture([cook,cook,basic,basic]);
  const d=s.pantry,starts=[];
  a.traceArmor=(o,k,data)=>{if(o===b)starts.push([k,data.reason]);};
  pose(b,110,110);
  Object.assign(d,{count:11,mask:2047,items:[11,11,12,13].map(id=>({id,x:110,y:110}))});
  a.tick=5;dispatch(b,'post',null,t);
  assert.deepEqual(starts,[['start','pantry-twelve'],['extend','pantry-complete']]);
  assert.equal(d.count,14);assert.equal(d.mask,16383);assert.equal(b.armor.untilTick,65);
  assert.equal(a.balls[1].sig.state.pantry.count,0);
  assert.equal(d.markId,t.id);t.alive=false;
  a.tick=210;dispatch(b,'before',null,y);
  assert.equal(d.markId,y.id);near(b.cl.mass,b.baseCombat.mass*1.3);
  const e={body:{},rootAttackId:'contact',J_actual:20,nx:1,ny:0};
  dispatch(b,'contact',e,y);assert.equal(e.body.reward317,'pantry');
  for(let i=0;i<2;i++)dispatch(b,'hit',{h:e.body,amount:2},y);
  dispatch(b,'post',null,y);
  assert.equal(count(a,'pantry-smash'),1);assert.equal(count(a,'pantry-complete'),1);
  assert.equal(mergeArmor(a,b,'extra',b.id+':fourteen',60),false);
  assert.equal(activeArmor(a,b),null);
});
test('D01 · incomplete and complete plate use base damage exactly once at the Lv.16 boundary',()=>{
  for(const [level,multiplier] of [[15,1.16],[16,1.34]]){
    const {a,b,c,s}=fixture([cook,basic],level,'c');
    const hit=()=>{
      const body={power:b.cl.bodyPower};
      dispatch(b,'contact',{body,rootAttackId:'plate'+a.tick,J_actual:120,nx:1,ny:0});
      return body.power*b.atk;
    };
    a.tick=10;near(hit(),c.D*.91*.97);
    pose(b,120,120);
    for(const item of s.pantry.items){item.x=120;item.y=120;}
    dispatch(b,'post');a.tick++;dispatch(b,'before');
    near(hit(),c.D*1.90*multiplier);
    a.tick+=180;dispatch(b,'before');near(hit(),c.D*1.90*multiplier);
  }
});
test('D02 · one moving ingredient after 18 ticks, no posthumous completion',()=>{
  for(const [level,pick,delay] of [[15,'a',240],[15,'b',180],[16,'a',192],[16,'b',132]]){
    const {a,b,s}=fixture([cook,basic],level,pick);
    const d=s.pantry;
    pose(b,50,50);
    Object.assign(d,{count:10,mask:1023,items:[10,11,12,13].map(id=>({id,x:120+id,y:50}))});
    a.tick=delay-1;dispatch(b,'post');assert.ok(!d.help);
    a.tick++;dispatch(b,'post');assert.equal(d.help.id,10);
    a.tick+=17;dispatch(b,'post');assert.equal(d.items[0].x,130);
    a.tick++;dispatch(b,'post');assert.ok(d.items[0].x<130);assert.equal(d.items[1].x,131);
    assert.equal(d.count,10);b.hp=0;pose(b,130,50);dispatch(b,'post');
    assert.equal(d.count,10);assert.ok(!d.completed);
  }
});
test('DUO · a friendly wall rebound never cancels the following enemy impact',()=>{
  for(const start of [103,104,107]){
    const {a,b,m,t,y}=fixture(['sig_mason',basic,basic,basic],10,'a',315);
    a.mason311.push({c:b.sig.adapter,active:true,x:130,y:130,length:76,thickness:8,tx:0,ty:1,
      remainingDurability:5,restitution:.87,tilt:0,damage:5,expireTick:120,group:{root:b.sig.adapter.root(15)}});
    pose(b,44,50);pose(m,108,108,162);pose(t,start,152,162);pose(y,190,197);
    for(let i=0;i<3;i++)stepArena(a);
    assert.ok(m.vx<0&&t.vx<0);
    assert.equal(m.hp,m.maxHp);
    assert.ok(t.hp<t.maxHp);
    assert.deepEqual(a.events.filter(e=>e.kind==='mason311-impact'&&e.type==='hit').map(e=>e.targetId),[t.id]);
  }
});
test('DUO · physical allied contact preserves a partial rectangle and cannot claim a kick',()=>{
  const {a,b,m,t,y,s}=fixture([steel,gold,basic,basic],10);
  meet(b,m);pose(t,210,54);pose(y,210,200);
  Object.assign(s.phi,{points:[[.382,0]],edge:0,dir:0,t:.382,last:0,hint:1});
  stepArena(a);
  assert.deepEqual(s.phi.points,[[.382,0]]);
  assert.ok(!m.kickPair&&!m.sig.state.v315.shot&&b.vx<0);
  assert.equal(b.hp,b.maxHp);
});
test('G01 · a shallow brush stays an ordinary two-sided collision',()=>{
  const {a,b,t}=fixture([gold,basic],9);
  pose(b,90,100,130,135);pose(t,91+b.r+t.r,100,-130,-135);
  stepArena(a);
  assert.ok(!b.kickPair&&!t.kickPair);
  assert.ok(t.hp<t.maxHp&&b.hp<b.maxHp);
  assert.ok(b.vx<0&&t.vx>0);
  assert.equal(count(a,'golden-windup'),0);
});
test('G04 · a real alchemical wall interrupts a live pass',()=>{
  const {a,b,t,c,s}=fixture([gold,'sig_mason'],16,'b');
  a.tick=1;
  assert.ok(launch(c));a.tick+=8;dispatch(b,'before');
  assert.ok(s.v315.shot);s.v315.shot.pass=true;
  const w=t.sig.adapter;
  a.mason311.push({c:w,active:true,x:130,y:130,length:76,thickness:8,tx:0,ty:1,
    remainingDurability:5,restitution:.87,tilt:0,damage:5,expireTick:120,group:{root:w.root(15)}});
  pose(t,130-t.r-4.3,130,155);pose(b,44,60);
  stepArena(a);
  assert.equal(t.correctedAt,a.tick);assert.ok(t.vx<0);
  assert.equal(s.v315.shot,null);assert.equal(s.v315.goals,0);
});
test('G01 · real closing pair: eight ticks, frozen receipt only, opponent attack retained',()=>{
  const {a,b,t,s}=fixture([gold,basic],9);
  meet(b,t);
  s.v315.goal={wall:'right',width:76,x:a.width,y:120};
  stepArena(a);
  assert.ok(b.kickPair&&b.kickPair===t.kickPair);
  assert.ok(b.hp<b.maxHp);assert.equal(t.hp,t.maxHp);
  for(let i=0;i<7;i++)stepArena(a);
  assert.equal(t.hp,t.maxHp);assert.ok(b.kickPair);
  stepArena(a);
  assert.ok(!b.kickPair&&!t.kickPair);assert.ok(t.hp<t.maxHp);
  assert.ok(t.vx+t.kx>0);
  assert.equal(a.events.filter(e=>e.sourceId===b.id&&e.type==='hit').length,1);
  assert.equal(s.v315.shot.at,9);
});
test('G02 · interrupted windups release both locks without spending a charged ultimate',()=>{
  for(const cause of ['dead','warp','separation','correction','armor','grip','intercept']){
    const {a,b,t,c,s,y}=fixture([gold,basic,'mace','mace']);
    a.tick=7;b.sig.enemy=t;b.sig.charged=true;
    assert.equal(launch(c),true);
    assert.ok(goldenContact(a,b,t,true,false,false));assert.equal(count(a,'golden-windup'),1);
    a.tick+=7;
    if(cause==='dead')t.hp=0;
    if(cause==='warp')b.teleportedAt=a.tick;
    if(cause==='separation')t.x+=30;
    if(cause==='correction')t.correctedAt=a.tick;
    if(cause==='armor')mergeArmor(a,t,'guard','new',20);
    if(cause==='grip')t.grip={};
    if(cause==='intercept')goldenContact(a,b,y,true,true,false);
    dispatch(b,'before');
    assert.equal(s.v315.ready,a.tick+18,cause);assert.ok(!s.v315.shot&&b.sig.charged);
    assert.ok(!b.kickPair&&!t.kickPair);assert.ok(!launch(c));
  }
});
test('G03–04 · one-touch has exact half-open expiry, no aim, shield, enlarged goal, ultimate or pass',()=>{
  for(const age of [107,108]){
    const {a,b,t,c,s}=fixture([gold,basic],20,'c');
    a.tick=8;b.sig.charged=true;s.v315.goals=2;
    assert.equal(launch(c),false);
    const h=s.v315.shot;
    assert.ok(h.oneTouch&&!h.curve&&!h.pass);assert.equal(h.goal.width,76);
    assert.equal(t.vx,-145);assert.ok(b.sig.charged&&!b.armor);
    a.tick+=age;dispatch(b,'enemy-wall',{side:'right',cx:a.width,cy:158,time:.5});
    assert.equal(s.v315.goals,age===107?3:2);
  }
});
test('G04–07 · mirror lock unique, immutable assisted flight, unrelated grip does not end flight, third defender does',()=>{
  const {a,b,m,y,t,c,s}=fixture([gold,'sig_warlord','mace','mace']);
  a.tick=1;b.sig.enemy=t;assert.ok(launch(c));
  m.grip=y.grip={owner:m,target:y};s.v315.goals=2;
  a.tick=9;dispatch(b,'before');
  const h=s.v315.shot;
  assert.equal(h.steps,30);assert.equal(b.armor.untilTick,a.tick+18);
  assert.equal(t.armor,undefined);
  a.tick++;t.ky+=23;const ky=t.ky;dispatch(b,'before');
  assert.equal(h.curve,false);assert.equal(t.ky,ky);
  assert.equal(goldenContact(a,b,y,true,true,false),false);
  assert.equal(s.v315.shot,h);
  goldenContact(a,t,m,true,true,false);assert.equal(s.v315.shot,null);
  const mirror=fixture([gold,gold]);mirror.a.tick=4;meet(mirror.b,mirror.t);
  assert.ok(goldenContact(mirror.a,mirror.b,mirror.t,true,true,false));
  assert.equal(mirror.a.balls.filter(o=>o.sig.state.v315.windup).length,1);
  assert.equal(mirror.a.balls.find(o=>o.sig.state.v315.windup).tie,0);
});

test('E01 · threshold, shorter shell, two-wing expiry and no second cocoon',()=>{
  for(const [level,pick,threshold,duration,flight] of [[8,'a',.35,48,360],[9,'a',.39,48,360],[15,'a',.39,42,360],[15,'c',.35,48,360+90+60]]){
    const {a,b,s}=fixture(['sig_eclosion','mace'],level,pick);
    const g=s.v314;
    a.tick=5;b.hp=b.maxHp*(threshold+.0001);dispatch(b,'post');assert.equal(g.phase,'larva');
    b.hp=b.maxHp*threshold;dispatch(b,'post');assert.equal(g.phase,'shell');
    assert.equal(g.end,a.tick+duration);
    a.tick=g.end-1;dispatch(b,'post');assert.equal(g.phase,'shell');
    a.tick++;dispatch(b,'post');assert.equal(g.phase,'adult');assert.equal(g.flightEnd,a.tick+flight);
    a.tick=g.flightEnd-1;dispatch(b,'before');assert.equal(g.wings,2);
    a.tick++;dispatch(b,'before');assert.equal(g.wings,0);
    dispatch(b,'post');assert.equal(count(a,'eclosion-cocoon'),1);
  }
});
test('E01–02 · tangent assistance once and wings shared across independent simultaneous grazes',()=>{
  const {a,b,t,y,s}=fixture(['sig_eclosion',basic,'mace','mace'],16,'c');
  const g=s.v314;
  b.sig.enemy=t;
  a.tick=3;dispatch(b,'before');
  near(b.cl.bodyPower,b.baseCombat.bodyPower*.92);
  b.hp=b.maxHp*.35;dispatch(b,'post');a.tick=g.end;
  dispatch(b,'post');
  assert.equal(g.flightEnd,a.tick+360+90+60);assert.equal(b.armor.untilTick,a.tick+30);
  a.tick++;pose(b,45,110);pose(t,135,110);pose(y,135,110);
  dispatch(b,'before');const angle=Math.atan2(b.vy,b.vx);
  assert.ok(Math.abs(angle)>0&&Math.abs(angle)<=Math.PI/15+1e-8);
  dispatch(b,'before');near(Math.atan2(b.vy,b.vx),angle);
  near(b.cl.bodyPower,b.baseCombat.bodyPower*1.25);
  function pass(){
    const r=t.r+b.r;
    pose(b,135-2.5*r,110+1.3*r);b.x++;
    dispatch(b,'step');b.x=135+2.5*r;
    dispatch(b,'step');
  }
  pass();assert.equal(g.wings,1);assert.equal(g.graze.wing,2);
  assert.equal(a.pending.length,1);assert.equal(a.pending[0].reward317,'eclosion');
  const first=a.pending[0].power;
  a.tick+=40;pass();assert.equal(g.wings,0);assert.equal(g.graze.wing,1);
  assert.equal(a.pending.length,2);near(a.pending[1].power/first,1.25/1.15);
  a.tick=g.flightEnd;dispatch(b,'before');assert.equal(g.phase,'adult');
});
test('P01–02 · a double contact reserves distinct hits. Rotate only external impulse, at most 54/24 degrees',()=>{
  const {a,b,t,y,s}=fixture([steel,basic,'mace','mace']);
  a.tick=11;s.phi={points:[],dir:-1,left:2,until:191};
  const queue=[t,y].map(o=>{
    const body={kind:'body',power:1};
    dispatch(b,'contact',{body,nx:1,ny:0,J_actual:100,x:122,y:122},o);
    return body;
  });
  assert.deepEqual(queue.map(o=>o.power),[2.2,1.4]);
  assert.deepEqual(queue.map(o=>o.push),[65,40]);
  for(const [i,h] of queue.entries()){
    const steps=i?12:18;
    const from=a.tick;
    pose(t,140,140,110);t.kx=80;
    t.phiSpin={...h.phi,from,until:from+steps};
    assert.equal(arenaSnapshot(a).balls[2].phiSpin.ownerId,b.id);
    for(let j=0;j<steps;j++){a.tick++;turnPhi317(a,t);near(Math.hypot(t.kx,t.ky),80);}
    near(t.vx,110);near(t.vy,0);near(Math.atan2(t.ky,t.kx)*180/Math.PI,i?-24:-54);
    assert.ok(!t.phiSpin);
  }
  for(const reason of ['grip','pendulum','armor','wall']){
    const {a,b,t}=fixture([steel,'mace']);
    pose(t,180,120);pose(b,55,50);t.kx=110;
    t.phiSpin={from:0,until:18,dir:1,first:true,ownerId:b.id};
    if(reason==='grip')t.grip={};
    if(reason==='pendulum')t.sig.state.pendulum={motion:'arc'};
    if(reason==='armor')mergeArmor(a,t,'test','test-root',12);
    if(reason==='wall'){t.x=a.width-t.r-.1;stepArena(a);}
    else{a.tick++;turnPhi317(a,t);assert.equal(t.ky,0);}
    assert.ok(!t.phiSpin,reason);
  }
});
