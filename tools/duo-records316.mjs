// Full server archive/reader round-trip including a second deterministic simulation.
import {Room} from '../apps/server/room.js';
import {RankingSession} from '../apps/server/ranking.js';
import {DUO_FRAME_INTERVAL,sealDuo} from '../apps/server/league316.js';
import {recordedFrames} from '../apps/server/replay-record.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {mkdir,writeFile} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const dir=process.argv[2]??'docs/evidence-v3.16.0';
const rows=[],hash=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
const room=new Room('123456',0,'signature-v3');
const league=new RankingSession(room,0);
for(const [index,classId] of Object.keys(SIGNATURE_CLASSES).entries()){
  const seed=316650+index,id='mirror'+seed;
  const builds=Array.from({length:4},(_,i)=>({...signaturePreset(classId,19,['abc','bca','cab','ccc'][i],i%2?'b':'a',3,'abca'[i]),
    id:'member'+i,name:'좌석'+i+'·독립된 기록 검증'}));
  const arena=createArena(builds,{mode:'duo',id,seed,limitTicks:2400,outcomePolicy:'ranking'});
  const m={arena,seed,builds,frames:[],events:[],lastSeq:0,storageBytes:8192,rawBytes:8192,maxDecodedFrameBytes:0};
  league.recordFrame(m);
  try{
    while(!arena.done){
      stepArena(arena);
      league.recordEvents(m,false);
      if(arena.tick%DUO_FRAME_INTERVAL===0||arena.done)league.recordFrame(m);
      if(m.recordLimited)throw Error(m.recordFailure??'record limit');
    }
    const {bytes,metrics}=sealDuo(league,m);
    const replay=JSON.parse(inflateSync(bytes));
    const copy=createArena(replay.snapshot.frozenBuilds,{id,seed,mode:'duo',duoParty:replay.snapshot.duoParty,outcomePolicy:'ranking',limitTicks:2400});
    let previous;
    const events=[];
    for(const frame of recordedFrames(replay.frames)){
      while(copy.tick<frame.tick){stepArena(copy);events.push(...copy.tickEvents);}
      const check=arenaSnapshot(copy,{sinceTick:previous});check.events=[];
      assert.equal(hash(frame),hash(check),'frame '+frame.tick);previous=frame.tick;
    }
    assert.equal(hash(events),hash(replay.events));
    assert.equal(hash(copy.outcome),hash(replay.summary.outcome));
    rows.push({classId,seed,ticks:arena.tick,winner:arena.outcome.winnerTeamId,reason:arena.outcome.reason,
      events:m.events.length,frames:m.frames.length,packedBytes:bytes.length,workingBytes:metrics.workingBytes,
      finalHash:replay.finalHash});
  }catch(e){
    rows.push({classId,seed,ticks:arena.tick,error:e.message,bytes:m.storageBytes});console.error(classId,arena.tick,e.message);
  }
}
const result={revision:room.versions.abilityRevision,level:23,interval:DUO_FRAME_INTERVAL,rows};
await mkdir(dir,{recursive:true});
await writeFile(dir+'/records.json',JSON.stringify(result,null,2)+'\n');
console.log(rows.length,'replays, largest working set',Math.max(...rows.map(r=>r.workingBytes??0)));
assert.equal(rows.filter(r=>r.error).length,0);
