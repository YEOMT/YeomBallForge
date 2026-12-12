// Run the original classroom socket harness with signed v3 builds and its
// independent learning-wallet and Elo settlement audit. Local loopback only.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const smoke=process.env.V3_SMOKE==='1';
const suffix=process.env.LOAD_LEVEL==='16'?'-lv16':'';
process.env.LOAD_SIGNATURE='1';
process.env.LOAD_LEVEL??='20';
assert.ok(['16','20'].includes(process.env.LOAD_LEVEL));
process.env.LOAD_OUT=smoke?'artifacts/v3-socket-smoke.json':'artifacts/v3-socket'+suffix+'.json';
if(!smoke)process.env.LOAD_MS='30000';
await import('./socket-load-v25.mjs');
if(!process.exitCode){
  const data=JSON.parse(await readFile(process.env.LOAD_OUT,'utf8'));
  assert.equal(data.status,'PASS');
  const {assigned,activeSamples,startingTicks,endingTicks,...metrics}=data.audit[0];
  const {rows,...settlements}=data.settlements;
  const baseline=JSON.parse(await readFile('docs/evidence-v3.2/load'+suffix+'.json','utf8')).metrics;
  const comparisons=Object.fromEntries(['cpuOneCorePercent','rssPeakMiB','heapPeakMiB','maxPacketBytes'].map(key=>
    [key,{v32:baseline[key],v33:metrics[key]}]));
  const report={status:smoke?'SMOKE ONLY':data.status,source:data.source,sourceStable:data.sourceStable,
    environment:data.environment,scope:data.scope,executionCondition:data.executionCondition,
    setup:'Teacher-advanced preparation. 30 authenticated students with assigned slot 1 builds. Slot 2 uses normal paid forging alongside actual quiz commands and duels. Replay chunks measured in addition to live frames.',
    budget:process.env.LOAD_BUDGET,version:data.version,level:data.fixtureLevel,metrics,settlements,comparisons,
    comparisonScope:'Reference is the archived v3.2 load test at the same level. Different abilities and time to KO constrain comparisons. Neither process measures a dedicated production server.',
    records:rows.map(({seed,ticks,status,reason,sequence,recordMetrics})=>({seed,ticks,status,reason,sequence,recordMetrics})),
    matches:assigned.map(({seed,builds})=>({seed,builds:builds.map(({classId,level,augmentPicks,awakeningPick})=>({classId,level,augmentPicks,awakeningPick}))}))};
  console.log(report.status,report.sourceStable,metrics.maxSimultaneous,metrics.signature,settlements,comparisons);
  if(!smoke){
    assert.equal(data.sourceStable,true);
    await mkdir('docs/evidence-v3.3',{recursive:true});
    await writeFile('docs/evidence-v3.3/load'+suffix+'.json',JSON.stringify(report,null,2)+'\n');
  }
}
