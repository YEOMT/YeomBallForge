// node tools/armor-replay-v393.mjs > docs/evidence-v3.9.3/tests/S5-replay.json
// v3.9.4: node tools/armor-replay-v393.mjs --full-codec --workers=2
// Repeat each ordered duel on one worker, then a pool. Swapping seats is a
// distinct trial, not a requirement that the opposite seat wins.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {RANKING_RULES} from '../apps/server/ranking.js';
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';
import {createReplayFrameReader,REPLAY_FRAME_ENCODING} from '../packages/replay/frame-codec.js';
import {SIGNATURE_META,SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';

const roster=Object.keys(SIGNATURE_CLASSES).sort();
const anchors=['sig_pure_basic','sig_one_punch','sig_taichi','sig_brawler','sig_rail'];
const bulk=isMainThread?process.argv.includes('--v310'):workerData.bulk;
const levels=bulk?[23]:[3,9,16,20,22],patterns=['aaaaaaa','bbbbbbb','ccccccc','acbacba','bbccacb','cabbaac'];
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const fullCodec=isMainThread?process.argv.includes('--full-codec'):workerData.fullCodec;
const pool=Number(process.argv.find(arg=>arg.startsWith('--workers='))?.split('=')[1]??3);
assert.ok(Number.isInteger(pool)&&pool>=2&&pool<=8);
const jobs=[];
for(const [i,classId] of roster.entries())for(const [j,level] of levels.entries())for(const pick of bulk?['a','b','c']:[null]){
  const anchor=anchors[(i+j)%anchors.length];
  const seed=393501+i*levels.length+j;
  for(const mirror of [false,true]){
    const builds=[classId,anchor].map((id,side)=>{
      const k=i+j+side*3;
      return {...signaturePreset(id,Math.min(19,level-1),patterns[k%patterns.length],k%2?'a':'b',Math.max(0,level-20),pick),
        name:id,id:String(side)};
    });
    if(mirror)builds.reverse();
    jobs.push({index:jobs.length,builds,level,seed,mirror,codec:fullCodec||level===20&&i<anchors.length});
  }
}
async function measure({index,builds,seed,codec}){
  const a=createArena(builds,{seed,id:'armor-'+seed,mode:'duel',outcomePolicy:'ranking',limitTicks:RANKING_RULES.recordMaxTicks});
  assert.equal(a.abilityRevision,SIGNATURE_META.abilityRevision);
  const warnings=new Map(),critical=[];
  let launches=0,warningCount=0,knockouts=0;
  const events=[],frames=[],frameHashes=[],active=new Set(),reasons=new Set();
  let previous;
  for(;;){
    for(const e of a.tickEvents){
      events.push(e);
      const key=e.sourceId+'/'+e.rootAttackId;
      assert.equal(e.tick,a.tick);
      if(e.type==='ko'){
        assert.ok(a.done,'KO belongs to the terminal tick');
        knockouts++;
        critical.push(e);
      }
      if(a.abilityRevision>=13&&e.type==='skill'){
        if(e.kind==='rail-warning'){
          assert.ok(!warnings.has(key));
          assert.ok(e.durationTicks>0&&Math.abs(Math.hypot(e.nx,e.ny)-1)<1e-6);
          warnings.set(key,e);
          warningCount++;critical.push(e);
        }else if(e.kind==='rail-cancel')warnings.delete(key);
        else if(e.kind==='rail-launch'){
          const cue=warnings.get(key);
          assert.ok(cue,'missing warning for '+key);
          assert.equal(e.tick,cue.tick+cue.durationTicks);
          assert.equal(e.nx,cue.nx);
          assert.equal(e.ny,cue.ny);
          warnings.delete(key);
          launches++;critical.push(e);
        }
      }
      if(e.type!=='armor')continue;
      if(e.kind==='armor-start'){
        assert.ok(!active.has(key));
        active.add(key);
      }else{
        assert.equal(e.kind,'armor-end');
        assert.ok(active.delete(key));
      }
    }
    if(a.done||a.tick%RANKING_RULES.frameEveryTicks===0){
      const frame=arenaSnapshot(a,{sinceTick:previous});
      // Match the control events from the official step stream against
      // the exact payload that would be displayed at this recording tick.
      for(const e of critical)assert.deepEqual(frame.events.find(x=>x.seq===e.seq),e);
      critical.length=0;
      if(a.done){
        assert.ok(frame.done);
        assert.equal(frame.tick,a.tick);
        assert.deepEqual(frame.outcome,a.outcome);
        if(a.outcome.reason==='ko')assert.ok(knockouts>0);
      }
      frame.events=[];
      previous=frame.tick;
      for(const b of frame.balls)if(b.superArmor){
        const state=b.superArmor;
        assert.ok(!a.done&&b.alive&&state.fromTick<=a.tick);
        if(state.mode==='window'){
          assert.ok(state.untilTick>a.tick);
          assert.ok(active.has(b.id+'/'+state.root));
        }else assert.equal(b.classId,'sig_pure_basic');
        reasons.add(state.reason);
      }
      frameHashes.push(digest(frame));
      if(codec){
        const compressed=packFrame(frame);
        assert.equal(digest(unpackFrame(compressed)),frameHashes.at(-1));
        frames.push(compressed);
      }
    }
    if(a.done)break;
    stepArena(a);
    assert.ok(!a.eventOverflow&&a.tick<=RANKING_RULES.recordMaxTicks);
  }
  assert.equal(active.size,0);
  assert.equal(events.length,a.seq);
  assert.ok(['0','1'].includes(a.outcome.winnerId));
  if(codec){
    const stored=JSON.parse(JSON.stringify({frames,events,frameEncoding:REPLAY_FRAME_ENCODING}));
    assert.equal(digest(stored.events),digest(events));
    const reader=createReplayFrameReader(stored);
    try{
      await reader.get(reader.length-1);
      for(let i=0;i<frames.length;i++){
        assert.equal(digest(await reader.get(i)),frameHashes[i]);
        assert.ok(reader.cachedFrames<=2);
      }
    }finally{reader.close();}
  }
  return {index,warningCount,launches,knockouts,reasons:[...reasons],events:events.length,frames:frameHashes.length,decoded:frames.length,
    hashes:{event:digest(events),frame:digest(frameHashes),result:digest([a.outcome,a.results])}};
}

async function run(workers){
  const groups=await Promise.all(Array.from({length:workers},(_,offset)=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{workers,offset,fullCodec,bulk}});
    let rows;
    worker.on('message',data=>{rows=data;});
    worker.on('error',reject);
    worker.on('exit',code=>code===0&&rows?resolve(rows):reject(Error('worker '+offset+' exited '+code)));
  })));
  return groups.flat().sort((a,b)=>a.index-b.index);
}

