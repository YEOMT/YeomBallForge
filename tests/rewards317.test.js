import {dispatch} from '../packages/sim/signature-expansion.js';
import {outerBounce,phiTick} from '../packages/sim/phi3132.js';
import {pendulum311} from '../packages/sim/pendulum-constraint311.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,boltPoint317,reward317,ordinaryContact317} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createPracticeLesson,tickPracticeLesson} from '../packages/content/practice-loop.js';
import {SIGNATURE_META,SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {readFileSync} from 'node:fs';
import {detachDuo} from '../packages/sim/duo.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' vs '+y);
const setup=(job,L=10,duo=false)=>{
  const builds=(duo?[job,job,'crimson','frost']:[job,'crimson']).map((key,j)=>({
    ...signaturePreset(key,Math.min(19,L-1),'abcabca','a',Math.max(0,L-20),L===23?'c':null),
    id:'seat'+j,name:'seat'+j}));
  return createArena(builds,{mode:duo?'duo':'duel',duoParty:duo,id:'x',seed:31761});
};

test('X01 · shadow chain belongs to owner, target and distinct paid shot in [0,48)',()=>{
  const a=setup('summoner',10,true),[s,m,x,y]=a.balls;
  a.tick=108;
  const fire=(source,target,id='fresh',extra={})=>{
    const h={source,target,kind:'shadow',power:1,projectile:{id},...extra};
    reward317(a,h);return h.power;
  };
  s.state.link317=new Map([[x.id,{at:61,id:'paid'}]]);
  near(fire(s,x),1.85);near(fire(s,x,'paid'),0);
  near(fire(m,x),1);near(fire(s,m),1);near(fire(s,y),1);
  near(fire(s,x,'ref',{projectile:{id:'ref',reflected:1}}),1);
  near(fire(s,x,'copy',{damageCopy:true}),1);
  a.tick++;near(fire(s,x),1);
  detachDuo(a,x,{emit(){}},'ko');assert.equal(s.state.link317.size,0);
  const g=setup('summoner',20);let paid=0;
  g.traceHit317=(h,n)=>{if(n>0&&h.reward317==='chain')paid++;};
  while(!g.done)stepArena(g);
  assert.ok(paid>0);
});

test('X04 · bolt lock follows at most one reflection before launch, including the Lv.15 boundary',()=>{
  const a=setup('bolt',14),[b,t]=a.balls;
  const spot={x:205,y:110,vx:160,vy:-10,kx:40,ky:10,r:15};
  const box={inset:0,width:240,height:240};
  assert.deepEqual(boltPoint317(box,spot,13),{x:201,y:110});
  assert.deepEqual(boltPoint317(box,spot,14),{x:191,y:110});
  b.next=1;stepArena(a);
  const angle=b.aim;
  assert.ok(Number.isFinite(angle));
  t.vx=-t.vx;t.vy=-t.vy;
  const when=b.next;
  while(a.tick<when)stepArena(a);
  near(angle,b.aim);
  const h={source:b,target:t,kind:'dash',power:1};reward317(a,h);near(h.power,1.16);
});
test('X04 · seed bloom after existing branches, front/side/still and post-transcend exits',()=>{
  const a=setup('seed'),[b,t]=a.balls;
  for(let i=0;i<3;i++){
    const origin={owner:b,x:t.x-10,y:t.y,field:true,seedStage:i};
    setup('sig_daesong').balls[0].sig.adapter.m.hit(a,b,t,'bloom',2,origin,{field:true});
    near(a.pending.at(-1).power,2*[1,1.22,1.55][i]);
  }
  for(const L of [19,20]){
    const g=setup('portal',L),[s,x]=g.balls;
    Object.assign(x,{x:10,y:10,vx:1,vy:0,kx:0,ky:0});
    for(const [dx,dy,v,k] of [[-1,0,1,1.24],[0,1,1,1],[-1,0,0,1],[1,0,1,1]]){
      s.x=10+dx;s.y=10+dy;x.vx=v;
      const h={source:s,target:x,kind:'portalstrike',power:1};
      reward317(g,h);near(h.power,L===20?1:k);
    }
  }
});
test('X05 · ordinary body is not a second skill multiplier or a change to party bulk',()=>{
  for(const level of [1,2,3,9,10,14,15,16,18,19,20,21,22,23]){
    for(const [id,mult] of [['sig_daesong',level<=15?.92:.85],['sig_shooter',.88*.975],
      ['sig_potential',level<=15?.95:.86],['sig_paint',.88],['sig_one_punch',1]]){
      const solo=setup(id,level),duo=setup(id,level,true);
      const s=solo.balls[0],d=duo.balls[0];
      if(level===1){
        assert.equal(s.classId,'basic');near(ordinaryContact317(solo,s,solo.balls[1]),1);
        continue;
      }
      near(ordinaryContact317(solo,s,solo.balls[1]),mult);
      near(ordinaryContact317(duo,d,duo.balls[2]),id==='sig_potential'?1:mult);
      near(d.maxHp,1.2*s.maxHp);
      assert.equal(duo.width,260);
    }
  }
});
test('3.16.1 practice · preserve all choices, prestige, bulk and investment, apply revision once',()=>{
  const lesson=createPracticeLesson([['meaning',['a','b'],1]],'old',{rulesetId:'signature-v3'});
  const b=lesson.inventory.slots[0];
  const prev={...SIGNATURE_META,economyVersion:'signature-economy-v3.15.0',buildVersion:'3.16.1',combatVersion:'3.16.1',contentVersion:'3.16.1',abilityRevision:23};
  Object.assign(b,signaturePreset('sig_slot',19,'abcabca','b',3,'c'),prev,{investedTickets:133,revision:64});
  const expected=structuredClone(lesson.inventory);Object.assign(expected.slots[0],SIGNATURE_META);
  tickPracticeLesson(lesson,1);tickPracticeLesson(lesson,2);
  assert.deepEqual(lesson.inventory,expected);
});
test('3.16.1 baseline · 45 classes retain identity, order and all 990 pairings',()=>{
  const active=Object.keys(SIGNATURE_CLASSES);
  assert.equal(active.length,54);
  const ids=active.slice(0,45);
  assert.equal(ids.length,45);
  const csv=readFileSync(new URL('../docs/evidence-v3.17.0/Baseline_v3.16.1_Duel_990.csv',import.meta.url),'utf8');
  const rows=csv.trim().split(/\r?\n/).slice(1);
  let n=0;
  for(let i=0;i<45;i++)for(let j=i+1;j<45;j++){
    assert.deepEqual(rows[n++].split(',').slice(4,6),[ids[i],ids[j]]);
  }
  assert.equal(n,rows.length);
});

test('Duo-only trial winners · charge does not spoof HUD distance, fallback when a rival falls',()=>{
  for(const alive of [true,false]){
    const a=setup('sig_potential',10,true),[b,,x,y]=a.balls;
    const f=b.sig.state.v315;
    a.tick=10;
    Object.assign(b,{x:30,y:110});
    Object.assign(x,{x:108,y:110});
    Object.assign(y,{x:212,y:110,alive});
    f.ready=0;
    dispatch(b,'step',null,x);
    near(f.distance,.3);
    // Lv.3 A and Lv.6 B. The far foe only changes the charge curve.
    near(f.charge*60,10+28*((alive?.4:.3)-.16)/.44);
  }
});
test('Solo and duo hint angles preserve speed and do not count another vertex',()=>{
  for(const duo of [false,true]){
    const a=setup('sig_golden_spin',10,duo),b=a.balls[0],c=b.sig.adapter;
    a.tick=12;
    Object.assign(b,{x:b.r+(a.width-2*b.r)*.382,y:b.r,vx:100,vy:0,kx:0,ky:0});
    phiTick(c,'before');
    outerBounce(c,{nx:0,ny:1});
    near(Math.abs(Math.atan2(b.vy,b.vx))*180/Math.PI,duo?9:7);
    near(Math.hypot(b.vx,b.vy),100);
    assert.equal(c.s.state.phi.points.length,1);
    const p=setup('sig_pendulum',16,duo).balls[0],e={body:{power:1}};
    p.sig.state.pendulum.motion='free';
    pendulum311(p.sig.adapter,'contact',e);
    near(e.body.power,duo?.85:.92);
  }
});
