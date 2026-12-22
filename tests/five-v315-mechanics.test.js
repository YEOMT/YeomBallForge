import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {dispatch,reserveContactDamage} from '../packages/sim/signature-expansion.js';
import {guard315,view315} from '../packages/sim/five315.js';
import {touchesTail315} from '../packages/sim/meteor315.js';
import {grade315} from '../packages/sim/slot315.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,`${x} ≠ ${y}`);
function fixture(job,level=2,lane='a',area='a',mirror=false,seed=315){
  const id='sig_'+job;
  const specs=[id,mirror?id:'crimson'].map((classId,i)=>({
    ...signaturePreset(classId,Math.min(level,20)-1,lane,area,
      level===23?3:0,level===23?'b':null),id:i?'R':'L',name:classId
  }));
  const a=createArena(specs,{id:'gate',mode:'duel',seed,limitTicks:2400,outcomePolicy:'ranking'});
  const b=a.balls[0],c=b.sig.adapter,{s,t}=c,f=s.state.v315;
  const call=(tick,phase='before',e)=>{a.tick=tick;dispatch(b,phase,e);};
  const step=tick=>call(tick,'step');
  const charge=()=>{s.charged=true;};
  const zone=()=>{s.zone={left:0,right:a.width,rightClosed:true,bottom:a.height,until:5000};};
  function apart(d){
    b.x=b.px=60;b.y=b.py=t.y=t.py=90;t.x=t.px=60+d;
  }
  const contact=(tick,closing=100)=>{
    const body={power:b.cl.bodyPower*(b.contactScale??1)};
    call(tick,'contact',{body,x:b.x+b.r,y:b.y,nx:1,ny:0,J_actual:c.J,
      measuredClosing:closing,rootAttackId:'touch-'+tick});
    return body;
  };
  return {a,b,c,t,s,f,zone,charge,apart,call,step,contact,
    view:()=>view315(c),damage:()=>a.pending.at(-1).power*b.atk/c.skillUnit};
}
const voltage=(...args)=>fixture('potential',...args);
const meteor=(...args)=>fixture('meteor',...args);
const boxer=(...args)=>fixture('daesong',...args);
const slot=(...args)=>fixture('slot',...args);

test('315 potential · non-contact charge starts immediately, 12 ticks of warning, 24-tick recovery, contact cancels once',()=>{
  const x=voltage(),{a,f,step}=x;
  x.apart(.7*Math.min(a.width,a.height));
  for(let i=1;i<=166;i++)step(i);
  near(f.charge,99.6);
  step(167);assert.equal(f.warnUntil,179);
  step(178);assert.equal(a.pending.length,0);
  step(179);near(x.damage(),(1.40)*1.09);near(a.pending[0].push,.15*x.c.J);
  step(202);assert.equal(f.charge,0);
  step(203);near(f.charge,.6);
  f.charge=100;step(210);
  x.contact(211,0);assert.equal(f.charge,100);
  x.contact(212);x.contact(212);step(222);
  assert.equal(f.warnUntil,0);assert.equal(f.charge,70);assert.equal(a.pending.length,1);
  x.apart(0);step(230);assert.equal(f.charge,70);
});
test('315 potential · charge curve endpoints, zone-only virtual distance, actual-distance bonuses and shield renewal',()=>{
  const x=voltage(20,'a');
  const L=Math.min(x.a.width,x.a.height);
  x.apart(.4*L);x.step(1);near(x.f.charge*60,24);
  x.zone();x.step(2);near(x.f.charge*60,24+31);near(x.view().distance,.4);
  x.apart(.6*L);x.f.charge=100;x.charge();x.step(3);x.step(15);
  near(x.damage(),(1.4+.10+.20+.15+.95+.18)*1.14);near(x.a.pending.at(-1).push,.23*x.c.J);
  assert.equal(x.f.charge,6);
  const y=voltage(20,'b','b');
  y.apart(.16*L);y.step(1);near(y.f.charge*60,8);
  y.apart(.55*L);y.zone();y.step(2);near(y.f.charge*60,8+36+5+3+4);
  y.f.charge=100;y.charge();y.step(4);y.step(16);near(y.damage(),(1.4)*1.14);
  near(y.f.shield,.03*y.b.initialMaxHp);assert.equal(y.f.charge,55);
  for(const [start,expected] of [[80,1.75],[230,1.4]]){
    y.f.charge=100;y.step(start);y.step(start+12);near(y.damage(),(expected)*1.14);
    near(y.f.shield,.03*y.b.initialMaxHp);assert.equal(y.f.shieldUntil,start+102);
  }
  y.contact(280);assert.equal(y.f.ready,292);
});
test('315 potential · approach only, per-owner repel, reduction applies to first body receipt, surge primes one discharge',()=>{
  const x=voltage(20,'c','a',true),{b,c,t,f}=x;
  x.zone();x.charge();x.apart(b.r*3);f.previous=b.r*4;
  x.step(1);near(t.kx,.55*c.J/t.cl.mass);near(b.kx,-.55*c.J/b.cl.mass);
  assert.equal(f.nextRepel,85);assert.equal(t.sig.state.v315.nextRepel,0);
  assert.ok(f.charge>=30&&f.charge<31);
  near(guard315(c,{share314:0},100),100);
  near(guard315(c,{share314:.6},100),94);
  near(guard315(c,{share314:1},100),100);
  f.charge=99.999;x.step(2);x.step(14);near(x.damage(),(1.95)*1.14);
  x.step(99);assert.equal(f.nextRepel,85);
  f.charge=100;x.contact(100);assert.equal(f.charge,80);
  const vx=b.kx;x.contact(101);near(b.kx,vx);x.contact(190);near(b.kx,vx-.12*c.J/b.cl.mass);
  const y=voltage(9,'b');
  y.apart(y.b.r*3);y.f.previous=150;y.step(2);y.call(38);near(y.s.state.drive,1.08);
  y.call(39);near(y.s.state.drive,1);
});

