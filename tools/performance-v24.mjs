import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
// Run only in a quiet project window, after simulator and browser jobs finish.
const directory='docs/evidence-v2.4/performance';await fs.mkdir(directory,{recursive:true});
async function run(script,env,log){
  const output=await fs.open(log,'w');
  try{await new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[script],{env:{...process.env,...env},windowsHide:true,stdio:['ignore',output.fd,output.fd]});
    child.on('error',reject);child.on('close',code=>code===0?resolve():reject(Error(script+' failed; '+log)));
  });}finally{await output.close();}
}
for(let i=1;i<=3;i++){
  await run('tools/socket-load-v24.mjs',{V24_TARGET_ROOT:'.',LOAD_QUIET:'1',LOAD_MS:'10000',LOAD_LEVEL:'16',LOAD_ROSTER:'legacy',LOAD_OUT:`${directory}/after-load-${i}.json`},`artifacts/v24-after-load-${i}.log`);
  await run('tools/profile-v24.mjs',{V24_TARGET_ROOT:'.',PROFILE_QUIET:'1',PROFILE_OUT:`${directory}/after-profile-${i}.json`},`artifacts/v24-after-profile-${i}.log`);
  console.log('Same-scene repetition '+i+' complete');
}
for(const level of [18,19,20])for(let i=1;i<=(level===20?3:1);i++){
  await run('tools/socket-load-v24.mjs',{V24_TARGET_ROOT:'.',LOAD_QUIET:'1',LOAD_MS:'30000',LOAD_LEVEL:String(level),LOAD_ROSTER:'heroes',LOAD_OUT:`${directory}/domain-load-${level}-${i}.json`},`artifacts/v24-domain-load-${level}-${i}.log`);
  console.log('Natural Lv.'+level+' domain load repetition '+i+' complete');
}
// The paired comparison must use the same assigned forms, traits and seeds.
for(let i=1;i<=3;i++){
  const before=JSON.parse(await fs.readFile(`${directory}/before-load-${i}.json`,'utf8')),after=JSON.parse(await fs.readFile(`${directory}/after-load-${i}.json`,'utf8'));
  assert.ok(before.sourceStable&&after.sourceStable);
  assert.equal(before.sceneSignature.length,15);assert.equal(after.sceneSignature.length,15);
  assert.deepEqual(after.sceneSignature,before.sceneSignature);
}
console.log('Quiet performance suite complete; interpret individual raw timing ranges, not a single capacity estimate.');
