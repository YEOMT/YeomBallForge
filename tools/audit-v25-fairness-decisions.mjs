import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createArena,stepArena} from '../packages/sim/index.js';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {sourceFingerprint} from './source-fingerprint.mjs';
const before=await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']});
const report=JSON.parse(await fs.readFile('artifacts/v25-fairness.json','utf8'));
assert.equal(report.versions.find(v=>v.version==='after').source.sha256,before.sha256);
const mismatches=report.rows.filter(r=>r.version==='after'&&!r.equal.outcome),rows=[];
for(const r of mismatches){
 const f=BALL_CATALOG.find(f=>f.classId===r.profile&&f.level===r.level-1);
 const make=id=>({id,name:'Participant',classId:r.profile,level:r.level-1,ballId:f.id,path:f.path,element:f.element,traitId:r.trait});
 const ids=['actor-A','actor-B'];if(r.swapped)ids.reverse();
 const renamed={'actor-A':'renamed-zulu','actor-B':'renamed-alpha'};
 const outcomes=idsToUse=>{const a=createArena(idsToUse.map(make),{id:'fairness',seed:r.seed,outcomePolicy:'ranking'});while(!a.done)stepArena(a);return a.outcome;};
 const a=outcomes(ids),b=outcomes(ids.map(id=>renamed[id]));
 assert.equal(a.tieRule,'seeded_order','identity changed an outcome before the last tied criterion');assert.equal(b.tieRule,'seeded_order');
 assert.equal(a.draw,false);assert.equal(b.draw,false);
 rows.push({profile:r.profile,seed:r.seed,swapped:r.swapped,before:a,renamed:b});
}
const after=await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']});assert.equal(before.sha256,after.sha256);
const result={source:before,sourceAfter:after,sourceStable:true,status:'PASS',audited:rows.length,method:'Rerun every ID-only outcome mismatch from the full 2400 paired tests; require both outcomes to reach the final pre-seeded tie criterion. The ID lottery is deliberately independent of unchanged physical processing order.',rows};
await fs.writeFile('artifacts/v25-fairness-decisions.json',JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({...result,rows:undefined}));
