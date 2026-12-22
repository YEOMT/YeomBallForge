import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena} from '../packages/sim/arena.js';
import {guard314} from '../packages/sim/four314.js';
import {absorbShadow} from '../packages/sim/shadow313.js';
import {selectTargets,detachDuo} from '../packages/sim/duo.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {activeArmor} from '../packages/sim/unstoppable-v393.js';
import {randomStream} from '../packages/sim/random.js';
import {grade315,slotOdds317,slotView315} from '../packages/sim/slot315.js';
import {diceImpact311,diceSnapshot} from '../packages/sim/dice311.js';
import {scopePrediction317} from '../packages/sim/scope313.js';
import {movePendulum311,constrainPendulum311,pendulumKick311,sweep317} from '../packages/sim/pendulum-constraint311.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,`${x} ≠ ${y}`);
function arena(job,lane='c',zone='b',ult='a',duo=false,seed=317){
  const builds=Array.from({length:duo?4:2},(_,i)=>({
    ...signaturePreset('sig_'+(i?'pure_basic':job),19,lane.repeat(6)+ult,zone,3,'a'),id:'seat'+i,name:'S'+i
  }));
  const a=createArena(builds,{id:'probe',mode:duo?'duo':'duel',seed,limitTicks:2400,outcomePolicy:'ranking'});
  return a.balls[0].sig.adapter;
}
function run(c,at,phase='before'){
  c.a.tick=at;
  dispatch(c.b,phase);
}
function zone(c){
  c.s.zone={left:0,right:c.a.width,rightClosed:true,bottom:c.a.height};
  c.s.until=5000;
}
function touch(c,target=c.t){
  const {b}=c,body={power:b.cl.bodyPower*(b.contactScale??1)};
  dispatch(b,'contact',{body,x:b.x+b.r,y:b.y,nx:1,ny:0,J_actual:c.J,J_ref:c.J,measuredClosing:100,
    rootAttackId:'touch-'+c.tick+'-'+target.id},target);
  return body;
}
function paid(c,grade,prize='fire',r=.5){
  const f=c.s.state.v315,at=f.next;
  run(c,at);
  f.base={grade,prize:grade==='jackpot'?'star':prize};
  f.draw=()=>r;
  run(c,at+33);run(c,at+84);
  return f.result;
}

test('S01 · exact cutoffs and 100,000 independent draws per distinct slot odds table',t=>{
  for(let triple=16;triple<=22;triple+=2)for(let jackpot=2;jackpot<=5;jackpot++){
    const picks=[...[3,6,12].slice(0,(triple-16)/2),...(jackpot>=4?[9]:[]),...(jackpot%2?[18]:[])];
    const table=slotOdds317(level=>picks.includes(level)?'a':undefined,!!(jackpot%2));
    const miss=53-jackpot-triple;
    assert.deepEqual(table,{miss,double:47,triple,jackpot});
    const grades=Object.keys(table),count=Object.fromEntries(grades.map(k=>[k,0]));
    [miss,miss+47,100-jackpot].forEach((edge,i)=>{
      assert.equal(grade315(edge/100-Number.EPSILON,table),grades[i]);
      assert.equal(grade315(edge/100,table),grades[i+1]);
    });
    const draw=randomStream('win317/slot/'+triple+'/'+jackpot);
    const n=100_000;
    for(let i=0;i<n;i++)count[grade315(draw(),table)]++;
    let maxZ=0;
    for(const grade of grades){
      const p=table[grade]/100;
      maxZ=Math.max(maxZ,Math.abs(count[grade]-n*p)/Math.sqrt(n*p*(1-p)));
    }
    t.diagnostic(Object.values(table).join('/')+' '+Object.values(count).join('/')+' maxZ='+maxZ.toFixed(3));
    assert.ok(maxZ<=4);
  }
});

