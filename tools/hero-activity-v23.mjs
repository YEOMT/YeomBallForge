import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {BALL_CATALOG,CONTENT_VERSION} from '../packages/content/balls.js';
import {createArena,stepArena,RULESET_VERSION} from '../packages/sim/index.js';

// Development diagnosis only: seeded natural placement and complete per-tick
// authoritative events, with no state priming, time jumps, or damage mutation.
const source=await sourceFingerprint('.', {directories:['packages']});
const ids=['infinity_adept','balloon_brawler'];
const opponents=['blade','mace','summoner','star','captor','titan','decoy','current'];
const seeds=[101,211,307,401,503,601,701,809,907,1009,1103,1201,1301,1409,1511,1601];
const out=process.env.ACTIVITY_OUT??`artifacts/v23-hero-activity-${source.sha256.slice(0,12)}.json`;
const tier=Number(process.env.ACTIVITY_TIER??5);
const round=x=>Math.round(x*1000)/1000;
const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const inc=(m,k,v=1)=>m[k]=(m[k]??0)+v;
const build=(id,classId)=>{const f=BALL_CATALOG.find(f=>f.classId===classId&&f.tier===tier);assert.ok(f,`legal form missing: ${classId} T${tier}`);return {id,classId,level:20-tier,ballId:f.id,path:f.path,element:f.element};};
function actor(){return {events:{},damageByKind:{},hitCountByKind:{},outgoingDamage:0,selfDamage:0,incomingDamage:0,pressureDamage:0,bodyDamage:0,primaryDamage:0,positiveHits:0,bodyHits:0,primaryHits:0,blocked:0,phaseTicks:{},incomingDamageByPhase:{},incomingBodyByPhase:{},bodyDamageByPhase:{},growthEvents:0,finalGrowth:0};}
const records=[];
for(const hero of ids)for(const opponent of opponents)for(const seed of seeds)for(const swapped of [false,true]){
  const builds=[build('A',hero),build('B',opponent)];if(swapped)builds.reverse();const a=createArena(builds,{seed,id:`activity-${hero}-${opponent}-${seed}-${+swapped}`,outcomePolicy:'ranking'}),b=a.index.get('A'),q=a.index.get('B');
  const row={hero,opponent,seed,swapped,tier,builds,stats:Object.fromEntries(a.balls.map(x=>[x.id,{maxHp:x.maxHp,atk:x.atk,bodyPower:x.cl.bodyPower,speed:x.cl.speed,mass:x.cl.mass}])),actors:{A:actor(),B:actor()},pulses:[],dashes:[],phaseEntries:{},field:{spawned:0,activeTicks:0,energySpent:0,insideAtBirth:0,earlyExhausted:0},overflow:false,eventGaps:0};
  const fields=new Map(),rootsWithHits=new Set();let lastSeq=0,dash=null,previousPhase=b.hero.phase;
  while(!a.done){
    const phaseBefore=b.hero.phase,before={x:b.x,y:b.y,otherX:q.x,otherY:q.y},oldHP=b.hp,bodyReadyAt=a.balls[0].immunity.get('body/'+a.balls[1].id)??0;
    stepArena(a);
    if(a.eventOverflow)row.overflow=true;
    const events=a.tickEvents??a.events.filter(e=>e.seq>lastSeq);if(events.length&&events[0].seq!==lastSeq+1)row.eventGaps++;lastSeq=a.seq;
    for(const ball of a.balls){const owner=row.actors[ball.id];inc(owner.phaseTicks,ball.hero?.phase??'legacy');}
    if(b.hero.phase!==previousPhase){inc(row.phaseEntries,b.hero.phase);previousPhase=b.hero.phase;}
    const primaryThisTick=events.filter(e=>e.type==='hit'&&e.sourceId==='A'&&e.targetId==='B'&&e.damage>0&&!['body','ragebody'].includes(e.kind));
    for(const e of events){
      const owner=row.actors[e.sourceId],target=row.actors[e.targetId];
      if(owner)inc(owner.events,e.type+':'+e.kind);
      if(e.type==='hero-growth'&&owner)owner.growthEvents++;
      if(e.type==='block'&&owner)owner.blocked+=e.blocked??0;
      if(e.type==='hit'&&e.damage>0){
        if(target){target.incomingDamage+=e.damage;inc(target.incomingDamageByPhase,a.index.get(e.targetId)?.hero?.phase??'legacy',e.damage);}
        if(e.sourceId===e.targetId&&owner)owner.selfDamage+=e.damage;
        else if(owner){owner.outgoingDamage+=e.damage;inc(owner.damageByKind,e.kind,e.damage);inc(owner.hitCountByKind,e.kind);owner.positiveHits++;
          if(['body','ragebody'].includes(e.kind)){owner.bodyDamage+=e.damage;owner.bodyHits++;inc(owner.bodyDamageByPhase,a.index.get(e.sourceId)?.hero?.phase??'legacy',e.damage);}
          else {owner.primaryDamage+=e.damage;owner.primaryHits++;}
        }
        if(e.kind==='pressure'&&target)target.pressureDamage+=e.damage;
        if(['body','ragebody'].includes(e.kind)&&target)inc(target.incomingBodyByPhase,a.index.get(e.targetId)?.hero?.phase??'legacy');
        if(e.sourceId==='A'&&e.targetId==='B')rootsWithHits.add(e.rootAttackId);
      }
      if(hero==='infinity_adept'&&e.sourceId==='A'&&e.type==='skill'&&e.kind==='infinity_adept'&&!e.phase&&Number.isFinite(e.r)){
        const d=Math.hypot(q.x-e.x,q.y-e.y),error=Math.abs(delta(Math.atan2(q.y-e.y,q.x-e.x),e.angle)),inRange=d<=e.r+q.r;
        row.pulses.push({tick:a.tick,root:e.rootAttackId,range:e.r,distance:round(d),angleErrorDeg:round(error*180/Math.PI),halfAngleDeg:round(e.halfAngle*180/Math.PI),inRange,inCone:error<=e.halfAngle,miss:!!e.miss,actualDamage:round(primaryThisTick.filter(x=>x.kind==='infinity_adept').reduce((v,x)=>v+x.damage,0))});
      }
      if(hero==='balloon_brawler'&&e.sourceId==='A'&&e.type==='skill'&&e.phase==='air-dash'){
        dash={start:a.tick,root:b.hero.root,duration:e.duration,startDistance:round(Math.hypot(before.otherX-before.x,before.otherY-before.y)),aimErrorDeg:round(Math.abs(delta(Math.atan2(before.otherY-before.y,before.otherX-before.x),e.angle??b.hero.aim))*180/Math.PI),minDistance:Infinity,damage:0,hits:0,pathDistance:0,blockedContactTicks:0,bodyCooldownAtStart:Math.max(0,bodyReadyAt-a.tick),earlyLeak:phaseBefore==='inflate'&&b.hero.leaks>=2};row.dashes.push(dash);
      }
    }
    if(dash&&b.hero.phase==='air-dash'){
      dash.minDistance=Math.min(dash.minDistance,Math.hypot(q.x-b.x,q.y-b.y));dash.pathDistance+=Math.hypot(b.x-before.x,b.y-before.y);
      if(Math.hypot(q.x-b.x,q.y-b.y)<=b.r+q.r+.05&&bodyReadyAt>a.tick&&!primaryThisTick.some(e=>e.kind==='balloon_brawler'))dash.blockedContactTicks++;
      for(const e of primaryThisTick.filter(e=>e.kind==='balloon_brawler')){dash.damage+=e.damage;dash.hits++;}
    }else if(dash&&!dash.end){dash.end=a.tick;dash.minDistance=round(dash.minDistance);dash.damage=round(dash.damage);dash.pathDistance=round(dash.pathDistance);}
    for(const o of a.objects.filter(o=>o.owner===b&&o.kind==='hero-space-barrier')){
      if(!fields.has(o.id)){fields.set(o.id,{energy:o.energy});row.field.spawned++;row.field.insideAtBirth+=o.inside?.has(q.id)?1:0;}
      const old=fields.get(o.id);row.field.energySpent+=Math.max(0,old.energy-o.energy);if(old.energy>0&&o.energy===0)row.field.earlyExhausted++;old.energy=o.energy;if(o.energy>0)row.field.activeTicks++;
    }
    assert.ok(b.hp<=oldHP+1e-6||events.some(e=>e.type==='heal'&&e.targetId==='A'),'unexpected unobserved health gain');
  }
  for(const ball of a.balls){const v=row.actors[ball.id];v.finalGrowth=ball.hero?.stage??ball.evolution?.stage??0;for(const key of ['outgoingDamage','selfDamage','incomingDamage','pressureDamage','bodyDamage','primaryDamage','blocked'])v[key]=round(v[key]);}
  row.seconds=round(a.tick/60);row.winner=a.outcome?.winnerId;row.draw=!!a.outcome?.draw;row.heroCause=b.cause;row.heroFirstPrimary=row.pulses.find(x=>x.actualDamage>0)?.tick??row.dashes.find(x=>x.hits)?.start??null;records.push(row);
}
const totals={};
for(const id of ids){const rows=records.filter(r=>r.hero===id),sum=fn=>rows.reduce((n,r)=>n+fn(r),0);const phaseTicks={},bodyByPhase={},incomingByPhase={},damageByKind={},opponentDamageByKind={};
  for(const r of rows){for(const[k,v]of Object.entries(r.actors.A.phaseTicks))inc(phaseTicks,k,v);for(const[k,v]of Object.entries(r.actors.A.bodyDamageByPhase))inc(bodyByPhase,k,v);for(const[k,v]of Object.entries(r.actors.A.incomingDamageByPhase))inc(incomingByPhase,k,v);for(const[k,v]of Object.entries(r.actors.A.damageByKind))inc(damageByKind,k,v);for(const[k,v]of Object.entries(r.actors.B.damageByKind))inc(opponentDamageByKind,k,v);}
  const pulses=rows.flatMap(r=>r.pulses),dashes=rows.flatMap(r=>r.dashes),ticks=Object.values(phaseTicks).reduce((a,b)=>a+b,0);
  totals[id]={n:rows.length,wins:sum(r=>Number(r.winner==='A')),draws:sum(r=>Number(r.draw)),meanSeconds:round(sum(r=>r.seconds)/rows.length),meanDamage:round(sum(r=>r.actors.A.outgoingDamage)/rows.length),meanOpponentDamage:round(sum(r=>r.actors.B.outgoingDamage)/rows.length),meanBodyDamage:round(sum(r=>r.actors.A.bodyDamage)/rows.length),meanPrimaryDamage:round(sum(r=>r.actors.A.primaryDamage)/rows.length),meanPrimaryHits:round(sum(r=>r.actors.A.primaryHits)/rows.length),selfDamage:sum(r=>r.actors.A.selfDamage),noPrimaryHitMatches:sum(r=>Number(r.actors.A.primaryHits===0)),phaseShare:Object.fromEntries(Object.entries(phaseTicks).map(([k,v])=>[k,round(v/ticks)])),bodyByPhase,incomingByPhase,damageByKind,opponentDamageByKind,growth:Object.fromEntries([0,1,2].map(n=>[n,rows.filter(r=>r.actors.A.finalGrowth===n).length])),pulses:{count:pulses.length,hit:pulses.filter(p=>p.actualDamage>0).length,outOfRange:pulses.filter(p=>!p.inRange).length,rangeEligibleWrongCone:pulses.filter(p=>p.inRange&&!p.inCone).length},dashes:{count:dashes.length,hit:dashes.filter(d=>d.hits>0).length,earlyLeak:dashes.filter(d=>d.earlyLeak).length,aimAwayOver90:dashes.filter(d=>d.aimErrorDeg>90).length,meanStartDistance:dashes.length?round(dashes.reduce((n,d)=>n+d.startDistance,0)/dashes.length):null},opponents:Object.fromEntries(opponents.map(op=>{const rs=rows.filter(r=>r.opponent===op);return [op,{n:rs.length,wins:rs.filter(r=>r.winner==='A').length,meanPrimaryDamage:round(rs.reduce((n,r)=>n+r.actors.A.primaryDamage,0)/rs.length)}];}))};
}
for(const id of ids){const rs=records.filter(r=>r.hero===id),ds=rs.flatMap(r=>r.dashes),intervals=rs.flatMap(r=>r.dashes.slice(1).map((d,i)=>d.start-r.dashes[i].start));Object.assign(totals[id].dashes,{blockedContactNoHit:ds.filter(d=>d.blockedContactTicks>0&&!d.hits).length,blockedContactTicks:ds.reduce((n,d)=>n+d.blockedContactTicks,0),cycleTicks:intervals.length?{n:intervals.length,min:Math.min(...intervals),mean:round(intervals.reduce((a,b)=>a+b)/intervals.length),max:Math.max(...intervals)}:null});}
const endSource=await sourceFingerprint('.', {directories:['packages']});
const result={source,endSource,sourceStable:source.sha256===endSource.sha256,version:CONTENT_VERSION,rules:RULESET_VERSION,scope:'Development activity diagnosis, not final balance matrix. Natural seeded positions, legal T5 form IDs, no traits or state mutation. Phase durations are end-of-tick samples; angle diagnostics compare emitted geometry with target position at end of the same tick.',seeds,opponents,tier,n:records.length,eventGaps:records.reduce((n,r)=>n+r.eventGaps,0),overflow:records.some(r=>r.overflow),totals,records};
await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({out,sourceStable:result.sourceStable,source:source.sha256,n:result.n,eventGaps:result.eventGaps,overflow:result.overflow,totals},null,2));
if(!result.sourceStable)process.exitCode=2;
