import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createBall} from '../packages/content/inventory.js';
import {createPracticeLesson,tickPracticeLesson} from '../packages/content/practice-loop.js';
import {advantage,COMBAT,SIGNATURE_PROFILES} from '../packages/content/classes.js';
import {SIGNATURE_CLASSES,SIGNATURE_META,signatureName,signaturePick} from '../packages/content/signature-v3.js';
import {createReplayFrameReader,REPLAY_FRAME_ENCODING} from '../packages/replay/frame-codec.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset,signatureCombatFields} from '../packages/content/signature-build.js';
import {packFrame} from '../apps/server/replay-record.js';
import {createHash} from 'node:crypto';

const pair=(other,level,seed,side=0)=>{
  const players=['sig_pendulum',other].map((id,i)=>({
    ...signaturePreset(id,Math.min(19,level-1),'acbcacc',i?'a':'b',Math.max(0,level-20),level===23?'a':null),
    id,name:i?'하늘':'해솔'
  }));
  return createArena(side?players.reverse():players,{id:'flight',mode:'duel',outcomePolicy:'ranking',seed,limitTicks:2400});
};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' versus '+y);
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const reader=frames=>createReplayFrameReader({frameEncoding:REPLAY_FRAME_ENCODING,events:[],frames});

function traceThrows(seed,side=0){
  const a=pair('sig_warlord',23,seed,side),b=a.balls[side],t=a.balls[1-side],p=b.sig.state.pendulum;
  const pivot=[p.ax,p.ay,p.L],grips=new Set(),releases=new Set(),slams=new Set(),recoveries=[];
  const digest=createHash('sha256'),samples=[];
  let maxStep=0,excursion=0;
  while(!a.done){
    const x=b.x,y=b.y,prev=p.motion;
    stepArena(a);
    assert.deepEqual([p.ax,p.ay,p.L],pivot);
    assert.ok(b.x>=b.r-.001&&b.x<=a.width-b.r+.001&&b.y>=b.r-.001&&b.y<=a.height-b.r+.001);
    const distance=Math.hypot(b.x-p.ax,b.y-p.ay);
    maxStep=Math.max(maxStep,Math.hypot(b.x-x,b.y-y));
    if(a.sig.grip39){
      assert.equal(p.motion,'held');
      near(Math.hypot(b.x-t.x,b.y-t.y),b.r+t.r+.01);
    }
    if(p.motion==='flight')excursion=Math.max(excursion,Math.abs(distance-p.L));
    if(p.motion==='swing'){
      near(distance,p.L);
      if(prev!=='swing'){
        assert.equal(prev,'return');
        const age=a.tick-p.releasedAt;
        assert.ok(age>=60&&age<=120);
        recoveries.push(age);
      }
    }
    for(const e of a.tickEvents){
      const root=e.rootAttackId;
      if(e.kind==='grab-start')grips.add(root);
      if(e.kind==='grab-release'&&e.type==='hit'){
        assert.equal(prev,'held');assert.equal(p.motion,'flight');
        assert.ok(grips.has(root)&&!releases.has(root));releases.add(root);
      }
      if(e.kind==='wallslam'&&e.type==='hit'&&e.targetId===b.id){
        assert.ok(a.tickEvents.some(w=>w.type==='wall'&&w.kind==='bounce'&&w.sourceId===b.id));
        assert.ok(releases.has(root)&&!slams.has(root));slams.add(root);
      }
      if(prev!=='swing')assert.notEqual(e.kind,'pendulum311-apex');
    }
    if(prev!==p.motion||a.tick===47||a.done){
      const sample={...arenaSnapshot(a),events:[]};
      assert.equal(sample.balls[side].six.motion,p.motion);
      if(p.motion!=='swing')assert.equal(sample.balls[side].six.active,false);
      samples.push(sample);
    }
    digest.update(JSON.stringify([a.tick,p.motion,b.x,b.y,b.hp,t.hp,a.tickEvents]));
  }
  assert.ok(grips.size&&releases.size&&slams.size&&recoveries.length);
  assert.ok(excursion>10&&maxStep<=COMBAT.speedCap/COMBAT.hz+.001);
  return {samples,digest:digest.digest('hex'),summary:{seed,side,throws:releases.size,slams:slams.size,
    recoveries,maxStep:+maxStep.toFixed(3),winner:a.outcome.winnerId}};
}