function startMeteor(x){
  x.call(x.f.end);assert.equal(x.f.phase,'ignite');
  x.call(x.f.end);assert.equal(x.f.phase,'burst');
  return x.a.tick;
}
function behind(x){
  x.apart(-x.b.r*3);x.b.vx=90;x.b.vy=0;
}
function wall(x,tick){
  x.call(tick,'wall',{nx:-1,ny:0,cx:x.b.x,cy:x.b.y,time:.5,
    incomingX:-100,incomingY:0,outgoingX:100,outgoingY:0});
}
test('315 meteor · exact sector sweep, reverse direction at wall, no front + tail overlap',()=>{
  assert.equal(touchesTail315(6,-6,6,6,6,.3,.1),true);
  assert.equal(touchesTail315(7,-6,7,6,6,.3,.9),false);
  assert.equal(touchesTail315(-2,0,-1,0,6,.3,.9),false);
  for(const reflected of [true,false]){
    const x=meteor();
    const at=startMeteor(x);assert.equal(at,166);assert.equal(x.f.end,238);
    x.apart(3*x.b.r);x.b.vx=90;x.b.vy=0;
    if(reflected)wall(x,at);
    x.step(at);assert.equal(x.a.pending.length,+reflected);
    behind(x);const body=x.contact(at+15);x.step(at+15);
    near(body.signatureDirect,.40*x.c.D);near(body.push,.35*x.c.J);
    assert.equal(x.a.pending.length,+reflected);
    assert.equal(x.contact(at+16).signatureDirect,undefined);
    x.call(238);assert.equal(x.f.phase,'cool');near(x.s.state.drive,1);
    x.call(268);assert.equal(x.f.phase,'charge');
  }
});
test('315 meteor · wall boost, first front only, recoil, ordinary and ultimate boosts',()=>{
  const x=meteor(20,'a');
  x.zone();x.charge();const at=startMeteor(x);wall(x,at);x.call(at+1);
  near(x.s.state.drive,1.55);
  const hit=x.contact(at+1);
  near(hit.signatureDirect/x.c.D,.40+.06+.09+.18+.12+.12+.95+.13);
  near(hit.push/x.c.J,.35+.08+.25);near(x.b.kx,.1*x.c.J/x.b.cl.mass);
  x.call(at+24);near(x.s.state.drive,1.45);
  assert.equal(x.contact(at+25).signatureDirect,undefined);
});
test('315 meteor · split tails share cooldown, three-hit cap and third-hit bonus',()=>{
  const x=meteor(20,'b','b');
  x.zone();x.charge();const at=startMeteor(x);
  near(x.view().tail,4.85+.25);near(x.view().half,32.5*Math.PI/180);assert.equal(x.view().split,true);
  behind(x);for(let i=0;i<61;i++)x.step(at+i);
  assert.equal(x.a.pending.length,3);
  x.a.pending.forEach((h,i)=>{
    near(h.power*x.b.atk/x.c.skillUnit,.18+.02+.035+.28+(i===2?.21:0));
    near(h.push,.10*x.c.J);
  });
});
test('315 meteor · one charging bounce, one extension per burst, exactly two echoes with 60% power',()=>{
  const x=meteor(20,'c');
  assert.equal(x.f.end,139);wall(x,1);wall(x,8);assert.equal(x.f.end,129);
  x.charge();x.zone();const at=startMeteor(x);
  near(x.s.state.drive,1.5);behind(x);x.step(at);x.step(at+1);
  assert.equal(x.f.end,at+72+8+10+12);
  x.s.zone=null;
  for(let i=0;i<2;i++){
    x.call(x.f.end);assert.equal(x.f.phase,'pause');
    const start=x.a.tick+12;x.call(start);assert.equal(x.f.end,start+36);
    assert.equal(x.f.repeat,true);
    near(x.contact(start).signatureDirect,.4*.6*x.c.D);
    for(const t of [1,16,31])x.step(start+t);
    assert.equal(x.f.tailHits,2);near(x.damage(),.18*.60);
  }
  x.call(x.f.end);assert.equal(x.f.phase,'cool');assert.equal(x.f.end-x.a.tick,22);
});

