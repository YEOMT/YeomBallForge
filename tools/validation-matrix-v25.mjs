import {spawn} from 'node:child_process';
import {sourceFingerprint} from './source-fingerprint.mjs';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
// Two simulator workers by default, explicitly bounded at four; never run with
// the quiet performance/soak suite. Worker count does not change seeds or cases.
// Complete matchup groups stay in the same shard, preserving all seeds and sides.
const source=await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']}),started=Date.now();
const suites=[['grid','grid',24],['heldout','validation',6],['levels','levels',6],['domains','domains',6],['gap','level-gap',8],['extremes','extremes',3],['traits','traits',4],['ablation','ablation',4]];
const results=[];
for(const [name,suite,shards]of suites){
  assert.equal((await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']})).sha256,source.sha256,'runtime changed before '+name);
  await new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['tools/run-balance-v25.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,V25_TARGET_ROOT:'.',BALANCE_WORKERS:process.env.BALANCE_WORKERS??'2',BALANCE_SHARDS:String(shards),BALANCE_SUITE:suite,BALANCE_PREFIX:'artifacts/v25-final-'+name,BALANCE_HELD_OUT:name==='heldout'?'1':'0',BALANCE_RESUME:'1'}});
    child.on('error',reject);child.on('close',code=>code===0?resolve():reject(Error(name+' failed: '+code)));
  });
  const report=JSON.parse(await fs.readFile('artifacts/v25-final-'+name+'.json','utf8'));
  assert.equal(report.source.sha256,source.sha256);assert.equal(report.endings.void??0,0);assert.equal(report.eventGaps,0);
  results.push({name,n:report.n,status:report.status,source:report.source.sha256});
}
const report={source,sourceStable:(await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']})).sha256===source.sha256,startedAt:new Date(started).toISOString(),endedAt:new Date().toISOString(),wallMs:Date.now()-started,results};
await fs.writeFile('artifacts/v25-final-matrix.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
