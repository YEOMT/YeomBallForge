// Capture actual server frames. No tuning overrides, fixture placement or client damage.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES,SIGNATURE_META} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';
import {REPLAY_FRAME_ENCODING,validateReplayRecord} from '../packages/replay/frame-codec.js';
import {attackName} from '../packages/sim/attack-names.js';
const dir=process.argv[2]||'artifacts/v391/replays';
mkdirSync(dir,{recursive:true});
const proof=[];
const abilities={
  sig_brawler:'brawler-fist',sig_taichi:'taichi-counter',sig_rail:'rail-ram',
  sig_bomb:'bomb-blast',sig_one_punch:'punch-contact',sig_balloon:'balloon-contact',sig_warlord:'grab-release'
};
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
for(const [classId,kind] of Object.entries(abilities)){
  const opponent=classId==='sig_bomb'?'sig_balloon':'sig_bomb';
  const builds=[classId,opponent].map((k,i)=>({...signaturePreset(k,19,i?'abc':'abcabca',i?'b':'a',2),
    id:String(i),name:SIGNATURE_CLASSES[k].n[0]}));
  let tick,seed=390;
  const start=()=>createArena(builds,{id:'replay-'+classId,seed,outcomePolicy:'ranking'});
  for(;!tick&&seed<480;seed++){
    const a=start();let retake=false;
    while(!a.done&&a.tick<850&&!tick){
      stepArena(a);
      if(a.tickEvents.some(e=>e.kind==='bomb-retake'))retake=true;
      if(a.tick<90)continue;
      const event=a.tickEvents.find(e=>e.sourceId==='0'&&e.type==='hit'&&e.kind===kind&&e.damage>0);
      if(!event)continue;
      if(classId==='sig_bomb'&&!retake&&seed<409)continue;
      if(classId==='sig_brawler'&&!event.final&&seed<402)continue;
      tick=event.tick;
    }
  }
  assert.ok(tick,kind);seed--;
  const a=start(),twin=start();
  const frames=[],events=[],stream=createHash('sha256');
  for(;;){
    if(a.tick%6===0||a.done){
      const frame={...arenaSnapshot(a,{sinceTick:frames.at(-1)?.tick??-1}),events:[]};
      const packed=packFrame(frame),restored=unpackFrame(packed);
      assert.equal(digest(frame),digest(restored));
      stream.update(JSON.stringify(restored));
      frames.push(packed);
    }
    if(a.done)break;
    stepArena(a);stepArena(twin);
    assert.equal(digest(a.tickEvents),digest(twin.tickEvents));
    events.push(...a.tickEvents);
  }
  assert.deepEqual(a.outcome,twin.outcome);assert.deepEqual(a.results,twin.results);
  const attack=events.find(e=>e.sourceId==='0'&&e.type==='hit'&&e.kind===kind&&e.tick===tick);
  assert.ok(attack);assert.notEqual(attackName(attack,builds),'기타 피해');
  const final=unpackFrame(frames.at(-1));
  const record={frameEncoding:REPLAY_FRAME_ENCODING,frames,events,matchId:a.id,
    snapshot:{...SIGNATURE_META,seed,frozenBuilds:builds},summary:{results:a.results,winnerId:a.outcome.winnerId,
      participants:builds.map(({id,name})=>({id,name})),durationTicks:a.tick,reasonCode:a.outcome.reason},
    finalHash:digest({frame:final,events,outcome:final.outcome})};
  const {bytes,workingBytes}=validateReplayRecord(record);
  writeFileSync(join(dir,classId+'.json.gz'),gzipSync(JSON.stringify(record)));
  proof.push({classId,revision:a.abilityRevision,kind,seed,tick,damage:attack.damage,name:attackName(attack,builds),frames:frames.length,
    frameSHA:stream.digest('hex'),events:events.length,eventSHA:digest(events),duration:a.tick,winner:a.outcome.winnerId,
    bytes,workingBytes,finalHash:record.finalHash});
  console.log(classId,tick,seed,bytes);
}
writeFileSync(join(dir,'index.json'),JSON.stringify(proof,null,2)+'\n');

// Prove that the actual committed v3.9.0 expansion replays retain their
// events, frame data and winner. Never run a past arena through today's rules.
const archive='docs/evidence-v3.9.0/replays';
const oldProof=[];
for(const prev of JSON.parse(readFileSync(join(archive,'index.json')))){
  const record=JSON.parse(gunzipSync(readFileSync(join(archive,prev.classId+'.json.gz'))));
  validateReplayRecord(record);
  const stream=createHash('sha256');
  let frame;
  for(const stored of record.frames){
    frame=unpackFrame(stored);
    assert.equal(frame.abilityRevision,9);
    stream.update(JSON.stringify(frame));
  }
  assert.equal(stream.digest('hex'),prev.frameSHA);
  assert.equal(digest(record.events),prev.eventSHA);
  assert.equal(digest({frame,events:record.events,outcome:frame.outcome}),prev.finalHash);
  assert.equal(frame.outcome.winnerId,prev.winner);
  oldProof.push({classId:prev.classId,revision:frame.abilityRevision,frames:record.frames.length,
    events:record.events.length,winner:frame.outcome.winnerId,finalHash:prev.finalHash});
}
assert.equal(oldProof.length,7);
writeFileSync(join(dir,'archive-3.9.0.json'),JSON.stringify(oldProof,null,2)+'\n');

// Old records are never re-simulated by the viewer. Decode real frames with today's codec.
for(const root of process.argv.slice(3)){
  const path=pathToFileURL(resolve(root)).href;
  const old=await import(path+'/packages/sim/arena.js');
  const {signaturePreset:preset}=await import(path+'/packages/content/signature-build.js');
  const {packFrame:pack}=await import(path+'/apps/server/replay-record.js');
  const a=old.createArena(['portal','gravity'].map((k,i)=>({...preset(k,19),id:String(i),name:k})),{seed:389});
  const hash=createHash('sha256');let count=0;
  do{
    old.stepArena(a);
    if(a.tick%6===0||a.done){
      const snap=old.arenaSnapshot(a);snap.events=[];
      const restored=unpackFrame(pack(snap));
      assert.equal(digest(restored),digest(snap));
      hash.update(JSON.stringify(restored));count++;
    }
  }while(!a.done);
  writeFileSync(join(dir,'legacy-'+a.combatVersion+'.json'),JSON.stringify({revision:a.abilityRevision,version:a.combatVersion,frames:count,sha:hash.digest('hex'),winner:a.outcome.winnerId},null,2)+'\n');
}
