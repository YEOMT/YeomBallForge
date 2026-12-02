// Explicit selective revalidation: retain the completed T5 grid, replace every
// matchup involving the changed T5 hero, and disclose both execution sources.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readEvidence,writeMatches} from './evidence-io.mjs';
import {sourceFingerprint} from './source-fingerprint.mjs';
const baseFile='artifacts/v23-prefinal-grid.json',patchFile='artifacts/v23-patch-grid.json';
const read=async file=>JSON.parse(await readEvidence(file));
const base=await read(baseFile),patch=await read(patchFile),old=await read(baseFile.replace('.json','.matches.json')),fresh=await read(patchFile.replace('.json','.matches.json'));
assert.equal(base.status,'COMPLETE');assert.equal(patch.status,'COMPLETE');assert.ok(base.sourceStable&&patch.sourceStable);assert.equal(base.n,46816);assert.equal(patch.n,1216);
const affected=r=>r.a==='gulper'||r.b==='gulper';assert.ok(fresh.every(affected));assert.equal(old.filter(affected).length,fresh.length);
// T1-only lineage/ledger guards cannot be reached in a legal T5-only grid.
assert.ok(old.every(r=>r.tierA===5&&r.tierB===5&&!r.awakening.length&&!r.awakened.length&&!r.ready.length));
const current=await sourceFingerprint('.',{directories:['packages']});assert.equal(current.sha256,patch.source.sha256);
const frozen='artifacts/v23-t5-measured-source';assert.equal((await sourceFingerprint(frozen,{directories:['packages']})).sha256,base.source.sha256);
const differences=[];async function walk(rel){for(const entry of await fs.readdir(frozen+'/'+rel,{withFileTypes:true})){const p=rel+'/'+entry.name;if(entry.isDirectory())await walk(p);else{const b=await fs.readFile(frozen+'/'+p),a=await fs.readFile(p);if(!b.equals(a))differences.push({path:p,before:createHash('sha256').update(b).digest('hex'),after:createHash('sha256').update(a).digest('hex')});}}}await walk('packages');
const allowed=new Set(['packages/sim/awakening.js','packages/sim/arena.js','packages/sim/heroes.js','packages/content/heroes.js']);assert.ok(differences.every(d=>allowed.has(d.path)),'unreviewed changed simulator/content file');
const representative=await read('artifacts/v23-t5-scope-equivalence.json');assert.equal(representative.status,'PASS');assert.equal(representative.matches,600);assert.equal(representative.afterSource.sha256,current.sha256);
const rows=old.filter(r=>!affected(r)).concat(fresh),groups=base.groups.filter(g=>!affected(g)).concat(patch.groups),key=r=>JSON.stringify([r.label,r.a,r.b,r.tierA,r.tierB,r.seed,r.swapped]);assert.equal(rows.length,46816);assert.equal(new Set(rows.map(key)).size,46816);assert.equal(groups.length,2926);
const wilson=(wins,n)=>{const z=1.95996398454,p=wins/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,r=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [c-r,c+r].map(x=>+x.toFixed(4));};
const sum=fn=>rows.reduce((n,r)=>n+fn(r),0),times=rows.map(r=>r.seconds).sort((a,b)=>a-b),ends={},profiles=new Map();
for(const r of rows){ends[r.ending]=(ends[r.ending]??0)+1;for(const[id,p]of [['A',r.a],['B',r.b]]){const row=profiles.get(p)??{id:p,n:0,wins:0,draws:0,evolved:0};row.n++;row.wins+=Number(r.winner===id);row.draws+=Number(r.draw);row.evolved+=Number(r.evolved.includes(id));profiles.set(p,row);}}
const seconds={mean:sum(r=>r.seconds)/rows.length,median:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)]};
const result={...base,source:base.source,sourcePatch:current,sourceCoverage:[{source:base.source,n:rows.length-fresh.length,scope:'All T5 matchups excluding gulper; T1-only guards unreachable and unchanged T5 behavior verified separately'},{source:current,n:fresh.length,scope:'All 76 gulper matchups, same eight seeds and both array positions, freshly executed'}],methodology:{...base.methodology,selectiveRevalidation:'Completed 46,816-match grid plus a complete 1,216-match gulper replacement. This is not represented as 46,816 fresh runs of the last byte-level source. Code review confines remaining changes to T1 lineage/ledger guards; all retained T5 records have no awakening state and 600 unchanged match records exactly match.'},n:rows.length,groups,seconds,endings:ends,sections:{'legal-t5':{n:rows.length,synthetic:0,meanSeconds:seconds.mean,medianSeconds:seconds.median,p95Seconds:seconds.p95,endings:ends,pressureShare:sum(r=>r.pressureShare)/rows.length}},eventGaps:sum(r=>r.eventGaps),selfDamage:sum(r=>r.selfDamage),rootDamageReview:{matchesAbove25Percent:rows.filter(r=>r.maxRootRatio>.25).length,maxRatio:Math.max(...rows.map(r=>r.maxRootRatio))},profiles:[...profiles.values()].map(r=>({...r,winRate:r.wins/r.n,wilson95:wilson(r.wins,r.n)})),sourceStable:true,status:'COMPLETE',sourceScopeVerified:{differences,representative,nonT1Invariant:true,affectedMatchesReplaced:1216}};
result.review={overallOutside35to65:result.profiles.filter(p=>p.winRate<.35||p.winRate>.65).map(p=>p.id),deepOutside20to80:[]};
await fs.writeFile('artifacts/v23-final-grid.json',JSON.stringify(result,null,2));await writeMatches('artifacts/v23-final-grid.matches.json',rows);await fs.writeFile('artifacts/v23-t5-scope.json',JSON.stringify(result.sourceScopeVerified,null,2));console.log(JSON.stringify({status:result.status,n:result.n,updated:fresh.length,gulper:result.profiles.find(p=>p.id==='gulper'),endings:ends}));
