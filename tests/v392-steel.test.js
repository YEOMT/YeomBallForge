import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {steelStats,golden392} from '../packages/sim/signature-steel392.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {signatureProfile} from '../packages/content/signature-stats.js';
import {signaturePick} from '../packages/content/signature-v3.js';

const id='sig_golden_spin',pure='sig_pure_basic';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);
const pos=(ball,x,y,vx=0,vy=0)=>Object.assign(ball,{x,y,px:x,py:y,vx,vy,kx:0,ky:0});
function duel({level=20,seed=39251,pattern='abc',domain='a',mirror=false}={}){
  const team=[id,mirror?id:pure].map((job,i)=>({
    ...signaturePreset(job,Math.min(19,level-1),pattern,domain,Math.max(0,level-20)),id:String(i),name:job
  }));
  return createArena(team,{seed,id:'steel'});
}
function stats(picks={},charge=.5,zone,ult){
  const cl=signatureProfile(id,19,{augmentPicks:picks});
  return steelStats({b:{level:19,atk:30,cl},J:172,p:l=>picks[l]},charge,zone,ult);
}
function card(level,dir,run){
  const key='v3:'+id+':'+level+':'+dir;
  test(key,()=>{
    assert.equal(signaturePick(id,level,dir).id,key);
    run();
  });
}
function delta(level,dir,key,n,zone){
  card(level,dir,()=>{
    const diff=(charge,z)=>stats({[level]:dir},charge,z)[key]-stats({},charge,z)[key];
    close(diff(.5,zone),n);
    if(level===18)close(diff(.5),0);
    if([6,15].includes(level)&&dir==='a')close(diff(.499,zone),0);
  });
}

card(3,'a',()=>close(stats({3:'a'}).gain,stats().gain*1.08));
delta(3,'b','cooldown',-8);
delta(3,'c','tangent',.05);
delta(6,'a','multiplier',.06);
card(6,'b',()=>close(stats({6:'b'}).speed,Math.min(425,stats().speed*1.05)));
delta(6,'c','turn',4);
delta(9,'a','retention',.08);
delta(9,'b','curve',4);
delta(9,'c','multiplier',.06);
delta(12,'a','multiplier',.07);
delta(12,'b','cooldown',-10);
delta(12,'c','tangent',.05);
delta(15,'a','multiplier',.08);
delta(15,'b','bounces',1);
card(15,'c',()=>{
  const plus={augmentPicks:{15:'c'}};
  close(signatureProfile(id,14,plus).bodyPower,signatureProfile(id,14).bodyPower*1.04);
  close(signatureProfile(id,13,plus).bodyPower,signatureProfile(id,13).bodyPower);
});
delta(18,'a','multiplier',.12,'b');
delta(18,'b','cadence',10,'a');
delta(18,'c','tangent',.06,'b');
card('domain','a',()=>{
  close(stats({},.5,'a').multiplier-stats().multiplier,.18);
  close(stats({},.5,'b').multiplier,stats().multiplier);
});
card('domain','b',()=>{
  for(const domain of ['a','b']){
    const a=duel({level:16,domain}),[b,q]=a.balls;
    const hits=[];
    for(let i=0;i<306;i++){
      const touch=[110,166,220,300].includes(i);
      pos(b,66,112,130);pos(q,touch?100:184,112,-130);
      stepArena(a);
      const events=a.tickEvents.filter(e=>e.sourceId==='0'&&e.type==='hit');
      for(const e of events.filter(e=>e.kind==='spin-body-hit')){
        assert.ok(events.some(h=>h.kind==='body'&&h.rootAttackId===e.rootAttackId));
        assert.ok(e.damage>0);
        hits.push(e.tick);
      }
    }
    assert.deepEqual(hits,domain==='a'?[]:[167,301]);
  }
});
for(const [dir,budget] of [['a',1.35],['b',1.65],['c',1.30]])card(20,dir,()=>{
  const ult=stats({},.5,undefined,dir);
  close(ult.budget,budget);
  assert.equal(ult.count,dir==='b'?2:1);
  close(ult.echo,dir==='c'?.30:0);
});

test('steel · spin starts empty, movement charges it, bonus is additive',()=>{
  const a=duel({level:3}),[b]=a.balls;
  assert.equal(b.sig.state.spinCharge,0);
  pos(b,80,110,165);
  stepArena(a);
  assert.ok(b.sig.state.spinCharge>0&&b.sig.state.spinCharge<=1);
  close(stats({},0).multiplier,1);
  close(stats({6:'a',9:'c',12:'a',15:'a',18:'a'},1,'a').multiplier,1+.18+.06+.06+.07+.08+.12+.18);
});