test('S02 · a committed spin never exposes a future grade or prize before payout',()=>{
  const c=arena('slot','a'),f=c.s.state.v315,start=f.next;
  run(c,start);
  f.draw=()=>.99;
  for(const [age,n] of [[32,0],[33,1],[53,1],[54,2],[83,2],[84,3],[84,3]]){
    run(c,start+age);
    const view=JSON.parse(JSON.stringify(slotView315(c)));
    assert.equal(view.reels.filter(x=>x==='star').length,n);
    for(const key of ['grade','prize'])assert.equal(key in view,age===84);
    assert.equal(f.procs,Number(age===84));
  }
  const ko=arena('slot'),u=ko.s.state.v315;
  run(ko,u.next);run(ko,u.next+33);
  ko.b.alive=false;run(ko,u.start+84);
  assert.equal(u.procs,0);
});

test('S03 · retry, reservation and insurance precede promotion and cannot chain',()=>{
  const c=arena('slot'),f=c.s.state.v315;
  c.s.public.augmentPicks[15]='a';
  zone(c);
  const retry=paid(c,'double','cherry',.25);
  assert.deepEqual(retry.reels.slice(0,2),['cherry','cherry']);
  assert.ok(!retry.reels.includes('star'));
  assert.equal(f.reserve,'cherry');
  f.previousMiss=true;
  c.s.charged=true;
  const insured=paid(c,'miss','fire',0);
  assert.deepEqual([insured.grade,insured.prize,insured.retry,f.reserve,c.s.charged],
    ['double','cherry',false,null,true]);
  assert.deepEqual(paid(c,'jackpot').reels,['star','star','star']);
  assert.ok(c.s.charged);
  assert.equal(paid(c,'double','fire',.24999).grade,'triple');
  assert.ok(c.s.charged);
  assert.equal(paid(c,'miss').grade,'double');
  assert.ok(!c.s.charged);
  assert.equal(f.baseCounts.miss,2);assert.equal(f.finalCounts.miss,0);
  for(const grade of ['triple','jackpot']){
    const m=arena('slot','a','b','c');
    m.s.charged=true;paid(m,grade);m.s.charged=true;
    assert.ok(!paid(m,'miss').fallback);
    assert.ok(m.s.charged);
  }
});

test('S04 · reward overlaps, actual healing limit and independent next-spin stream',()=>{
  const c=arena('slot'),f=c.s.state.v315;
  zone(c);
  c.b.hp=c.b.maxHp*.5;
  for(let i=0;i<4;i++)paid(c,'triple','cherry');
  near(f.healed,c.b.initialMaxHp*.18);
  c.b.hp=c.b.maxHp;
  paid(c,'triple','cherry');near(f.shield,0);
  paid(c,'triple','gem');
  near(f.shield,.14*c.b.initialMaxHp);assert.equal(c.b.armor.untilTick,c.tick+36);
  paid(c,'jackpot');
  near(c.b.cl.mass,c.b.baseCombat.mass*1.25);
  assert.equal(c.b.armor.untilTick,c.tick+48);
  near(f.shield,.12*c.b.initialMaxHp);
  Object.assign(f,{fire:.75,fireHits:2,fireUntil:c.tick+260,lightningHit:true,lightningUntil:c.tick+270});
  near(touch(c).signatureDirect,.75*c.D);
  assert.deepEqual([f.fireHits,f.lightningHit],[2,true]);
  run(c,f.jackpotUntil);
  near(c.b.cl.mass,c.b.baseCombat.mass);
  near(touch(c).signatureDirect,.75*c.D);
  run(c,c.tick+1);
  near(touch(c).signatureDirect,.75*c.D);
  run(c,c.tick+1);
  near(touch(c).signatureDirect,.35*c.D);
  assert.deepEqual([f.fireHits,f.lightningHit],[0,false]);
  const x=arena('slot','a','a'),y=arena('slot','a','a');
  zone(x);
  for(const ctx of [x,y]){
    const s=ctx.s.state.v315;
    paid(ctx,'miss','gem',.4);run(ctx,s.next);run(ctx,s.start+33);
  }
  assert.deepEqual(x.s.state.v315.base,y.s.state.v315.base);
});

function pose(b,x,y,vx=0,vy=0){
  Object.assign(b,{x,y,px:x,py:y,vx,vy,kx:0,ky:0});
}
function fence(x){
  return {x,y:100,tx:0,ty:1,ax:x,ay:40,bx:x,by:160,length:120,
    active:true,remainingDurability:2,thickness:6};
}

