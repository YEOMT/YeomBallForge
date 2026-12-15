// Read-only comparison with the v3.9.5 baseline, using the same armor-replay fixtures.
// The five version fields are normalized only in a copy of each frame for hashing.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createArena,stepArena,arenaSnapshot} from '../../packages/sim/arena.js';
import {signaturePreset} from '../../packages/content/signature-build.js';
import {RANKING_RULES} from '../../apps/server/ranking.js';

const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const load=name=>JSON.parse(readFileSync(new URL(name+'-replay.json',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const before=load('before'),after=load('after'),raw=[],normalized=[];
const {anchors,roster,patterns,levels}=before;
assert.equal(after.sha256.event,before.sha256.event);
assert.equal(after.sha256.result,before.sha256.result);
const {rulesetId,...tags}=before.version;
let count=0;
for(const [i,cls] of roster.entries())for(const [j,lv] of levels.entries()){
  const seed=393501+i*levels.length+j;
  for(const mirror of [false,true]){
    const builds=[cls,anchors[(i+j)%anchors.length]].map((id,side)=>{
      const k=i+j+side*3;
      return {...signaturePreset(id,Math.min(19,lv-1),patterns[k%patterns.length],k%2?'a':'b',Math.max(0,lv-20)),name:id,id:String(side)};
    });
    if(mirror)builds.reverse();
    const a=createArena(builds,{seed,id:'armor-'+seed,mode:'duel',outcomePolicy:'ranking',limitTicks:RANKING_RULES.recordMaxTicks});
    const frames=[],asOld=[];
    let previous=0;
    while(true){
      if(a.done||a.tick%before.perRun.ticksPerFrame===0){
        const frame=arenaSnapshot(a,{sinceTick:previous});
        frame.events=[];
        assert.equal(frame.rulesetId,rulesetId);
        for(const k of Object.keys(tags))assert.equal(frame[k],after.version[k]);
        frames.push(digest(frame));asOld.push(digest({...frame,...tags}));
        count++;previous=a.tick;
      }
      if(a.done)break;
      stepArena(a);
    }
    raw.push(digest(frames));normalized.push(digest(asOld));
  }
}
const report={duels:raw.length,frames:count,versionFields:Object.keys(tags),raw:digest(raw),normalized:digest(normalized)};
console.log(JSON.stringify(report,null,2));
assert.equal(report.raw,after.sha256.frame);
assert.equal(report.normalized,before.sha256.frame);
