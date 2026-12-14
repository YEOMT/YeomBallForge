// One-time fixture capture with v3.7.0 and v3.8.0 sources. Never import the
// current simulator here. Compare with hashes committed before the hotfix.
// node tools/roster-archive-v392.mjs artifacts/v380/base artifacts/v390/base
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';

const out='docs/evidence-v3.9.2/archive';
mkdirSync(out,{recursive:true});
const versions=['3.7.0','3.8.0'];
assert.equal(process.argv.length,4);
for(const [i,version] of versions.entries()){
  const root=pathToFileURL(resolve(process.argv[i+2])).href;
  const {createArena,stepArena,arenaSnapshot}=await import(root+'/packages/sim/arena.js');
  const {signaturePreset}=await import(root+'/packages/content/signature-build.js');
  const {packFrame}=await import(root+'/apps/server/replay-record.js');
  const {REPLAY_FRAME_ENCODING}=await import(root+'/packages/replay/frame-codec.js');
  const expected=JSON.parse(readFileSync('docs/evidence-v3.9.1/replays/legacy-'+version+'.json'));
  const builds=['portal','gravity'].map((k,j)=>({...signaturePreset(k,19),id:String(j),name:k}));
  const a=createArena(builds,{seed:389}),frames=[],events=[],hash=createHash('sha256');
  assert.equal(a.combatVersion,version);
  let frame;
  while(!a.done){
    stepArena(a);
    events.push(...a.tickEvents);
    if(a.tick%6===0||a.done){
      frame=arenaSnapshot(a);
      frame.events=[];
      frames.push(packFrame(frame));
      hash.update(JSON.stringify(frame));
    }
  }
  assert.equal(hash.digest('hex'),expected.sha);
  assert.equal(a.outcome.winnerId,expected.winner);
  const finalHash=createHash('sha256').update(JSON.stringify({frame,events,outcome:frame.outcome})).digest('hex');
  const record={frameEncoding:REPLAY_FRAME_ENCODING,frames,events,matchId:a.id,
    snapshot:{combatVersion:version,abilityRevision:a.abilityRevision,seed:389,frozenBuilds:builds},
    summary:{results:a.results,winnerId:a.outcome.winnerId,durationTicks:a.tick},finalHash};
  writeFileSync(out+'/'+version+'.json.gz',gzipSync(JSON.stringify(record)));
  console.log(version,frames.length,events.length,finalHash);
}
