import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {measuredCombatSource} from './presentation-equivalence-v24.mjs';

// The transport codec is not a simulator dependency. Later presentation-only
// prose edits are separately enumerated and exactly reverted for comparison.
// Reuse requires matching every measured byte, not matching version strings.
const expected='68c93e02ae1ec74b0d41769456fcad98c140b5ac83f203c20e8c5f308f0e6631';
const equivalence=await measuredCombatSource(),combat=equivalence.measured;
assert.equal(combat.sha256,expected);assert.equal(combat.files,42);
const full=await sourceFingerprint('.'),reports=[];
for(const file of ['artifacts/v24-final-grid.json','artifacts/v24-final-heldout.json','artifacts/v24-final-levels.json','artifacts/v24-final-domains.json','artifacts/v24-final-gap.json','artifacts/v24-final-extremes.json','artifacts/v24-final-traits.json','artifacts/v24-rumble.json','artifacts/v24-gulper-final.json','artifacts/v24-pressure-experiment.json','docs/evidence-v2.4/domain-profiles-prepared.json']){
  const r=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(r.source.sha256,expected);assert.ok(r.sourceStable);reports.push({file,status:r.status??'MEASURED',source:r.source});
}
assert.equal((await sourceFingerprint('.')).sha256,full.sha256);
const result={status:'PASS',generatedAt:new Date().toISOString(),fullRuntime:full,currentCombatSource:equivalence.current,measuredCombatSource:combat,previousMeasuredSource:expected,byteIdenticalPreviouslyMeasuredFiles:false,exactDescriptionReversionMatchesMeasuredBytes:true,corrections:equivalence.corrections,reports,scope:equivalence.scope+' Only packages/replay (new read-only transport codec) is excluded from pure simulator evidence. Full server/browser checks include the codec and are rerun on the final runtime. This equivalence does not validate recording, networking, browser rendering or performance.'};
await fs.writeFile('docs/evidence-v2.4/analysis-source-equivalence.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({status:result.status,combat:combat.sha256,full:full.sha256}));
