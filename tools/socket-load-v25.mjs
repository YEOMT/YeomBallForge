// Same harness for the read-only v2.4 baseline and current v2.5 runtime.
// Assigned legal builds; all measured and completion simulation uses real time.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {cpus,platform,release,arch,totalmem} from 'node:os';
import {writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {createReplayFrameReader} from '../packages/replay/frame-codec.js';
import {studentPacketIssues,eventSequenceAudit,LoadLedgerAudit,ActiveTickAudit} from './load-audit-v25.mjs';
import {DEFAULT_BANK_TEXT} from '../packages/content/default-quiz.js';
const target=path.resolve(process.env.V25_TARGET_ROOT??'.'),load=p=>import(pathToFileURL(path.join(target,p)));
const source=await sourceFingerprint(target,{includePublic:false});
const [{createGameServer},{TestPeer},{BALL_CATALOG,getBallChoices,CONTENT_VERSION},{finalizeBuild,forgeQuote,buildReady},{compatibleTraits},{ECONOMY_VERSION,normalCost},{COMBAT},{createArena},{PROTOCOL_VERSION}]=await Promise.all([
 load('apps/server/index.js'),load('tools/ws-client.js'),load('packages/content/balls.js'),load('packages/content/forge.js'),load('packages/content/traits.js'),load('packages/content/economy.js'),load('packages/content/classes.js'),load('packages/sim/index.js'),load('packages/protocol/index.js')]);
// Optional adapter keeps the same local WS, timing and ledger observations
// for signature-v3 while retaining the original v2.4/v2.5 entry points.
const signature=process.env.LOAD_SIGNATURE==='1'?await import('./signature-load-adapter.mjs'):null;
const v25=PROTOCOL_VERSION>=6,windowMs=Number(process.env.LOAD_MS??30000);
assert.ok(Number.isFinite(windowMs)&&windowMs>=1000&&windowMs<=120000);
const app=createGameServer({password:'v25-load-only',production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const url='ws://127.0.0.1:'+app.server.address().port+'/ws',peers=[],audit=[],latencies=[],frameGaps=[],liveViewGaps=[],states=[];
const tickAudit=new ActiveTickAudit(),tickSamples=tickAudit.raw;
const ledger=new LoadLedgerAudit({minimumWinnerPoint:v25?1:0}),settledIds=new Set();
const settlements={total:0,draws:0,void:0,events:0,missing:0,duplicate:0,outOfOrder:0,tailMismatch:0,errors:[],rows:[]};
const round=n=>Math.round(n*100)/100,pct=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.min(xs.length-1,Math.floor(xs.length*p))]??0,max=xs=>xs.reduce((n,x)=>Math.max(n,x),0);
let teacher,room,samplingTimer,lagMonitor,measuring=false,diagnostic;
const out=process.env.LOAD_OUT??'artifacts/v25-server-load.json';
const wireFields=(peer,type,fields={})=>{
 const actor=room?.students.get(peer.expectedId??peer.state?.me.id),slotId=fields.slotId??actor?.inventory?.growSlotId??0,b=actor?.inventory?.slots[slotId];
 if(signature)fields=signature.identify(type,fields,b,actor);
 if(type==='enhance'&&b)return {...fields,protect:fields.protect===true,quote:forgeQuote(b,fields.protect===true)};
 if((type==='queue'||type==='selectBattleSlot')&&b)return {...fields,slotId,instanceId:b.instanceId,buildRevision:b.revision};
 return fields;
};
const command=async(peer,type,fields={})=>{
 const wire=wireFields(peer,type,fields),actor=room?.students.get(peer.expectedId??peer.state?.me.id),entry=room?ledger.capture(room,actor,type,wire):null,t=performance.now(),inWindow=measuring;
 const result=await peer.send(type,wire);if(inWindow)latencies.push(performance.now()-t);ledger.observe(actor,entry,result);return result;
};
const allPhase=(phase,runId=room.runId,limit=3000)=>Promise.all([teacher,...peers.filter(p=>!p.expectedClose)].map(p=>p.until(x=>x.state?.room.phase===phase&&x.state.room.runId===runId,limit)));
const observe=(peer,item)=>{
 signature?.monitor(peer,'student');
 peer.ws.on('close',(code,reason)=>{if(!peer.expectedClose)item.closed.push({code,reason:reason.toString()});});
 peer.ws.on('message',raw=>{
  const packet=JSON.parse(raw),at=performance.now();if(packet.type==='ack'&&packet.ok&&packet.data?.playerId)peer.expectedId=packet.data.playerId;
  const issues=studentPacketIssues(packet,peer.expectedId,{v25});item.wrong+=issues.length;if(issues.length&&item.examples.length<10)item.examples.push({type:packet.type,issues});
  if(packet.type==='state'&&packet.room.paused)peer.lastMeasuredFrame=null;
  if(!measuring)return;item.bytes+=raw.length;item.maxPacket=Math.max(item.maxPacket,raw.length);
  if(packet.type==='state')item.states++;
  const battle=packet.type==='state'?packet.room?.battle:packet.type==='battle'?packet.battle:null;
  const view=battle?.arenas?.[0];
  if(view&&!peer.state?.room.paused){
    if(peer.lastView?.id===view.id&&view.tick>peer.lastView.tick)liveViewGaps.push(at-peer.lastView.at);
    if(peer.lastView?.id!==view.id||peer.lastView.tick!==view.tick)peer.lastView={id:view.id,tick:view.tick,at};
  }
  if(packet.type==='battle'){item.frames++;if(!peer.state?.room.paused){if(peer.lastMeasuredFrame!=null)frameGaps.push(at-peer.lastMeasuredFrame);peer.lastMeasuredFrame=at;}}
 });
};
const checkAudit=()=>{
 assert.equal(settlements.errors.length,0,JSON.stringify(settlements.errors));assert.equal(settlements.void,0);if(v25)assert.equal(settlements.draws,0);
 for(const key of ['missing','duplicate','outOfOrder','tailMismatch'])assert.equal(settlements[key],0,'original event '+key);
 assert.equal(states.reduce((n,x)=>n+x.wrong,0),0);assert.ok(states.every(x=>!x.closed.length));ledger.check(room);
};
try{
 teacher=await TestPeer.connect(url);signature?.monitor(teacher,'teacher');const identity=await teacher.send('create',{...signature?.handshake,password:'v25-load-only'});await teacher.until(p=>p.state);
 await teacher.send('bank',{filename:'load-English-50.txt',text:DEFAULT_BANK_TEXT});
 for(let i=0;i<30;i++){
  const peer=await TestPeer.connect(url),item={maxPacket:0,frames:0,states:0,bytes:0,wrong:0,examples:[],closed:[]};peers.push(peer);states.push(item);observe(peer,item);
  await peer.send('join',{...signature?.handshake,code:identity.code,name:`부하${i+1}`});await peer.until(p=>p.state);
 }
 room=app.rooms.get(identity.code);assert.equal(room.bank.count,50);await teacher.send('start');
 if(v25){await allPhase('QUIZ');assert.equal(room.ranking.seeded,false);await teacher.send('advance',{confirm:true});await allPhase('FORGE');await teacher.send('advance',{confirm:true});}
 await allPhase('ACTIVE');ledger.register(room);assert.ok([...room.students.values()].every(p=>p.inventory.slots.length===(v25?2:3)));
 const ids=signature?signature.ids:process.env.LOAD_ROSTER==='heroes'?['one_punch','sand_regent','magnet_lord','symbiote','chronarch','room_surgeon','fuse_bomber','turret_engineer','iceberg_sculptor','thread_puppet','photon_disc','gulper','scrap_mech','duel_guard','cue_master']:['mace','blade','tide','cannon','crimson','frost','summoner','star','reactor','returner','mason','thermal','decoy','mycelium','fracture'];
 for(const[i,p]of[...room.students.values()].entries()){
  if(signature){
   signature.assign(p.inventory.slots[0],i);
   assert.ok(buildReady(p.inventory.slots[0]));
   await command(peers[i],'createBall',{slotId:1});continue;
  }
  const form=BALL_CATALOG.find(b=>b.tier===21-Number(process.env.LOAD_LEVEL??16)&&b.classId===ids[i%ids.length]);assert.ok(form);
  Object.assign(p.inventory.slots[0],{level:20-form.tier,ballId:form.id,formId:form.id,classId:form.classId,profileId:form.classId,path:form.path??'fire',element:form.element,classChosen:true,pendingChoice:false});
  finalizeBuild(p.inventory.slots[0]);assert.ok(buildReady(p.inventory.slots[0]));assert.equal(p.inventory.slots[0].classId,form.classId);await command(peers[i],'createBall',{slotId:1});
 }
 // Set the reproducible seed inside initial match construction, before any tick,
 // event or packet can observe the arena. Never reset a running simulation.
 const startMatch=room.ranking.startMatch.bind(room.ranking);let seedIndex=0;
 room.ranking.startMatch=(a,b)=>{
  if(Number(a.name.replace('부하',''))>Number(b.name.replace('부하','')))[a,b]=[b,a];startMatch(a,b);const m=room.ranking.active.get(a.currentMatch);
  assert.equal(m.arena.tick,0);assert.equal(m.events.length,0);assert.equal(m.lastSeq,0);m.seed=210126+seedIndex++;m.builds.sort((x,y)=>Number(x.name.replace('부하',''))-Number(y.name.replace('부하','')));
  m.arena=createArena(m.builds,{id:m.id,seed:m.seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});m.frames=[];m.rawBytes=8192;m.storageBytes=8192;m.maxDecodedFrameBytes=0;room.ranking.recordFrame(m);
 };
 const settle=room.ranking.settle.bind(room.ranking);
 room.ranking.settle=(m,...args)=>{
  const result=settle(m,...args);if(room.ranking.completed.has(m.id)&&!settledIds.has(m.id)){
   settledIds.add(m.id);settlements.total++;const seq=eventSequenceAudit(m);for(const key of ['events','missing','duplicate','outOfOrder','tailMismatch'])settlements[key]+=Number(seq[key]);
   if(m.summary?.draw)settlements.draws++;if(m.status==='void'||m.recordLimited||m.recordFailure||m.arena.eventOverflow)settlements.void++;
   try{assert.equal(m.summary?.status,'complete');assert.ok(m.arena.done);assert.equal(m.summary.winnerId,m.arena.outcome?.winnerId??null);ledger.settle(room,m);}catch(e){settlements.errors.push({matchId:m.id,error:e.message});}
   settlements.rows.push({matchId:m.id,seed:m.seed,ticks:m.arena.tick,status:m.status,winnerId:m.summary?.winnerId,draw:m.summary?.draw,reason:m.summary?.reason,finalHash:m.summary?.finalHash,sequence:seq,recordMetrics:m.recordMetrics});
  }return result;
 };
 // Paired simultaneous sends preserve the same 15 opponents and reduce queue
 // setup skew without changing the live matching or pause rules.
 for(let i=0;i<30;i+=2)await Promise.all([command(peers[i],'queue',{slotId:0}),command(peers[i+1],'queue',{slotId:0})]);
 assert.equal(room.ranking.active.size,15);await teacher.send('pause');await Promise.all([teacher,...peers].map(p=>p.until(x=>x.state?.room.paused===true)));
 const assigned=[...room.ranking.active.values()].map(m=>({id:m.id,seed:m.seed,builds:m.builds}));
 const sceneSignature=assigned.map(m=>({seed:m.seed,builds:m.builds.map(b=>({classId:b.classId,ballId:b.ballId,level:b.level,traitId:b.traitId}))}));
 const startingTicks=[...room.ranking.active.values()].map(m=>({seed:m.seed,tick:m.arena.tick}));
 const tick=room.ranking.tick.bind(room.ranking);room.ranking.tick=(...args)=>measuring?tickAudit.observe(room.ranking,()=>tick(...args)):tick(...args);
 const lag=monitorEventLoopDelay({resolution:10});lagMonitor=lag;lag.enable();const cpuStart=process.cpuUsage(),wallStart=performance.now(),heapStart=process.memoryUsage().heapUsed,teacherBytesAt=teacher.bytes;
 let peakHeap=heapStart,peakRss=process.memoryUsage().rss,activeDuelMs=0,lastSample=wallStart,lastActive=room.ranking.active.size;const activeSamples=[];
 const sample=()=>{const at=performance.now(),m=process.memoryUsage();peakHeap=Math.max(peakHeap,m.heapUsed);peakRss=Math.max(peakRss,m.rss);activeDuelMs+=(at-lastSample)*lastActive;lastSample=at;lastActive=room.ranking.active.size;activeSamples.push({wallMs:round(at-wallStart),active:lastActive});};
 measuring=true;samplingTimer=setInterval(sample,100);await teacher.send('resumeGame');await Promise.all([teacher,...peers].map(p=>p.until(x=>x.state?.room.paused===false)));
 const end=wallStart+windowMs;
 while(performance.now()<end){
  await Promise.all(peers.map(async peer=>{
   const p=room.students.get(peer.expectedId),q=p.rankingQuestion;if(q)await command(peer,'answer',{questionId:q.id,attemptId:q.attemptId,answerId:q.correctAnswer.id});
   const b=p.inventory.slots[1],receipt=b.lastForge,fields={slotId:1,resultId:receipt?.resultId};
   if(receipt&&!receipt.acknowledged){if(room.ranking.clockMs>=receipt.readyAt)await command(peer,'ackForge',fields);}
   else if(signature&&b.pendingChoice)await signature.decide(command,peer,fields,b);
   else if(b.pendingChoice){if(b.level>=10&&!b.path)await command(peer,'choosePath',{...fields,pathId:'fire'});else await command(peer,'chooseBall',{...fields,ballId:getBallChoices(b)[0].id});}
   else if(b.hiddenOffer&&b.hiddenDecision===null)await command(peer,'hidden',{...fields,accept:false});
   else if(b.pendingTrait)await command(peer,'chooseTrait',{...fields,traitId:compatibleTraits(b)[0].id});
   else if(b.level<19&&p.inventory.tickets>=normalCost(b.level))await command(peer,'enhance',{slotId:1,protect:false});
  }));checkAudit();await delay(400);
 }
 sample();measuring=false;clearInterval(samplingTimer);lag.disable();const elapsed=performance.now()-wallStart,cpu=process.cpuUsage(cpuStart);
 const endingTicks=startingTicks.map(start=>{const live=[...room.ranking.active.values()].find(m=>m.seed===start.seed),ended=settlements.rows.find(m=>m.seed===start.seed);return {seed:start.seed,tick:live?.arena.tick??ended?.ticks,done:!live};});
 assert.ok(endingTicks.every(x=>Number.isInteger(x.tick)));
 const simulatedDuelTicks=endingTicks.reduce((n,x,i)=>n+x.tick-startingTicks[i].tick,0);
 assert.equal(tickAudit.arenaSteps,simulatedDuelTicks,'per-call arena steps must equal exact start/end ticks including settled matches');
 audit.push({mode:'ranking',clients:31,normalClockMs:round(elapsed),requestedWindowMs:windowMs,maxSimultaneous:room.ranking.metrics.maxActive,
  serverTickBatchMs:{count:tickSamples.length,p50:round(pct(tickSamples,.5)),p95:round(pct(tickSamples,.95)),max:round(max(tickSamples))},ackMs:{count:latencies.length,p50:round(pct(latencies,.5)),p95:round(pct(latencies,.95)),max:round(max(latencies))},
  nonemptyTickBatchMs:{count:tickAudit.worked.length,p50:round(pct(tickAudit.worked,.5)),p95:round(pct(tickAudit.worked,.95)),max:round(max(tickAudit.worked))},simulationWork:{...tickAudit.summary(),sharedProcessCpuMicrosecondsPerArenaTick:round((cpu.user+cpu.system)/Math.max(1,simulatedDuelTicks)),scope:'CPU includes server, all clients, audits and idle costs; this ratio is not isolated simulator kernel time.'},
  liveViewGapMs:{count:liveViewGaps.length,p95:round(pct(liveViewGaps,.95)),max:round(max(liveViewGaps))},
  eventLoopMs:{p95:round(lag.percentile(95)/1e6),max:round(lag.max/1e6)},frameGapMs:{count:frameGaps.length,p95:round(pct(frameGaps,.95)),max:round(max(frameGaps))},cpuOneCorePercent:round((cpu.user+cpu.system)/(elapsed*1000)*100),
  heapStartMiB:round(heapStart/2**20),heapPeakMiB:round(peakHeap/2**20),rssPeakMiB:round(peakRss/2**20),maxPacketBytes:max(states.map(s=>s.maxPacket)),totalFrames:states.reduce((n,s)=>n+s.frames,0),totalStates:states.reduce((n,s)=>n+s.states,0),studentBytes:states.reduce((n,s)=>n+s.bytes,0),teacherBytes:teacher.bytes-teacherBytesAt,
  privacyErrors:states.reduce((n,s)=>n+s.wrong,0),startingTicks,endingTicks,simulatedDuelTicks,simulatedDuelSeconds:round(simulatedDuelTicks/60),completedDuringWindow:endingTicks.filter(x=>x.done).length,activeDuelMs:round(activeDuelMs),averageActiveDuels:round(activeDuelMs/elapsed),activeSamples,assigned,measurementScope:'Only counters collected between paused-fixture resume and window end. Same initial pairs/seeds; setup tick skew and different KO completion times are retained and reported. Active-duel wall time is sampled at 100ms; exact simulated duel ticks are also reported.'});
 assert.ok(states.every(s=>s.frames>0));checkAudit();
 const first=[...room.students.values()][0],wallet=first.inventory.tickets;peers[0].expectedClose=true;peers[0].disconnect();const resumed=await TestPeer.connect(url);resumed.expectedId=first.id;peers.push(resumed);observe(resumed,states[0]);
 await command(resumed,'resume',{code:room.code,token:first.token});await resumed.until(p=>p.state?.me.id===first.id&&p.state.room.runId===room.runId);assert.equal(resumed.state.me.inventory.tickets,wallet);
 // Finish approved choices with real commands, then wait for normal 40s duels.
 // No time jumps or discarded pre-measurement events/frames are used.
 await Promise.all(peers.filter(p=>!p.expectedClose).map(async peer=>{
  for(let n=0;n<8;n++){
   const p=room.students.get(peer.expectedId),b=p.inventory.slots[1],r=b.lastForge,fields={slotId:1,resultId:r?.resultId};
   if(r&&!r.acknowledged){await delay(Math.max(0,r.readyAt-room.ranking.clockMs)+5);await command(peer,'ackForge',fields);}
   else if(signature&&b.pendingChoice)await signature.decide(command,peer,fields,b);
   else if(b.pendingChoice){if(b.level>=10&&!b.path)await command(peer,'choosePath',{...fields,pathId:'fire'});else await command(peer,'chooseBall',{...fields,ballId:getBallChoices(b)[0].id});}
   else if(b.hiddenOffer&&b.hiddenDecision===null)await command(peer,'hidden',{...fields,accept:false});
   else if(b.pendingTrait)await command(peer,'chooseTrait',{...fields,traitId:compatibleTraits(b)[0].id});else return;
  }throw new Error('pending forge choices did not finish');
 }));
 await teacher.send('endSession',{confirm:true});await allPhase('RESULTS',room.runId,50000);checkAudit();assert.equal(room.ranking.active.size,0);assert.equal(settlements.total,15);assert.equal(room.ranking.completed.size,settledIds.size);
 assert.ok([...room.students.values()].every(p=>p.recentMatches.length===1));
 const replay=await resumed.send('replay',{matchId:first.recentMatches[0]}),reader=createReplayFrameReader(replay);
 try{const final=await reader.get(reader.length-1);assert.ok(final.done);assert.equal(createHash('sha256').update(JSON.stringify({frame:final,events:replay.events,outcome:final.outcome??undefined})).digest('hex'),replay.finalHash);}finally{reader.close();}
 if(signature)audit[0].signature=signature.check(room,replay,ledger);
 audit[0].replay={records:room.ranking.records.size,compressedBytes:room.ranking.recordBytes,frames:replay.frames.length,events:replay.events.length,roundTrip:true,hashVerified:true};
 const previousRun=room.runId;await teacher.send('rematch');await allPhase('LOBBY');assert.notEqual(room.runId,previousRun);
 if(v25)for(const mode of ['rumble','combined'])await assert.rejects(teacher.send('settings',{mode}),/랭킹/);
 audit[0].retiredModesRejected=v25?true:'Not applicable to preserved v2.4 baseline';
 const result={status:'PASS',version:signature?.handshake.contentVersion??CONTENT_VERSION,generatedAt:new Date().toISOString(),combatTuning:{duelSeconds:COMBAT.duelSeconds,radius:COMBAT.radius,burningStartSeconds:COMBAT.burningStart??null,pressureDamageEnabled:!v25},
  preparation:v25?'Teacher-confirmed QUIZ/FORGE, all-peer phase barriers, then paused assigned-duel fixture/resume. Preparation boundary timing is tested separately.':'Baseline direct ACTIVE, all-peer barrier, then the same paused assigned-duel fixture/resume.',scope:'One Windows PC, loopback, assigned builds, shared Node server/client/audit process. Not AWS/classroom devices. Different active-duel time from actual KO is reported, not normalized away.',
  environment:{node:process.version,os:`${platform()} ${release()} ${arch()}`,cpu:cpus()[0].model,logicalCpus:cpus().length,totalMemoryGiB:round(totalmem()/2**30)},audit,settlements,ledger:ledger.snapshot(),source,roster:ids,economyVersion:signature?.handshake.economyVersion??ECONOMY_VERSION,fixtureLevel:Number(process.env.LOAD_LEVEL??16),sceneSignature,bank:{count:50,sha256:createHash('sha256').update(DEFAULT_BANK_TEXT).digest('hex'),setup:'50-question text uploaded through the authenticated LOBBY bank command.'},
  executionCondition:process.env.LOAD_QUIET==='1'?'No parallel project CPU tests; OS background activity uncontrolled.':'Parallel activity not excluded.',comparisonWindowAtLeast30Seconds:windowMs>=30000};
 result.sourceAfter=await sourceFingerprint(target,{includePublic:false});result.sourceStable=result.sourceAfter.sha256===source.sha256;assert.ok(result.sourceStable||signature&&process.env.V3_SMOKE==='1','server/simulator changed during measurement');
 await mkdir(path.dirname(out),{recursive:true});await writeFile(out,JSON.stringify(result,null,2));if(!signature)console.log(JSON.stringify({...result,ledger:undefined,audit:result.audit.map(({assigned,activeSamples,...r})=>r)},null,2));
}catch(error){diagnostic={status:'FAIL',error:error.stack,source,sourceAfter:await sourceFingerprint(target,{includePublic:false}),audit,settlements,ledger:ledger.snapshot(),privacy:states.map(({wrong,examples,closed})=>({wrong,examples,closed})),ackObserved:{count:latencies.length,p95:pct(latencies,.95),max:max(latencies)},scope:'Local development test; failures retained, no retries'};await mkdir(path.dirname(out),{recursive:true});await writeFile(out,JSON.stringify(diagnostic,null,2));console.error(error.stack);process.exitCode=1;}
finally{measuring=false;clearInterval(samplingTimer);lagMonitor?.disable();for(const peer of peers){peer.expectedClose=true;peer.disconnect();}teacher?.disconnect();await app.close();}
