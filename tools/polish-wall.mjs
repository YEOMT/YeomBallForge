// Replay every observed unconverted first wall slam, using the same seeds.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';

const id='v3:mace:12:a';
const out=['mode,seed,swap,level,tick,eligible,capacityMiss,cooldown,waiting'];
for(const mode of ['fixed','fresh','20']){
  const prefix='artifacts/v341/after'+mode;
  const data=JSON.parse(readFileSync(prefix+'.json')).results;
  const keys=readFileSync(prefix+'.csv','utf8').trim().split(/\r?\n/).slice(1);
  for(const [idx,r] of data.entries()){
    const missed=Object.values(r.stat).find(b=>b.job==='mace'&&b.picks[12]==='a'&&!b.fired[id]&&b.slamTick<r.ticks);
    if(!missed)continue;
    const [lv,lv2,a,b,,swap,seed,p,q,d,e]=keys[idx].split(',');
    const builds=[{id:'p',name:'p',...signaturePreset(a,lv-1,p,d)},{id:'q',name:'q',...signaturePreset(b,lv2-1,q,e)}];
    if(+swap)builds.reverse();
    const arena=createArena(builds,{id:'augQA',seed:+seed,outcomePolicy:'ranking'});
    const counts={};
    arena.sig.monitor=(_,key,metric,n)=>{
      if(key===id)counts[metric]=(counts[metric]||0)+(n??1);
    };
    while(!arena.done)stepArena(arena);
    assert.equal(arena.tick,r.ticks);
    assert.equal(arena.outcome.winnerId,r.side);
    out.push([mode,seed,swap,lv,missed.slamTick,...['eligibleOpportunity','capacityMiss','cooldown','waiting'].map(k=>counts[k]||0)].join(','));
  }
}
writeFileSync('docs/evidence-v3.4.1/wall.csv',out.join('\n')+'\n');
console.log(out);
