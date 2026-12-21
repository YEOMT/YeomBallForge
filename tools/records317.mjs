// Run with a clean v3.16.1 tree extracted under artifacts/v317/before.
// One process, alternating the order of the two builds for each seed.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {inflateSync} from 'node:zlib';

const before=resolve(process.argv[2]??'artifacts/v317/before');
const dir=resolve(process.argv[3]??'docs/evidence-v3.17.0/records');
const hash=obj=>createHash('sha256').update(JSON.stringify(obj)).digest('hex');
const cpu=process.threadCpuUsage??process.cpuUsage;
const rounded=n=>Math.round(100*n)/100;
const sum=data=>data.reduce((n,x)=>n+x,0);
const quantile=(data,p)=>data.toSorted((a,b)=>a-b)[Math.ceil(data.length*p)-1];
async function engine(root){
  const get=name=>import(pathToFileURL(join(root,name+'.js')).href);
  const {Room}=await get('apps/server/room');
  const {RankingSession}=await get('apps/server/ranking');
  const {DUO_FRAME_INTERVAL,sealDuo}=await get('apps/server/league316');
  const {recordedFrames}=await get('apps/server/replay-record');
  const {createArena,stepArena,arenaSnapshot}=await get('packages/sim/index');
  const {SIGNATURE_CLASSES}=await get('packages/content/signature-v3');
  const {signaturePreset}=await get('packages/content/signature-build');
  const room=new Room('123456',0,'signature-v3');
  const league=new RankingSession(room,0);
  const revision=room.versions.abilityRevision;
  const classes=Object.keys(SIGNATURE_CLASSES);
  function inspect({jobs,seed,levels,duoParty,id}){
    const builds=jobs.map((classId,i)=>{
      const level=levels[i];
      return {...signaturePreset(classId,Math.min(19,level-1),['abc','bca','cab','ccc'][i],
        i%2?'b':'a',Math.max(0,level-20),level===23?'abca'[i]:undefined),
        id:'member'+i,name:'좌석'+i+'·독립된 기록 검증'};
    });
    const settings={id,seed,mode:'duo',duoParty,outcomePolicy:'ranking',limitTicks:2400};
    const arena=createArena(builds,settings);
    const m={arena,seed,builds,frames:[],events:[],lastSeq:0,storageBytes:8192,rawBytes:8192,maxDecodedFrameBytes:0};
    const packetSizes=[];
    let peakEvents=0,regions=0,oneVsTwo=false;
    function capture(){
      const frame=arenaSnapshot(arena);
      packetSizes.push(Buffer.byteLength(JSON.stringify(frame)));
      regions=Math.max(regions,frame.domain.regions.length);
      league.recordFrame(m);
    }
    capture();
    while(!arena.done){
      stepArena(arena);
      league.recordEvents(m,false);
      peakEvents=Math.max(peakEvents,arena.tickEvents.length);
      if(arena.tick%DUO_FRAME_INTERVAL===0||arena.done)capture();
      if(m.recordLimited)throw Error(m.recordFailure??'record limit');
      if(arena.balls.filter(b=>b.alive).length===3)oneVsTwo=true;
      for(const b of arena.balls)assert.ok([b.x,b.y,b.vx,b.vy,b.hp].every(Number.isFinite));
    }
    const {bytes,metrics}=sealDuo(league,m);
    const replay=JSON.parse(inflateSync(bytes));
    if(revision===23&&seed===317650&&process.env.PREVIOUS_REPLAY)
      writeFileSync(process.env.PREVIOUS_REPLAY,JSON.stringify(replay));
    const copy=createArena(replay.snapshot.frozenBuilds,settings);
    let previous;
    const events=[];
    for(const frame of recordedFrames(replay.frames)){
      while(copy.tick<frame.tick){
        stepArena(copy);
        events.push(...copy.tickEvents);
        assert.ok(!copy.done||copy.tick===frame.tick,'early finish');
      }
      const check=arenaSnapshot(copy,{sinceTick:previous});check.events=[];
      assert.equal(hash(frame),hash(check),'frame '+frame.tick);
      previous=frame.tick;
    }
    assert.equal(hash(events),hash(replay.events));
    assert.equal(hash(copy.outcome),hash(replay.summary.outcome));
    for(const e of events){
      if(e.type!=='hit'||!(e.damage>0)||!e.sourceId||e.sourceId===e.targetId)continue;
      assert.notEqual(copy.index.get(e.sourceId)?.teamId,copy.index.get(e.targetId)?.teamId,'friendly damage');
    }
    // This third, unobserved run is the skip path. Time simulation alone,
    // excluding spectator snapshots, archive encoding and assertions.
    const skip=createArena(builds,settings);
    const start=performance.now(),usage=cpu();
    while(!skip.done)stepArena(skip);
    const {user,system}=cpu(usage);
    const elapsed=performance.now()-start;
    assert.equal(skip.tick,arena.tick);
    assert.equal(hash(skip.outcome),hash(arena.outcome));
    assert.equal(hash(skip.results),hash(arena.results));
    for(const b of skip.balls){
      if(revision===24)assert.ok(!b.grip&&!b.kickPair&&!b.sig.state.v315?.windup&&!b.sig.state.v315?.shot,'uncleared lock');
      assert.equal(b.hp,copy.index.get(b.id).hp);
    }
    return {revision,ticks:arena.tick,winner:arena.outcome.winnerTeamId,reason:arena.outcome.reason,
      events:m.events.length,peakEventsPerTick:peakEvents,frames:m.frames.length,regions,oneVsTwo,
      meanSnapshotBytes:rounded(sum(packetSizes)/packetSizes.length),
      p95SnapshotBytes:quantile(packetSizes,.95),maxSnapshotBytes:Math.max(...packetSizes),
      maxDecodedFrameBytes:m.maxDecodedFrameBytes,packedBytes:bytes.length,workingBytes:metrics.workingBytes,
      cpuUs:user+system,elapsedMs:rounded(elapsed),finalHash:replay.finalHash};
  }
  return {revision,classes,inspect};
}
const engines={before:await engine(before),after:await engine(process.cwd())};
assert.deepEqual(engines.before.classes,engines.after.classes);
assert.equal(engines.before.revision,23);
assert.equal(engines.after.revision,24);
const cases=engines.after.classes.map((job,i)=>({id:'mirror'+(316650+i),
  seed:316650+i,jobs:Array(4).fill(job),levels:Array(4).fill(23),duoParty:true}));
