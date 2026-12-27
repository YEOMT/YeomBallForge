// Teacher + 30 loopback peers. The server runs in a separate process with
// production timing. No timer mocks, receiver barriers, clock jumps or skips.
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {writeFile,mkdir} from 'node:fs/promises';
import {monitorEventLoopDelay,performance} from 'node:perf_hooks';
import {setTimeout as wait} from 'node:timers/promises';
import {randomUUID} from 'node:crypto';
import {TestPeer} from './ws-client.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {signatureRef} from '../packages/content/signature-build.js';
import {validateReplayRecord} from '../packages/replay/frame-codec.js';
import {prepareLesson} from './lesson324.mjs';

const out=process.argv[2]??'artifacts/realtime324';
await mkdir(out,{recursive:true});
const now=()=>performance.now(),round=x=>Math.round(x*100)/100;
const start=now(),hist=monitorEventLoopDelay({resolution:10});hist.enable();
const child=fork(new URL('./realtime324-server.mjs',import.meta.url),[],{windowsHide:true});
const peers=[],students=Array.from({length:30},(_,i)=>i+1),all=[0,...students],times={},delays=[];
const report={node:process.version,speed:1,clients:31,planned:0,unexpected:[],phases:[],wireBytes:0,chunks:0};
function mark(label){
  const elapsed=round(now()-start);
  report.phases.push({label,elapsed});
  console.log(label,elapsed);
}
const check=async(ok,ms=15000)=>{
  const end=now()+ms;
  while(!ok()){
    if(report.unexpected.length)throw Error('unexpected disconnect');
    if(now()>=end)throw Error('timed out in '+report.phases.at(-1)?.label+' '+ok);
    await wait(25);
  }
};
function stats(items){
  const a=[...items].sort((a,b)=>a-b);
  return {n:a.length,p50:round(a[Math.floor(a.length*.5)]),p99:round(a[Math.floor(a.length*.99)]),max:round(a.at(-1))};
}
let url;
async function ask(p,type,fields){
  if(p.ws.readyState!==1)throw Error('closed before '+type);
  const cmd=randomUUID(),t=now();
  const timeout=type==='momentReplay'?6000:['enhance','ackForge'].includes(type)?5000:15000;
  const result=await p.send(type,fields,cmd,timeout);
  (times[type+'Ack']??=[]).push(now()-t);
  if(type!=='momentReplay'){
    await check(()=>p.receipts.has(cmd),Math.max(1,timeout-(now()-t)));
    p.receipts.delete(cmd);
    (times[type+'State']??=[]).push(now()-t);
  }
  return result;
}
const send=(i,type,fields={})=>{
  const p=peers[i],r=p.state.room;
  return ask(p,type,{connectionEpoch:p.seat.connectionEpoch,phase:r.phase,phaseRevision:r.phaseRevision,runId:r.runId,...fields});
};
async function connect(i,old){
  const p=await TestPeer.connect(url);
  p.receipts=new Set();peers[i]=p;
  p.ws.on('error',e=>report.unexpected.push({i,error:e.code??'socket'}));
  p.ws.on('close',code=>{
    if(!p.intentional)report.unexpected.push({i,code,at:round(now()-start)});
  });
  const receive=p.receive.bind(p);
  p.receive=raw=>{
    const prev=p.state;
    receive(raw);
    report.wireBytes+=raw.length;
    if(p.state!==prev){
      if(p.state.ackCommandId)p.receipts.add(p.state.ackCommandId);
      delays.push(Date.now()-p.state.room.serverTime);
    }
    if(raw.includes('replayChunk'))report.chunks++;
  };
  const code=peers[0]?.seat?.code??old?.code;
  const seat=old?await ask(p,'resume',{...meta,code:old.code,token:old.token}):
    await ask(p,i?'join':'create',{...meta,...(i?{code,name:'학생'+i}:{partyMode:'solo',finalTournament:true})});
  if(old)assert.equal(seat.playerId,old.playerId);
  p.seat=seat;
}
async function restore(group){
  const sessions=group.map(i=>peers[i].seat);
  await Promise.all(group.map(i=>{
    const p=peers[i];p.intentional=true;
    const closed=once(p.ws,'close');p.ws.close(1000);return closed;
  }));
  await wait(250);
  await Promise.all(group.map((i,j)=>connect(i,sessions[j])));
  report.planned+=group.length;
  assert.equal(new Set(peers.map(p=>p.seat.playerId)).size,31);
}
const phase=name=>peers.every(p=>p.state?.room.phase===name);
try{
  const [{port}]=await once(child,'message');
  url='ws://127.0.0.1:'+port+'/ws';
  await connect(0);await Promise.all(students.map(i=>connect(i)));
  mark('LOBBY');
  await send(0,'settings',{mode:'ranking',sessionMinutes:1,finalMode:'individual_tournament',showreel:'top3',showScope:'allOfficial'});
  await send(0,'start');
  await check(()=>phase('QUIZ'));mark('QUIZ');
  report.lesson=await prepareLesson({peers,send,wait,check,mark});
  await check(()=>phase('ACTIVE'));mark('ACTIVE');
  report.levels=peers.slice(1).map(p=>p.state.me.inventory.slots[0].level);
  await Promise.all(students.map(async i=>{
    const slot=()=>peers[i].state.me.inventory.slots[0];
    if(peers[i].state.me.inventory.battleSlotId!==0)await send(i,'selectBattleSlot',signatureRef(slot()));
    await send(i,'queue',signatureRef(slot()));
  }));
  await check(()=>peers[0].state.room.ranking.activeCount===15);
  mark('15 MATCHES');
  await wait(3600);
  await restore(all);mark('31 RESUMED');
  await check(()=>peers[0].state.room.battle?.cupPresentation,110000);
  const cp=()=>peers[0].state.room.battle?.cupPresentation;
  for(let r=1;r<=5;r++){
    await check(()=>cp()?.round===r,15000);mark('CUP '+r);
    await check(()=>cp()?.stage==='round-results'&&cp().canAdvance,210000);
    await wait(1600);
    const {stageId,channelRevision}=cp();
    await send(0,'advance',{confirm:true,stageId,channelRevision});
  }
  await check(()=>phase('RESULTS'));mark('RESULTS');
  const result=peers[0].state.room.results;
  const cards=result.moments??[],videos=cards.filter(c=>c.available);
  report.awards=result.battleAwards.length;report.rules=cards.map(c=>c.ruleId);
  assert.equal(report.awards,6);
  await restore([0,1]);
  assert.deepEqual(peers[1].state.room.results.moments,result.moments);
  assert.deepEqual(peers[0].state.room.results.battleAwards,result.battleAwards);
  report.manual=0;
  if(videos.length)await Promise.all(all.map(async i=>{
    const {clipId}=videos[i%videos.length];
    const data=await send(i,'momentReplay',{clipId});
    assert.equal(data.matchId,clipId);assert.ok(validateReplayRecord(data).bytes<=524288);
    report.manual++;
  }));
  await wait(1200);
  const old=peers[0].state.room.runId;
  await send(0,'rematch',{confirm:true});
  await check(()=>phase('LOBBY')&&peers.every(p=>p.state.room.runId!==old));
  mark('REMATCH');
} finally{
  hist.disable();
  report.clientsLoop={p99:round(hist.percentile(99)/1e6),max:round(hist.max/1e6)};
  report.stateAgeMs=stats(delays);
  report.latencyMs=Object.fromEntries(Object.entries(times).map(([k,t])=>[k,stats(t)]));
  if(child.connected){
    const response=once(child,'message');
    child.send('report');[report.server]=await response;child.disconnect();
  }
  for(const p of peers)if(p){p.intentional=true;p.disconnect();}
  await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
  console.log('SERVER',report.server?.loopP99,report.server?.loopMax,'CLIENT',report.clientsLoop,report.unexpected);
}
const s=report.server;
assert.deepEqual([s.rooms,s.students,s.peak,s.official,s.cup,s.retained],[1,30,15,15,29,0]);
assert.deepEqual([...report.unexpected,...s.network.errors,...s.network.terminations],[]);
assert.equal(s.credited,30);
assert.deepEqual(s.network.closes,{'1000':report.planned});
assert.equal(report.manual,31);
console.log('PASS');
