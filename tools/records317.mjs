// Default compares 3.16.1 -> 3.17.0. Pass --v321 with a clean rev25
// tree in artifacts/v321/before to compare 3.19.0 -> 3.21.0.
// One process, alternating the order of the two builds for each seed.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {inflateSync} from 'node:zlib';

const current=process.argv.includes('--v321');
const refresh=current&&process.argv.includes('--refresh-added');
const args=process.argv.slice(2).filter(k=>!['--v321','--refresh-added'].includes(k));
const before=resolve(args[0]??(current?'artifacts/v321/before':'artifacts/v317/before'));
const dir=resolve(args[1]??(current?'docs/evidence-v3.21.0/records':'docs/evidence-v3.17.0/records'));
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
  const {recordedFrames,unpackFrame}=await get('apps/server/replay-record');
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
    const responseBytes=Buffer.byteLength(JSON.stringify({type:'ack',commandId:'0'.repeat(128),ok:true,data:replay}));
    assert.ok(responseBytes<=2*1024*1024+128*1024);
    assert.ok(metrics.workingBytes<=2*1024*1024&&m.frames.length<=402&&arena.tick<=2400);
    if(current){
      // Seek through independently packed frames with the current decoder.
      // Legacy matches have no current-engine input path.
      const end=replay.frames.length-1,mid=end>>1;
      for(const i of [mid,end,0,mid]){
        const original=unpackFrame(replay.frames[i]);
        assert.equal(hash(engines.after.unpackFrame(replay.frames[i])),hash(original));
      }
      if(revision===25&&seed===317650){
        const frames=[0,mid,end].map(i=>replay.frames[i]);
        const excerpt={frameEncoding:replay.frameEncoding,matchId:replay.matchId,
          snapshot:replay.snapshot,frames,events:[],frameHashes:frames.map(f=>hash(unpackFrame(f)))};
        writeFileSync(join(dir,'rev25-frames.json'),JSON.stringify(excerpt)+'\n');
      }
    }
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
      ...(current?{responseBytes,eventHash:hash(events),outcomeHash:hash(arena.outcome)}:{}),
      cpuUs:user+system,elapsedMs:rounded(elapsed),finalHash:replay.finalHash};
  }
  return {revision,classes,inspect,unpackFrame};
}
const engines={before:await engine(before),after:await engine(process.cwd())};
const additions=current?['sig_iai','sig_siege','sig_angler','sig_bido','sig_judge']:[];
assert.deepEqual([...engines.before.classes,...additions],engines.after.classes);
assert.equal(engines.before.revision,current?25:23);
assert.equal(engines.after.revision,current?26:24);
const cases=engines.before.classes.map((job,i)=>({id:'mirror'+(316650+i),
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
    ...(current?{maxFrames:Math.max(...rows.map(r=>r.frames)),maxResponseBytes:Math.max(...rows.map(r=>r.responseBytes))}:{}),
    maxSnapshotBytes:Math.max(...rows.map(r=>r.maxSnapshotBytes)),
    maxWorkingBytes:Math.max(...rows.map(r=>r.workingBytes)),
    maxPackedBytes:Math.max(...rows.map(r=>r.packedBytes)),
    maxEvents:Math.max(...rows.map(r=>r.events)),maxEventsPerTick:Math.max(...rows.map(r=>r.peakEventsPerTick)),
    oneVsTwo:rows.filter(r=>r.oneVsTwo).length,allRegions:rows.filter(r=>r.regions===4).length,
    cpuUsPerTick:rounded(sum(rows.map(r=>r.cpuUs))/ticks),
    elapsedUsPerTick:rounded(1000*sum(rows.map(r=>r.elapsedMs))/ticks)};
}
const rows=[],failures=[];
const extra=[];
if(current)for(const [i,job] of additions.entries()){
  for(const [j,level] of [2,10,20,23].entries()){
    const seed=321650+10*i+j;
    extra.push({id:'mirror'+seed,seed,jobs:Array(4).fill(job),levels:Array(4).fill(level),duoParty:j!==2});
  }
  const seed=321750+i;
  extra.push({id:'mixed'+seed,seed,jobs:additions.filter(id=>id!==job),levels:[23,23,23,23],duoParty:true});
}
await mkdir(dir,{recursive:true});
const run=(sample,i)=>{
  const row={...sample};
  for(const name of i===-1?['after']:i%2?['after','before']:['before','after']){
    try{row[name]=engines[name].inspect(sample);}
    catch(error){
      row[name]={error:error.message};
      failures.push([sample.id,name,error.message]);
      console.error(sample.id,name,error.stack);
    }
  }
  if(current&&row.before&&!row.before.error&&!row.after.error){
    for(const key of ['eventHash','outcomeHash'])if(row.before[key]!==row.after[key])failures.push([row.id,'legacy mismatch',key]);
  }
  return row;
};
// After changes limited to the five additions, preserve paired legacy
// timings. Reject missing, failed, different-platform or changed samples.
if(refresh){
  const prior=JSON.parse(await readFile(join(dir,'records.json'),'utf8'));
  assert.equal(prior.node,process.version);
  assert.equal(prior.system,process.platform+' '+process.arch);
  assert.ok(prior.failures.every(([id])=>extra.some(x=>x.id===id)));
  assert.deepEqual(prior.rows.map(({before,after,...sample})=>sample),cases);
  for(const row of prior.rows){
    assert.equal(row.before.revision,25);
    assert.equal(row.after.revision,26);
    assert.equal(row.before.eventHash,row.after.eventHash);
    assert.equal(row.before.outcomeHash,row.after.outcomeHash);
  }
  rows.push(...prior.rows);
  run(extra.at(-1),-1);
}else{
  // A shared warm-up is discarded so neither build is always cold.
  run(cases.at(-1),0);
  for(const [i,sample]of cases.entries()){
    rows.push(run(sample,i));
    if((i+1)%10===0)console.log('checked',i+1,'/',cases.length);
  }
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
if(current){
  const added=extra.map(x=>run(x,-1));
  summary.added=aggregate(added.filter(r=>!r.after.error).map(r=>r.after));
  report.added=added;
  report.refreshedAdditions=refresh;
}
await writeFile(join(dir,'records.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(summary));
assert.deepEqual(failures,[]);
