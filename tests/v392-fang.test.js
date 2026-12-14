import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {fangStats} from '../packages/sim/signature-fang392.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {signatureProfile} from '../packages/content/signature-stats.js';
import {signaturePick} from '../packages/content/signature-v3.js';

const id='sig_vampire',pure='sig_pure_basic';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);
const pos=(ball,x,y,vx=0,vy=0)=>Object.assign(ball,{x,y,px:x,py:y,vx,vy,kx:0,ky:0});
function duel({level=20,seed=39251,pattern='abc',domain='a',mirror=false}={}){
  const team=[id,mirror?id:pure].map((job,i)=>({
    ...signaturePreset(job,Math.min(19,level-1),pattern,domain,Math.max(0,level-20)),id:String(i),name:job
  }));
  return createArena(team,{seed,id:'fang'});
}

function stats(picks={},hp=70,zone,ult){
  const cl=signatureProfile(id,19,{augmentPicks:picks});
  return fangStats({b:{level:19,hp,maxHp:100,cl},p:level=>picks[level]},zone,ult);
}
function card(level,dir,run){
  const key='v3:'+id+':'+level+':'+dir;
  test(key,()=>{
    assert.equal(signaturePick(id,level,dir).id,key);
    run();
  });
}

function delta(level,dir,key,amount,threshold){
  card(level,dir,()=>{
    const zone=level===18?'a':undefined;
    const diff=(hp,z)=>stats({[level]:dir},hp,z)[key]-stats({},hp,z)[key];
    const activeHp=threshold?threshold-.01:70;
    close(diff(activeHp,zone),amount);
    if(threshold){
      close(diff(threshold,zone),0);
      close(diff(99,zone),0);
    }
    if(zone)close(diff(activeHp,undefined),0);
  });
}

delta(3,'a','multiplier',.05);
delta(3,'b','rate',.03);
delta(3,'c','speed',stats().speed*.03,50);
card(6,'a',()=>close(stats({6:'a'}).range,Math.min(128,stats().range+6)));
delta(6,'b','rootCap',.005);
delta(6,'c','cooldown',-8,45);
delta(9,'a','multiplier',.07);
delta(9,'b','matchCap',.02);
delta(9,'c','multiplier',.08,40);
card(12,'a',()=>close(stats({12:'a'}).warning,Math.max(9,stats().warning-2)));
delta(12,'b','rate',.04);
delta(12,'c','speed',stats().speed*.04,40);
delta(15,'a','cooldown',-10);
delta(15,'b','rate',.04);
delta(15,'c','bodyPower',stats().bodyPower*.06,40);
delta(18,'a','multiplier',.12);
delta(18,'b','rate',.10);
delta(18,'c','cadence',10,40);
card('domain','a',()=>{
  const zone=stats({},35,'a');
  close(zone.rate,.39);close(zone.rootCap,.06);close(zone.matchCap,.26);
  close(zone.multiplier,1);
});
card('domain','b',()=>{
  const zone=stats({},40,'b'),frenzy=stats({3:'b',12:'b',15:'b',18:'b'},39,'b','a');
  close(zone.multiplier,1.25);
  close(frenzy.multiplier,1.45);
  close(zone.rate,.12);close(frenzy.rate,.12);
  close(zone.matchCap,stats().matchCap);
});
card(20,'a',()=>{
  const ult=stats({},70,undefined,'a');
  close(ult.multiplier,1.10);close(ult.rate,stats().rate+.20);
  close(ult.rootCap,stats().rootCap);close(ult.matchCap,stats().matchCap);
});
card(20,'b',()=>{
  const ult=stats({18:'b'},70,'a','b');
  close(ult.multiplier,1.35);close(ult.rate,.12);
  close(ult.cooldown,stats().cooldown-15);
});
card(20,'c',()=>{
  const ult=stats({},70,undefined,'c');
  close(ult.multiplier,1.15);close(ult.rate,stats().rate+.08);
});

function advance(arena,tick,x=140,y=110){
  const events=[];
  while(arena.tick<tick){
    assert.ok(!arena.done);
    pos(arena.balls[0],60,110);
    pos(arena.balls[1],x,y);
    stepArena(arena);
    events.push(...arena.tickEvents.filter(e=>e.sourceId==='0'));
  }
  return events;
}

