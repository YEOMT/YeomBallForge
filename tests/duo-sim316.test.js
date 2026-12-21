import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {goldenContact} from '../packages/sim/golden315.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {domainOwnerAt,domainPolygon} from '../packages/content/domain-geometry.js';
import {inside} from '../packages/sim/signature-primitives.js';

const basic='sig_pure_basic',gold='sig_golden';
const preset=(job,i,level=19)=>({...signaturePreset(job,level,'abc','a'),id:'duo-'+i,name:'공'+i});
const game=(jobs,level=19,seed=316001)=>createArena(Array.from({length:4},(_,i)=>preset(jobs[i]??basic,i,level)),{mode:'duo',seed});
const advance=(a,n)=>{for(let i=0;i<n&&!a.done;i++)stepArena(a);};
function pose(b,x,y,vx,vy=0){Object.assign(b,{x,y,vx,vy,px:x,py:y,kx:0,ky:0});}
function park(a){
  for(const [i,b] of a.balls.entries())pose(b,i<2?46:170,i%2?190:65,155);
}
const health=b=>b.hp;
function contact(source,target){
  const body={power:source.cl.bodyPower};
  dispatch(source,'contact',{body,measuredClosing:145,J_actual:250,nx:1,ny:0,x:source.x+source.r,y:source.y,
    rootAttackId:'attempt-'+source.id+'-'+source.sig.adapter.tick,contactEpisodeId:'test-contact'},target);
  return body;
}
function shoot(a,b,t){
  const f=b.sig.state.v315;
  f.ready=0;
  f.goal={wall:'right',x:a.width,y:114,width:60};
  // Isolate wall settlement after a legal release. The separate kick
  // fixtures exercise the preceding eight simulation steps.
  f.shot={id:'test/'+b.id+'/'+a.tick,targetId:t.id,goal:{...f.goal},at:a.tick,until:a.tick+108};
  assert.equal(f.shot.targetId,t.id);
  pose(t,a.width-t.r-.5,114,176);
}

test('316 DUO · four frozen legal builds required and individual mode unchanged',()=>{
  const builds=Array.from({length:4},(_,i)=>preset(gold,i));
  assert.throws(()=>createArena(builds));
  assert.throws(()=>createArena(builds.slice(0,3),{mode:'duo'}));
  assert.throws(()=>createArena([...builds.slice(0,3),{...builds[3],pendingChoice:'augment'}],{mode:'duo'}));
  assert.throws(()=>createArena([...builds.slice(0,3),{...builds[3],teamId:'A'}],{mode:'duo'}));
  assert.throws(()=>createArena(builds,{mode:'duo',combatTuning:{duoSide:272}}));
  const personal=createArena(builds.slice(0,2));
  assert.equal(personal.width,244);
  assert.equal(personal.balls[0].teamId,undefined);
  const a=game([]);
  assert.equal(a.width,260);
  assert.deepEqual(a.balls.map(b=>[b.slot,b.x,b.y]),[['A1',52,72],['A2',52,188],['B1',208,72],['B2',208,188]]);
  assert.equal(a.duo.pairs.length,6);
  assert.equal(a.limitTicks,2400);
  for(let i=0;i<2;i++)assert.ok(Math.abs(a.balls[i].vx+a.balls[i+2].vx)<1e-8);
});

for(const slope of [0,14])test('316 DUO · allied elastic velocity equals hostile physics at offset '+slope,()=>{
  const collide=i=>{
    const a=game([],1);
    park(a);
    const [b]=a.balls,t=a.balls[i];
    pose(b,75,110,160);pose(t,107,110+slope,-160);
    b.sig.guard=13;b.sig.guardUntil=60;
    stepArena(a);
    return {b,t,velocity:[b.vx,b.vy,t.vx,t.vy],a};
  };
  const friendly=collide(1),opponent=collide(2);
  assert.deepEqual(friendly.velocity,opponent.velocity);
  assert.ok(friendly.b.vx<0&&friendly.t.vx>0);
  assert.equal(friendly.b.hp,friendly.b.maxHp);
  assert.equal(friendly.t.hp,friendly.t.maxHp);
  assert.equal(friendly.b.sig.guard,13);
  assert.equal(opponent.b.sig.guard<13,true);
  assert.equal(health(opponent.t)<opponent.t.maxHp,true);
  assert.deepEqual(arenaSnapshot(friendly.a).contacts.map(c=>[c.i,c.j,c.paid]),[[0,1,0]]);
});

