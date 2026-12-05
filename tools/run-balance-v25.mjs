import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import path from 'node:path';
import {sourceFingerprint} from './source-fingerprint.mjs';
const count=Number(process.env.BALANCE_SHARDS??24),suite=process.env.BALANCE_SUITE??'grid',prefix=process.env.BALANCE_PREFIX??'artifacts/v25-grid',target=process.env.V25_TARGET_ROOT??'.';
const concurrency=Math.max(1,Math.min(4,Number(process.env.BALANCE_WORKERS??2))),source=await sourceFingerprint(path.resolve(target),{directories:['packages'],excludeDirectories:['packages/replay']});
await fs.mkdir(path.dirname(prefix),{recursive:true});
async function run(script,args,env,log){
  return new Promise((resolve,reject)=>{
    const output=createWriteStream(log),p=spawn(process.execPath,[script,...args],{env:{...process.env,...env},windowsHide:true,stdio:['ignore','pipe','pipe']});
    p.stdout.pipe(output);p.stderr.pipe(output);p.on('error',reject);p.on('close',code=>{output.end();code===0?resolve():reject(new Error(`${script} exited ${code}; ${log}`));});
  });
}
const reports=Array.from({length:count},(_,i)=>`${prefix}-${i}.json`);let next=0;
async function worker(){while(next<count){
  const i=next++,out=reports[i];
  if(process.env.BALANCE_RESUME==='1'){try{const old=JSON.parse(await fs.readFile(out,'utf8'));if(old.status==='COMPLETE'&&old.sourceStable&&old.source.sha256===source.sha256&&old.suite===suite&&old.shard.index===i&&old.shard.count===count){console.log(JSON.stringify({shard:i+1,count,status:'REUSED_IDENTICAL_SOURCE'}));continue;}}catch{}}
  await run('tools/combat-v25-analysis.mjs',[],{BALANCE_SUITE:suite,BALANCE_SHARDS:String(count),BALANCE_SHARD_INDEX:String(i),BALANCE_OUT:out,V25_TARGET_ROOT:target},`${prefix}-${i}.log`);
  const report=JSON.parse(await fs.readFile(out,'utf8'));console.log(JSON.stringify({shard:i+1,count,n:report.n,elapsedMs:report.elapsedMs,source:report.source.sha256,status:report.status}));
}}
await Promise.all(Array.from({length:concurrency},worker));
await run('tools/merge-v25-analysis.mjs',reports,{BALANCE_OUT:`${prefix}.json`,V25_TARGET_ROOT:target},`${prefix}-merge.log`);
console.log('COMPLETE '+prefix+'.json');