test('steel · after warning the locked launch and flight ignore target displacement',()=>{
  const a=duel({level:3}),b=duel({level:3});
  for(const arena of [a,b]){
    while(!arena.balls[0].sig.state.spinAim){
      pos(arena.balls[0],45,122,0,120);
      pos(arena.balls[1],199,122);
      stepArena(arena);assert.ok(arena.tick<250);
    }
  }
  const aim=a.balls[0].sig.state.spinAim;
  assert.ok(aim.until>a.tick);
  let checked=0;
  while(a.tick<aim.until+12){
    for(const arena of [a,b]){
      pos(arena.balls[0],45,122,0,120);
      pos(arena.balls[1],199,arena===a?28:207);
      stepArena(arena);
    }
    const [left,right]=[a,b].map(v=>v.balls[0].sig.state.steel[0]);
    if(!left)continue;
    assert.ok(right);
    for(const k of ['x','y','angle','speed','spin'])close(left[k],right[k]);
    checked++;
  }
  assert.ok(checked>=10);
});

test('steel · a stationary zero-charge throw releases and expires harmlessly on a miss',()=>{
  const a=duel({level:3}),[b,t]=a.balls,s=b.sig,q=s.state;
  pos(b,42,108);pos(t,196,193);
  const events=[];
  const c={a,b,t,s,tick:1,p:()=>null,room:()=>true,use:()=>null,
    root:(power,e)=>({id:e.rootAttackId}),note:k=>events.push(k),hit:()=>assert.fail('miss hit')};
  q.spinAim={until:1,sign:1,angle:0,rootAttackId:'miss'};
  golden392(c,'step');
  assert.equal(q.steel.length,1);
  assert.equal(q.steel[0].cast.charge,0);
  for(c.tick=2;c.tick<=73;c.tick++)golden392(c,'step');
  assert.deepEqual(events,['steelball-release','steelball-wall']);
  assert.equal(q.steel.length,0);
  assert.equal(q.spinCharge,0);
});

function mirrorRun(pattern,seed){
  const arena=duel({pattern,seed,mirror:true,level:22});
  const protection=new Map();
  const digest=createHash('sha256'),casts=new Map(),counts={twins:0,echoes:0,impacts:0,misses:0,walls:0,ults:0};
  while(!arena.done){
    stepArena(arena);
    digest.update(JSON.stringify([arena.tickEvents,arenaSnapshot(arena)]));
    assert.ok(!arena.eventOverflow&&arena.tick<=2400);
    for(const b of arena.balls)assert.ok(b.sig.state.steel.length<=(pattern==='b'?2:1));
    for(const e of arena.tickEvents){
      if(e.kind==='phi-complete')protection.set(e.sourceId,e.tick+36);
      if(e.kind==='spin-charge'){
        assert.ok(!casts.has(e.rootAttackId));
        casts.set(e.rootAttackId,{warn:e,shots:[],hits:[],echoes:[]});
      }
      const cast=casts.get(e.rootAttackId);
      if(!cast)continue;
      assert.equal(e.sourceId,cast.warn.sourceId);
      if(e.kind==='steelball-release'){
        assert.equal(e.angle,cast.warn.angle);
        assert.equal(e.tick,cast.warn.until+cast.shots.length*10);
        if(e.abilityId.endsWith(':20:'+pattern))counts.ults++;
        if(cast.shots.length){
          assert.equal(cast.shots.length,1);
          assert.ok(e.abilityId.endsWith(':20:b'));
          assert.equal(e.curve,-cast.shots[0].curve);
          assert.notEqual(e.objectId,cast.shots[0].objectId);
          counts.twins++;
        }
        cast.shots.push(e);
      }else if(e.kind==='steelball-wall'){
        assert.ok(cast.shots.some(r=>r.objectId===e.objectId));
        assert.ok(e.bounces<=(pattern==='b'?2:1));
        counts.walls++;
      }else if(e.kind==='steelball-impact'){
        assert.ok(e.damage>0);
        if(e.tick<protection.get(e.targetId)){
          assert.equal(e.motionRejected,true);
          assert.equal(e.impulse,0);
        }else assert.ok(e.impulse>0);
        assert.ok(cast.hits.length<cast.shots.length);
        cast.hits.push(e);
        counts.impacts++;
      }else if(e.kind==='spin-echo'){
        assert.ok(e.abilityId.endsWith(':20:c'));
        assert.equal(cast.hits.length,1);
        assert.equal(cast.echoes.length,0);
        assert.equal(e.tick,cast.hits[0].tick+15);
        assert.equal(e.targetId,cast.hits[0].targetId);
        cast.echoes.push(e);
        counts.echoes++;
      }
    }
  }
  for(const cast of casts.values())if(cast.shots.length&&!cast.hits.length)counts.misses++;
  for(const b of arena.balls){
    const q=b.sig.state;
    assert.equal(q.steel.length,0);
    assert.ok(!q.spinAim&&!q.twin&&!q.echo);
  }
  return {hash:digest.digest('hex'),counts};
}
for(const pattern of ['a','b','c'])test('steel · mirrored Lv.22 replay and ultimate '+pattern,()=>{
  const seeds=[39251,39252,39253];
  const runs=seeds.map(seed=>mirrorRun(pattern,seed));
  assert.deepEqual(runs,seeds.map(seed=>mirrorRun(pattern,seed)));
  for(const key of ['impacts','ults','walls','misses'])assert.ok(runs.some(r=>r.counts[key]>0),key);
  assert.equal(runs.some(r=>r.counts.twins>0),pattern==='b');
  assert.equal(runs.some(r=>r.counts.echoes>0),pattern==='c');
});