if(!isMainThread){
  const rows=[];
  for(const job of jobs)if(job.index%workerData.workers===workerData.offset)rows.push(await measure(job));
  parentPort.postMessage(rows);
}else{
  assert.equal(roster.length,26);
  const one=await run(1),parallel=await run(pool);
  assert.equal(one.length,jobs.length);
  assert.equal(parallel.length,jobs.length);
  for(const [i,x] of one.entries())assert.deepEqual(parallel[i],x,'determinism trial '+i);
  const sum=key=>one.reduce((total,x)=>total+x[key],0);
  const reasons=[...new Set(one.flatMap(x=>x.reasons))].sort();
  if(!bulk)assert.deepEqual(reasons,['brawler','one-punch','pure-lv20','rail','taichi']);
  if(fullCodec)assert.equal(sum('frames'),sum('decoded'));
  if(SIGNATURE_META.abilityRevision>=13)assert.ok(sum('launches')>0&&sum('knockouts')>0);
  console.log(JSON.stringify({status:'PASS',version:SIGNATURE_META,workers:[1,pool],
    roster,anchors,patterns,levels,seeds:[jobs[0].seed,jobs.at(-1).seed],fixturesSHA256:digest(jobs),
    orderedDuels:one.length,mirroredPairs:one.length/2,identical:one.length,
    perRun:{ticksPerFrame:RANKING_RULES.frameEveryTicks,events:sum('events'),frames:sum('frames'),
      railWarnings:sum('warningCount'),railLaunches:sum('launches'),terminalKoEvents:sum('knockouts'),
      readerAndServerDecodedDuels:one.filter(r=>r.decoded).length,decodedFrames:sum('decoded'),reasons},
    sha256:Object.fromEntries(['event','frame','result'].map(k=>[k,digest(one.map(r=>r.hashes[k]))]))
  },null,2));
}
