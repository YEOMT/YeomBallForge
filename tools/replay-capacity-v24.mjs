import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {deflateSync,inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {Room} from '../tools/connected-room.js';
import {unpackFrame} from '../apps/server/replay-record.js';
import {validateReplayRecord} from '../packages/replay/frame-codec.js';
const input=process.env.RECORD_DIAGNOSTIC??'artifacts/v24-soak-record-diagnostic-2.json';
const cases=JSON.parse(await fs.readFile(input,'utf8')).audit.settlements.examples;
const source=await sourceFingerprint('.',{includePublic:false}),rows=[];
const bytes=x=>Buffer.byteLength(JSON.stringify(x));
for(const example of cases){
 const a=createArena(example.builds,{id:example.matchId,seed:example.seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400}),frames=[],events=[];
 const capture=()=>{if(frames.at(-1)?.tick===a.tick)return;const f=arenaSnapshot(a);f.events=[];frames.push(f);};capture();let lastSeq=0,oldBudget=8192,firstOverflow=null,maxFrameBytes=0;
 oldBudget+=bytes(frames[0]);
 while(!a.done){stepArena(a);for(const e of a.tickEvents){assert.equal(e.seq,lastSeq+1);lastSeq=e.seq;events.push(structuredClone(e));oldBudget+=bytes(e);if(oldBudget>2*1024*1024&&!firstOverflow)firstOverflow={tick:a.tick,kind:'events',bytes:oldBudget};}
  if(a.tick%6===0||a.done){capture();oldBudget+=bytes(frames.at(-1));if(oldBudget>2*1024*1024&&!firstOverflow)firstOverflow={tick:a.tick,kind:'frame',bytes:oldBudget};}
 }
 const encoded=frames.map(frame=>{const json=JSON.stringify(frame),buffer=deflateSync(json,{level:1});assert.equal(inflateSync(buffer).toString(),json);maxFrameBytes=Math.max(maxFrameBytes,Buffer.byteLength(json));return {tick:frame.tick,byteLength:Buffer.byteLength(json),data:buffer.toString('base64')};});
 const originalHash=createHash('sha256').update(JSON.stringify({frame:frames.at(-1),events,outcome:a.outcome})).digest('hex');
 const room=new Room('240243',0),people=example.builds.map(b=>{const p=room.add(b.name);room.students.delete(p.id);p.id=b.id;room.students.set(p.id,p);return p;});room.startQuiz(0);
 for(const [i,p]of people.entries())room.dispatch(p,{type:'queue',slotId:0,instanceId:p.inventory.slots[0].instanceId,buildRevision:p.inventory.slots[0].revision,runId:room.runId,commandId:'queue'+i},0);
 const ranking=room.ranking,m=[...ranking.active.values()][0];ranking.active.delete(m.id);Object.assign(m,{id:example.matchId,seed:example.seed,builds:structuredClone(example.builds),arena:createArena(example.builds,{id:example.matchId,seed:example.seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400}),frames:[],events:[],lastSeq:0,rawBytes:8192,storageBytes:8192,maxDecodedFrameBytes:0});ranking.active.set(m.id,m);room.teacher.focus=m.id;for(const p of people)p.currentMatch=m.id;ranking.recordFrame(m);
 while(ranking.active.size)ranking.tick(ranking.lastAt+100);
 const replay=ranking.replay(people[0],m.id);assert.equal(replay.summary.status,'complete');assert.equal(replay.finalHash,originalHash);assert.deepEqual(replay.events,JSON.parse(JSON.stringify(events)));assert.equal(replay.frames.length,frames.length);for(let i=0;i<frames.length;i++)assert.deepEqual(unpackFrame(replay.frames[i]),JSON.parse(JSON.stringify(frames[i])));
 const budget=validateReplayRecord(replay);
 rows.push({matchId:example.matchId,seed:example.seed,builds:example.builds,firstOverflow,finalTick:a.tick,outcome:a.outcome,frames:frames.length,events:events.length,lastSeq,rawFrameBytes:bytes(frames),rawEventBytes:bytes(events),rawTotalBytes:oldBudget,maxFrameBytes,encodedFrameBytes:bytes(encoded),encodedContentBytes:bytes({frames:encoded,events}),originalHash,retainedOriginalHash:replay.finalHash,allOriginalFramesEqual:true,allOriginalEventsEqual:true,server:{status:replay.summary.status,recordMetrics:m.recordMetrics,retainedDeflateBytes:ranking.records.get(m.id).bytes.length,budget},fullJsonDeflateBytes:deflateSync(JSON.stringify({frames,events}),{level:1}).length});
}
const sourceAfter=await sourceFingerprint('.',{includePublic:false});assert.equal(sourceAfter.sha256,source.sha256);
const report={status:'PASS',scope:'Exact failed local-soak seed/build/ID replay through actual patched server storage and settlement, with every original frame/event/hash compared to uninterrupted authority. Accelerated functional diagnostic during parallel analysis, not a performance claim.',source,sourceAfter,sourceStable:true,input,rows};
await fs.writeFile(process.env.RECORD_CAPACITY_OUT??'artifacts/v24-replay-capacity-final.json',JSON.stringify(report,null,2));console.log(JSON.stringify(rows.map(({builds,...r})=>r),null,2));