test('pendulum · grips own both positions, throw, real wall damage once, catch and KO',t=>{
  for(const seed of [1,3,9,3111]){
    const {summary}=traceThrows(seed);
    t.diagnostic(JSON.stringify(summary));
  }
});

test('pendulum · reverse seating, deterministic input and packed seek across all rope states',async()=>{
  const run=traceThrows(1,1);
  assert.equal(run.digest,traceThrows(1,1).digest);
  const r=reader(run.samples.map(packFrame));
  try{
    for(let i=r.length-1;i>=0;i--)assert.equal(hash(await r.get(i)),hash(run.samples[i]));
  }finally{r.close();}
});

test('pendulum · an incoming rush releases the rope, ordinary body contact stays on the arc',()=>{
  for(const speed of [90,360])for(const side of [0,1]){
    const a=pair('sig_pure_basic',2,122,side),b=a.balls[side],t=a.balls[1-side],p=b.sig.state.pendulum;
    Object.assign(p,{theta:0,speed:0,omega:0});
    Object.assign(b,{x:p.ax,y:p.ay+p.L,vx:0,vy:0});
    Object.assign(t,{x:b.x+b.r+t.r+1,y:b.y,vx:-speed,vy:0});
    stepArena(a);
    assert.ok(a.tickEvents.some(e=>e.kind==='body'));
    assert.equal(p.motion,speed===90?'swing':'flight');
    assert.equal(a.tickEvents.some(e=>e.kind==='pendulum311-apex'),speed===90);
  }
});

function hit(a,push){
  const [target,source]=a.balls,hp=target.hp;
  a.pending.push({source,target,power:.1,kind:'probe',nx:1,ny:0,push,attackId:'probe'+a.tick,
    x:target.x,y:target.y,reactive:true});
  stepArena(a);
  return hp-target.hp;
}
test('pendulum · a second hit hurts in flight and on return, no stall or snap on a strong kick',()=>{
  const weak=pair('sig_pure_basic',2,122);
  hit(weak,39);assert.equal(weak.balls[0].sig.state.pendulum.motion,'swing');
  const a=pair('sig_pure_basic',2,122),b=a.balls[0],p=b.sig.state.pendulum;
  const paid=hit(a,230);
  assert.ok(paid>0);assert.equal(p.motion,'flight');
  while(p.motion!=='swing'&&a.tick<=120){
    const x=b.x,y=b.y;
    if(a.tick===5||a.tick===38){
      assert.equal(p.motion,a.tick===5?'flight':'return');
      near(hit(a,4),paid);
    }else stepArena(a);
    assert.ok(Math.hypot(b.x-x,b.y-y)<=COMBAT.speedCap/COMBAT.hz+.001);
  }
  assert.equal(p.motion,'swing');assert.ok(a.tick-p.releasedAt>=60&&a.tick-p.releasedAt<=120);
  near(Math.hypot(b.x-p.ax,b.y-p.ay),p.L);
});

test('pendulum · a loose body reflects from a live mason wall, pays once and recovers',()=>{
  const a=pair('sig_mason',23,1),[b,t]=a.balls,c=t.sig.adapter,p=b.sig.state.pendulum;
  Object.assign(t,{x:24,y:24});
  Object.assign(b,{x:122,y:200,vx:0,vy:-160,kx:0,ky:0});
  a.tick=27;c.run(c,'before');
  const [w]=a.mason311;
  a.tick=w.activeTick;c.run(c,'before');
  assert.ok(w.active);
  Object.assign(b,{x:w.x,y:w.y-b.r-w.thickness/2-2,vx:0,vy:120,ky:170});
  const hp=b.hp;
  stepArena(a);
  assert.equal(p.motion,'flight');
  assert.ok(b.vy<0&&b.hp<hp&&b.y<=w.y-b.r-w.thickness/2);
  assert.equal(a.tickEvents.filter(e=>e.kind==='mason311-impact').length,1);
  const deadline=a.tick+120;
  while(!a.done&&p.motion!=='swing'&&a.tick<deadline){
    stepArena(a);
    assert.ok(!a.tickEvents.some(e=>e.kind==='mason311-impact'&&e.rootAttackId===w.sourceRoot));
  }
  assert.equal(p.motion,'swing');
  near(Math.hypot(b.x-p.ax,b.y-p.ay),p.L);
});

