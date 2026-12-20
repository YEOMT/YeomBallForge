// Production Room, rank settlement, frame codec and browser replay reader.
// Only fixture IDs, the two completed loadouts, the seed and clock are supplied.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {Room} from './connected-room.js';
import {SIGNATURE_CLASSES,SIGNATURE_META} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {createReplayFrameReader,REPLAY_CODEC_LIMITS,replayJsonBytes,validateReplayRecord} from '../packages/replay/frame-codec.js';

const changes=['potential','meteor','daesong','slot','golden','polarity','daldong','eclosion'].map(k=>'sig_'+k);
const jobs=[...Object.keys(SIGNATURE_CLASSES).filter(k=>!changes.includes(k)),...changes];
assert.equal(new Set(jobs).size,45);
const paths=['aaaaaaa','bbbbbbb','ccccccc','abcabca','cbabacb','bccbaac'];
const digest=text=>createHash('sha256').update(text).digest('hex');
const uuid=text=>digest(text).slice(0,32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');

async function record(i){
  const seed=31510000+i,room=new Room('315002',0,'signature-v3');
  const players=['왼쪽','오른쪽'].map((side,j)=>{
    const p=room.add('기록검사'+side);
    room.students.delete(p.id);
    p.id=digest(seed+'-p'+j).slice(0,12);
    room.students.set(p.id,p);
    return p;
  });
  let now=120000;
  room.startQuiz(0);
  room.tick(now);
  const r=room.ranking;
  // Each job starts on both sides, paired across a stride coprime to 45.
  const pair=[jobs[i],jobs[(i+changes.length)%jobs.length]];
  players.forEach((p,j)=>{
    const k=i+3*j,slot=p.inventory.slots[0];
    Object.assign(slot,signaturePreset(pair[j],19,paths[k%6],'ab'[k%2],3,'abc'[(i+j)%3]),
      {instanceId:uuid(seed+'-slot'+j)});
    r.queue(p,0,slot.instanceId,slot.revision);
  });
  const m=r.startMatch(...players);
  // Replace only the unplayed random opening and its frame zero. Use production
  // length identifiers so repeats can compare the entire record byte-for-byte.
  r.active.delete(m.id);
  const id=uuid(seed+'-duel');
  const options={id,seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400};
  Object.assign(m,{id,seed,arena:createArena(m.builds,options),frames:[],rawBytes:8192,storageBytes:8192,maxDecodedFrameBytes:0});
  players.forEach(p=>p.currentMatch=id);
  room.teacher.focus=id;r.active.set(id,m);r.recordFrame(m);
  for(let j=0;j<450&&r.active.size;j++)room.tick(now+=100);
  assert.equal(m.status,'complete',pair.join(' / ')+' '+(m.summary?.reason??'unsettled'));
  assert.ok(!m.recordLimited&&!m.arena.eventOverflow);
  const saved=r.replay(players[0],id),size=validateReplayRecord(saved);
  const reader=createReplayFrameReader(saved);
  assert.equal(m.recordMetrics.workingSerializedBytes,size.workingBytes);
  assert.ok(reader.workingBytes<=REPLAY_CODEC_LIMITS.recordBytes);
  const sim=createArena(saved.snapshot.frozenBuilds,options),events=[];
  let frame,last;
  for(let j=0;j<reader.length;j++){
    frame=await reader.get(j);
    assert.ok(reader.cachedFrames<=REPLAY_CODEC_LIMITS.cachedFrames);
    assert.equal(frame.tick,j?Math.min(last+6,m.arena.tick):0);
    while(sim.tick<frame.tick&&!sim.done){
      stepArena(sim);
      assert.ok(!sim.eventOverflow);
      for(const event of sim.tickEvents){assert.equal(event.seq,events.length+1);events.push(event);}
    }
    const expected=arenaSnapshot(sim,{sinceTick:last});
    expected.events=[];
    assert.equal(JSON.stringify(frame),JSON.stringify(expected),pair.join('/')+' frame '+j);
    last=frame.tick;
  }
  assert.equal((await reader.get(0)).tick,0);
  assert.deepEqual(await reader.get(reader.length-1),frame);
  reader.close();
  assert.ok(frame.done&&sim.done);
  assert.equal(saved.events.length,m.arena.seq);
  assert.equal(JSON.stringify(events),JSON.stringify(saved.events));
  assert.deepEqual(frame.outcome,sim.outcome);
  assert.equal(saved.summary.winnerId,sim.outcome.winnerId);
  assert.equal(saved.summary.reasonCode,sim.outcome.reason);
  const finalHash=digest(JSON.stringify({frame,events,outcome:sim.outcome}));
  assert.equal(saved.finalHash,finalHash);
  return {pair,seed,unchangedPair:pair.every(k=>!changes.includes(k)),ticks:sim.tick,
    winner:pair[players.findIndex(p=>p.id===sim.outcome.winnerId)],reason:sim.outcome.reason,
    frames:saved.frames.length,events:events.length,eventBytes:replayJsonBytes(events),
    packedRecordBytes:size.bytes,workingBytes:size.workingBytes,archiveBytes:r.records.get(id).bytes.length,
    maxDecodedFrameBytes:size.maxFrameBytes,finalHash};
}
const records=[];
for(let i=0;i<jobs.length;i++)records.push(await record(i));
const sum=k=>records.reduce((total,r)=>total+r[k],0);
const bytes={};
for(const key of ['eventBytes','packedRecordBytes','workingBytes','archiveBytes','maxDecodedFrameBytes']){
  const values=records.map(r=>r[key]).sort((a,b)=>a-b);
  bytes[key]={min:values[0],mean:Math.round(sum(key)/records.length),max:values.at(-1)};
}
const summary={...SIGNATURE_META,level:23,jobs:jobs.length,matches:records.length,
  unchangedPairs:records.filter(r=>r.unchangedPair).length,frames:sum('frames'),events:sum('events'),
  invalid:0,mismatches:0,overflows:0,workingLimit:REPLAY_CODEC_LIMITS.recordBytes,bytes};
const dir='docs/evidence-v3.15.0';
mkdirSync(dir,{recursive:true});
writeFileSync(dir+'/records.json',JSON.stringify({summary,records},null,2)+'\n');
console.log(summary);