const groups=[
  ['sig_golden','sig_pure_basic','sig_eclosion','sig_daldong'],
  ['sig_golden_spin','sig_pendulum','sig_slot','sig_dice'],
  ['sig_shooter','sig_potential','summoner','beam'],
  ['sig_slot','sig_slot','sig_golden','sig_golden'],
  ['portal','sig_mason','sig_warlord','sig_golden'],
];
for(const [i,jobs] of groups.entries()){
  for(const [variant,levels] of [[0,[23,23,23,23]],[1,[10,16,20,23]],[2,[23,23,23,23]]]){
    const seed=317650+10*i+variant;
    cases.push({id:'mixed'+seed,seed,jobs,levels,duoParty:variant!==2});
  }
}
function aggregate(rows){
  const ticks=sum(rows.map(x=>x.ticks));
  const weighted=sum(rows.map(x=>x.meanSnapshotBytes*x.frames));
  return {matches:rows.length,ticks,meanSnapshotBytes:rounded(weighted/sum(rows.map(x=>x.frames))),
    maxSnapshotBytes:Math.max(...rows.map(r=>r.maxSnapshotBytes)),
    maxWorkingBytes:Math.max(...rows.map(r=>r.workingBytes)),
    maxPackedBytes:Math.max(...rows.map(r=>r.packedBytes)),
    maxEvents:Math.max(...rows.map(r=>r.events)),maxEventsPerTick:Math.max(...rows.map(r=>r.peakEventsPerTick)),
    oneVsTwo:rows.filter(r=>r.oneVsTwo).length,allRegions:rows.filter(r=>r.regions===4).length,
    cpuUsPerTick:rounded(sum(rows.map(r=>r.cpuUs))/ticks),
    elapsedUsPerTick:rounded(1000*sum(rows.map(r=>r.elapsedMs))/ticks)};
}
const rows=[],failures=[];
await mkdir(dir,{recursive:true});
const run=(sample,i)=>{
  const row={...sample};
  for(const name of i%2?['after','before']:['before','after']){
    try{row[name]=engines[name].inspect(sample);}
    catch(error){
      row[name]={error:error.message};
      failures.push([sample.id,name,error.message]);
      console.error(sample.id,name,error.stack);
    }
  }
  return row;
};
// A shared warm-up is discarded so neither build is always cold.
run(cases.at(-1),0);
for(const [i,sample]of cases.entries()){
  rows.push(run(sample,i));
  if((i+1)%10===0)console.log('checked',i+1,'/',cases.length);
}
const summary={};
for(const name of ['before','after']){
  const ok=rows.filter(r=>!r[name].error);
  summary[name]={
    all:aggregate(ok.map(r=>r[name])),
    mirror:aggregate(ok.filter(r=>r.id.startsWith('mirror')).map(r=>r[name])),
    mixed:aggregate(ok.filter(r=>r.id.startsWith('mixed')).map(r=>r[name])),
  };
}
const report={node:process.version,system:process.platform+' '+process.arch,
  timing:process.threadCpuUsage?'threadCpuUsage':'cpuUsage',summary,failures,rows};
await writeFile(join(dir,'records.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(summary));
assert.deepEqual(failures,[]);