test('R01 · six unique locked hit shapes and actual walls, using the exact public geometry',()=>{
  const tested=new Set();
  for(let seed=1;seed<=60&&tested.size<6;seed++){
    const c=arena('dice','b','a','a',false,seed);
    pose(c.b,30,100);pose(c.t,150,100);
    run(c,28,'step');
    const {arms:[arm],origin,releaseAt}=diceSnapshot(c.b),{face}=arm;
    if(tested.has(face))continue;
    tested.add(face);
    const inside=(x,y)=>!!diceImpact311(c.a,origin,{x,y,r:1},arm);
    const samples=[
      [[150,100],[150,120]],
      [[150,132],[150,100]],
      [[145,151],[145,165]],
      [[183,133],[150,137]],
      [[200,100],[150,114]],
      [[150,137],[183,133]]
    ][face-1];
    const [on,off]=samples;
    assert.ok(inside(...on),'inside '+face);
    assert.ok(!inside(...off),'escape '+face);
    c.a.mason311=[fence(70)];
    assert.ok(!inside(...on),'blocked '+face);
    c.a.mason311=[];
    pose(c.t,...on);
    for(let i=releaseAt;i<=releaseAt+6;i++)run(c,i,'step');
    const hits=c.a.pending.filter(h=>h.diceFace===face);
    assert.equal(hits.length,face===1?3:1);
    assert.ok(hits.reduce((sum,h)=>sum+h.power*c.b.atk,0)<=hits[0].signatureRoot.limit+1e-6);
  }
  assert.equal(tested.size,6);
});

test('R01 · piercing once per enemy, twin families share one cast, no free double-six',()=>{
  const c=arena('dice','b','b','c',true);
  c.a.seed=Array.from({length:100},(_,n)=>n+1).find(n=>randomStream(n+':dice:'+c.b.tie+':1')()<.5);
  zone(c);
  c.s.charged=true;
  pose(c.b,40,100);
  c.b.foes.forEach((target,i)=>pose(target,100+50*i,100));
  run(c,28,'step');
  const {arms,releaseAt,double}=c.s.state.dice311.cast;
  assert.equal(arms.length,2);assert.ok(!double);
  const [primary,second]=arms;
  assert.equal(primary.face,5);assert.notEqual(primary.i,second.i);
  for(const arm of arms)near(arm.scale,c.skillUnit*[.52,.49,.68][arm.i]*1.18*.5);
  run(c,releaseAt,'step');
  assert.equal(c.a.pending.filter(h=>h.diceFace===primary.face).length,2);
});

test('A01 · timed reflection, impossible bounce fallback and single-use expiry assistance',()=>{
  const a={width:240,height:240},t={x:140,y:100,r:10,vx:100,vy:0,kx:0,ky:0};
  const bounced=scopePrediction317(a,t,21,84,true);
  near(bounced.x,215);near(bounced.arrival,63);
  assert.equal(bounced.plan,'bounce');
  t.vx=10;
  assert.deepEqual(scopePrediction317(a,t,21,84,true),scopePrediction317(a,t,21,84,false));
  const c=arena('shooter'),d=c.s.state.scope;
  pose(c.t,120,120);
  for(let i=1;i<=2;i++){
    run(c,d.ready,'step');
    assert.equal(d.circles[0].assisted,false);
    run(c,d.circles[0].until,'step');assert.equal(d.expired,i);
  }
  assert.equal(d.misses,0); // Lv15 C's reload streak is consumed separately.
  c.a.mason311=[{...fence(110),length:3000}];
  run(c,d.ready,'step');assert.equal(d.circles.length,0);assert.equal(d.expired,2);
  c.a.mason311=[];
  run(c,d.ready,'step');
  assert.equal(d.circles[0].assisted,true);
  assert.equal(d.expired,0);
  const o=d.circles[0];
  pose(c.t,o.x,o.y);
  run(c,o.from-1,'step');assert.ok(!d.trace);
  run(c,o.from,'step');assert.equal(d.trace.bullseye,true);
  run(c,d.ready,'step');assert.equal(d.circles[0].assisted,false);
});