test('316 DUO · all 16 domain subsets agree at half-open edges, reflow preserves expiry',()=>{
  const jobs=Array(4).fill('frost');
  for(let mask=0;mask<16;mask++){
    const a=game(jobs);
    a.tick=164;
    for(const [i,b] of a.balls.entries())if(!(mask>>i&1))b.sig.offset=30;
    stepArena(a);
    const {domain}=arenaSnapshot(a);
    assert.equal(domain.regions.length,mask.toString(2).replaceAll('0','').length);
    for(const x of [0,129.999,130,130.001,260])for(const y of [0,129.999,130,130.001,260]){
      const side=x<130?0:2,which=mask>>side&3;
      const chosen=which===3?side+(y<130?0:1):which===2?side+1:which===1?side:-1;
      const id=a.balls[chosen]?.id??null;
      assert.equal(domainOwnerAt(domain,{x,y}),id);
      const match=a.balls.filter(b=>inside(b.sig.zone,{x,y}));
      assert.deepEqual(match.map(b=>b.id),id?[id]:[]);
      if(id)assert.equal(domainPolygon(domain,id).length,4);
    }
  }
  const a=game(jobs);a.tick=164;stepArena(a);
  const [b,t,u,v]=a.balls;
  const until=b.sig.until;
  t.hp=0;stepArena(a);
  assert.equal(b.sig.zone.bottom,260);assert.equal(t.sig.zone,null);
  assert.equal(b.sig.until,until);
  u.hp=0;stepArena(a);
  assert.equal(v.sig.zone.top,0);
  assert.equal(v.sig.until,until);
  a.tick=until-1;stepArena(a);
  assert.equal(arenaSnapshot(a).domain.regions.length,0);
  assert.equal(a.events.filter(e=>e.type==='domain-start').length,4);
});

for(const order of [[2,2,3],[2,3,2],[3,3,3]])test('316 DUO · third victim only, keep remaining health, repeat cycle '+order.join('-'),()=>{
  const a=game(Array(4).fill(gold),1);a.tick=4;
  const [b,mate]=a.balls;
  const third=a.balls[order[2]];
  const remaining=a.balls[order[2]===2?3:2];
  for(let i=0;i<6;i++){
    park(a);
    const t=i<3?a.balls[order[i]]:remaining,prior=t.hp;
    shoot(a,b,t);
    if(i%3===2)Object.assign(b.sig.state.v315,{shield:18,shieldUntil:a.tick+99});
    stepArena(a);
    assert.equal(b.totalGoals,i+1);
    assert.equal(b.sig.state.v315.goals,(i+1)%3);
    assert.equal(mate.totalGoals,0);
    assert.equal(a.done,i===5);
    if(i%3===2){
      assert.equal(t.hp,prior);assert.equal(b.sig.state.v315.shield,0);
      assert.equal(t.elimination,'golden_out');
      assert.equal(a.tickEvents.filter(e=>e.type==='elimination').length,1);
      assert.ok(!a.tickEvents.some(e=>e.type==='ko'||e.type==='hit'&&e.targetId===t.id));
    }
    if(i===2)assert.ok(!third.alive&&remaining.alive);
  }
  assert.equal(a.outcome.winnerTeamId,'A');
  assert.equal(b.goalEliminations,2);
  assert.equal(a.outcome.goals[b.id],6);
  assert.deepEqual(a.results.map(b=>b.rank),[1,1,2,2]);
  const before=JSON.stringify(a.outcome);stepArena(a);
  assert.equal(JSON.stringify(a.outcome),before);
});

test('316 DUO · same target interception, teleport cancellation, separate counters and a third body',()=>{
  const a=game(Array(4).fill(gold),1);a.tick=2;
  const [b,mate,t,u]=a.balls;
  park(a);shoot(a,b,t);a.tick++;
  goldenContact(a,mate,t,true,true,false);
  assert.equal(b.sig.state.v315.shot,null);
  assert.ok(!mate.kickPair);
  park(a);shoot(a,mate,t);
  stepArena(a);
  assert.deepEqual(a.balls.map(b=>b.totalGoals),[0,1,0,0]);
  park(a);shoot(a,b,t);t.teleportedAt=a.tick;
  stepArena(a);
  assert.equal(b.totalGoals,0);
  park(a);shoot(a,b,t);
  a.tick++;
  goldenContact(a,u,t,true,true,true);
  assert.ok(!u.sig.state.v315.shot);
  assert.ok(!b.sig.state.v315.shot);
  stepArena(a);
  assert.equal(b.totalGoals,0);
  assert.equal(mate.totalGoals,1);
});

