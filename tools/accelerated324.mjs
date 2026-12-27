// Local diagnosis of the original accelerated, same-process harness. Does
// not set production options or change the system clock. Stop at round one.
import {once} from 'node:events';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {setTimeout as wait} from 'node:timers/promises';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {TestPeer} from './ws-client.js';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {signatureRef,signaturePreset} from '../packages/content/signature-build.js';

const deflate=!process.argv.includes('--plain');
const out=process.argv.find(v=>v.startsWith('--out='))?.slice(6)??'artifacts/accelerated324';
await mkdir(out,{recursive:true});
const app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const url='ws://127.0.0.1:'+app.server.address().port+'/ws';
const real=Date.now;let now=real();Date.now=()=>now;
const report={node:process.version,deflate,stages:[],clients:31,errors:[],connections:[],planned:0,terminated:[],serverErrors:[]};
const peers=[],hist=monitorEventLoopDelay({resolution:10});hist.enable();
const start=performance.now(),elapsed=()=>Math.round(performance.now()-start);
let room,stage,idx=0,done=false;
app.wss.on('connection',ws=>{
  const i=idx++;
  const terminate=ws.terminate;
  ws.terminate=function(){
    if(!done)report.terminated.push({i,at:elapsed(),alive:this.alive,stage:stage.name,queued:this.bufferedAmount});
    return terminate.call(this);
  };
  ws.on('error',e=>report.serverErrors.push({i,code:e.code,at:elapsed()}));
});
function phase(name){
  if(stage){
    stage.ms=elapsed()-stage.start;
    stage.loopMax=+(hist.max/1e6).toFixed(2);
    stage.loopP99=+(hist.percentile(99)/1e6).toFixed(2);
    console.log(stage);report.stages.push(stage);
  }
  hist.reset();stage={name,start:elapsed(),received:0,maxQueued:0,maxPongMs:0,maxReadGap:0};
}
const sample=setInterval(()=>{
  for(const ws of app.wss.clients)stage.maxQueued=Math.max(stage.maxQueued,ws.bufferedAmount);
  for(const p of peers){
    if(p.ws.readyState!==1)continue;
    if(!p.probe){
      p.probe=performance.now();
      p.ws.ping();
    }else stage.maxReadGap=Math.max(stage.maxReadGap,Math.round(performance.now()-p.probe));
  }
},500);
const connect=async i=>{
  const p=await TestPeer.connect(url,{perMessageDeflate:deflate});
  const previous=peers[i]?.session;
  p.session=await p.send(previous?'resume':i?'join':'create',{...meta,...(previous?
    {code:room.code,token:previous.token}:i?{code:room.code,name:'Student'+i}:{partyMode:'solo'})});
  room??=app.rooms.get(p.session.code);peers[i]=p;
  const data={i,rejoin:!!previous,maxPongMs:0,probes:0};
  report.connections.push(data);
  p.ws.on('pong',()=>{
    if(!p.probe)return;
    const ms=Math.round(performance.now()-p.probe);
    p.probe=0;data.probes++;
    data.maxPongMs=Math.max(data.maxPongMs,ms);stage.maxPongMs=Math.max(stage.maxPongMs,ms);
  });
  p.ws.on('message',m=>stage.received+=m.length);
  p.ws.on('close',(code)=>{if(!p.planned&&!done)report.errors.push({i,code,at:elapsed(),stage:stage.name});});
  await p.until(a=>a.state,10000);
};
const send=(i,type,fields={})=>peers[i].send(type,{connectionEpoch:peers[i].session.connectionEpoch,
  phase:room.phase,phaseRevision:room.phaseRevision,runId:room.runId,...fields},randomUUID(),7000);
async function until(test,delta){
  while(!test()){
    if(elapsed()>150000||report.errors.length)throw Error('abnormal close or test budget');
    now+=delta;await wait(24);
  }
}
const students=Array.from({length:30},(_,i)=>i+1);
try{
  phase('setup');
  await connect(0);await Promise.all(students.map(connect));
  await send(0,'settings',{mode:'ranking',finalMode:'individual_tournament',showreel:'top3',showScope:'allOfficial'});
  await send(0,'start');await send(0,'advance',{confirm:true});
  const ids=['sig_pure_basic','sig_iai','sig_baseball','sig_one_punch','sig_daldong','sig_rail','sig_pendulum','sig_tagbomb','sig_blackfang','sig_stormcloud'];
  const student=i=>room.students.get(peers[i].session.playerId);
  for(const i of students)Object.assign(student(i).inventory.slots[0],signaturePreset(ids[(i+1)%ids.length],19,'abcabc','b',3,'b'));
  await send(0,'advance',{confirm:true});
  await Promise.all(students.map(async i=>{
    const b=student(i).inventory;
    if(b.battleSlotId!==0)await send(i,'selectBattleSlot',signatureRef(b.slots[0]));
    await send(i,'queue',signatureRef(b.slots[0]));
  }));
  await until(()=>room.ranking.active.size===15,100);
  for(const p of peers){p.planned=true;report.planned++;p.disconnect();}
  await wait(60);await Promise.all([0,...students].map(connect));
  phase('league');
  await until(()=>room.ranking.completed.size===15,220);
  await send(0,'advance',{confirm:true});
  await until(()=>room.cup,200);
  phase('cup');
  await until(()=>room.cup.stage==='round-results',235);
  report.completed=room.duelReports.size;
  await send(0,'advance',{confirm:true,stageId:room.cup.stageId,channelRevision:room.cup.channelRevision});
  report.advanced=true;
}catch(error){
  report.failure=error.message.startsWith('ack timeout')?error.message:'incomplete';
  console.error(error.message);
  process.exitCode=1;
}finally{
  done=true;clearInterval(sample);phase('end');hist.disable();Date.now=real;
  for(const p of peers)p?.disconnect();
  await app.close();
  await writeFile(out+'/accelerated-'+(deflate?'compressed':'plain')+'.json',JSON.stringify(report,null,2)+'\n');
}