function begin(x){
  x.apart(4*x.b.r);
  x.call(44);assert.equal(x.f.phase,'wait');
  x.call(45);assert.equal(x.f.phase,'guard');
  x.call(57);return x;
}
function payJab(x,t){
  x.step(t);
  x.call(t,'hit',{h:{kind:'daesong-jab'},amount:1});
}
test('315 daesong · exact capsule boundary, locked aim, escaping between jabs, stamp only for paid finisher',()=>{
  const x=begin(boxer()),r=x.b.r;
  x.apart((4+.60)*r+x.t.r-1e-7);x.step(57);near(x.damage(),(.18)*1.15);
  x.apart((4+.60)*r+x.t.r+1e-7);x.call(64);x.step(64);assert.equal(x.a.pending.length,1);
  x.apart(-2*r);x.call(74);x.step(74);assert.equal(x.a.pending.length,1);
  near(x.b.kx,-.10*x.c.J/x.b.cl.mass);assert.equal(x.f.stampUntil,undefined);
  x.call(74,'post');assert.equal(x.f.end,194);
  const y=begin(boxer());
  y.step(57);y.step(64);y.step(74);
  near(y.damage(),(.54)*1.15);near(y.a.pending.at(-1).push,.22*y.c.J);
  y.call(74,'hit',{h:{kind:'daesong-heavy'},amount:1});
  assert.equal(y.view().stampUntil,86);
});
test('315 daesong · power and extra-jab conversion, range transfer and minimum windup',()=>{
  const x=boxer(20,'a');
  x.zone();x.charge();begin(x);
  assert.equal(x.f.phase,'windup');assert.equal(x.f.end,69);
  x.step(68);assert.equal(x.a.pending.length,0);
  x.step(69);near(x.damage(),(.54+.10+.36+.18+.18*.9+.25+.14+1)*1.15);
  near(x.view().reach,3.5);near(x.a.pending[0].push/x.c.J,.22+.10+.12+.30+.08);
  const y=boxer(20,'bbbbabb','b');
  y.zone();y.charge();begin(y);
  assert.equal(y.f.end,67);y.step(67);
  near(y.view().reach,3.3);
  near(y.damage(),(.54+.18+6*(.18+.035)*.90+.48)*1.15);
});
test('315 daesong · six jabs, real paid-all requirement and chase re-entry without recursion',()=>{
  for(const miss of [false,true]){
    const x=boxer(20,'b','b');
    x.zone();x.charge();begin(x);
    assert.equal(x.f.jabs,6);assert.equal(x.f.interval,5);
    for(let j=0;j<6;j++){
      if(miss&&j===3){x.apart(20*x.b.r);x.step(72);continue;}
      x.apart(4*x.b.r);payJab(x,57+5*j);near(x.damage(),(.215)*1.15);near(x.view().reach,3.6);
    }
    x.step(92);near(x.damage(),(.54+.48+(miss?0:.28+.12))*1.15);
  }
  const y=boxer(20,'c');
  y.zone();y.charge();y.apart(9.5*y.b.r);y.call(45);
  y.b.vx=0;y.b.vy=100;y.call(57);
  near(y.s.state.drive,1.53);near(y.f.angle,82*Math.PI/180);
  assert.equal(y.f.end,88);
  y.call(88);y.step(88);y.step(95);y.step(105);y.call(105,'post');
  assert.equal(y.f.end,180);assert.equal(y.f.repeatAt,125);
  y.apart(4*y.b.r);y.call(125);y.step(125);near(y.damage(),(.18*.75)*1.15);
  y.step(132);y.step(142);y.call(142,'post');near(y.damage(),((.54+.25)*.75)*1.15);
  y.call(162);assert.equal(y.f.phase,'wait');assert.equal(y.f.procs,2);
});
test('315 daesong · grab takes priority over chase motion',()=>{
  const x=boxer();
  x.apart(x.b.r*8);x.call(45);x.call(57);
  assert.equal(x.f.phase,'chase');
  x.a.sig.grip39={};x.call(58);
  assert.equal(x.f.phase,'wait');near(x.s.state.drive,1);
});

