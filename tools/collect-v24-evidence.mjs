import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {measuredCombatSource} from './presentation-equivalence-v24.mjs';

// Copies only completed, source-matched measurements into reviewable evidence.
// Development shards and diagnostics stay distinct from the final reports.
const dir='docs/evidence-v2.4';await fs.mkdir(dir,{recursive:true});
const read=async file=>JSON.parse(await fs.readFile(file,'utf8'));
const equivalence=await measuredCombatSource();
const full=await sourceFingerprint('.'),packages=equivalence.measured,server=await sourceFingerprint('.',{includePublic:false});
const base=await sourceFingerprint(process.env.V24_BASELINE??'../ballforge-v24-baseline',{directories:['packages'],excludeDirectories:['packages/replay']});
const checks=await read('artifacts/v24-checks-final.json');assert.equal(checks.status,'PASS');assert.ok(checks.sourceStable);assert.equal(checks.source.sha256,full.sha256);assert.equal(checks.sourceAfter.sha256,full.sha256);
assert.deepEqual(checks.checks.map(c=>c.name),['test','build','health','economy']);for(const c of checks.checks)assert.equal(c.exitCode,0,c.name+' must have completed successfully');
await fs.copyFile('artifacts/v24-checks-final.json',`${dir}/checks-final.json`);
const testLog=await fs.readFile('artifacts/v24-test-final.log','utf8');
const count=name=>Number(testLog.match(new RegExp('(?:ℹ|#)\\s*'+name+'\\s+(\\d+)'))?.[1]);
const tests={tests:count('tests'),pass:count('pass'),fail:count('fail'),cancelled:count('cancelled'),skipped:count('skipped')};
assert.ok(tests.tests>0);assert.equal(tests.pass,tests.tests);for(const key of ['fail','cancelled','skipped'])assert.equal(tests[key],0);
await fs.writeFile(`${dir}/unit-tests.json`,JSON.stringify({status:'PASS',source:full,...tests,command:'npm test -- --test-concurrency=1',startedAt:checks.startedAt,finishedAt:checks.finishedAt,logSha256:createHash('sha256').update(testLog).digest('hex')},null,2));
const health=await read('artifacts/v24-health.json');assert.equal(health.status,'PASS');assert.ok(health.sourceStable);assert.equal(health.source.sha256,server.sha256);assert.equal(health.sourceAfter.sha256,server.sha256);assert.deepEqual(health.source.scope,server.scope);assert.equal(health.health.ok,true);assert.equal(health.qrStatus,200);
await fs.copyFile('artifacts/v24-health.json',`${dir}/health.json`);
const copied=[`${dir}/checks-final.json`,`${dir}/unit-tests.json`,`${dir}/health.json`],summaries=new Map();
for(const name of ['baseline-full','baseline-heldout','final-grid','final-heldout','final-levels','final-domains','final-gap','final-extremes','final-traits']){
  const source=`artifacts/v24-${name}.json`,r=await read(source),expected=name.startsWith('baseline')?base:packages;
  assert.equal(r.status,'COMPLETE');assert.ok(r.sourceStable);assert.equal(r.source.sha256,expected.sha256);assert.equal(r.eventGaps,0);assert.equal(r.endings.void??0,0);
  assert.equal(Object.values(r.endings).reduce((n,v)=>n+v,0),r.n);summaries.set(name,r);
  for(const suffix of ['.json','.matches.json.gz']){const from=`artifacts/v24-${name}${suffix}`,to=`${dir}/balance-${name}${suffix}`;await fs.copyFile(from,to);copied.push(to);}
}
const matrix=await read('artifacts/v24-final-matrix.json');assert.ok(matrix.sourceStable);assert.equal(matrix.source.sha256,packages.sha256);
assert.deepEqual(matrix.results.map(r=>r.name),['grid','heldout','levels','domains','gap','extremes','traits']);for(const r of matrix.results){assert.equal(r.status,'COMPLETE');assert.equal(r.source,packages.sha256);assert.equal(r.n,summaries.get('final-'+r.name).n);}
await fs.copyFile('artifacts/v24-final-matrix.json',`${dir}/matrix.json`);copied.push(`${dir}/matrix.json`);
for(const [from,to]of [['artifacts/v24-rumble.json','rumble.json'],['artifacts/v24-physics.json','physics.json'],['artifacts/v24-gulper-final.json','gulper-after.json'],['artifacts/v24-gulper-baseline-lv16.json','gulper-before.json'],['artifacts/v24-pressure-experiment.json','pressure-experiment.json']]){
  const r=await read(from);
  if(r.source){assert.ok(r.sourceStable);assert.equal(r.source.sha256,to.includes('before')?base.sha256:packages.sha256);}
  if(to==='rumble.json')assert.equal(r.status,'PASS');
  if(to==='pressure-experiment.json')assert.equal(r.status,'COMPLETE');
  if(to==='physics.json'){assert.equal(r.status,'MEASURED');assert.equal(r.reports.find(r=>r.label==='before').source.sha256,base.sha256);assert.equal(r.reports.find(r=>r.label==='after').source.sha256,packages.sha256);}
  await fs.copyFile(from,`${dir}/${to}`);copied.push(`${dir}/${to}`);
}
const manifest={generatedAt:new Date().toISOString(),fullSource:full,currentPackagesSource:equivalence.current,measuredPackagesSource:packages,sourceEquivalence:equivalence.scope,baselinePackagesSource:base,unitTests:tests,copied:[]};
for(const file of copied){const bytes=await fs.readFile(file);manifest.copied.push({file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});}
assert.equal((await sourceFingerprint('.')).sha256,full.sha256,'runtime changed during evidence collection');
await fs.writeFile(`${dir}/manifest.json`,JSON.stringify(manifest,null,2));console.log(JSON.stringify({tests,files:copied.length,source:full.sha256}));
