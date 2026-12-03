import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {BALL_CATALOG} from '../packages/content/balls.js';

const input=process.env.FAIR_DIAGNOSTIC_INPUT??'docs/evidence-v2.4/fairness-after.json';
const out=process.env.FAIR_DIAGNOSTIC_OUT??'docs/evidence-v2.4/fairness-after-event-differences.json';
const source=await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']});
const prior=JSON.parse(await fs.readFile(input,'utf8'));
assert.equal(prior.versions.find(v=>v.version==='after')?.source.sha256,source.sha256,'Diagnostic must use the measured combat source');
const aliases={'actor-A':'renamed-zulu','actor-B':'renamed-alpha'};
function normalize(value){
  if(typeof value==='string'){for(const [from,to]of Object.entries(aliases))value=value.replaceAll(to,from);return value;}
  if(Array.isArray(value))return value.map(normalize);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[normalize(k),normalize(value[k])]));
  return value;
}
const multiset=events=>events.map(({seq,eventId,...event})=>JSON.stringify(event)).sort();
const rows=[];
for(const measured of prior.rows.filter(r=>r.version==='after'&&!r.equal.events)){
  const form=BALL_CATALOG.find(f=>f.classId===measured.profile&&f.level===measured.level-1);assert.ok(form);
  const build=id=>({id,name:'Participant',classId:form.classId,level:form.level,ballId:form.id,path:form.path,element:form.element,traitId:measured.trait});
  const builds=['actor-A','actor-B'].map(build);if(measured.swapped)builds.reverse();
  const options={id:'fairness',seed:measured.seed,outcomePolicy:'ranking'},a=createArena(builds,options),b=createArena(builds.map(x=>({...x,id:aliases[x.id]})),options);
  let found=false;
  while(!a.done&&!b.done&&a.tick<=measured.firstEventDifference){
    stepArena(a);stepArena(b);const original=normalize(a.tickEvents),renamed=normalize(b.tickEvents);
    if(JSON.stringify(original)!==JSON.stringify(renamed)){
      assert.equal(a.tick,measured.firstEventDifference,'First difference must reproduce the full run');
      rows.push({profile:measured.profile,seed:measured.seed,swapped:measured.swapped,tick:a.tick,original,renamed,eventContentEqualIgnoringSeqAndOrder:JSON.stringify(multiset(original))===JSON.stringify(multiset(renamed)),completeRunEqual:measured.equal,firstPhysicalDifference:measured.firstPhysicalDifference});found=true;break;
    }
  }
  assert.ok(found,'Recorded event difference must reproduce');
}
const sourceAfter=await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']});
const report={source,sourceAfter,sourceStable:source.sha256===sourceAfter.sha256,input,scope:'First authoritative event mismatch for every strict ID replay mismatch. Full-run physical and outcome equality come from the separately preserved 2400-pair report; this diagnostic only replays to the first event difference. No event is removed from the original comparison.',rows,mirrors:{n:prior.mirrors.length,sameWinner:prior.mirrors.filter(r=>r.base.winner===r.mirrored.winner).length,sameOutcomeHash:prior.mirrors.filter(r=>r.base.outcomeHash===r.mirrored.outcomeHash).length,scope:'Incomplete initial parity diagnostic, not proof of mirror fairness'}};
await fs.writeFile(out,JSON.stringify(report,null,2));assert.equal(report.sourceStable,true);
console.log(JSON.stringify({out,sourceStable:report.sourceStable,rows:rows.length,onlyOrder:rows.filter(r=>r.eventContentEqualIgnoringSeqAndOrder).length,mirrors:report.mirrors,examples:rows.map(r=>({profile:r.profile,seed:r.seed,swapped:r.swapped,tick:r.tick,onlyOrder:r.eventContentEqualIgnoringSeqAndOrder,original:r.original.map(e=>({seq:e.seq,kind:e.kind,sourceId:e.sourceId})),renamed:r.renamed.map(e=>({seq:e.seq,kind:e.kind,sourceId:e.sourceId}))}))}));
