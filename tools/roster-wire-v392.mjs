// From the checkout root, run node tools/roster-wire-v392.mjs.
// Synthetic classroom on one Node process and an ephemeral loopback WSS port.
// No clock overrides. The server fixes two offer paths and endgame builds.
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {AutoBroadcast} from '../public/auto-broadcast.js';
import {signatureQuote} from '../packages/content/signature-economy.js';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {existsSync} from 'node:fs';
import {createServer} from 'node:https';
import {setTimeout as sleep} from 'node:timers/promises';
import {createGameServer} from '../apps/server/index.js';
import {RANKING_RULES} from '../apps/server/ranking.js';
import {unpackFrame} from '../apps/server/replay-record.js';
import {validateReplayRecord,createReplayFrameReader} from '../packages/replay/frame-codec.js';
import {SIGNATURE_HANDSHAKE,MAX_PAYLOAD} from '../packages/protocol/index.js';
import {SIGNATURE_CLASSES,SIGNATURE_HIDDEN_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {effectiveDisplayLevel} from '../packages/content/economy.js';
import {TestPeer} from './ws-client.js';

function certificate() {
  const gitSSL='C:/Program Files/Git/usr/bin/openssl.exe';
  const openssl=process.platform==='win32' && existsSync(gitSSL) ? gitSSL : 'openssl';
  const {stdout,status}=spawnSync(openssl,['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
    '-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout','-','-out','-'],
    {encoding:'utf8',windowsHide:true});
  assert.equal(status,0,'OpenSSL required');
  const [key,cert]=[...stdout.matchAll(/-----BEGIN ([A-Z ]+)-----[\s\S]*?-----END \1-----/g)].map(m=>m[0]);
  return {key,cert};
}

const origin='https://127.0.0.1', password=randomUUID();
const app=createGameServer({production:true,password,origins:[origin]});
const {key,cert}=certificate();
const tls=createServer({key,cert});
tls.on('upgrade',(req,socket,head)=>app.server.emit('upgrade',req,socket,head));
const report={node:process.version,handshake:SIGNATURE_HANDSHAKE,transport:'TLS loopback',
  fixture:'one process, 31 WSS, synthetic correct keys, deterministic offer draws + Lv.20-22 slot 0 presets, real clock',
  packetLimit:MAX_PAYLOAD,offers:[],expectedRejections:0,restores:0,replayChunks:0,commands:0,acks:0,shortFrames:0,
  unexpectedDisconnects:0,maxPacketBytes:0,maxBufferedBytes:0,archiveBytesPeak:0,reservedBytesPeak:0,
  archiveLimit:RANKING_RULES.maxArchiveBytes,recordLimit:RANKING_RULES.maxRecordBytes};
const cpu=process.cpuUsage(), initialMemory=process.memoryUsage(), stages=new Map();
const lag=monitorEventLoopDelay({resolution:10});
lag.enable();
const started=performance.now(), peers=[], timings={}, leagueViews=new Map(),cupViews=new Set();
const finalViews=new Set(),cupIntro=new Set(),manualViews=new Set(),roster=new Map();
let room,closing=false,invalidView=false;
import {cupFields} from './cup-controls.mjs';
async function wait(check,label,seconds=50) {
  const deadline=performance.now()+seconds*1000;
  while(!check()){
    if(invalidView)throw Error('Incorrect arena assignment or exposure');
    if(report.unexpectedDisconnects)throw Error('Unexpected disconnect');
    if(performance.now()>deadline)throw Error('Timeout on '+label);
    await sleep(25);
  }
}

function inspect(p,raw) {
  report.maxPacketBytes=Math.max(report.maxPacketBytes,raw.length);
  const packet=JSON.parse(raw);
  if(packet.type==='replayChunk')report.replayChunks++;
  if(packet.room?.players?.some(r=>r.inventory||r.acceptedHidden))invalidView=true;
  const battle=packet.room?.battle??packet.battle;
  if (!battle || !p.id) return;
  const cup=battle.cupPresentation, arena=battle.arenas[0];
  if(cup&&p.host){
    if(!stages.has(cup.round))stages.set(cup.round,new Set());
    stages.get(cup.round).add(cup.stage);
  }
  if(cup?.stage==='round-intro' && !arena && battle.bracket.length===31)cupIntro.add(p.id);
  if(battle.arenas.length>1)invalidView=true;
  if(!arena || !arena.tick) return;
  report.shortFrames+=Number(packet.type==='battle');
  if(arena.balls.some(b=>b.classId!==roster.get(b.id)?.classId ||
    effectiveDisplayLevel(b)!==roster.get(b.id)?.level))invalidView=true;
  if(cup?.watchMode==='manual' && cup.selectedMatchId===arena.id)manualViews.add(p.id);
  // Final spectators follow the selected public broadcast.
  const final=cup?.roundSize===2&&battle.matches.length===1&&battle.matches[0].id===arena.id;
  if(final)finalViews.add(p.id);
  if(p.host) return;
  const own=arena.balls.some(b=>b.id===p.id);
  if(own && cup)cupViews.add(p.id);
  if(own && !cup)leagueViews.set(p.id,arena.id);
  if(!own&&(!cup||arena.id!==cup.selectedMatchId))invalidView=true;
}

async function send(p,type,fields={},commandId=randomUUID()) {
  const at=performance.now();
  report.commands++;
  const result=await p.send(type,{...(p.state?cupFields(p.state.room):{}),...fields,phaseRevision:p.state?.room.phaseRevision,
    connectionEpoch:p.epoch},commandId,45000);
  report.acks++;
  (timings[type]??=[]).push(Math.ceil(performance.now()-at));
  return result;
}
async function connect(host,fields) {
  const p=await TestPeer.connect('wss://127.0.0.1:'+tls.address().port+'/ws',
    {origin,ca:cert,rejectUnauthorized:true,followRedirects:false,handshakeTimeout:30000,perMessageDeflate:true});
  peers.push(p);p.host=host;
  p.ws.on('message',raw=>inspect(p,raw));
  p.ws.on('close',()=>{if(!closing&&!p.plannedDrop)report.unexpectedDisconnects++;});
  const info=await send(p,fields.token?'resume':host?'create':'join',{...SIGNATURE_HANDSHAKE,...fields});
  p.id=info.playerId;p.epoch=info.connectionEpoch;p.token=info.token;
  await wait(()=>p.state?.me.id===p.id,'identity');
  return p;
}
function sample() {
  const {heapUsed,rss}=process.memoryUsage();
  report.heapPeak=Math.max(report.heapPeak??0,heapUsed);
  report.rssPeak=Math.max(report.rssPeak??0,rss);
  const r=room?.ranking;
  if(!r)return;
  report.maxBufferedBytes=Math.max(report.maxBufferedBytes,...[...app.wss.clients].map(ws=>ws.bufferedAmount));
  report.archiveBytesPeak=Math.max(report.archiveBytesPeak,r.recordBytes);
  report.reservedBytesPeak=Math.max(report.reservedBytesPeak,r.recordBytes+r.active.size*report.recordLimit);
}

// All decisions travel over WSS. A server-local draw stream reaches the two
// 3% offers deterministically. Neither peer chooses its offered identity.
async function restore(student,teacher,code) {
  const connected=()=>teacher.state.room.players.find(x=>x.id===student.id)?.connected;
  student.plannedDrop=true;
  const closed=once(student.ws,'close');
  student.ws.close(4001);
  await closed;
  await wait(()=>connected()===false&&app.wss.clients.size===30,'absent student');
  report.absentSockets=app.wss.clients.size;
  peers.splice(peers.indexOf(student),1);
  const back=await connect(false,{code,token:student.token});
  await wait(()=>connected()===true&&app.wss.clients.size===31,'restored student');
  assert.ok(back.id===student.id&&back.epoch>student.epoch);
  assert.deepEqual(back.state.me.inventory,student.state.me.inventory);
  report.restores++;
  return back;
}

async function hiddenPath(student,teacher,code,identity) {
  const slot=()=>student.state.me.inventory.slots[1];
  const wallet=()=>student.state.me.inventory.tickets;
  const before=wallet();
  const draws=[0,0,0,0,0,(SIGNATURE_HIDDEN_CLASSES.indexOf(identity)+.5)/SIGNATURE_HIDDEN_CLASSES.length];
  room.signatureDraw=()=>draws.shift();
  await send(student,'createBall',{slotId:1,generation:student.state.me.inventory.generations[1]});
  await wait(()=>slot(),'second slot');
  async function action(type,fields){
    const ref=signatureRef(slot());
    const result=await send(student,type,{...ref,...fields});
    await wait(()=>slot().revision>ref.buildRevision,type+' revision');
    return result;
  }
  for(let level=2;level<=5;level++){
    const quote=signatureQuote(slot(),false);
    const {success,resultId,ticketCost}=await action('enhance',{quote,protect:false});
    assert.ok(success);
    assert.equal(ticketCost,1);
    assert.equal(effectiveDisplayLevel(slot()),level);
    assert.equal(slot().hiddenOffer,null);
    if(level===5){
      assert.equal(room.students.get(student.id).inventory.slots[1].hiddenOffer.classId,identity);
      assert.ok(!JSON.stringify(student.state.me.inventory.slots[1]).includes(identity));
    }
    await wait(()=>room.ranking.clockMs>=slot().lastForge.readyAt,'receipt ready');
    await action('ackForge',{resultId});
    if(level===2)await action('chooseClass',{resultId,classId:'sig_pure_basic'});
    if(slot().pendingChoice==='augment')await action('chooseAugment',{resultId,pick:'b'});
    if(level===5){
      const {offerId,classId}=slot().hiddenOffer;
      assert.equal(classId,identity);
      student=await restore(student,teacher,code);
      assert.equal(slot().hiddenOffer.offerId,offerId);
      const msg={...signatureRef(slot()),resultId,offerId,accept:true};
      const command=randomUUID();
      const accepted=await send(student,'hidden',msg,command);
      await wait(()=>slot().classId===identity,'hidden conversion');
      const revision=slot().revision;
      assert.deepEqual(await send(student,'hidden',msg,command),accepted);
      // Replay a consumed offer in a fresh command with the latest ref.
      await assert.rejects(send(student,'hidden',{...msg,...signatureRef(slot())}),/강화|제안|결과|결정/);
      report.expectedRejections++;
      assert.equal(room.students.get(student.id).inventory.slots[1].revision,revision);
      assert.equal(effectiveDisplayLevel(slot()),2);
      assert.deepEqual(slot().augmentPicks,{});
      assert.equal(slot().hiddenOffer,null);
      assert.equal(wallet(),before-4);
      assert.equal(student.state.me.inventory.slots[0].classId,'basic');
      report.offers.push({identity,hiddenUntilAcknowledged:true,reconnected:true,duplicateApplications:0,
        charged:before-wallet(),slots:student.state.me.inventory.slots.length});
    }
  }
  assert.equal(draws.length,0);
  delete room.signatureDraw;
  return student;
}

// Use the game's actual queue, loader, SHA check, countdown, delayed frame
// reader and event delivery. The test sink replaces only the DOM renderer.
async function delayedBroadcast(teacher){
  let record,first,last;
  const seen=[],phases=[],ids=[];
  const sink={
    setOptions(){},setPlaybackPaused(){},destroy(){},releaseReplayFrames(){return true;},
    update(frame){
      first??=frame;
      assert.ok(!last||last.tick<frame.tick);
      this.current=last=frame;
      seen.push(...frame.events);
    }
  };
  const auto=new AutoBroadcast({
    request:async matchId=>record=await send(teacher,'replay',{matchId}),
    makeReader:createReplayFrameReader,makeView:()=>sink,
    raf:fn=>setTimeout(()=>fn(performance.now()),16),caf:clearTimeout,
    onChange:s=>{
      if(phases.at(-1)!==s.phase)phases.push(s.phase);
      if(s.match?.matchId&&!ids.includes(s.match.matchId))ids.push(s.match.matchId);
    }
  });
  try{
    await wait(()=>teacher.state.room.ranking.broadcastQueue?.length,'official delayed queue');
    const {runId,ranking}=teacher.state.room;
    auto.update({runId,enabled:true,connected:true,queue:ranking.broadcastQueue});
    await wait(()=>['ending','error'].includes(auto.state.phase),'delayed playback',80);
    assert.equal(auto.state.error,null);
    assert.equal(ids.length,1);
    assert.equal(first.tick,0);
    assert.equal(last.outcome.winnerId,record.summary.winnerId);
    assert.deepEqual(seen,record.events);
    assert.ok(phases.includes('countdown')&&phases.includes('playing'));
    report.delayedBroadcast={queue:ranking.broadcastQueue.length,phases:[...phases],
      first:first.tick,last:last.tick,events:seen.length,hash:record.finalHash,
      sink:'headless frame consumer, no canvas or playback-speed measurement'};
  }finally{auto.destroy();}
}

async function trial() {
  tls.listen(0,'127.0.0.1');
  await once(tls,'listening');
  const teacher=await connect(true,{password,finalTournament:true});
  const code=teacher.state.room.code;
  room=app.rooms.get(code);
  const students=await Promise.all(Array.from({length:30},(_,i)=>connect(false,{code,name:'검증'+(i+1)})));
  const phase=name=>wait(()=>peers.every(p=>p.state.room.phase===name),name);
  report.sockets=app.wss.clients.size;
  assert.equal(report.sockets,31);
  await send(teacher,'start');
  await phase('QUIZ');
  // One genuine answer per participant. Read correct options only on the
  // server side of this synthetic classroom, never from public state.
  await Promise.all(students.map(async p=>{
    const {question,inventory}=p.state.me;
    const answerId=room.students.get(p.id).rankingQuestion.correctAnswer.id;
    const result=await send(p,'answer',{questionId:question.id,attemptId:question.attemptId,answerId});
    assert.ok(result.correct&&result.awarded>0);
    await wait(()=>p.state.me.inventory.tickets===inventory.tickets+result.awarded,'ticket award');
  }));
  report.correct=room.ranking.learning.correct;
  assert.equal(report.correct,30);
  await send(teacher,'advance',{confirm:true});
  await phase('FORGE');
  const hidden=['sig_golden_spin','sig_vampire'];
  for(const [i,id] of hidden.entries())students[i]=await hiddenPath(students[i],teacher,code,id);
  const jobs=[...hidden,...Object.keys(SIGNATURE_CLASSES).filter(id=>!hidden.includes(id))];
  assert.equal(new Set(jobs).size,26);
  assert.ok(!jobs.includes('sig_bomb'));
  students.forEach((p,i)=>{
    const classId=jobs[i%jobs.length],extra=i%3;
    const build=room.students.get(p.id).inventory.slots[0];
    Object.assign(build,signaturePreset(classId,19,'abc'[i%3],'ab'[i%2],extra),{revision:build.revision+1});
    roster.set(p.id,{classId,level:20+extra});
  });
  report.classes=jobs;
  report.levels=[...new Set([...roster.values()].map(b=>b.level))];
  await send(teacher,'advance',{confirm:true});
  await phase('ACTIVE');
  for(const p of students.slice(0,2)){
    const slots=p.state.me.inventory.slots;
    await send(p,'selectBattleSlot',signatureRef(slots[1]));
    await wait(()=>p.state.me.inventory.battleSlotId===1,'second slot ready');
    await send(p,'selectBattleSlot',signatureRef(slots[0]));
    await wait(()=>p.state.me.inventory.battleSlotId===0,'first slot ready');
    assert.equal(effectiveDisplayLevel(p.state.me.inventory.slots[1]),2);
  }
  const [initiator,,recipient]=students;
  const challenge=await send(initiator,'challenge',{...signatureRef(initiator.state.me.inventory.slots[0]),targetId:recipient.id});
  await wait(()=>recipient.state.me.incomingChallenge?.inviteId===challenge.inviteId,'decline prompt');
  const refusal=await send(recipient,'challengeRespond',{inviteId:challenge.inviteId,accept:false});
  assert.equal(refusal.status,'declined');
  assert.equal(room.ranking.active.size,0);
  assert.equal(room.ranking.completed.size,0);
  report.declinedWithoutMatch=true;
  const pairs=students.filter((_,i)=>i%2===0).map((p,i)=>[p,students[i*2+1]]);
  const invites=await Promise.all(pairs.map(([p,q])=>send(p,'challenge',
    {...signatureRef(p.state.me.inventory.slots[0]),targetId:q.id})));
  await wait(()=>pairs.every(([,q],i)=>q.state.me.incomingChallenge?.inviteId===invites[i].inviteId),'15 private invitations');
  const r=room.ranking;
  report.leagueBeforeConsent=r.active.size;
  assert.equal(report.leagueBeforeConsent,0);
  await Promise.all(pairs.map(([,q],i)=>send(q,'challengeRespond',{inviteId:invites[i].inviteId,accept:true})));
  report.concurrentLeague=r.active.size;
  assert.equal(report.concurrentLeague,15);
  sample();
  const focus=r.active.keys().next().value;
  await send(teacher,'watchMode',{enabled:false});
  await send(teacher,'watch',{matchId:focus});
  await wait(()=>teacher.lastFrame?.arenas[0]?.id===focus&&teacher.lastFrame.arenas[0].tick>0,'teacher live focus');
  report.teacherLive=true;
  await send(teacher,'watchMode',{enabled:true});
  await wait(()=>leagueViews.size===30,'all 30 personal league views');
  assert.equal(new Set(leagueViews.values()).size,15);
  report.leagueViewers=leagueViews.size;
  await wait(()=>r.completed.size===15 && students.every(p=>p.state.me.recentMatches?.length===1),'settlements',200);
  sample();
  report.settled=r.completed.size;
  report.leagueTicks=r.metrics.ticks;
  report.leagueTickMs=distribution(r.metrics.tickMs);
  assert.equal(r.metrics.invalidDuels??0,0);
  await delayedBroadcast(teacher);
  report.maxDecodedFrameBytes=r.metrics.maxFrameBytes;
  report.maxEventsPerDuel=r.metrics.maxEvents;
  report.validatedReplays=0;
  report.largestWorkingRecord=0;
  for(const [p,q] of pairs) {
    const result=p.state.me.recentMatches[0],id=leagueViews.get(p.id);
    assert.equal(result.matchId,id);
    assert.equal(result.status,'complete');
    assert.equal(result.finalHash,q.state.me.recentMatches[0].finalHash);
    const record=await send(p,'replay',{matchId:id});
    const {workingBytes}=validateReplayRecord(record);
    const frame=unpackFrame(record.frames.at(-1));
    assert.equal(record.events.length,record.events.at(-1).seq);
    assert.equal(frame.outcome.winnerId,result.winnerId);
    const hash=createHash('sha256').update(JSON.stringify({frame,events:record.events,outcome:frame.outcome})).digest('hex');
    assert.equal(hash,result.finalHash);
    assert.equal(hash,record.finalHash);
    assert.ok(workingBytes<=report.recordLimit);
    report.largestWorkingRecord=Math.max(report.largestWorkingRecord,workingBytes);
    report.validatedReplays++;
  }
  assert.equal(report.archiveLimit,64*1024*1024);
  assert.ok(report.reservedBytesPeak<=report.archiveLimit);
  assert.ok(r.metrics.maxEvents<=RANKING_RULES.recordMaxEvents);
  const away=students.at(-1),prior=away.state.me;
  const back=await restore(away,teacher,code);
  students[students.length-1]=back;
  assert.equal(back.state.me.recentMatches.length,1);
  assert.equal(back.state.me.recentMatches[0].finalHash,prior.recentMatches[0].finalHash);
  assert.equal(r.completed.size,15);
  const awardsReplay=students[0].state.me.recentMatches[0];
  await send(teacher,'endSession',{confirm:true});
  await wait(()=>cupIntro.size===31,'32-slot bracket');
  report.bracketRecipients=cupIntro.size;
  await phase('BATTLE');
  await wait(()=>cupViews.size>=8,'eight personal tournament views');
  report.tournamentViewers=cupViews.size;
  const active=room.competition.active;
  report.concurrentFinals=active.filter(a=>!a.done&&a.tick>0&&!a.eventOverflow).length;
  assert.equal(report.concurrentFinals,4);
  const matchId=active.at(-1).id;
  const manual=await send(teacher,'watch',{matchId});
  assert.equal(manual.watchMode,'manual');
  await wait(()=>manualViews.size>=23 && manualViews.has(teacher.id),'manual broadcast');
  report.manualRecipients=manualViews.size;
  const auto=await send(teacher,'watchMode',{enabled:true});
  assert.equal(auto.watchMode,'auto');
  await wait(()=>teacher.state.room.battle.cupPresentation.watchMode==='auto' &&
     teacher.state.room.battle.arenas[0]?.id===auto.selectedMatchId,'automatic broadcast');
  report.auto=true;
  async function advanceResults(round){
    await wait(()=>{
      const cp=teacher.state.room.battle?.cupPresentation;
      return cp?.round===round&&cp.stage==='round-results'&&cp.canAdvance;
    },'round '+round+' settlements',240);
    await send(teacher,'advance',{confirm:true});
  }
  for(let round=1;round<5;round++)await advanceResults(round);
  await wait(()=>{
    const cup=teacher.state.room.battle?.cupPresentation;
    return cup?.roundSize===2&&cup.stage==='round-live';
  },'championship',650);
  await send(teacher,'watchMode',{enabled:true});
  await wait(()=>finalViews.size===31,'public final');
  report.finalViewers=finalViews.size;
  await advanceResults(5);
  await wait(()=>peers.every(p=>p.state.room.phase==='RESULTS'),'complete tournament and awards',90);
  const table=teacher.state.room.results.tournament;
  assert.equal(table.length,30);
  assert.equal(table[0].rank,1);
  assert.equal(teacher.state.room.results.league.length,30);
  assert.equal(room.completedDuels.size,29);
  assert.ok(peers.every(p=>p.state.room.results.tournament[0].id===table[0].id));
  report.tournament={duels:room.completedDuels.size,recipients:peers.length,ranked:table.length,
    stages:Object.fromEntries([...stages].map(([round,set])=>[round,[...set]]))};
  assert.equal(stages.size,5);
  for(const stage of stages.values()){
    for(const k of ['round-intro','round-live','last-ko-hold','round-results'])assert.ok(stage.has(k),k);
  }
  const replay=await send(students[0],'replay',{matchId:awardsReplay.matchId});
  assert.equal(replay.finalHash,awardsReplay.finalHash);
  report.replayedAfterCup=true;
  const oldRun=teacher.state.room.runId;
  await send(teacher,'rematch');
  await phase('LOBBY');
  assert.ok(peers.every(p=>p.state.room.runId!==oldRun&&p.state.room.code===code));
  assert.ok(!room.ranking&&!room.competition);
  await send(teacher,'start');
  await phase('QUIZ');
  assert.ok(students.every(p=>p.state.me.inventory.slots[0].classId==='basic'&&!p.state.me.inventory.slots[1]));
  report.rematch=true;
  assert.equal(report.unexpectedDisconnects,0);
  assert.ok(report.maxPacketBytes<=MAX_PAYLOAD,'packet exceeds 128 KiB');
  assert.equal(invalidView,false);
  closing=true;
  await send(teacher,'close');
  await wait(()=>!app.wss.clients.size && !app.rooms.size,'cleanup');
  assert.equal(report.acks+report.expectedRejections,report.commands);
  report.socketsAfter=app.wss.clients.size;
  report.roomsAfter=app.rooms.size;
}

function distribution(values){
  const sorted=[...values].sort((a,b)=>a-b);
  return {n:sorted.length,p95:sorted[Math.ceil(sorted.length*.95)-1],max:sorted.at(-1)};
}
const timer=setInterval(sample,50);
try {
  await trial();
  report.ackMs=Object.fromEntries(Object.entries(timings).map(([key,v])=>[key,distribution(v)]));
  report.elapsedMs=Math.ceil(performance.now()-started);
  const used=process.cpuUsage(cpu);
  const last=process.memoryUsage();
  report.resources={
    scope:'Node process including server, TLS and all clients. No host-level OOM telemetry.',
    startRSS:initialMemory.rss,endRSS:last.rss,heapStart:initialMemory.heapUsed,heapEnd:last.heapUsed,
    cpuMs:(used.user+used.system)/1000,avgCpuCores:(used.user+used.system)/1000/report.elapsedMs,
    eventLoopDelayMs:{p95:lag.percentile(95)/1e6,max:lag.max/1e6}
  };
  console.log(JSON.stringify({...report,status:'PASS'},null,2));
} catch(error) {
  console.error('Failed phase',room?.phase,'commands',Object.keys(timings),'round',room?.cup?.snapshot().round,'after ms',Math.round(performance.now()-started));
  throw error;
} finally {
  lag.disable();
  closing=true;clearInterval(timer);
  for(const peer of peers)peer.disconnect();
  await app.close();
  if(tls.listening)await new Promise(resolve=>tls.close(resolve));
}
