// Compare against a clean v3.21.0 source tree (git archive 1c93a88).
// Only the old engine *writes* a replay. The new engine never simulates its frames.
import {strict as assert} from 'node:assert';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createReplayFrameReader,REPLAY_FRAME_ENCODING} from '../packages/replay/frame-codec.js';
import {randomStream} from '../packages/sim/random.js';

const base=process.argv[2],out='docs/evidence-v3.22.0';
if(!base)throw new Error('Expected a v3.21.0 checkout path');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
async function load(dir){
  const mod=p=>import(pathToFileURL(resolve(dir,'packages/content',p+'.js')));
  return {...await mod('signature-v3'),...await mod('signature-build'),
    ...await mod('signature-economy'),...await mod('signature-stats')};
}
const old=await load(base),live=await load('.');
assert.equal(old.SIGNATURE_VERSION,'3.21.0');
assert.equal(live.SIGNATURE_VERSION,'3.22.0');
const jobs=Object.keys(old.SIGNATURE_CLASSES);
assert.deepEqual(jobs,Object.keys(live.SIGNATURE_CLASSES));
assert.deepEqual(old.SIGNATURE_HIDDEN_CLASSES,live.SIGNATURE_HIDDEN_CLASSES);
assert.deepEqual(old.SIGNATURE_ECONOMY,live.SIGNATURE_ECONOMY);
const report={before:old.SIGNATURE_VERSION,after:live.SIGNATURE_VERSION,profiles:0,offers:0,rerolls:0,upgrades:0,hidden:0,changed:[]};
const profile=(api,b)=>{
  const {element,...stats}=api.signatureProfile(b.classId,b.level,b);
  return [stats,api.signatureStats(b.classId,b.level,{},b.prestige,b)];
};
for(const id of jobs){
  if(old.signaturePreset(id,1).element!==live.signaturePreset(id,1).element)report.changed.push(id);
  for(let lv=2;lv<=23;lv++)for(const pick of 'abc'){
    const preset=api=>api.signaturePreset(id,Math.min(lv-1,19),pick,pick==='c'?'b':'a',Math.max(0,lv-20),lv===23?pick:null);
    assert.deepEqual(profile(old,preset(old)),profile(live,preset(live)));
    report.profiles++;
  }
}
assert.equal(report.changed.length,24);
function trial(api,seed,fresh){
  const random=randomStream(seed);
  const b={...(fresh?api.initialSignature():api.signaturePreset('sig_rail',3)),
    instanceId:'test',generation:1,slotId:0,tickets:40};
  let n=0;
  const act=(type,params={})=>api.signatureAction(b,{type,commandId:type,...api.signatureRef(b),resultId:b.lastForge?.resultId,...params},
    b.lastForge?.readyAt??0,{draw:random,unique:()=>String(++n),candidateDraw:random});
  act('enhance',{protect:false,quote:api.signatureQuote(b)});
  const result={tickets:b.tickets,level:b.level,refund:b.lastResetRefund,paid:b.investedTickets,
    success:b.lastForge.success,initial:b.classOffer?.candidates,hidden:b.hiddenOffer};
  if(b.classOffer){
    act('ackForge');act('rerollClass');result.reroll=b.classOffer.candidates;
  }
  return result;
}
for(let seed=322000;seed<322512;seed++)for(const fresh of [true,false]){
  const actual=trial(live,seed,fresh);
  assert.deepEqual(actual,trial(old,seed,fresh));
  report.upgrades++;
  if(actual.initial)report.offers++;
  if(actual.reroll)report.rerolls++;
  if(actual.hidden)report.hidden++;
}
assert.ok(report.hidden&&report.rerolls);
const {createArena,stepArena,arenaSnapshot}=await import(pathToFileURL(resolve(base,'packages/sim/arena.js')));
const {packFrame,unpackFrame}=await import(pathToFileURL(resolve(base,'apps/server/replay-record.js')));
const builds=['sig_judge','sig_rail','scrap_mech','sig_paint'].map((id,i)=>({...old.signaturePreset(id,19),id:'p'+i,name:'P'+i}));
const a=createArena(builds,{id:'archive-322',mode:'duo',duoParty:true,seed:432229});
const frames=[];
for(;;){
  if(a.tick%120===0||a.done)frames.push(packFrame({...arenaSnapshot(a),events:[]}));
  if(a.done)break;
  stepArena(a);
}
const excerpt=[frames[0],frames[frames.length>>1],frames.at(-1)];
const record={frameEncoding:REPLAY_FRAME_ENCODING,snapshot:old.SIGNATURE_META,frames:excerpt,events:[],
  frameHashes:excerpt.map(f=>hash(unpackFrame(f)))};
const reader=createReplayFrameReader(record);
try{
  for(const i of [1,2,0,1]){
    const frame=await reader.get(i);
    assert.equal(hash(frame),record.frameHashes[i]);
    assert.deepEqual(frame.balls.map(b=>b.element),['light','neutral','earth','neutral']);
  }
}finally{reader.close();}
report.replay={seek:[1,2,0,1],ticks:excerpt.map(f=>f.tick),hashes:record.frameHashes};
mkdirSync(out,{recursive:true});
writeFileSync(out+'/rev26-frames.json',JSON.stringify(record)+'\n');
writeFileSync(out+'/compatibility.json',JSON.stringify(report,null,2)+'\n');
console.log(report);
