// A bounded, single-thread diagnostic. No network or game-server startup.
// Only the test arena gets a large health reserve, to force all 2400 ticks.
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {SIGNATURE_META,SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {RankingSession,RANKING_RULES} from '../apps/server/ranking.js';
import {unpackFrame} from '../apps/server/replay-record.js';
import {validateReplayRecord,REPLAY_CODEC_LIMITS,REPLAY_FRAME_ENCODING} from '../packages/replay/frame-codec.js';

const output=process.argv[2]??'docs/evidence-v3.11.0/perf.json';
const ids=Object.keys(SIGNATURE_CLASSES);
assert.equal(ids.length,32);
const summary=sample=>{
  const values=[...sample].sort((a,b)=>a-b);
  const p=n=>+values[Math.ceil(n*sample.length)-1].toFixed(3);
  return {n:values.length,p50:p(.50),p95:p(.95),p99:p(.99),max:p(1)};
};
const simMs=[],duelMs=[],cpuMs=[],tickMs=[],rss=[],sweeps=[],failed=[];
const start=performance.now(),startCpu=process.cpuUsage(),baseline=process.memoryUsage();
let frames=0,events=0,decoded=0,casts=0,workingBytesPeak=0,decodedFramePeak=0;
const tally=Object.fromEntries(ids.map(id=>[id,{duels:0,casts:0,hits:0}]));
const session=Object.create(RankingSession.prototype);
session.metrics={maxFrameBytes:0,maxEvents:0};
// Use the unmodified frame/ledger recorders with one local refusal handler.
// No partial timeline is treated as a successful replay.
session.settle=(m,voided,reason)=>{m.recordLimited=true;m.recordFailure=reason;};

function duel(pair,n,round){
  const startDuel=performance.now(),initialCpu=process.cpuUsage();
  const builds=pair.map((cls,i)=>{
    tally[cls].duels++;
    const lane=['abcabc','cccccc','bacbca','bbbbbb','acbcab','aaaaaa'][(round+i)%6];
    return {...signaturePreset(cls,19,lane+'abc'[(round+2*i)%3],'ab'[(round+i)%2],3,'abc'[(round+i)%3]),
      id:'p'+i,name:cls};
  });
  const arena=createArena(builds,{id:'length-'+n,mode:'duel',outcomePolicy:'ranking',seed:31143000+n,limitTicks:2400});
  for(const b of arena.balls){
    b.maxHp*=128;b.initialMaxHp=b.maxHp;
    b.hp=b.maxHp*(round%2?.36:1);
  }
  const m={arena,frames:[],events:[],lastSeq:0,rawBytes:8192,storageBytes:8192,maxDecodedFrameBytes:0};
  session.recordFrame(m);
  let elapsed=0;
  for(let t=1;t<=2400;t++){
    const before=performance.now();
    stepArena(arena);
    const value=performance.now()-before;
    tickMs.push(value);elapsed+=value;
    if(!m.recordLimited)session.recordEvents(m);
    if(!m.recordLimited&&t%RANKING_RULES.frameEveryTicks===0)session.recordFrame(m);
    assert.equal(arena.tick,t);
    assert.equal(arena.eventOverflow,false);
    for(const event of arena.tickEvents){
      if(event.kind==='transcend'&&event.type==='signature'){
        tally[pair[event.sourceId==='p0'?0:1]].casts++;casts++;
      }
      if(event.sourceId&&event.type==='hit'&&event.damage>0)
        tally[pair[event.sourceId==='p0'?0:1]].hits++;
    }
    for(const b of arena.balls)assert.ok(Number.isFinite(b.x+b.y+b.hp+b.vx+b.vy));
  }
  assert.equal(arena.done,true);
  simMs.push(elapsed);duelMs.push(performance.now()-startDuel);
  const used=process.cpuUsage(initialCpu);
  cpuMs.push((used.user+used.system)/1000);
  rss.push(process.memoryUsage.rss());
  frames+=m.frames.length;events+=m.events.length;
  if(m.recordLimited){
    failed.push({n,pair,frames:m.frames.length,events:m.events.length,reason:m.recordFailure});return;
  }
  assert.equal(m.frames.length,401);
  const {workingBytes,maxFrameBytes}=validateReplayRecord({
    frameEncoding:REPLAY_FRAME_ENCODING,frames:m.frames,events:m.events,builds,...SIGNATURE_META
  });
  workingBytesPeak=Math.max(workingBytesPeak,workingBytes,m.storageBytes+maxFrameBytes*REPLAY_CODEC_LIMITS.cachedFrames);
  decodedFramePeak=Math.max(decodedFramePeak,maxFrameBytes);
  // Seek backward and forward using recorded data, with no second simulation.
  for(const index of [400,200,0,200,400]){
    const frame=unpackFrame(m.frames[index]);decoded++;
    assert.equal(frame.tick,index*RANKING_RULES.frameEveryTicks);
    assert.deepEqual(frame.balls.map(b=>b.classId),pair);
  }
}
for(let round=0;round<10;round++){
  for(let i=0;i<16;i++){
    const pair=[ids[i],ids[31-i]];
    if(round%2)pair.reverse();
    duel(pair,round*16+i,round);
  }
  ids.splice(1,0,ids.pop());
  global.gc?.();
  const {heapUsed,rss:resident}=process.memoryUsage();
  sweeps.push({duels:duelMs.length,heapUsed,rss:resident});
}
assert.ok(Object.values(tally).every(v=>v.duels===10));
const elapsedMs=performance.now()-start;
const cpu=process.cpuUsage(startCpu);
const result={status:failed.length?'FAIL':'PASS',node:process.version,version:SIGNATURE_META,
  scope:'Isolated in-process synthetic 40 s duels, no network. 128x HP, alternating initial 36% / 100%. Not representative of production TTK or latency.',
  duels:duelMs.length,seeds:[31143000,31143159],level:23,ticks:tickMs.length,recordedFrames:frames,
  events,casts,backwardForwardDecoded:decoded,quantiles:'nearest rank; includes warm-up',
  tickMs:summary(tickMs),simulationOnlyMs:summary(simMs),withValidationAndRecordingMs:summary(duelMs),cpuPerDuelMs:summary(cpuMs),
  process:{elapsedMs,cpuMs:(cpu.user+cpu.system)/1000,startRss:baseline.rss,peakRss:1024*process.resourceUsage().maxRSS,
    sampledRss:summary(rss),gcBetweenRounds:!!global.gc,sweeps},
  limits:REPLAY_CODEC_LIMITS,workingBytesPeak,decodedFramePeak,tally,failed};
writeFileSync(output,JSON.stringify(result,null,2)+'\n');
console.log(result.status,result.duels,result.simulationOnlyMs,result.withValidationAndRecordingMs,
  result.workingBytesPeak,result.failed.slice(0,3));
assert.equal(failed.length,0);