test('pendulum · off-arc contacts cannot spend A/B/C or double the centre attack',()=>{
  for(const ult of ['a','b','c']){
    const a=pair('sig_warlord',23,3),[b]=a.balls,p=b.sig.state.pendulum,c=b.sig.adapter;
    b.sig.ultimate=signaturePick(b.classId,20,ult);b.sig.charged=true;
    p.theta=0;p.incoming=100;
    const contact=()=>c.run(c,'contact',{body:{},J_actual:190,nx:1,ny:0,x:b.x,y:b.y,rootAttackId:'episode'});
    for(const mode of ['held','flight','return']){
      p.motion=mode;contact();
      assert.equal(a.pending.length,0);assert.equal(b.sig.charged,true);
    }
    p.motion='swing';contact();
    assert.equal(a.pending.filter(h=>h.kind==='pendulum311-apex').length,1);
    assert.equal(b.sig.charged,false);
  }
});

test('new signature elements apply in damage settlement, two-argument rules stay historical',()=>{
  const cycle=['fire','nature','earth','lightning','water'];
  for(const [i,attacker] of cycle.entries()){
    for(const [offset,current,legacy] of [[1,1.18,1.20],[4,.87,.85],[2,1,1],[0,1,1]]){
      const defender=cycle[(i+offset)%5],a=pair('sig_pure_basic',2,122),[b,t]=a.balls;
      assert.equal(advantage(attacker,defender),legacy);
      assert.equal(advantage(attacker,defender,true),current);
      t.element=attacker;b.element=defender;
      near(hit(a,0),t.atk*.1*current);
      const old=createArena([defender,attacker].map((element,i)=>({
        id:String(i),name:String(i),classId:'basic',level:1,element
      })),{seed:122});
      near(hit(old,0),old.balls[1].atk*.1*legacy);
    }
    assert.equal(advantage(attacker,'neutral',true),1);
    assert.equal(advantage('neutral',attacker,true),1);
  }
});

test('dice and spore · roster, growth, broadcast, result and v3.11.0 local identity',()=>{
  const names={sig_dice:'주사볼',sig_sporearmor:'포자볼'};
  const lesson=createPracticeLesson([['word',['a','b'],1]],'local',{rulesetId:'signature-v3'});
  createBall(lesson.inventory,1);
  const players=Object.keys(names).map((id,i)=>{
    assert.equal(SIGNATURE_CLASSES[id].n[0],names[id]);
    assert.equal(SIGNATURE_PROFILES[id].name,names[id]);
    for(const [stage,level] of [1,4,9,15,19].entries()){
      const form=signaturePreset(id,level);
      assert.equal(form.ballName,SIGNATURE_CLASSES[id].n[stage]);
      assert.equal(signatureName(id,level),names[id]);
      assert.equal(signatureCombatFields(form).ballName,names[id]);
    }
    const build=signaturePreset(id,1),slot=lesson.inventory.slots[i];
    Object.assign(slot,build,{combatVersion:'3.11.0',contentVersion:'3.11.0',buildVersion:'3.11.0',
      abilityRevision:16,economyVersion:'signature-economy-v3.11.0',ballName:i?'포자복':'주사위볼',lastForge:{resultId:'paid'+i}});
    return {...signaturePreset(id,19),id,name:id};
  });
  const original=lesson.inventory.slots.map(s=>[s.instanceId,s.classId,s.ballId,s.lastForge.resultId]);
  tickPracticeLesson(lesson,1);
  assert.deepEqual(lesson.inventory.slots.map(s=>[s.instanceId,s.classId,s.ballId,s.lastForge.resultId]),original);
  for(const s of lesson.inventory.slots){
    assert.equal(s.ballName,names[s.classId]);assert.equal(s.combatVersion,SIGNATURE_META.combatVersion);
  }
  const a=createArena(players,{seed:3110,id:'archive'});
  for(const b of arenaSnapshot(a).balls)assert.equal(b.ballName,names[b.classId]);
  while(!a.done)stepArena(a);
  assert.equal(a.results.length,2);
  for(const b of a.results)assert.equal(b.ballName,names[b.classId]);
});

test('v3.11.0 recorded frame keeps its exact bytes, original IDs and labels',async()=>{
  const fixture=JSON.parse(readFileSync(new URL('../docs/evidence-v3.11.1/v3110-frame.json',import.meta.url),'utf8'));
  const r=reader([fixture.frame]);
  try{
    const f=await r.get(0);
    assert.equal(hash(f),fixture.hash);
    assert.deepEqual(f.balls.map(b=>[b.classId,b.ballName]),[['sig_dice','주사위볼'],['sig_sporearmor','포자복']]);
  }finally{r.close();}
});