function lock(x,grade,prize='fire'){
  const start=x.f.next;
  x.call(start);
  x.f.base={grade,prize};
  x.call(start+33);
  return start;
}
function paid(x,grade,prize){
  const start=lock(x,grade,prize);
  x.call(start+84);return start+84;
}
test('315 slot · independent deterministic reels, exact 33/54/84 stops, atomic reward, no dead payout',()=>{
  assert.deepEqual([0,.34999,.35,.81999,.82,.97999,.98,.999].map(grade315),
    ['miss','miss','double','double','triple','triple','jackpot','jackpot']);
  const x=slot(20,'a','b'),y=slot(20,'a','b');
  for(const [age,count] of [[0,0],[6,0],[32,0],[33,1],[53,1],[54,2],[83,2],[84,3],[85,3],[125,3]]){
    x.call(90+age);y.call(90+age);
    assert.deepEqual(x.view(),y.view());
    const d=x.view();assert.equal(d.reels.filter(k=>k!=='?').length,count);
    assert.equal(!!d.grade,age>=84);
  }
  x.call(174);assert.equal(x.f.procs,1);assert.equal(x.f.next,390);
  const z=slot();lock(z,'jackpot','star');z.b.hp=0;z.call(174);
  assert.equal(z.f.procs,0);assert.equal(z.f.shield,0);
});
test('315 slot · miss, double, triple and natural jackpot are distinct; wild replaces a matching symbol',()=>{
  for(const grade of ['miss','double','triple','jackpot']){
    let wild=false;
    for(let i=0;i<25;i++){
      const x=slot(2,'a','a',false,i);
      paid(x,grade,grade==='jackpot'?'star':'fire');
      const cells=x.view().reels,stars=cells.filter(s=>s==='star').length;
      if(grade==='jackpot'){assert.equal(stars,3);continue;}
      if(grade==='miss'){assert.equal(new Set(cells).size,3);assert.equal(stars,0);continue;}
      assert.equal(cells.filter(s=>s==='fire').length+stars,grade==='triple'?3:2);
      assert.ok(stars<=1);wild||=!!stars;
    }
    if(['double','triple'].includes(grade))assert.ok(wild);
  }
});
test('315 slot · fire consumption, best-only jackpot, lightning speed, replaced former augment damage',()=>{
  const x=slot(20,'a');
  x.zone();let at=paid(x,'triple','fire');
  assert.equal(x.a.pending.length,0);
  let hit=x.contact(at+1);near(hit.signatureDirect,x.c.D*.75);assert.equal(hit.push,undefined);
  hit=x.contact(at+2);near(hit.signatureDirect,x.c.D*.75);assert.equal(hit.push,undefined);
  assert.equal(x.view().fireUntil,0);assert.equal(x.contact(at+3).signatureDirect,undefined);
  paid(x,'double','fire');at=paid(x,'jackpot','star');
  hit=x.contact(at+20);near(hit.signatureDirect,x.c.D*.75);assert.equal(hit.push,undefined);
  near(x.s.state.drive,1.35);near(x.f.shield,.12*x.b.initialMaxHp);
  x.call(at+209);assert.ok(x.s.state.drive>1);x.call(at+210);near(x.s.state.drive,1);
  at=paid(x,'triple','lightning');near(x.s.state.drive,1.40);
  x.call(at+209);assert.ok(x.s.state.drive>1);x.call(at+210);near(x.s.state.drive,1);
  const y=slot(20,'b');at=paid(y,'double','lightning');near(y.s.state.drive,1.15);
  assert.equal(y.f.lightningUntil,at+150);
});
test('315 slot · real healing cap, overflow, shield limit, deadline and best remaining shield',()=>{
  const x=slot(20,'c','b'),max=x.b.initialMaxHp;
  paid(x,'double','cherry');near(x.f.shield,.03*max);
  x.b.hp=max/2;
  paid(x,'double','cherry');near(x.f.healed,.03*max);
  for(let i=0;i<3;i++)paid(x,'triple','cherry');
  near(x.f.healed,.18*max);near(x.b.hp,.68*max);
  paid(x,'triple','gem');near(x.f.shield,.12*max);
  x.zone();const at=paid(x,'triple','gem');near(x.f.shield,.14*max);
  assert.equal(x.f.shieldUntil,at+300);
  near(guard315(x.c,{},.1*max),0);near(guard315(x.c,{},.05*max),.01*max);
  x.s.zone=null;paid(x,'double','gem');near(x.f.shield,.06*max);
  paid(x,'miss');near(x.f.shield,0);
  x.call(x.f.shieldUntil);near(guard315(x.c,{},100),100);
});
test('315 slot · first-stop zone snapshot, no downgrade or reservation chain, superstar promotes only eligible grades',()=>{
  const x=slot(20,'b','b');
  x.zone();
  const first=lock(x,'double','cherry');
  x.s.zone=null;x.call(first+84);
  assert.equal(x.f.reserve,'cherry');assert.equal(x.f.next-first,300-24-30-18);
  x.zone();paid(x,'miss');assert.equal(x.view().prize,'cherry');assert.equal(x.f.reserve,null);
  paid(x,'miss');assert.equal(x.view().grade,'miss');assert.equal(x.f.next-x.f.start,210);
  assert.equal(first,66);
  const y=slot(20,'a','b');
  for(const [raw,final] of [['miss','double'],['double','triple'],['triple','triple'],['jackpot','jackpot']]){
    y.charge();paid(y,raw,raw==='jackpot'?'star':'fire');
    assert.equal(y.view().grade,final);
    if(raw==='miss')assert.equal(y.view().reels.at(-1),'star');
    if(raw==='double')assert.deepEqual(y.view().reels,['fire','fire','fire']);
  }
  assert.equal(y.s.charged,true);
  paid(y,'miss');assert.equal(y.view().grade,'double');assert.equal(y.s.charged,false);
  const z=slot(20,'a','a');z.zone();z.call(90);z.f.base={grade:'miss',prize:'gem'};
  z.f.draw=()=>.5;z.call(123);z.call(174);assert.equal(z.view().grade,'double');
  z.s.zone=null;paid(z,'miss');near(z.damage(),.12);
});
test('315 slot · fever is exactly two starts, miracle converts next double or adds one second-result strike',()=>{
  const x=slot(20,'b');x.charge();
  for(const period of [180,180,246]){
    paid(x,'double');assert.equal(x.f.next-x.f.start,period);
  }
  const y=slot(20,'c');y.charge();paid(y,'miss');near(y.damage(),.12);
  paid(y,'double');assert.equal(y.view().grade,'triple');assert.equal(y.a.pending.length,1);
  y.charge();paid(y,'miss');paid(y,'miss');near(y.damage(),.70);assert.equal(y.view().grade,'double');
  assert.equal(y.a.pending.length,3);
});
test('315 · deterministic live snapshots, independent owner state, no nonfinite damage in same-class duels',()=>{
  for(const id of ['potential','meteor','daesong','slot']){
    const run=()=>{
      const {a,b,t}=fixture(id,23,'abcabca','b',true,6245);
      const frames=[];
      assert.notEqual(b.sig.state.v315,t.sig.state.v315);
      while(!a.done){
        stepArena(a);
        if(a.tick%50===0)frames.push(arenaSnapshot(a).balls.map(v=>v.four));
      }
      assert.ok(Number.isFinite(b.damage+t.damage));
      assert.equal(a.eventOverflow,false);
      return {frames,outcome:a.outcome,events:a.events};
    };
    assert.deepEqual(run(),run());
  }
});

