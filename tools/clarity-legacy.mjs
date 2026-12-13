// Old simulation runs only to *produce* a synthetic old archive. Decode with
// the new browser codec. The reader is given no simulator, seed or fallback.
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createReplayFrameReader} from '../packages/replay/frame-codec.js';

const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const result=[];
for(const [tree,width,revision] of [[process.argv[2],232,4],['.',240,5]]){
 const load=p=>import(pathToFileURL(resolve(tree,'packages',p+'.js')));
 const {signaturePreset}=await load('content/signature-build');
 const {SIGNATURE_META}=await load('content/signature-v3');
 const {createArena,stepArena,arenaSnapshot}=await load('sim/arena');
 const {encodeReplayFrame,REPLAY_FRAME_ENCODING}=await load('replay/frame-codec');
 const builds=['gravity','muhahan'].map((id,i)=>({id,name:'QA'+i,...signaturePreset(id,17,'aaaaaa','a')}));
 const arena=createArena(builds,{id:'sample',seed:11223,outcomePolicy:'ranking'});
 const record={frameEncoding:REPLAY_FRAME_ENCODING,frames:[],events:[]},hashes=[];
 function save(){
  const frame=arenaSnapshot(arena);
  frame.events=[];hashes.push(hash(frame));
  record.frames.push(encodeReplayFrame(frame,text=>deflateSync(text).toString('base64')));
 }
 save();
 while(!arena.done){
  stepArena(arena);
  record.events.push(...structuredClone(arena.tickEvents));
  if(arena.tick%6===0||arena.done)save();
 }
 const reader=createReplayFrameReader(JSON.parse(JSON.stringify(record)));
 let peak=0;
 for(const i of [...hashes.keys(),0,5,1,hashes.length-1]){
  const frame=await reader.get(i);
  assert.equal(frame.abilityRevision,revision);
  assert.equal(frame.width,width);assert.equal(frame.height,width);
  assert.equal(hash(frame),hashes[i]);
  peak=Math.max(peak,reader.cachedFrames);assert.ok(peak<=2);
 }
 result.push({version:SIGNATURE_META.buildVersion,width,revision,frames:reader.length,peak,workingBytes:reader.workingBytes,
  events:record.events.length,framesSHA256:hash(hashes),eventsSHA256:hash(record.events)});
 reader.close();
}
const build=JSON.parse(readFileSync('package.json')).version;
const dist=await import('../dist/packages/content/signature-v3.js');
const {SIGNATURE_META}=await import('../packages/content/signature-v3.js');
assert.deepEqual(SIGNATURE_META,dist.SIGNATURE_META);
assert.equal(build,SIGNATURE_META.buildVersion);
assert.ok(readFileSync('dist/config.js','utf8').includes(JSON.stringify(build)));
mkdirSync('docs/evidence-v3.4',{recursive:true});
writeFileSync('docs/evidence-v3.4/legacy.json',JSON.stringify({build,result},null,2)+'\n');
console.table(result.map(({version,frames,peak,workingBytes})=>({version,frames,peak,workingBytes})));