test('316 DUO · exact opposing third goals beat final tick timeout, two simultaneous outs',()=>{
  const a=game(Array(4).fill(gold),1);a.tick=a.limitTicks-1;
  const [b,mate,t,u]=a.balls;
  mate.alive=u.alive=false;
  for(const p of [b,t]){p.sig.state.v315.goals=2;p.totalGoals=2;}
  shoot(a,b,t);shoot(a,t,b);
  pose(b,242.5,100,176);pose(t,242.5,128,176);
  stepArena(a);
  assert.equal(a.done,true);
  assert.equal(a.outcome.reason,'decision_double_ko');
  assert.equal(a.outcome.tieRule,'seeded_order');
  assert.equal(a.tickEvents.filter(e=>e.type==='elimination').length,2);
  assert.deepEqual([b.totalGoals,t.totalGoals],[3,3]);
});

test('316 DUO · no new round at 2v1 or 1v1, comeback, time tiebreaks',()=>{
  const a=game([]);const [b,mate,x,y]=a.balls;
  mate.hp=0;stepArena(a);
  assert.ok(!a.done&&a.width===260);
  b.hp=31;x.hp=0;stepArena(a);
  assert.ok(!a.done&&b.hp===31&&a.width===260);
  y.hp=0;stepArena(a);
  assert.equal(a.outcome.comeback,true);assert.equal(a.outcome.winnerTeamId,'A');
  for(const rule of ['alive','hpRatio','effectiveDamage','seeded_order']){
    const match=game([]);match.tick=2399;
    if(rule==='alive'){match.balls[0].hp=0;match.balls[2].hp=4;match.balls[3].hp=4;}
    if(rule==='hpRatio')match.balls[0].hp/=2;
    if(rule==='effectiveDamage')match.balls[3].damage=4;
    stepArena(match);
    assert.equal(match.outcome.tieRule,rule);
    if(rule!=='seeded_order')assert.equal(match.outcome.winnerTeamId,'B');
  }
});

test('316 DUO · two grips can run while two claimants of one target cannot',()=>{
  const a=game(['sig_warlord','sig_warlord',basic,basic],1);
  const [b,mate,x,y]=a.balls;
  for(const pair of [[b,x],[mate,y]]){
    pose(pair[0],90,pair[0].y,150);pose(pair[1],124,pair[1].y,-150);
  }
  stepArena(a);
  assert.ok(b.grip&&mate.grip&&b.grip!==mate.grip);
  assert.equal(x.grip,b.grip);assert.equal(y.grip,mate.grip);
  advance(a,20);
  assert.ok(!b.grip&&!mate.grip&&!x.grip&&!y.grip);
  assert.equal(a.events.filter(e=>e.kind==='grab-release'&&e.type==='skill').length,2);
  const one=game(['sig_warlord','sig_warlord',basic,basic],1);
  const [l,r,v]=one.balls;
  pose(l,90,75,180);pose(r,90,111,180);pose(v,118,93,-150);
  stepArena(one);
  assert.equal(one.events.filter(e=>e.kind==='grab-start').length,1);
  assert.ok(v.grip);
  v.hp=0;stepArena(one);
  assert.ok(!l.grip&&!r.grip&&!v.grip);
});

