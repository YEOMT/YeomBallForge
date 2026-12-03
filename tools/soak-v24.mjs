import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import os from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {createReplayFrameReader} from '../packages/replay/frame-codec.js';
const target=path.resolve(process.env.V24_TARGET_ROOT||'.'),load=p=>import(pathToFileURL(path.join(target,p)).href);
const [{createGameServer},{TestPeer},{BALL_CATALOG},{getBallChoices},{finalizeBuild,forgeQuote},{compatibleTraits}]=await Promise.all([load('apps/server/index.js'),load('tools/ws-client.js'),load('packages/content/balls.js'),load('packages/content/balls.js'),load('packages/content/forge.js'),load('packages/content/traits.js')]);
const {ECONOMY_VERSION,normalCost}=await load('packages/content/economy.js');
const currentEconomy=ECONOMY_VERSION==='forge-economy-2.4.0';
const duration=Number(process.env.SOAK_MS||900000),out=process.env.SOAK_OUT||'artifacts/v24-soak.json';
const app=createGameServer({password:'local-soak-fixture',production:false,origins:[]});app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const url='ws://127.0.0.1:'+app.server.address().port+'/ws',peers=[],latencies=[],samples=[],errors=[],audit={privacy:0,reconnects:0,replays:0,pauses:0,commands:0,maxPacket:0};
let host,room;const pct=(a,p)=>[...a].sort((a,b)=>a-b)[Math.floor((a.length-1)*p)]??0;
// Controlled traffic uses current server fixture identities. Invalid/stale requests
// are separate contract tests; there are no automatic retries or timeout ignores.
const wireFields=(peer,type,fields={})=>{
 if(!currentEconomy)return fields;
 const actor=room?.students.get(peer.state?.me.id),slotId=fields.slotId??actor?.inventory?.growSlotId??0;
 const b=actor?.inventory?.slots[slotId]??actor?.build;
 if(type==='enhance'&&b)return {...fields,protect:fields.protect===true,quote:forgeQuote(b,fields.protect===true)};
 if((type==='queue'||type==='selectBattleSlot')&&b)return {...fields,slotId,instanceId:b.instanceId,buildRevision:b.revision};
 return fields;
};
audit.closed=[];
const command=async(peer,type,fields={})=>{const t=performance.now(),commandId=randomUUID();let r;try{r=await peer.send(type,wireFields(peer,type,fields),commandId);}catch(e){const actor=room?.students.get(peer.state?.me.id);report.commandFailure={type,commandId,elapsedMs:performance.now()-t,serverAccepted:actor?.seen.has(commandId)??null,serverBuffered:actor?.socket?.bufferedAmount,clientBuffered:peer.ws.bufferedAmount,clientState:peer.ws.readyState,lastAck:peer.lastAck??null,eventLoopMaxMs:lag.max/1e6,logicalMs:room?.ranking?.clockMs,completed:room?.ranking?.completed.size};throw new Error(`${e.message}; socketState=${peer.ws.readyState}; lastClose=${JSON.stringify(peer.lastClose??null)}`,{cause:e});}latencies.push(performance.now()-t);audit.commands++;return r;};
const observe=peer=>{peer.ws.on('close',(code,reason)=>{peer.lastClose={code,reason:reason.toString(),expected:Boolean(peer.expectedClose)};if(audit.closed.length<128)audit.closed.push(peer.lastClose);});peer.ws.on('message',raw=>{audit.maxPacket=Math.max(audit.maxPacket,raw.length);const m=JSON.parse(raw);if(m.type==='ack')peer.lastAck={commandId:m.commandId,ok:m.ok,at:performance.now()};if(m.type==='state'){if(m.room.ranking?.featured)audit.privacy++;for(const p of m.room.players)if(['tickets','inventory','quizLedger','token'].some(k=>k in p))audit.privacy++;}if(m.type==='battle'&&m.battle.arenas.some(a=>!a.balls.some(b=>b.id===peer.state?.me.id)))audit.privacy++;});};
// RankingSession.completed is an ID Set, while its replay records are pruned to
// three per student. Inspect every actual settlement before that pruning can
// erase its evidence; an arbitrary surviving replay is not an all-match audit.
function inspectSettlement(m){
 const s=m.summary,o=m.arena.outcome,ids=m.builds.map(b=>b.id),issues=[];
 const voided=s?.status==='void'||o?.void===true;
 const invalid=Boolean(m.recordLimited||m.recordFailure||m.arena.eventOverflow);
 if(!s||s.matchId!==m.id||!['complete','void'].includes(s.status)||s.status!==m.status)issues.push('summary-status');
 if(ids.length!==2||new Set(ids).size!==2||s?.participants?.length!==2||new Set(s.participants.map(p=>p.id)).size!==2||s.participants.some(p=>!ids.includes(p.id))||s?.players?.length!==2||new Set(s.players.map(p=>p.id)).size!==2||s.players.some(p=>!ids.includes(p.id)))issues.push('participant-identity');
 if(typeof s?.draw!=='boolean'||!Number.isInteger(s?.durationTicks)||s.durationTicks<0)issues.push('summary-types');
 if(!voided&&(!m.arena.done||!o||typeof o.draw!=='boolean'||o.draw!==s?.draw||(o.draw?o.winnerId!==null||s?.winnerId!==null:!ids.includes(o.winnerId)||o.winnerId!==s?.winnerId)))issues.push('outcome');
 if(s?.players?.some(p=>![p.ratingBefore,p.ratingAfter,p.delta].every(Number.isFinite))||s?.players?.reduce((n,p)=>n+p.delta,0)!==0)issues.push('settled-ratings');
 return {voided,invalid,issues};
}
const settlementSessions=[];
audit.settlements={total:0,complete:0,draws:0,void:0,invalid:0,unexpectedOutcome:0,runs:[],examples:[]};
audit.recordStorage={scope:'Serialized source/encoded record/at-most-two decoded frame byte budgets, not actual V8 heap measurements',maxExpandedSourceBytes:0,maxEncodedRecordBytes:0,maxWorkingSerializedBytes:0,maxDecodedFrameBytes:0};
function watchSettlements(ranking,runId){
 const row={runId,observed:0,completed:0,missing:0,void:0,invalid:0,unexpectedOutcome:0},seen=new Set(),original=ranking.settle.bind(ranking);
 audit.settlements.runs.push(row);settlementSessions.push({ranking,row,seen});
 ranking.settle=(m,...args)=>{
  const result=original(m,...args);
  if(ranking.completed.has(m.id)&&!seen.has(m.id)){
   seen.add(m.id);row.observed++;const check=inspectSettlement(m),all=audit.settlements;all.total++;
   if(m.summary?.status==='complete')all.complete++;if(m.summary?.draw===true)all.draws++;
   if(m.recordMetrics)for(const key of ['expandedSourceBytes','encodedRecordBytes','workingSerializedBytes','maxDecodedFrameBytes']){const target=key==='maxDecodedFrameBytes'?key:'max'+key[0].toUpperCase()+key.slice(1);audit.recordStorage[target]=Math.max(audit.recordStorage[target],m.recordMetrics[key]);}
   for(const [key,flag]of [['void',check.voided],['invalid',check.invalid],['unexpectedOutcome',check.issues.length>0]])if(flag){row[key]++;all[key]++;}
   if((check.voided||check.invalid||check.issues.length)&&all.examples.length<20){
    const frames=m.frames,events=m.events,bytes=value=>{const json=JSON.stringify(value);return json===undefined?0:Buffer.byteLength(json);};
    const fieldBytes=rows=>{const sums={};for(const row of rows)for(const [key,value]of Object.entries(row))sums[key]=(sums[key]??0)+bytes(value);return Object.fromEntries(Object.entries(sums).sort((a,b)=>b[1]-a[1]));};
    all.examples.push({runId,matchId:m.id,status:m.status,reason:m.summary?.reason,recordFailure:m.recordFailure??null,issues:check.issues,
      seed:m.seed,builds:structuredClone(m.builds),tick:m.arena.tick,lastSeq:m.lastSeq,arenaSeq:m.arena.seq,eventOverflow:m.arena.eventOverflow,
      frameEncoding:frames[0]?.data?'deflate-json-frames-v1':'legacy-full',expandedSourceBytes:m.rawBytes,storageBytes:m.storageBytes??m.rawBytes,recordMetrics:m.recordMetrics??null,frameCount:frames.length,eventCount:events.length,frameJsonBytes:bytes(frames),eventJsonBytes:bytes(events),frameFieldBytes:fieldBytes(frames),eventFieldBytes:fieldBytes(events),compressedRecordBytes:ranking.records.get(m.id)?.bytes.length??null});
   }
  }
  return result;
 };
}
function checkSettlements(){
 for(const {ranking,row,seen}of settlementSessions){row.completed=ranking.completed.size;row.missing=[...ranking.completed].filter(id=>!seen.has(id)).length;assert.equal(row.missing,0,'every completed ID must have an inspected settlement');assert.equal(row.observed,row.completed,'settlement audit must include every match, including pruned replay records');}
 assert.equal(audit.settlements.void,0,'normal soak must not settle void games');assert.equal(audit.settlements.invalid,0,'normal soak must not overflow or lose original events');assert.equal(audit.settlements.unexpectedOutcome,0,'normal soak outcomes must have consistent typed winners/draws and identities');
}
const report={scope:'Real wall-clock local 31 sockets with assigned legal combat builds, shared server/client process. Server and simulation source fingerprint excludes browser-only public files. Not natural classroom or AWS.',executionCondition:process.env.SOAK_QUIET==='1'?'No parallel project CPU tests; background OS activity is not controlled.':'Parallel development activity was not excluded.',source:await sourceFingerprint(target,{includePublic:false}),durationRequestedMs:duration,environment:{node:process.version,cpu:os.cpus()[0].model,logicalCpus:os.cpus().length,totalMemoryGiB:os.totalmem()/2**30},audit,samples,errors};
const lag=monitorEventLoopDelay({resolution:20});let began,cpuStart;
try{
  host=await TestPeer.connect(url);const identity=await command(host,'create',{password:'local-soak-fixture'});await host.until(p=>p.state);
  await command(host,'settings',{sessionMinutes:30});
  for(let i=0;i<30;i++){const p=await TestPeer.connect(url);peers.push(p);observe(p);await command(p,'join',{code:identity.code,name:'장기검사'+(i+1)});await p.until(x=>x.state);}
  room=app.rooms.get(identity.code);await command(host,'start');await peers[0].until(p=>p.state.room.phase==='ACTIVE');
  watchSettlements(room.ranking,room.runId);
  audit.domains={starts:0,ends:0,cancels:0,partitions:0,positiveHits:0,maxPerArena:0};
  const recordEvents=room.ranking.recordEvents.bind(room.ranking);
  room.ranking.recordEvents=m=>{
    const before=m.events.length;recordEvents(m);
    audit.domains.maxPerArena=Math.max(audit.domains.maxPerArena,m.arena.domain?.regions.length??0);
    for(const e of m.events.slice(before)){
      if(e.type==='domain-start')audit.domains.starts++;
      if(e.type==='domain-end')audit.domains.ends++;
      if(e.type==='domain-cancel')audit.domains.cancels++;
      if(e.type==='domain-partition')audit.domains.partitions++;
      if(e.type==='hit'&&e.awakeningId&&e.damage>0)audit.domains.positiveHits++;
    }
  };
  const roster=['fuse_bomber','spark_alchemist','ember_pact','tai_chi','bubble_crafter','iceberg_sculptor','magnet_lord','photon_disc','volt_yoyo','sand_regent','scrap_mech','domino_builder','symbiote','gulper','burrower','flash_draw','duel_guard','crescent_reaper','infinity_adept','chronarch','room_surgeon','trickster','turret_engineer','thread_puppet','one_punch','cue_master','wall_runner','balloon_brawler','mace','star'];report.roster=roster;report.economyVersion=ECONOMY_VERSION;report.fixtureLevels=[18,19,20];
  for(let i=0;i<peers.length;i++){const p=room.students.get(peers[i].state.me.id),f=BALL_CATALOG.find(x=>x.classId===roster[i%roster.length]&&x.tier===(3-i%3));Object.assign(p.inventory.slots[0],{level:20-f.tier,ballId:f.id,formId:f.id,classId:f.classId,profileId:f.classId,path:f.path??'fire',element:f.element,pendingChoice:false});finalizeBuild(p.inventory.slots[0]);await command(peers[i],'createBall',{slotId:1});}
  began=performance.now();cpuStart=process.cpuUsage();lag.enable();let iteration=0,nextSample=0,nextReconnect=60000,pauseDone=false;
  while(performance.now()-began<duration){
    await Promise.all(peers.map(async peer=>{
      const p=room.students.get(peer.state.me.id),q=p.rankingQuestion;
      if(!p.currentMatch&&!p.queue)await command(peer,'queue',{slotId:0});
      if(q&&iteration%3===0)await command(peer,'answer',{questionId:q.id,attemptId:q.attemptId,answerId:q.correctAnswer.id});
      const b=p.inventory.slots[1],r=b.lastForge,fields={slotId:1,resultId:r?.resultId};
      if(r&&!r.acknowledged){if(room.ranking.clockMs>=(r.readyAt??r.createdAt+300))await command(peer,'ackForge',fields);}
      else if(b.pendingChoice){if(b.level>=10&&!b.path)await command(peer,'choosePath',{...fields,pathId:'fire'});else await command(peer,'chooseBall',{...fields,ballId:getBallChoices(b)[0].id});}
      else if(b.hiddenOffer&&b.hiddenDecision===null)await command(peer,'hidden',{...fields,accept:false});
      else if(b.pendingTrait)await command(peer,'chooseTrait',{...fields,traitId:compatibleTraits(b)[0].id});
      else if(iteration%4===0&&b.level<19&&p.inventory.tickets>=(normalCost?.(b.level)??1))await command(peer,'enhance',{slotId:1,protect:false});
    }));
    const elapsed=performance.now()-began;
    if(iteration%20===0){const p=room.students.get(peers[0].state.me.id);if(p.recentMatches.length){const r=await command(peers[0],'replay',{matchId:p.recentMatches[0]});assert.ok(r.frames.length&&r.finalHash&&!r.unavailableReason);const reader=createReplayFrameReader(r);try{const final=await reader.get(reader.length-1);assert.equal(final.done,true);assert.equal(createHash('sha256').update(JSON.stringify({frame:final,events:r.events,outcome:final.outcome??undefined})).digest('hex'),r.finalHash);}finally{reader.close();}audit.replays++;}}
    if(elapsed>=nextReconnect){const i=Math.floor(elapsed/60000)%30,p=room.students.get(peers[i].state.me.id),wallet=p.inventory.tickets;peers[i].expectedClose=true;peers[i].disconnect();peers[i]=await TestPeer.connect(url);observe(peers[i]);await command(peers[i],'resume',{code:room.code,token:p.token});await peers[i].until(x=>x.state?.me.id===p.id);assert.equal(peers[i].state.me.inventory.tickets,wallet);audit.reconnects++;nextReconnect+=60000;}
    if(!pauseDone&&elapsed>=duration/2){const before=room.ranking.clockMs;await command(host,'pause');const paused=room.ranking.clockMs;await delay(2000);assert.equal(room.ranking.clockMs,paused);await command(host,'resumeGame');assert.ok(paused>=before);pauseDone=true;audit.pauses++;}
    if(elapsed>=nextSample){const m=process.memoryUsage();samples.push({wallMs:elapsed,logicalMs:room.ranking.clockMs,active:room.ranking.active.size,completed:room.ranking.completed.size,records:room.ranking.records.size,archiveBytes:room.ranking.recordBytes,heapMiB:m.heapUsed/2**20,rssMiB:m.rss/2**20});console.log('SOAK',Math.floor(elapsed/1000),'s',samples.at(-1).completed,'matches',Math.round(m.rss/2**20),'MiB');await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(report,null,2));nextSample+=30000;}
    checkSettlements();assert.equal(audit.privacy,0);assert.ok(room.ranking.recordBytes<=64*1024*1024);iteration++;await delay(1000);
  }
  const cpu=process.cpuUsage(cpuStart);report.wallMs=performance.now()-began;report.completedMatches=room.ranking.completed.size;report.maxActive=room.ranking.metrics.maxActive;report.cpuOneCorePercent=(cpu.user+cpu.system)/(report.wallMs*1000)*100;report.ack={p50:pct(latencies,.5),p95:pct(latencies,.95),max:Math.max(...latencies)};report.tickBatch={p95:pct(room.ranking.metrics.tickMs,.95),max:Math.max(...room.ranking.metrics.tickMs)};report.eventLoop={p95:lag.percentile(95)/1e6,max:lag.max/1e6};
  await command(host,'endSession');await host.until(p=>p.state.room.phase==='RESULTS',50000);checkSettlements();const runId=room.runId;await command(host,'rematch');await host.until(p=>p.state.room.phase==='LOBBY');assert.notEqual(room.runId,runId);await command(host,'start');await peers[0].until(p=>p.state.room.phase==='ACTIVE');watchSettlements(room.ranking,room.runId);assert.equal(peers[0].state.me.inventory.tickets,10);assert.equal(peers[0].state.me.rating,1000);await command(peers[0],'queue',{slotId:0});await command(peers[1],'queue',{slotId:0});assert.equal(room.ranking.active.size,1);await command(host,'endSession');await host.until(p=>p.state.room.phase==='RESULTS',50000);checkSettlements();
  assert.equal((await sourceFingerprint(target,{includePublic:false})).sha256,report.source.sha256,'server or simulation source changed during the measured soak');
  report.rematch=true;assert.ok(report.wallMs>=duration);assert.equal(audit.privacy,0);assert.equal(audit.closed.filter(c=>!c.expected).length,0,'unexpected WebSocket disconnection');report.status='PASS';
}catch(e){errors.push(e.stack);report.status='FAIL';console.error(e.stack);process.exitCode=1;}
finally{
 report.observedWallMs=began?performance.now()-began:0;report.ackObserved={n:latencies.length,p95:pct(latencies,.95),max:Math.max(0,...latencies)};report.eventLoopObserved={p95:lag.percentile(95)/1e6,max:lag.max/1e6};
 report.sourceAfter=await sourceFingerprint(target,{includePublic:false});report.sourceStable=report.sourceAfter.sha256===report.source.sha256;lag.disable();for(const p of peers){p.expectedClose=true;p.disconnect();}host?.disconnect();await app.close();
 // A final timer tick may settle a match between an assertion and shutdown.
 // Refresh counts without changing the original failure status or assertion.
 for(const {ranking,row,seen}of settlementSessions){row.completed=ranking.completed.size;row.missing=[...ranking.completed].filter(id=>!seen.has(id)).length;}
 await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(report,null,2));
}
