// Independent paired control. Both fighters take the same card and keep the
// same pre-23 choices, seat, arena and seed. Never modify the live roster.
import assert from 'node:assert/strict';
import {signaturePreset} from '../../packages/content/signature-build.js';
import {createArena,stepArena} from '../../packages/sim/arena.js';
import {SIGNATURE_CLASSES} from '../../packages/content/signature-v3.js';

const ids=Object.keys(SIGNATURE_CLASSES),endings=['aa','ab','ac','ba','bb','bc'];
const targets=['sig_pure_basic','sig_taichi','blade','sig_one_punch'];
const stats={};
for(const [i,cls] of targets.entries()){
  const result=stats[cls]={};
  for(let j=0;j<ids.length;j++)if(ids[j]!==cls)for(let k=0;k<3;k++){
    const seed=84231000+i*100+j*3+k;
    for(const pick of [null,'a','b','c']){
      const builds=[cls,ids[j]].map((id,p)=>{
        const choices=endings[(j+k*2+i+3*p)%6];
        const prefix=['bcacbb','ababcb','cbccaa'][(p+k+j)%3];
        return {...signaturePreset(id,19,prefix+choices[1],choices[0],pick?3:2,pick),name:id,id};
      });
      const r=result[pick??'lv22']??={matches:0,wins:0,ko:0};
      for(const pair of [builds,[...builds].reverse()]){
        const a=createArena(pair,{seed,id:'control',mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
        while(!a.done)stepArena(a);
        assert.ok(a.tick<=2400&&pair.some(b=>b.id===a.outcome.winnerId));
        r.matches++;r.wins+=Number(a.outcome.winnerId===cls);r.ko+=Number(a.outcome.reason==='ko');
      }
    }
  }
  for(const v of Object.values(result)){
    assert.equal(v.matches,150);
    v.winPct=+(100*v.wins/v.matches).toFixed(2);
  }
}
console.log(JSON.stringify(stats,null,2));