test('316 DUO · identical classes keep owner state and ally collision costs nothing',()=>{
  for(const job of Object.keys(SIGNATURE_CLASSES)){
    const a=game(Array(4).fill(job),1);
    const [b,t]=a.balls;
    pose(b,48,120,170);pose(t,79,120,-170);
    const hp=a.balls.map(health);
    if(job==='sig_daldong')for(const p of a.balls)assert.equal(p.sig.state.pantry.items.length,14);
    if(job==='crimson')b.charge=1;
    stepArena(a);
    assert.deepEqual(a.balls.map(health),hp,job);
    assert.ok(!a.tickEvents.some(e=>e.type==='hit'),job);
    assert.ok(!b.grip,job);
    assert.equal(b.totalGoals,0,job);
    if(job==='crimson')assert.equal(b.charge,1);
    assert.notEqual(b.sig.state,t.sig.state);
    if(job==='sig_daldong'){
      const sets=a.balls.map(b=>b.sig.state.pantry.items);
      assert.equal(new Set(sets).size,4);
      for(const {sig:{state:{pantry:p}}} of a.balls)assert.equal(p.count+p.items.length,14);
      assert.ok(sets.flat().every(o=>o.x>=0&&o.x<=260&&o.y>=0&&o.y<=260));
    }
  }
});

test('316 DUO · dense six-pair squeeze, high speed edges and recontact remain finite',()=>{
  const a=game([],1);
  for(const [i,b] of a.balls.entries())pose(b,23+(i%2)*11,23+Math.floor(i/2)*11,i%2?-470:470,i<2?470:-470);
  for(let i=0;i<120&&!a.done;i++){
    stepArena(a);
    const contacts=arenaSnapshot(a,{sinceTick:a.tick-1}).contacts??[];
    assert.equal(contacts.length,new Set(contacts.map(c=>c.order)).size);
    for(const b of a.balls){
      assert.ok(Number.isFinite(b.vx+b.vy+b.x+b.y));
      assert.ok(b.x>=b.r&&b.x<=260-b.r&&b.y>=b.r&&b.y<=260-b.r);
    }
  }
  assert.ok(a.balls.some(b=>b.x>100||b.y>100));
});
test('316 DUO · no phantom touch after three-body position correction',()=>{
  const a=game([],1);const [b,m,t]=a.balls;
  pose(b,45,128,221);pose(m,65,128,153);pose(t,100,128,153);
  stepArena(a);assert.equal(t.hp,t.maxHp);
  assert.deepEqual(arenaSnapshot(a).contacts.map(c=>c.order),[0]);
});
test('316 DUO · ordinary KO preserves two goals and final survivor can be taken out in 1v1',()=>{
  const a=game([gold,basic,basic,basic],1),[b,m,x,y]=a.balls;
  a.tick=3;
  for(const v of [x,x]){park(a);shoot(a,b,v);stepArena(a);}
  park(a);m.hp=x.hp=0;stepArena(a);
  assert.equal(b.sig.state.v315.goals,2);
  park(a);shoot(a,b,y);stepArena(a);
  assert.equal(a.outcome.winnerTeamId,'A');assert.equal(a.outcome.goals[b.id],3);
  assert.equal(y.elimination,'golden_out');assert.equal(x.elimination,'ko');
});
test('316 DUO · corner counts once and a co-timed fatal packet cannot steal a third goal',()=>{
  const a=game([gold,'sig_rebound',basic,basic],1);a.tick=2;
  const [b,m,x]=a.balls;
  park(a);shoot(a,b,x);
  const f=b.sig.state.v315;
  f.shot.goal.y=x.r;f.goals=2;b.totalGoals=2;
  pose(x,260-x.r-.1,x.r+.3,175,-175);
  m.sig.adapter.m.hit(a,m,x,'jab',100);
  stepArena(a);
  assert.equal(x.elimination,'golden_out');assert.equal(x.hp,x.maxHp);
  assert.equal(a.tickEvents.filter(e=>e.kind==='golden-goal').length,1);
  assert.equal(a.tickEvents.filter(e=>e.type==='elimination').length,1);
});
test('316 DUO · hostile focus hysteresis, range loss and immediate orphan cleanup',()=>{
  const a=game(['gomu_pirate',basic,'crimson',basic],1);
  const [b,m,x,y]=a.balls;
  b.next=120;
  pose(b,46,130,155);pose(x,114,99,155);pose(y,106,161,155);
  a.tick=11;stepArena(a);assert.equal(b.sig.enemy,x);
  pose(x,230,93,155);stepArena(a);assert.equal(b.sig.enemy,y);
  b.dots.set('test',{owner:y,end:230,next:120});
  m.delayed={target:y,at:82};m.wallHit={source:y,until:82};
  y.hp=0;advance(a,2);assert.equal(b.sig.enemy,x);assert.equal(b.dots.size,0);
  assert.ok(!m.delayed&&!m.wallHit);
});