test('A01 · twin scopes do not overlap or pay twice on simultaneous enemy entry',()=>{
  const c=arena('shooter','a','b','c',true),d=c.s.state.scope;
  c.s.charged=true;
  run(c,d.ready,'step');
  const [x,y]=d.circles;
  assert.ok(Math.hypot(x.x-y.x,x.y-y.y)>=x.r+y.r);
  for(const foe of c.b.foes)pose(foe,x.x,x.y);
  run(c,x.from,'step');
  assert.equal(c.a.pending.length,1);
  assert.equal(d.circles.length,0);
  assert.equal(d.trace.id,x.id);
});

function crossing(c){
  const p=c.s.state.pendulum;
  p.centreSpeed=180;
  return (theta,speed=100)=>{
    c.a.tick++;
    p.incoming=speed;
    p.previousTheta=p.theta;p.theta=theta;
    sweep317(c.a,c.b,p);
  };
}

test('T01 · centre jitter, slow crossing, relocation and incomplete swings cannot pay',()=>{
  const c=arena('pendulum'),p=c.s.state.pendulum,move=crossing(c);
  p.side=0;
  for(let n=1;n<15;n++)move(n%2?.03:-.03);
  assert.equal(p.momentum,0);
  move(.52);move(-.03,89);move(-.52);
  assert.equal(p.momentum,0);
  move(.03,90);move(.52);move(-.03);move(-.52);move(.03);move(.52);
  assert.equal(p.momentum,3);assert.ok(!activeArmor(c.a,c.b));
  c.b.teleportedAt=c.tick+1;
  move(-.52);
  assert.equal(p.momentum,2);assert.equal(p.side,0);
  move(.52);move(-.03);move(-.52);
  pendulumKick311(c.a,c.b,100);
  assert.equal(p.motion,'flight');assert.equal(p.momentum,2);assert.equal(p.side,0);
  p.motion='swing';move(.52);move(-.03);move(-.52);
  assert.equal(p.momentum,3);
  move(.03);move(.52);
  assert.equal(p.momentum,4);
  assert.equal(p.maxUntil,c.tick+150);
  assert.equal(activeArmor(c.a,c.b).untilTick,p.maxUntil);
  near(c.b.cl.mass,c.b.baseCombat.mass*1.50);
  run(c,p.maxUntil-1);assert.ok(activeArmor(c.a,c.b));
  run(c,p.maxUntil);assert.equal(activeArmor(c.a,c.b),null);
  near(c.b.cl.mass,c.b.baseCombat.mass);
  assert.equal(p.momentum,0);
});

test('T01 · measured angular motion reaches peak for both zones on all three paths',()=>{
  for(const lane of ['a','b','c'])for(const area of ['a','b']){
    const c=arena('pendulum',lane,area),p=c.s.state.pendulum;
    zone(c);
    for(c.a.tick=1;c.tick<=800&&!p.maxUntil;c.a.tick++){
      movePendulum311(c.a,c.b);
      constrainPendulum311(c.a);
    }
    assert.ok(p.maxUntil,lane+'/'+area+' did not charge');
  }
});

test('T02 · shared central slam once per pass, twice per peak, no ally or rope attacks',()=>{
  const c=arena('pendulum','c','a','a',true),p=c.s.state.pendulum,move=crossing(c);
  const [x,y]=c.b.foes,ally=c.a.balls[1],base=c.b.cl.bodyPower*(c.b.contactScale??1);
  for(const theta of [.52,-.01,-.52,.01,.52,-.01,-.52,.01,.52])move(theta);
  assert.ok(activeArmor(c.a,c.b));
  move(-.01);
  assert.equal(c.a.pending.length,0); // line crossings alone never attack
  near(touch(c,ally).power,base);assert.equal(p.maxHits,0);
  near(touch(c,x).power,base*1.65);
  near(touch(c,y).power,base*.85);
  assert.equal(p.maxHits,1);
  move(-.52);move(.01);near(touch(c,y).power,base*1.65);
  move(.52);move(-.01);near(touch(c,x).power,base*.85);
  assert.equal(p.maxHits,2);
  pendulumKick311(c.a,c.b,101);
  assert.equal(activeArmor(c.a,c.b),null);
  near(c.b.cl.mass,c.b.baseCombat.mass);
  assert.equal(p.maxUntil,0);
});

