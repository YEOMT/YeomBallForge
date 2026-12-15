import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {signatureProfile} from '../packages/content/signature-stats.js';
const old=await import(pathToFileURL(resolve(process.argv[2],'packages/content/signature-stats.js')));
const keys=['hpScale','mass','bodyPower','speed','kickFactor','kickBounce'];
const csv=[['build','area','transcend','oldZero','newZero',...keys.map(k=>'old_'+k),...keys].join(',')];
const zero=[0,0],id='sig_pure_basic',groups={};
for(let i=0;i<729;i++)for(const area of 'ab')for(const ult of 'abc'){
  const picks=[3,6,9,12,15,18].map((_,j)=>'abc'[Math.floor(i/3**j)%3]);
  const augmentPicks=Object.fromEntries([3,6,9,12,15,18].map((k,j)=>[k,picks[j]]));
  const build={augmentPicks,awakeningPick:area};
  const final={...build,augmentPicks:{...augmentPicks,20:ult}};
  const cut=[],values=[];
  for(const [index,f] of [old.signatureProfile,signatureProfile].entries()){
    const pre=f(id,19,build),post=f(id,19,final);
    const lost=keys.every(k=>pre[k]===post[k]);
    cut.push(+lost);zero[index]+=lost;
    values.push(...keys.map(k=>+post[k].toFixed(6)));
  }
  for(const lv of [3,6,9,12,15,16,18,19,20]){
    const fields=lv===19?[3,6,9,12,15,16,18]:[lv];
    for(const field of fields){
      const partial=structuredClone(final);
      if(field===16)delete partial.awakeningPick;else delete partial.augmentPicks[field];
      const stats=signatureProfile(id,lv-1,final),before=signatureProfile(id,lv-1,partial);
      assert.ok(keys.some(k=>before[k]!==stats[k]));
      groups[lv]=(groups[lv]||0)+1;
    }
  }
  csv.push([picks.join(''),area,ult,...cut,...values].join(','));
}
assert.deepEqual(zero,[239,0]);
writeFileSync(process.argv[3] ?? 'docs/evidence-v3.9.3/S1-growth.csv',csv.join('\n')+'\n');
console.log(JSON.stringify({rows:csv.length-1,zero,groups}));
