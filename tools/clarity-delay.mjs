// Diagnostic only. Run against an extracted 0f65db4 fixture, never the working
// server. Delay selected incoming test-client packets to isolate the five
// historical symptoms. Do not change deadlines, command IDs or sent payloads.
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const targets={
 'classroom-v25':['queue',3600,'ack timeout: queue'],
 'ranking':['resume',3200,'state timeout'],
 'server-replay-v22':['replay',3600,'ack timeout: replay'],
 'session':['RESULTS',700,'단계가 변경되었습니다'],
 'signature-growth-v3':['chooseClass',3600,'ack timeout: chooseClass']
};
const test=process.env.BF_DELAY_CASE;
if(!test){
 const cwd=resolve(process.argv[2]);
 if(process.argv.includes('--verify-host')){
   const r=spawnSync(process.execPath,['--import',pathToFileURL(fileURLToPath(import.meta.url)).href,
    '--test','tests/session.test.js'],{cwd,stdio:'inherit',env:{...process.env,BF_DELAY_CASE:'session'}});
   process.exit(r.status??1);
 }
 assert.equal(JSON.parse(readFileSync(resolve(cwd,'package.json'))).version,'3.3.1');
 for(const [name,[signal,ms,expected]] of Object.entries(targets)){
   if(process.argv.includes('--session-only')&&name!=='session')continue;
   const r=spawnSync(process.execPath,['--import',pathToFileURL(fileURLToPath(import.meta.url)).href,
     '--test','tests/'+name+'.test.js'],{
       cwd,encoding:'utf8',timeout:60000,env:{...process.env,BF_DELAY_CASE:name}
     });
   const data=(r.stdout||'')+(r.stderr||'');
   if(r.status!==1||!data.includes(expected)){
     console.error(name,r.status,data.slice(-1300));
     process.exitCode=1;
   }else console.log(name,signal,ms,'ms →',expected,data.match(/stale phase at [^\r\n]+/)?.[0]||'');
 }
}else{
 const {TestPeer}=await import(pathToFileURL(resolve('tools/ws-client.js')));
 const receive=TestPeer.prototype.receive;
 const delays=new WeakMap();
 const [type,ms]=targets[test];
 let held;
 TestPeer.prototype.receive=function(raw){
   const msg=JSON.parse(raw);
   const request=this.pending.get(msg.commandId)?.payload.type;
   if(!held&&type==='resume'&&request==='resume'&&msg.ok)held=this;
   const resume=type==='resume'&&this===held&&msg.type==='state';
   const results=type==='RESULTS'&&msg.type==='state'&&msg.me.role==='teacher'&&msg.room.phase==='RESULTS';
   const answer=type!=='resume'&&request===type&&(msg.type==='ack'||msg.type==='replayChunk');
   if(test==='session'){
     if(msg.type==='ack'&&!msg.ok&&msg.error?.includes('단계가 변경'))console.log('stale phase at',request,this.state?.room.phase);
     if(results&&!delays.has(this)){
       delays.set(this,[]);
       setTimeout(()=>{
         const packets=delays.get(this);
         delays.delete(this);
         for(const packet of packets)receive.call(this,packet);
       },ms).unref();
     }
     if(delays.has(this)){delays.get(this).push(raw);return;}
   }
   if(resume||answer){
     setTimeout(()=>receive.call(this,raw),ms).unref();
     return;
   }
   receive.call(this,raw);
 };
}
