// Play full duels with legal presets. Count server activations separately
// from damage. A shield or trajectory correction does not create a hit.
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES,SIGNATURE_AUGMENTS} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
const ids=Object.keys(SIGNATURE_CLASSES);
const traces=new Map(SIGNATURE_AUGMENTS.filter(p=>p.level<20).map(({id})=>[id,{id,equipped:0,activeMatches:0,activations:0,hits:0}]));
const build=(id,cls,pattern)=>({...signaturePreset(cls,18,pattern,pattern==='b'?'b':'a'),id,name:id});
let matches=0;
for(let r=0;r<3;r++)for(const [ix,c] of ids.entries())for(const d of 'abc'){
  const other=ids[(ix+r*2+5)%ids.length];
  const seed=3300+r*ids.length+ix;
  const duel=createArena([build('a',c,d),build('b',other,d)],{seed,id:'signature-coverage',outcomePolicy:'ranking'});
  matches++;
  for(const p of duel.balls)for(const active of p.sig.picks)traces.get(active.id).equipped++;
  const seen=new Set();
  while(!duel.done){
    stepArena(duel);
    for(const e of duel.tickEvents){
      const trace=traces.get(e.abilityId);
      if(!trace)continue;
      if(e.type==='signature'&&e.kind==='augment'){
        trace.first??={seed,left:c,right:other,side:e.sourceId,tick:e.tick};
        trace.activations++;seen.add(trace);
      }
      if(e.type==='hit'&&e.damage>0)trace.hits++;
    }
  }
  for(const trace of seen)trace.activeMatches++;
}
const rows=[...traces.values()];
assert.equal(rows.length,306);
assert.ok(rows.every(r=>r.equipped===6));
const missing=rows.filter(row=>!row.activations).map(row=>row.id);
const report={matches,level:19,patterns:['a','b','c'],observed:rows.length-missing.length,missing,
  scope:'Three opponents per side and fixed direction. No forced events or RNG overrides. hits counts positive direct signature hits. Movement, shielding and changes to a base object need not create a separate hit.',rows};
await mkdir('docs/evidence-v3.2',{recursive:true});
await writeFile('docs/evidence-v3.2/augment-natural.json',JSON.stringify(report,null,2)+'\n');
console.log('matches',matches,'activated',report.observed,'not observed',missing);