test('X06 · A → B → A keeps exposed side and delayed thrust per rival, KO drops them',()=>{
  const c=arena('fencing','a','a','b',true),f=c.s.state.v314;
  const [x,y]=c.b.foes;
  const thrust=(enemy,tick,ny)=>{
    c.a.tick=tick;
    const body={power:c.b.cl.bodyPower};
    dispatch(c.b,'contact',{body,x:c.b.x,y:c.b.y,nx:0,ny,measuredClosing:130,J_actual:c.J,
      rootAttackId:'fence-'+tick},enemy);
    assert.equal(body.kind,'fencing-thrust');
    return body.signatureDirect/c.skillUnit;
  };
  c.s.charged=true;
  const first=thrust(x,1,1);
  assert.equal(f.axis,1);assert.equal(f.pair,151);
  const other=thrust(y,2,1);
  near(first-other,.32);
  assert.equal(f.chain,1);assert.equal(f.pair,undefined);
  const returning=thrust(x,3,-1);
  near(returning-other,.17+.22+.55);
  assert.equal(f.chain,2);assert.equal(f.pair,undefined);
  detachDuo(c.a,x,c.m,'ko');
  assert.equal(f.rival,undefined);assert.equal(f.chain,0);
  selectTargets(c.a);
  run(c,4);
  assert.equal(c.t,y);assert.equal(f.rival,y.id);assert.equal(f.chain,1);assert.equal(f.mark,152);
  assert.ok(!f.rivals.has(x.id));
});

test('X06 · one stored impulse, one counter; form switching keeps the owner cooldown',()=>{
  const c=arena('taichi','b','b','a',true),[x,y]=c.b.foes;
  c.a.tick=1;
  touch(c,x);
  const impulse=c.s.state.stored;
  assert.ok(impulse);
  touch(c,x);assert.equal(c.s.state.stored,impulse);
  touch(c,y);touch(c,y);
  assert.equal(c.s.state.stored,null);
  assert.equal(c.a.pending.length,1);
  assert.equal(c.a.pending[0].target,y);
  const p=arena('polarity','a','a','b',true),f=p.s.state.v314;
  const [u,v]=p.b.foes;
  run(p,1);
  assert.ok(guard314(p,{attackId:'fist',source:u,share314:1},10)<10);
  const lock=f.lock;
  p.s.enemy=v;run(p,lock-1);
  assert.equal(guard314(p,{attackId:'early',source:v,share314:0},10),10);
  run(p,lock);
  assert.ok(guard314(p,{attackId:'spell',source:v,share314:0},10)<10);
  const until=f.formEnd;
  p.s.enemy=u;run(p,lock+1);
  assert.equal(f.form,'attack');
  detachDuo(p.a,u,p.m,'ko');selectTargets(p.a);
  run(p,lock+2);
  assert.equal(p.t,v);assert.equal(f.formEnd,until);
  run(p,until);assert.equal(f.form,'defense');
});

test('X06 · one proxy budget and one fusion even if the tracked rival falls on merge',()=>{
  const c=arena('twin_shadow','b','a','a',true),d=c.s.state.shadow;
  const rival=c.t;
  c.a.tick=150;d.mergeAt=.1;
  assert.equal(absorbShadow(c,1,'guard'),1);
  assert.equal(absorbShadow(c,1,'guard'),0);
  d.episodes=[];d.episodes[rival.seat]={touch:true};
  rival.hp=0;
  run(c,150,'post');
  assert.equal(d.state,'fusion');
  const until=d.until;
  detachDuo(c.a,rival,c.m,'ko');
  assert.equal(d.episodes[rival.seat],undefined);
  selectTargets(c.a);run(c,151,'post');
  assert.equal(d.until,until);
  assert.equal(d.saved,1);
});