test('315 · fused attacks spend one Lv23 body and one skill, never a second body on cooldown',()=>{
  for(const x of [meteor(23),slot(23)]){
    const at=x.b.classId==='sig_meteor'?startMeteor(x):paid(x,'double','fire')+1;
    const body=x.contact(at),root=body.signatureRoot;
    near(root.bodyAllocated,x.c.D*x.b.contactScale);
    near(root.skillAllocated,(x.b.classId==='sig_meteor'?.55:.32)*x.c.D);
    near(reserveContactDamage(body,x.b.atk*body.power),root.bodyAllocated+root.skillAllocated);
    near(reserveContactDamage(body,x.b.atk*body.power),0);
  }
  const y=meteor(),at=startMeteor(y);
  y.call(at,'contact',{nx:1,ny:0,J_actual:20,measuredClosing:100});
  const extra=y.a.pending.at(-1);
  assert.equal(extra.signatureRoot.bodyAllocated,0);
  near(reserveContactDamage(extra,extra.power*y.b.atk),.40*y.c.D);
});
test('315 · exact expiry, no repeated lock or payment and no cross-combo stealth damage',()=>{
  const x=slot(20,'b');x.charge();
  const start=lock(x,'triple','fire');
  const fixed=x.f.result;
  x.call(start+33);assert.equal(x.f.result,fixed);
  x.call(start+84);x.call(start+84);assert.equal(x.f.procs,1);
  x.call(start+85,'contact',{measuredClosing:100});
  assert.equal(x.f.fireHits,2);
  assert.equal(x.contact(start+444).signatureDirect,undefined);
  const y=meteor(20,'a');
  y.charge();const at=startMeteor(y);y.call(at+80);
  assert.equal(y.contact(at+80).signatureDirect,undefined);
  behind(y);y.step(at+80);assert.equal(y.a.pending.length,0);
  const z=voltage(20,'b');
  z.charge();release(z);z.f.charge=100;z.step(184);z.step(196);
  near(z.damage(),(1.40)*1.14); // 180-tick window is [16,196).
});
test('315 · protected or teleported targets cannot receive fabricated attack receipts',()=>{
  const x=voltage();x.t.invulnerable=true;
  x.f.charge=100;x.step(1);x.step(13);
  assert.equal(x.a.pending.length,0);assert.equal(x.f.charge,0);
  const y=slot();y.t.invulnerableUntil=174;paid(y,'miss');
  assert.equal(y.a.pending.length,0);
  const z=meteor();behind(z);const at=startMeteor(z);
  z.t.teleportedAt=at;z.step(at);assert.equal(z.a.pending.length,0);
  z.t.invulnerable=true;z.step(at+1);assert.equal(z.a.pending.length,0);
  assert.equal(z.contact(at+2).signatureDirect,undefined);
  z.t.invulnerable=false;z.step(at+3);near(z.damage(),.18);
});

