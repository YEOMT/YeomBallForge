import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {sourceFingerprint} from './source-fingerprint.mjs';
const npm=process.env.NPM_CLI??process.env.npm_execpath;
if(!npm)throw Error('Set NPM_CLI to the installed npm-cli.js, or run this script through npm exec.');
const report={startedAt:new Date().toISOString(),source:await sourceFingerprint('.'),checks:[]};
await fs.mkdir('artifacts',{recursive:true});
try{
  for(const [name,args]of [['test',[npm,'test','--','--test-concurrency=1']],['build',[npm,'run','build']],['health',['tools/health-v24.mjs']],['economy',['tools/economy-v24.mjs','--out','docs/evidence-v2.4/economy.json']]]){
    const log=`artifacts/v24-${name}-final.log`,output=await fs.open(log,'w'),started=Date.now();
    let code;try{code=await new Promise((resolve,reject)=>{const p=spawn(process.execPath,args,{windowsHide:true,stdio:['ignore',output.fd,output.fd]});p.on('error',reject);p.on('close',resolve);});}finally{await output.close();}
    report.checks.push({name,exitCode:code,wallMs:Date.now()-started,log});
    console.log(name+': '+code);if(code!==0)throw Error(name+' failed; '+log);
  }
  report.status='PASS';
}catch(error){report.status='FAIL';report.failure=error.stack;process.exitCode=1;}
finally{
  report.sourceAfter=await sourceFingerprint('.');report.sourceStable=report.sourceAfter.sha256===report.source.sha256;
  if(!report.sourceStable){report.status='SOURCE_CHANGED';process.exitCode=1;}
  report.finishedAt=new Date().toISOString();await fs.writeFile('artifacts/v24-checks-final.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