test('fang · out of range retries after 12 ticks, no contact required',()=>{
  const a=duel({level:3}),[b,t]=a.balls,q=b.sig.state;
  b.hp*=.60;
  assert.equal(q.readyAt,18);
  assert.ok(!advance(a,18,205).some(e=>e.kind==='fang-warning'));
  assert.equal(q.readyAt,30);
  assert.ok(!advance(a,29).some(e=>e.kind==='fang-warning'));
  const warning=advance(a,30).find(e=>e.kind==='fang-warning');
  assert.ok(warning);
  const aim=q.fangAim;
  assert.equal(aim.rootAttackId,warning.rootAttackId);
  assert.ok(aim.range<=128&&aim.until>=a.tick+9);
  const before=b.hp,target=t.hp,events=advance(a,aim.until);
  assert.ok(!events.some(e=>e.kind==='body'));
  const hit=events.find(e=>e.kind==='fang-impact'),heal=events.find(e=>e.kind==='vampire-heal');
  assert.ok(hit&&heal&&hit.damage>0&&heal.healAmount>0);
  assert.equal(hit.rootAttackId,aim.rootAttackId);
  assert.equal(heal.rootAttackId,hit.rootAttackId);
  assert.equal(heal.type,'heal');assert.equal(hit.type,'hit');
  assert.ok(Math.abs((t.hp+heal.actualDamage)-target)<.051);
  assert.ok(Math.abs((b.hp-heal.healAmount)-before)<.051);
  assert.ok(!q.fangAim);
});
for(const [way,x,y] of [['side',60,190],['far',209,110]])test('fang · escape '+way+' after lock prevents damage and healing',()=>{
  const a=duel({level:3}),[b,t]=a.balls,q=b.sig.state;
  b.hp*=.60;
  const before=b.hp;
  advance(a,18);
  const aim={...q.fangAim};
  assert.ok(aim.until>18);
  const events=advance(a,aim.until-1,x,y);
  close(q.fangAim.angle,aim.angle);
  events.push(...advance(a,aim.until,x,y));
  assert.ok(!events.some(e=>e.kind==='fang-impact'||e.type==='heal'));
  assert.equal(events.filter(e=>e.kind==='fang-miss'&&e.rootAttackId===aim.rootAttackId).length,1);
  assert.ok(!q.fangAim);
  assert.ok(q.readyAt>a.tick);
  close(b.hp,before);close(t.hp,t.maxHp);
});

function replay(pattern,domain,seed){
  const a=duel({level:22,seed,pattern,domain,mirror:true});
  const hash=createHash('sha256'),casts=new Map();
  const tally={ultHits:0,heals:0,misses:0};
  while(!a.done){
    stepArena(a);
    assert.ok(!a.eventOverflow&&a.tick<=2400);
    hash.update(JSON.stringify([arenaSnapshot(a),a.tickEvents]));
    for(const e of a.tickEvents){
      if(e.kind==='fang-warning'){
        assert.ok(e.rootAttackId&&!casts.has(e.rootAttackId));
        casts.set(e.rootAttackId,{warning:e});
      }
      if(e.kind==='fang-impact'){
        const cast=casts.get(e.rootAttackId);
        assert.ok(cast&&!cast.hit);
        assert.equal(e.sourceId,cast.warning.sourceId);
        assert.equal(e.tick,cast.warning.until);
        assert.ok(e.damage>0);
        if(e.abilityId.endsWith(':20:'+pattern))tally.ultHits++;
        cast.hit=e;
      }
      if(e.kind==='vampire-heal'){
        const cast=casts.get(e.rootAttackId);
        assert.ok(cast?.hit&&!cast.heal);
        assert.equal(e.tick,cast.hit.tick);
        assert.equal(e.sourceId,cast.hit.sourceId);
        assert.ok(Math.abs(cast.hit.damage-e.actualDamage)<.051);
        assert.ok(e.healAmount>0&&e.healAmount<=e.actualDamage);
        cast.heal=e;
        tally.heals++;
      }
    }
  }
  for(const cast of casts.values())if(!cast.hit&&cast.warning.until<=a.tick)tally.misses++;
  for(const b of a.balls){
    assert.ok(!b.sig.state.fangAim&&b.hp>=0&&b.hp<=b.maxHp);
    const paid=[...casts.values()].filter(c=>c.heal?.sourceId===b.id).reduce((n,c)=>n+c.heal.healAmount,0);
    close(paid,b.sig.state.leech);
    assert.ok(paid<=b.maxHp*.26+1e-8);
  }
  return {digest:hash.digest('hex'),tally};
}

for(const pattern of ['a','b','c'])test('fang · Lv.22 mirrored '+pattern+' replay and one hit/heal per root',()=>{
  const run=()=>[39271,39272,39273,39274,39275].map((seed,i)=>replay(pattern,i===1?'a':'b',seed));
  const results=run();
  assert.deepEqual(results,run());
  for(const key of ['ultHits','heals','misses'])assert.ok(results.some(r=>r.tally[key]>0),key);
});

test('fang · low HP speed and body perks revert on the same settlement crossing 40%',()=>{
  const a=duel({level:15,pattern:'c'}),[b]=a.balls;
  const {speed,bodyPower}=b.cl;
  b.hp=.399*b.maxHp;
  advance(a,18);
  close(b.cl.speed,speed*1.07);
  close(b.cl.bodyPower,bodyPower*1.06);
  const events=advance(a,b.sig.state.fangAim.until);
  assert.ok(events.some(e=>e.kind==='vampire-heal'));
  assert.ok(b.hp/b.maxHp>.40&&b.hp/b.maxHp<.50);
  close(b.cl.speed,speed*1.03);
  close(b.cl.bodyPower,bodyPower);
  b.hp=.51*b.maxHp;
  advance(a,a.tick+1);
  close(b.cl.speed,speed);
});