// Isolate one real build choice at a time on the same seeded arena, leaving
// character stats, tier, timings and opponent unchanged. For awakenings the
// control is outside its zone. For ultimates it lacks the ready charge.
// Both sides exercise the actual adapter and read receipts or motion state.
function isolated(job,level,pick,enabled){
  const area=level===16?pick:level===18&&job==='slot'?'b':'a';
  const x=fixture(job,20,pick,area);
  x.s.focus=undefined; // at most one ordinary pick remains after isolation
  for(const key of Object.keys(x.s.public.augmentPicks)){
    if(!enabled||+key!==level)delete x.s.public.augmentPicks[key];
  }
  dispatch(x.b,'init');x.f=x.s.state.v315;
  if(level===16&&enabled||level===18)x.zone();
  if(level===20&&enabled)x.charge();
  return x;
}
function ability(job,options){
  const rows=[...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS].filter(v=>v.classId==='sig_'+job);
  assert.equal(rows.length,23);
  for(const {id,name,level,direction} of rows){
    const [probe,off,on]=options[level+direction];
    test('315 isolated · '+id+' '+name,()=>{
      const control=probe(isolated(job,level,direction,false));
      const active=probe(isolated(job,level,direction,true));
      const compare=(value,target)=>typeof target==='number'?near(value,target):assert.deepEqual(value,target);
      compare(control,off);compare(active,on);assert.notDeepEqual(control,active);
    });
  }
}
const rate=d=>x=>{
  x.apart(d*Math.min(x.a.width,x.a.height));x.step(1);return 60*x.f.charge;
};
function repel(x){
  x.apart(3*x.b.r);x.f.previous=4*x.b.r;x.step(2);
  return x.t.kx*x.t.cl.mass/x.c.J;
}
function release(x){
  x.apart(.70*Math.min(x.a.width,x.a.height));
  x.f.charge=100;x.step(4);x.step(16);return x.damage();
}
ability('potential',{
  '3a':[rate(.7),36,38],
  '3b':[rate(.55),32.5,36],
  '3c':[repel,.20,.25],
  '6a':[release,(1.40)*1.14,(1.50)*1.14],
  '6b':[rate(.20),8,8+28*.04/.44],
  '6c':[x=>{x.f.charge=80;x.contact(1);return x.f.charge;},50,60],
  '9a':[x=>{release(x);return x.f.charge;},0,6],
  '9b':[x=>{repel(x);x.call(3);return x.s.state.drive;},1,1.08],
  '9c':[x=>{repel(x);return guard315(x.c,{share314:1},100);},100,90],
  '12a':[x=>{release(x);return x.a.pending.at(-1).push/x.c.J;},.15,.23],
  '12b':[rate(.6),36,41],
  '12c':[x=>{repel(x);return x.f.nextRepel-2;},108,96],
  '15a':[release,(1.40)*1.14,(1.60)*1.14],
  '15b':[x=>{x.contact(3);return x.f.ready-3;},18,12],
  '15c':[x=>{x.contact(1);return -x.b.kx*x.b.cl.mass/x.c.J;},0,.12],
  '16a':[rate(.4),22,29],
  '16b':[x=>{release(x);return x.view().shield/x.b.initialMaxHp;},0,.03],
  '18a':[release,(1.4)*1.14,(1.55)*1.14],
  '18b':[rate(.7),36,40],
  '18c':[x=>{repel(x);return x.f.nextRepel-2;},108,96],
  '20a':[release,(1.4)*1.14,(2.35)*1.14],
  '20b':[x=>{release(x);return x.f.charge;},0,55],
  '20c':[x=>{repel(x);return release(x);},(1.4)*1.14,(1.95)*1.14]
});
const front=x=>x.contact(startMeteor(x));
const headOn=x=>front(x).signatureDirect/x.c.D;
const meteorKick=x=>front(x).push/x.c.J;
const meteorTail=x=>{const at=startMeteor(x);behind(x);x.step(at);return x.damage();};
ability('meteor',{
  '3a':[headOn,.4,.46],
  '3b':[meteorTail,.18,.20],
  '3c':[x=>x.f.end,151,139],
  '6a':[meteorKick,.35,.43],
  '6b':[x=>{startMeteor(x);return x.view().tail;},3.5,3.85],
  '6c':[x=>{startMeteor(x);return x.s.state.drive;},1.45,1.50],
  '9a':[headOn,.40,.49],
  '9b':[x=>{startMeteor(x);return x.view().half*180/Math.PI;},27.5,32.5],
  '9c':[x=>{wall(x,20);return x.f.end;},151,141],
  '12a':[x=>{front(x);return x.b.kx*x.b.cl.mass/x.c.J;},0,.10],
  '12b':[x=>{meteorTail(x);return x.a.pending.at(-1).push/x.c.J;},.06,.10],
  '12c':[x=>{const at=startMeteor(x);return x.f.end-at;},72,80],
  '15a':[x=>{const at=startMeteor(x);wall(x,at);return x.contact(at+1).signatureDirect/x.c.D;},.40,.58],
  '15b':[x=>{meteorTail(x);x.step(181);x.step(196);return x.damage();},.18,.30],
  '15c':[x=>{startMeteor(x);x.call(x.f.end);return x.f.end-x.a.tick;},30,22],
  '16a':[x=>{const at=startMeteor(x);wall(x,at);return x.contact(at+1).signatureDirect/x.c.D;},.40,.52],
  '16b':[x=>{
    const at=startMeteor(x),r=x.b.r;
    // Outside the single cone but inside the upper lobe.
    behind(x);x.t.x=x.t.px=x.b.x-r-2.4*r;x.t.y=x.t.py=x.b.y-2.4*r;
    x.step(at);return x.f.tailHits;
  },0,1],
  '18a':[headOn,.4,.52],
  '18b':[meteorTail,.18,.215],
  '18c':[x=>{const at=startMeteor(x);x.step(at);return x.f.end-at;},72,82],
  '20a':[headOn,.40,1.35],
  '20b':[meteorTail,.18,.46],
  '20c':[x=>{startMeteor(x);x.call(x.f.end);x.call(x.a.tick+12);return x.f.procs;},1,2]
});
function finish(x,hits=false){
  begin(x);
  while(x.f.phase==='jab'){
    if(hits)payJab(x,x.f.end);else x.step(x.f.end);
  }
  x.step(x.f.end);return x.damage();
}
const heavy=x=>finish(x);
const heavyKick=x=>{finish(x);return x.a.pending.at(-1).push/x.c.J;};
const jabCount=x=>begin(x).f.jabs;
function chase(x){
  x.apart(8*x.b.r);x.call(45);x.b.vx=0;x.b.vy=100;x.call(57);
  return x.f;
}
ability('daesong',{
  '3a':[heavy,(.54)*1.15,(.64)*1.15],
  '3b':[jabCount,2,3],
  '3c':[x=>{chase(x);return x.s.state.drive;},1.35,1.43],
  '6a':[heavyKick,.22,.32],
  '6b':[x=>begin(x).f.interval,7,6],
  '6c':[x=>{x.apart(x.b.r*9.5);x.call(45);return x.f.phase;},'wait','guard'],
  '9a':[heavy,(.54)*1.15,(.90)*1.15],
  '9b':[x=>{begin(x);x.step(57);return x.damage();},(.18)*1.15,(.215)*1.15],
  '9c':[x=>chase(x).end-57,22,31],
  '12a':[x=>{finish(x);return x.view().reach;},3,3.5],
  '12b':[jabCount,2,3],
  '12c':[x=>chase(x).angle*180/Math.PI,84,82],
  '15a':[heavy,(.54)*1.15,(.54+.18+.18*2*.9)*1.15],
  '15b':[x=>finish(x,true),(.54)*1.15,(.82)*1.15],
  '15c':[x=>{finish(x);x.call(x.a.tick,'post');return x.f.end-x.a.tick;},120,90],
  '16a':[heavy,(.54)*1.15,(.79)*1.15],
  '16b':[jabCount,2,3],
  '18a':[heavy,(.79)*1.15,(.93)*1.15],
  '18b':[x=>{begin(x);x.step(57);return x.view().reach;},3,3.6],
  '18c':[x=>{finish(x);x.call(x.a.tick,'post');return x.f.end-x.a.tick;},120,105],
  '20a':[heavy,(.54)*1.15,(1.54)*1.15],
  '20b':[jabCount,2,4],
  '20c':[x=>{finish(x);x.call(x.a.tick,'post');x.call(x.a.tick+20);return x.f.procs;},1,2]
});
const period=x=>{paid(x,'miss');return x.f.next-x.f.start;};
function naturalAt(r){
  return x=>{x.call(x.f.next);x.f.draw=()=>r;x.call(x.f.start+33);return x.f.base.grade;};
}
function slotDuration(prize,field){
  return x=>{
    const at=paid(x,'double',prize);
    return x.f[field]-at;
  };
}
function slotGuard(grade,prize){
  return x=>{
    paid(x,grade,prize);
    return x.f.shield/x.b.initialMaxHp;
  };
}
ability('slot',{
  '3a':[naturalAt(.815),'double','triple'],
  '3b':[x=>x.f.next,90,66],
  '3c':[x=>{x.b.hp/=2;paid(x,'double','cherry');return x.f.healed/x.b.initialMaxHp;},.025,.03],
  '6a':[naturalAt(.815),'double','triple'],
  '6b':[period,300,276],
  '6c':[slotGuard('double','gem'),.04,.05],
  '9a':[naturalAt(.975),'triple','jackpot'],
  '9b':[period,300,282],
  '9c':[x=>{paid(x,'miss');paid(x,'miss');return x.view().grade;},'miss','double'],
  '12a':[naturalAt(.815),'double','triple'],
  '12b':[slotDuration('lightning','lightningUntil'),120,150],
  '12c':[slotGuard('double','cherry'),0,.025],
  '15a':[x=>{x.call(90);x.f.base={grade:'double',prize:'gem'};x.f.draw=()=>0;x.call(123);x.call(174);return x.view().grade;},'double','triple'],
  '15b':[period,300,270],
  '15c':[slotDuration('gem','shieldUntil'),240,300],
  '16a':[x=>{
    x.call(90);x.f.base={grade:'miss',prize:'gem'};x.f.draw=()=>.5;
    x.call(123);x.call(174);return x.view().grade;
  },'miss','double'],
  '16b':[x=>{paid(x,'double','cherry');paid(x,'miss');return x.view().prize;},'miss','cherry'],
  '18a':[naturalAt(.975),'triple','jackpot'],
  '18b':[period,300,282],
  '18c':[x=>{
    // The 12% ceiling only binds with the Lv.6 gem increment.
    x.s.public.augmentPicks[6]='c';return slotGuard('triple','gem')(x);
  },.12,.13],
  '20a':[x=>{paid(x,'miss');return x.view().grade;},'miss','double'],
  '20b':[period,300,180],
  '20c':[x=>{paid(x,'double');return x.view().grade;},'double','triple']
});
