// Real loopback peers. Advance only the clock and issue fixed class builds
// after the quiz. No arena snapshots or outcomes are injected.
import {once} from 'node:events';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {setTimeout as wait} from 'node:timers/promises';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {TestPeer} from './ws-client.js';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {signatureRef,signaturePreset} from '../packages/content/signature-build.js';
import {usage,MAX_CLIP} from '../apps/server/showreel324.js';
import {validateReplayRecord} from '../packages/replay/frame-codec.js';
import {unpackFrame} from '../apps/server/replay-record.js';

const out=process.argv[2]??'docs/evidence-v3.24.0/load',N=Number(process.argv[3]??30),cycles=Number(process.argv[4]??3);
await mkdir(out,{recursive:true});
const app=createGameServer({production:false,origins:[]});app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const url='ws://127.0.0.1:'+app.server.address().port+'/ws';
const real=Date.now;let now=real();Date.now=()=>now;
const report={node:process.version,clients:N+1,cycles:[],test:'loopback, accelerated clock, deterministic level presets'};
const peers=[],hist=monitorEventLoopDelay({resolution:10});hist.enable();
let room,round;
// Don't fast-forward into outstanding local writes. The production server
// still enforces its own limits. Abort if the actual sockets stop draining.
async function step(ms){
  now+=ms;
  await wait(30);
  const until=performance.now()+10000;
  while([...app.wss.clients].some(w=>w.bufferedAmount>128*1024)){
    round.drains=(round.drains??0)+1;
    assert.ok(performance.now()<until,'WS queue stalled');
    await wait(10);
  }
  if(round.unexpectedClose)throw Error(JSON.stringify(round.unexpectedClose));
  // Server bufferedAmount cannot see the 31 receivers' inflate/parse queues.
  // Synchronize the accelerated clock on a wire round trip every 12 samples.
  if(++round.steps%12===0){
    const start=performance.now();
    await Promise.all(peers.map(p=>new Promise((resolve,reject)=>{
      const handle=setTimeout(()=>reject(Error('client drain timeout')),20000);
      p.ws.once('pong',()=>{clearTimeout(handle);resolve();});
      p.ws.ping();
    })));
    round.maxDrainMs=Math.max(round.maxDrainMs,Math.ceil(performance.now()-start));
  }
}
const check=async(ok,delta=100,ms=120000)=>{
  const end=performance.now()+ms;
  while(!ok()){if(performance.now()>end)throw Error(ok+' timeout '+room?.phase+' '+room?.cup?.stage);
    await step(delta);}
};
const connect=async (i,old)=>{
  const p=await TestPeer.connect(url,{headers:{'X-Forwarded-For':'192.0.2.'+(i+1)}});
  const id=old?await p.send('resume',{...meta,code:room.code,token:old.token},randomUUID(),25000):
    await p.send(i?'join':'create',{...meta,...(i?{code:room.code,name:'학생'+String(i).padStart(2,'0')}:{partyMode:'solo'})},randomUUID(),25000);
  if(!room)room=app.rooms.get(id.code);
  if(old)assert.equal(id.playerId,old.playerId);
  p.session=id;peers[i]=p;
  p.ws.on('close',(code,reason)=>{if(!p.expectedClose)round.unexpectedClose={i,code,reason:String(reason)};});
  p.ws.on('message',raw=>{round.wireBytes+=raw.length;round.maxPacket=Math.max(round.maxPacket,raw.length);
    if(raw.includes('replayChunk'))round.chunks++;});
  await p.until(s=>s.state,25000);
};
const send=(i,type,fields={})=>peers[i].send(type,{connectionEpoch:peers[i].session.connectionEpoch,phase:room.phase,phaseRevision:room.phaseRevision,runId:room.runId,...fields},randomUUID(),30000);
const indexes=Array.from({length:N},(_,i)=>i+1);
const restore=async group=>{
  const sessions=group.map(i=>peers[i].session);
  group.forEach(i=>{peers[i].expectedClose=true;peers[i].disconnect();});
  await wait(60);
  await Promise.all(group.map((i,j)=>connect(i,sessions[j])));
  assert.equal(room.students.size,N);
};
const sample=setInterval(()=>{
  if(!room||!round)return;
  const mem=process.memoryUsage();
  for(const [k,v] of Object.entries({rss:mem.rss,heap:mem.heapUsed,clips:usage(room).room,
    simultaneous:room.ranking?.active.size??0,queued:app.wss.clients.size?[...app.wss.clients].reduce((t,w)=>t+w.bufferedAmount,0):0}))
    round[k]=Math.max(round[k]??0,v);
},20);
try{
  for(let c=1;c<=cycles;c++){
    hist.reset();round={cycle:c,steps:0,maxDrainMs:0,wireBytes:0,chunks:0,maxPacket:0};
    if(c===1){await connect(0);await Promise.all(indexes.map(i=>connect(i)));}
    else await restore(indexes);
    assert.equal(app.rooms.size,1);
    assert.equal(room.students.size,N);
    await send(0,'settings',{mode:'ranking',finalMode:'individual_tournament',showreel:'top3',showScope:'allOfficial'});
    await send(0,'start');await send(0,'advance',{confirm:true});
    assert.equal(room.phase,'FORGE');
    const ids=['sig_pure_basic','sig_iai','sig_baseball','sig_one_punch','sig_daldong','sig_rail','sig_pendulum','sig_tagbomb','sig_blackfang','sig_stormcloud'];
    for(const i of indexes){
      const b=room.students.get(peers[i].session.playerId).inventory.slots[0];
      Object.assign(b,signaturePreset(ids[(i+c)%ids.length],19,'abcabc','b',3,'b'));
    }
    await send(0,'advance',{confirm:true});
    assert.equal(room.phase,'ACTIVE');
    console.log('League',c);
    await Promise.all(indexes.map(async i=>{
      const guy=room.students.get(peers[i].session.playerId);
      if(guy.inventory.battleSlotId!==0)await send(i,'selectBattleSlot',signatureRef(guy.inventory.slots[0]));
      await send(i,'queue',signatureRef(guy.inventory.slots[0]));
    }));
    await check(()=>room.ranking.active.size===N/2);
    await restore([0,...indexes]);
    round.resumed=peers.length;
    assert.equal(room.ranking.active.size,N/2);
    await check(()=>room.ranking.completed.size===N/2,220);
    round.official=room.ranking.completed.size;
    assert.equal(room.active().filter(p=>p.achievements.matches===1).length,N);
    await send(0,'advance',{confirm:true});
    await check(()=>room.cup,200);
    console.log('Cup',c);
    const end=performance.now()+360000;
    while(room.phase!=='RESULTS'){
      if(performance.now()>end)throw Error('Cup timeout '+room.cup.stage);
      const cp=room.cup;
      if(cp.stage==='round-results'){
        console.log('round',cp.c.round,room.duelReports.size);
        await send(0,'advance',{confirm:true,stageId:cp.stageId,channelRevision:cp.channelRevision});
      }else{await step(cp.stage==='round-live'?210:500);}
    }
    round.cup=room.duelReports.size;assert.equal(round.cup,N-1);
    await check(()=>peers.every(p=>p.state.room.phase==='RESULTS'),140);
    const results=peers[0].state.room.results;
    const cards=results.moments??[];
    round.awards=results.battleAwards.length;round.rules=cards.map(c=>c.ruleId);round.clipLengths=cards.map(c=>c.toTick-c.fromTick);
    assert.ok(round.awards&&cards.some(x=>x.available));assert.ok(cards.length<=3);
    await restore([0,1]);
    assert.deepEqual(peers[1].state.room.results.moments,cards);
    assert.deepEqual(peers[0].state.room.results.battleAwards,results.battleAwards);
    await assert.rejects(send(1,'momentReplay',{clipId:'foreign'}));
    const chosen=cards.filter(x=>x.available);
    round.totalClipBytes=0;
    await Promise.all(peers.map(async(_,i)=>{
      const card=chosen[i%chosen.length];
      const data=await send(i,'momentReplay',{clipId:card.clipId});
      assert.equal(data.matchId,card.clipId);
      const {bytes}=validateReplayRecord(data);
      assert.ok(bytes<=MAX_CLIP);
      round.totalClipBytes+=bytes;
      assert.ok(unpackFrame(data.frames[0]).tick<=card.fromTick);
      assert.ok(unpackFrame(data.frames.at(-1)).tick<=card.toTick);
      assert.ok(!/password|token|bankPreview|questionId|correctAnswer/.test(JSON.stringify(data)));
    }));
    round.manual=peers.length;
    const old=room.runId;await send(0,'rematch',{confirm:true});
    await check(()=>peers.every(p=>p.state.room.phase==='LOBBY'&&p.state.room.runId!==old));
    assert.equal(usage().total,0);assert.equal(room.reel,null);
    round.retained=usage().total;round.delayP99=+(hist.percentile(99)/1e6).toFixed(2);
    round.delayMax=+(hist.max/1e6).toFixed(2);
    report.cycles.push(round);console.log(round);
    await writeFile(out+'/cycles.json',JSON.stringify(report,null,2)+'\n');
  }
} finally{
  clearInterval(sample);hist.disable();Date.now=real;
  for(const p of peers)p?.disconnect();
  await app.close();
}
