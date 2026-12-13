import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {deflateSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {Room} from '../tools/connected-room.js';
import {RANKING_RULES} from '../apps/server/ranking.js';
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
import {REPLAY_FRAME_ENCODING,REPLAY_CODEC_LIMITS,createReplayFrameReader,validateReplayRecord} from '../packages/replay/frame-codec.js';

const fixtures=JSON.parse(await fs.readFile(new URL('./fixtures/replay-record-v24.json',import.meta.url),'utf8'));
const frame=tick=>({id:'fixture',tick,balls:[],objects:[],events:[],done:false});
const record=(frames=[frame(0),frame(6),frame(12)])=>({frameEncoding:REPLAY_FRAME_ENCODING,frames:frames.map(packFrame),events:[]});
const jsonPack=(text,tick=0,byteLength=Buffer.byteLength(text))=>({tick,byteLength,data:deflateSync(text).toString('base64')});

for(const fixture of fixtures)test(`historical stress seed ${fixture.seed} records the new ruleset exactly within unchanged budgets`,()=>{
 const room=new Room('240241',0),people=fixture.builds.map((b,i)=>{const p=room.add(b.name);room.students.delete(p.id);p.id=b.id;room.students.set(p.id,p);return p;});room.startQuiz(0);room.advance(0);room.advance(0);
 for(const [i,p]of people.entries())room.dispatch(p,{type:'queue',slotId:0,instanceId:p.inventory.slots[0].instanceId,buildRevision:p.inventory.slots[0].revision,runId:room.runId,commandId:'queue'+i},0);
 const ranking=room.ranking,m=[...ranking.active.values()][0];ranking.active.delete(m.id);Object.assign(m,{id:fixture.matchId,seed:fixture.seed,builds:structuredClone(fixture.builds),arena:createArena(fixture.builds,{id:fixture.matchId,seed:fixture.seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400}),frames:[],events:[],lastSeq:0,rawBytes:8192,storageBytes:8192,maxDecodedFrameBytes:0});ranking.active.set(m.id,m);room.teacher.focus=m.id;for(const p of people)p.currentMatch=m.id;ranking.recordFrame(m);
 const original=createArena(fixture.builds,{id:fixture.matchId,seed:fixture.seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400}),frames=[],events=[];
 const capture=()=>{if(frames.at(-1)?.tick===original.tick)return;const f=arenaSnapshot(original);f.events=[];frames.push(f);};capture();
 while(!original.done){stepArena(original);events.push(...original.tickEvents.map(e=>structuredClone(e)));if(original.tick%6===0||original.done)capture();}
 while(ranking.active.size)ranking.tick(ranking.lastAt+100);
 const replay=ranking.replay(people[0],m.id);assert.equal(replay.summary.status,'complete');assert.equal(replay.unavailableReason,undefined);assert.equal(replay.frameEncoding,REPLAY_FRAME_ENCODING);assert.equal(replay.frames.length,frames.length);assert.deepEqual(replay.events,JSON.parse(JSON.stringify(events)));
 for(let i=0;i<frames.length;i++)assert.deepEqual(unpackFrame(replay.frames[i]),JSON.parse(JSON.stringify(frames[i])));
 const hash=createHash('sha256').update(JSON.stringify({frame:frames.at(-1),events,outcome:original.outcome})).digest('hex');assert.equal(replay.finalHash,hash);assert.equal(replay.summary.finalHash,hash);
 assert.ok(validateReplayRecord(replay).workingBytes<=RANKING_RULES.maxRecordBytes);assert.ok(ranking.recordBytes<RANKING_RULES.maxRecordBytes);assert.equal(m.lastSeq,m.arena.seq);assert.equal(m.recordLimited,false);assert.ok(people.every(p=>p.achievements.matches===1));
});

test('actual archived v2.4 frames decode without rerunning new physics and retain both frozen original hashes',async()=>{
 // Generated once from the immutable main commit noted in this fixture. Unlike
 // the new-match tests above, playback never calls either version's simulator.
 const archived=JSON.parse(gunzipSync(await fs.readFile(new URL('./fixtures/replay-original-v24.json.gz',import.meta.url)),{maxOutputLength:8*1024*1024}));
 assert.equal(archived.baseline,'64d733f56c96801866ef5632037c803b554e7806');
 for(const [i,record] of archived.records.entries()){
  assert.equal(record.rulesetVersion,'2.4.0');assert.equal(record.frames.length,401);assert.ok(8192+Buffer.byteLength(JSON.stringify(record.events))+record.frames.reduce((sum,f)=>sum+f.byteLength,0)>RANKING_RULES.maxRecordBytes);
  const reader=createReplayFrameReader(record);let final;
  for(let index=0;index<record.frames.length;index++){final=await reader.get(index);assert.deepEqual(final,unpackFrame(record.frames[index]));assert.ok(reader.cachedFrames<=2);}
  const hash=createHash('sha256').update(JSON.stringify({frame:final,events:record.events,outcome:record.outcome})).digest('hex');assert.equal(hash,fixtures[i].originalHash);assert.equal(hash,record.finalHash);reader.close();
 }
});

test('shared browser reader restores exact frames with native deflate and retains at most two decoded frames',async()=>{
 const r=record(),reader=createReplayFrameReader(r);for(let i=0;i<3;i++){assert.deepEqual(await reader.get(i),frame(i*6));assert.ok(reader.cachedFrames<=2);}assert.equal(reader.cachedFrames,2);reader.releaseExcept(2);assert.equal(reader.cachedFrames,1);reader.releaseExcept(-1);assert.equal(reader.cachedFrames,0);reader.close();await assert.rejects(reader.get(0),/닫힌/);
});

test('third decode evicts before inflation; close aborts pending decode and never repopulates cache',async()=>{
 let gate,signal,reader;reader=createReplayFrameReader(record(),{inflate:async(encoded,options)=>{signal=options.signal;if(encoded.tick===12){assert.equal(reader.cachedFrames,1);await new Promise(resolve=>gate=resolve);}return unpackFrame(encoded);}});
 await reader.get(0);await reader.get(1);const pending=reader.get(2);await new Promise(resolve=>setImmediate(resolve));reader.close();assert.equal(signal.aborted,true);gate();await assert.rejects(pending,/닫힌/);assert.equal(reader.cachedFrames,0);
});

test('legacy server full frames and explicitly trusted local practice preserve their original objects',async()=>{
 const old={frames:[frame(0),frame(6)],events:[]};const reader=createReplayFrameReader(old);assert.equal(await reader.get(1),old.frames[1]);reader.close();
 const practice={practice:true,frames:Array.from({length:801},(_,i)=>frame(i*3)),events:[]};assert.throws(()=>createReplayFrameReader(practice),/기록 개수/);assert.throws(()=>validateReplayRecord(practice),/기록 개수/);
 const local=createReplayFrameReader(practice,{allowLocalPractice:true});assert.equal(await local.get(800),practice.frames[800]);local.close();
});

test('malformed encoding, base64, tick order, count and declared sizes reject before unbounded decompression',async()=>{
 for(const mutate of [r=>r.frameEncoding='unknown',r=>r.frames[0].data='!AAA',r=>r.frames[0].tick=-1,r=>r.frames[0].tick=.5,r=>r.frames[1].tick=0,r=>r.frames[1].tick=2401,r=>r.frames[0].byteLength=2*1024*1024,r=>r.frames=Array.from({length:403},(_,i)=>packFrame(frame(i)))]){const r=record();mutate(r);assert.throws(()=>createReplayFrameReader(r),/기록|프레임|base64|복원/);}
 for(const adjust of [-1,1]){const r=record();r.frames[0].byteLength+=adjust;const reader=createReplayFrameReader(r);await assert.rejects(reader.get(0),/크기/);reader.close();}
 const r=record();r.frames[0].data='AAAA';const reader=createReplayFrameReader(r);await assert.rejects(reader.get(0));reader.close();
});

test('compressed bombs, prototype keys, nonfinite values and oversized working sets are refused',async()=>{
 for(const text of ['x'.repeat(300000),' {"tick":0,"balls":[],"objects":[],"events":[],"__proto__":{}}','{"tick":0,"balls":[],"objects":[],"events":[],"value":1e309}']){
  const packed=jsonPack(text,0,text[0]==='x'?64:Buffer.byteLength(text)),r={frameEncoding:REPLAY_FRAME_ENCODING,frames:[packed],events:[]};const reader=createReplayFrameReader(r);await assert.rejects(reader.get(0));assert.throws(()=>unpackFrame(packed));reader.close();
 }
 const r=record();r.events=[JSON.parse('{"constructor":{}}')];assert.throws(()=>createReplayFrameReader(r),/객체 키/);
 const big=record();big.events=[{text:'x'.repeat(REPLAY_CODEC_LIMITS.recordBytes)}];assert.throws(()=>createReplayFrameReader(big),/메모리/);
});

test('missing native decompression support gives an explicit unsupported-browser message',async()=>{
 const saved=globalThis.DecompressionStream;globalThis.DecompressionStream=undefined;try{const reader=createReplayFrameReader(record());await assert.rejects(reader.get(0),/브라우저.*지원하지/);reader.close();}finally{globalThis.DecompressionStream=saved;}
});

function finishedAtOneTick(){
 const room=new Room('240242',0),people=[room.add('A'),room.add('B')];room.startQuiz(0);room.advance(0);room.advance(0);
 for(const [i,p]of people.entries())room.dispatch(p,{type:'queue',slotId:0,instanceId:p.inventory.slots[0].instanceId,buildRevision:p.inventory.slots[0].revision,runId:room.runId,commandId:'queue'+i},0);
 const ranking=room.ranking,m=[...ranking.active.values()][0],[b,q]=m.arena.balls;q.hp=1;m.arena.pending.push({target:q,source:b,kind:'fixture-impact',power:10,nx:1,ny:0,x:q.x,y:q.y,attackId:'final-frame-fixture',reactive:true});stepArena(m.arena);assert.ok(m.arena.done);assert.equal(m.arena.tick,1);ranking.recordEvents(m);return {ranking,m,people};
}
test('non-cadence final frame is budgeted before completed status or Elo',()=>{
 const {ranking,m,people}=finishedAtOneTick();m.storageBytes=RANKING_RULES.maxRecordBytes-2*m.maxDecodedFrameBytes-1;ranking.settle(m);
 const replay=ranking.replay(people[0],m.id);assert.equal(replay.summary.status,'void');assert.match(replay.unavailableReason,/상한/);assert.ok(people.every(p=>p.rating===1000&&p.achievements.matches===0));assert.equal(replay.summary.winnerId,null);
});
test('actual summary metadata is included before awarding Elo; overflow preserves prefix but explicitly voids the replay',()=>{
 const {ranking,m,people}=finishedAtOneTick(),hit=m.events.find(e=>e.type==='hit'&&e.damage>0);
 // Synthetic future-record stress: a bounded original event list whose
 // duplicated summary event IDs would overflow the complete wire record.
 m.events=Array.from({length:500},(_,i)=>({...hit,seq:i+1,eventId:'event-'+i+'x'.repeat(2000)}));m.lastSeq=500;m.storageBytes=8192+Buffer.byteLength(JSON.stringify(m.frames))+Buffer.byteLength(JSON.stringify(m.events));ranking.settle(m);
 const replay=ranking.replay(people[0],m.id);assert.equal(replay.summary.status,'void');assert.equal(replay.events.length,500);assert.match(replay.unavailableReason,/상한/);assert.ok(validateReplayRecord(replay).workingBytes<=RANKING_RULES.maxRecordBytes);assert.ok(people.every(p=>p.rating===1000&&p.achievements.matches===0));
});
