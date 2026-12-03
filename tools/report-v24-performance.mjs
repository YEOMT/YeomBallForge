import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {sourceFingerprint} from './source-fingerprint.mjs';

const dir='docs/evidence-v2.4/performance';
const load=async name=>JSON.parse(await fs.readFile(`${dir}/${name}.json`,'utf8'));
const range=xs=>({min:Math.min(...xs),median:[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)],max:Math.max(...xs)});
const expectedBefore=await sourceFingerprint(process.env.V24_BASELINE??'../ballforge-v24-baseline',{includePublic:false});
const expectedAfter=await sourceFingerprint('.',{includePublic:false});
function checked(r,expected,{load=false}={}){assert.ok(r.sourceStable);assert.equal(r.source.sha256,expected.sha256);assert.equal(r.sourceAfter.sha256,expected.sha256);assert.deepEqual(r.source.scope,expected.scope);assert.match(r.executionCondition??'',/^No parallel project CPU tests;/,'quiet report requires an explicit quiet-run declaration in every input');if(load)assert.equal(r.status,'PASS');return r;}
const paired=[];
let canonicalScene;
for(let i=1;i<=3;i++){
  const before=checked(await load(`before-load-${i}`),expectedBefore,{load:true}),after=checked(await load(`after-load-${i}`),expectedAfter,{load:true});
  assert.ok(before.sourceStable&&after.sourceStable);assert.deepEqual(before.sceneSignature,after.sceneSignature);
  canonicalScene??=before.sceneSignature;assert.deepEqual(before.sceneSignature,canonicalScene);
  assert.equal(before.fixtureLevel,16);assert.equal(after.fixtureLevel,16);assert.equal(before.sceneSignature.length,15);
  const row=r=>{const a=r.audit.find(x=>x.mode==='ranking');assert.equal(a.clients,31);assert.equal(a.privacyErrors,0);assert.ok(a.ackMs.count>0);return {source:r.source,version:r.version,executionCondition:r.executionCondition,tickP95:a.serverTickBatchMs.p95,tickMax:a.serverTickBatchMs.max,ackP95:a.ackMs.p95,ackMax:a.ackMs.max,eventLoopP95:a.eventLoopMs.p95,eventLoopMax:a.eventLoopMs.max,rss:a.rssPeakMiB,heap:a.heapPeakMiB,cpuOneCorePercent:a.cpuOneCorePercent,maxPacketBytes:a.maxPacketBytes,privacyErrors:a.privacyErrors};};
  paired.push({run:i,before:row(before),after:row(after)});
}
const metrics=['tickP95','tickMax','ackP95','ackMax','eventLoopP95','eventLoopMax','rss','heap','cpuOneCorePercent','maxPacketBytes'];
const comparison=Object.fromEntries(metrics.map(key=>{for(const row of paired)for(const side of ['before','after'])assert.ok(Number.isFinite(row[side][key])&&row[side][key]>=0,'invalid '+side+' '+key);const before=range(paired.map(r=>r.before[key])),after=range(paired.map(r=>r.after[key]));return [key,{before,after,medianChange:before.median>0?after.median/before.median-1:null,relativeChangeUnavailable:before.median===0?'baseline median is zero':null,over20Percent:after.median>before.median*1.2}];}));
const domainLoads=[];
for(const level of [18,19,20])for(let i=1;i<=(level===20?3:1);i++){
  const r=checked(await load(`domain-load-${level}-${i}`),expectedAfter,{load:true});
  assert.equal(r.fixtureLevel,level);assert.equal(r.sceneSignature.length,15);
  domainLoads.push({level,run:i,source:r.source,executionCondition:r.executionCondition,audit:r.audit});
}
const profiles=[];
for(let i=1;i<=3;i++){
  const before=checked(await load(`before-profile-${i}`),expectedBefore),after=checked(await load(`after-profile-${i}`),expectedAfter);
  assert.deepEqual(before.scenarios.map(s=>({name:s.name,seeds:s.seeds,roster:s.roster})),after.scenarios.map(s=>({name:s.name,seeds:s.seeds,roster:s.roster})));
  profiles.push({run:i,before,after});
}
const soak=checked(await load('soak-final'),expectedAfter,{load:true});
assert.ok(soak.audit.settlements.total>0);for(const key of ['void','invalid','unexpectedOutcome'])assert.equal(soak.audit.settlements[key],0);for(const run of soak.audit.settlements.runs){assert.equal(run.missing,0);assert.equal(run.observed,run.completed);}
for(const value of [soak.wallMs,soak.tickBatch.p95,soak.ack.p95])assert.ok(Number.isFinite(value)&&value>=0);
const liveDomainAudits=domainLoads.flatMap(r=>r.audit.filter(a=>a.mode==='ranking'));
assert.equal(liveDomainAudits.length,5);
for(const a of liveDomainAudits){assert.equal(a.clients,31);assert.equal(a.privacyErrors,0);assert.ok(a.ackMs.count>0);for(const value of [a.serverTickBatchMs.p95,a.ackMs.p95])assert.ok(Number.isFinite(value)&&value>=0);}
const report={generatedAt:new Date().toISOString(),scope:'One Windows development computer, 31 local loopback sockets and legal assigned combat builds. Quiet project window; background OS activity not controlled. Samples are three repetitions, not a production capacity estimate.',paired,comparison,domainLoads,profiles,soak,targets:{pairedTickP95Under4ms:paired.every(r=>r.after.tickP95<=4),pairedAckP95Under250ms:paired.every(r=>r.after.ackP95<=250),domainTickP95Under4ms:liveDomainAudits.every(a=>a.serverTickBatchMs.p95<=4),domainAckP95Under250ms:liveDomainAudits.every(a=>a.ackMs.p95<=250),soak15Minutes:soak.wallMs>=900000,soakTickP95Under4ms:soak.tickBatch.p95<=4,soakAckP95Under250ms:soak.ack.p95<=250},limits:['Accelerated profiler timings include inspector overhead and must not be substituted for real wall-clock server measurements.','Local server/client share the same process and machine. Actual classroom Wi-Fi, AWS, projector, physical mobile GPU and human sound evaluation were not run.','Over-20% median changes require discussion even when absolute targets pass; three repeats do not establish a memory-leak or capacity guarantee.']};
await fs.writeFile(`${dir}/summary.json`,JSON.stringify(report,null,2));
console.log(JSON.stringify({comparison,targets:report.targets,soak:{status:soak.status,wallMs:soak.wallMs,completedMatches:soak.completedMatches,settlements:soak.audit.settlements,ack:soak.ack,tick:soak.tickBatch}},null,2));
