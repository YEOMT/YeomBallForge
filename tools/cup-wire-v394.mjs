// Run node tools/cup-wire-v394.mjs [--fast]. Synthetic local classroom, no live access.
// --fast accelerates only Date.now() (4x). ACK latency/resource clocks are real.
import {channel} from 'node:diagnostics_channel';
import {Worker} from 'node:worker_threads';
import {monitorEventLoopDelay} from 'node:perf_hooks';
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
import {validateReplayRecord} from '../packages/replay/frame-codec.js';
import {SIGNATURE_HANDSHAKE,MAX_PAYLOAD} from '../packages/protocol/index.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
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

const sixRun=process.argv.includes('--v311');
const prestigeRun=sixRun||process.argv.includes('--v310');
const actualNow=Date.now, epoch=actualNow(), speed=process.argv.includes('--fast')?4:1;
let base=epoch, reference=base;
function pace(factor){
  base=Date.now();
  reference=actualNow();
  if(speed!==1)Date.now=()=>base+(actualNow()-reference)*factor;
}
pace(speed);
const origin='https://127.0.0.1', password=randomUUID();
const app=createGameServer({production:true,password,origins:[origin]});
const {key,cert}=certificate();
const tls=createServer({key,cert});
tls.on('upgrade',(req,socket,head)=>app.server.emit('upgrade',req,socket,head));
const report={node:process.version,handshake:SIGNATURE_HANDSHAKE,transport:'TLS loopback',
  fixture:prestigeRun?'31 WSS · 13 answers each, Lv.23 A/B/C slot 0 presets':'one process, 31 WSS, synthetic correct keys, Lv.20-22 slot 0 presets',clockMultiplierWhileWaiting:speed,interactionMultiplier:1,
  packetLimit:MAX_PAYLOAD,expectedRejections:0,restores:0,replayChunks:0,commands:0,acks:0,shortFrames:0,
  unexpectedDisconnects:0,maxPacketBytes:0,maxBufferedBytes:0,archiveBytesPeak:0,reservedBytesPeak:0,
  archiveLimit:RANKING_RULES.maxArchiveBytes,recordLimit:RANKING_RULES.maxRecordBytes};
const cpu=process.cpuUsage(), initialMemory=process.memoryUsage(), stages=new Map();
const lag=monitorEventLoopDelay({resolution:10});
lag.enable();
const started=performance.now(), peers=[], timings={}, leagueViews=new Map(),cupViews=new Set();
const cupIntro=new Set(),roster=new Map(),hostStarts=[],ownByMatch=new Map(),ownEnded=new Set();
let room,closing=false,invalidView=false;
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
  if(cup) p.f=battle;
  if(cup&&p.host){
    if(!stages.has(cup.round))stages.set(cup.round,new Set());
    stages.get(cup.round).add(cup.stage);
  }
  if(cup?.stage==='round-intro' && !arena && battle.bracket.length===31)cupIntro.add(p.id);
  if(battle.arenas.length>1)invalidView=true;
  if(!arena)return;
  report.shortFrames+=Number(packet.type==='battle');
  if(arena.balls.some(b=>b.classId!==roster.get(b.id)?.classId ||
    effectiveDisplayLevel(b)!==roster.get(b.id)?.level))invalidView=true;
  const own=arena.balls.some(b=>b.id===p.id);
  if(!cup){
    if(!p.host&&own&&arena.tick>0)leagueViews.set(p.id,arena.id);
    if(!p.host&&!own)invalidView=true;
    return;
  }
  if(cup.view==='own'){
    if(!own||p.host)invalidView=true;
    cupViews.add(p.id);
    if(!ownByMatch.has(arena.id))ownByMatch.set(arena.id,new Set());
    ownByMatch.get(arena.id).add(p.id);
    if(arena.done)ownEnded.add(p.id+':'+arena.id);
  }else if(cup.view==='host'){
    if(cup.selectedMatchId!==arena.id)invalidView=true;
    if(p.host&&cup.playbackId!==hostStarts.at(-1)?.id)
      hostStarts.push({id:cup.playbackId,match:arena.id,tick:arena.tick,countdown:battle.countdownRemainingMs});
  }else invalidView=true;
}
async function send(p,type,fields={},commandId=randomUUID()) {
  const at=performance.now();
  report.commands++;
  const result=await p.send(type,{...fields,phaseRevision:p.state?.room.phaseRevision,
    connectionEpoch:p.epoch},commandId,45000);
  report.acks++;
  (timings[type]??=[]).push(Math.ceil(performance.now()-at));
  return result;
}
async function connect(host,fields) {
  const p=await TestPeer.connect('wss://127.0.0.1:'+tls.address().port+'/ws',
    {origin,ca:cert,rejectUnauthorized:true,followRedirects:false,handshakeTimeout:30000,perMessageDeflate:speed===1});
  peers.push(p);p.host=host;
  p.ws.on('message',raw=>inspect(p,raw));
  p.ws.on('close',(code,reason)=>{
    if(!closing&&!p.plannedDrop){
      report.unexpectedDisconnects++;
      console.error('close',code,reason.toString().slice(0,50),report.maxBufferedBytes,report.maxPacketBytes);
    }
  });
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

async function restore(peer,code) {
  peer.plannedDrop=true;
  const closed=once(peer.ws,'close');
  peer.ws.close(4001);
  await closed;
  await wait(()=>app.wss.clients.size===30,'detached');
  peers.splice(peers.indexOf(peer),1);
  const back=await connect(peer.host,{code,token:peer.token});
  await wait(()=>back.f&&app.wss.clients.size===31,'reconnected');
  assert.equal(back.id,peer.id);
  assert.ok(back.epoch>peer.epoch);
  assert.deepEqual(back.state.me.inventory,peer.state.me.inventory);
  report.restores++;
  return back;
}

async function trial() {
  tls.listen(0,'127.0.0.1');
  await once(tls,'listening');
  let teacher=await connect(true,{password,finalTournament:true});
  const code=teacher.state.room.code;
  room=app.rooms.get(code);
  const students=await Promise.all(Array.from({length:30},(_,i)=>connect(false,{code,name:'검증'+(i+1)})));
  const phase=name=>wait(()=>peers.every(p=>p.state.room.phase===name),name);
  report.sockets=app.wss.clients.size;
  assert.equal(report.sockets,31);
  await send(teacher,'start');
  await phase('QUIZ');
  // Read correct options only on the
  // server side of this synthetic classroom, never from public state.
  const answers=prestigeRun?13:1;
  for(let n=1;n<=answers;n++)await Promise.all(students.map(async p=>{
    const {question,inventory}=p.state.me;
    const answerId=room.students.get(p.id).rankingQuestion.correctAnswer.id;
    const result=await send(p,'answer',{questionId:question.id,attemptId:question.attemptId,answerId});
    assert.ok(result.correct&&result.awarded>0);
    if(prestigeRun){
      assert.equal(result.streak,n);
      assert.equal(result.awarded,[3,5,7,10,13].includes(n)?3:2);
    }
    await wait(()=>p.state.me.inventory.tickets===inventory.tickets+result.awarded,'ticket award');
  }));
  report.correct=room.ranking.learning.correct;
  assert.equal(report.correct,30*answers);
  if(prestigeRun){
    report.streakBonuses=room.ranking.learning.streakBonuses;
    assert.equal(report.streakBonuses,150);
    assert.ok(students.every(p=>p.state.me.inventory.tickets===41));
  }
  await send(teacher,'advance',{confirm:true});
  await phase('FORGE');
  const jobs=Object.keys(SIGNATURE_CLASSES);
  assert.equal(new Set(jobs).size,32);
  // Put all six newcomers into the 30-player fixture. Rotate the two
  // omitted legacy jobs on a second pass to cover the complete roster.
  if(sixRun)jobs.unshift(...jobs.splice(26));
  if(sixRun&&process.argv.includes('--rotate'))jobs.unshift(...jobs.splice(30));
  assert.ok(!jobs.includes('sig_bomb'));
  students.forEach((p,i)=>{
    const classId=jobs[i%jobs.length],extra=prestigeRun?3:i%3;
    const build=room.students.get(p.id).inventory.slots[0];
    Object.assign(build,signaturePreset(classId,19,'abc'[i%3],'ab'[i%2],extra,prestigeRun?'abc'[i%3]:null),{revision:build.revision+1});
    roster.set(p.id,{classId,level:20+extra});
  });
  report.classes=[...new Set([...roster.values()].map(b=>b.classId))];
  if(sixRun)assert.ok(Object.keys(SIGNATURE_CLASSES).slice(26).every(id=>report.classes.includes(id)));
  report.levels=[...new Set([...roster.values()].map(b=>b.level))];
  await send(teacher,'advance',{confirm:true});
  await phase('ACTIVE');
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
    if(prestigeRun){
      for(const b of frame.balls){
        assert.equal(b.finalBulkPick,'abc'[students.findIndex(s=>s.id===b.id)%3]);
        assert.equal(b.signature.finalBulkPick,b.finalBulkPick);
      }
      assert.ok(record.summary.players.every(s=>s.activityDelta===3&&s.leagueDelta===s.delta+3));
    }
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
  const awardsReplay=students[0].state.me.recentMatches[0];
  await send(teacher,'endSession',{confirm:true});
  await wait(()=>cupIntro.size===31,'32-slot bracket');
  report.bracketRecipients=cupIntro.size;
  await phase('BATTLE');
  pace(1);
  const cp=()=>teacher.f.cupPresentation;
  const auth=()=>({stageId:cp().stageId,channelRevision:cp().channelRevision});
  const reject=async(p,type,fields,pattern)=>{
    await assert.rejects(send(p,type,fields),pattern);
    report.expectedRejections++;
  };
  async function choose(matchId){
    const n=hostStarts.length,msg={...auth(),matchId,restart:true},id=randomUUID();
    const ack=await send(teacher,'watch',msg,id);
    await wait(()=>hostStarts.length>n,'teacher playback');
    assert.equal(hostStarts.at(-1).tick,0);
    assert.ok(hostStarts.at(-1).countdown>0);
    assert.equal(hostStarts.at(-1).match,matchId);
    assert.deepEqual(await send(teacher,'watch',msg,id),ack);
    assert.equal(room.cup.channelRevision,ack.channelRevision);
    return ack;
  }
  const shared=async matchId=>{
    await wait(()=>peers.every(p=>p.f?.cupPresentation.view==='host'&&p.f.arenas[0]?.id===matchId&&
      p.f.cupPresentation.playbackId===cp().playbackId),'shared teacher playback');
    return peers.length;
  };
  report.rounds=[];
  for(const [i,count] of [14,8,4,2,1].entries()){
    await wait(()=>cp().round===i+1&&cp().stage==='round-live','round '+(i+1));
    await wait(()=>teacher.f.matches.length>0,'first match');
    if(i===0){
      await wait(()=>cupViews.size>=8,'personal cup broadcasts');
      const [a,b]=teacher.f.matches, first=teacher.f.matches.length*2;
      const stale=auth();
      await reject(teacher,'advance',{...auth(),confirm:true},/라운드|결과/);
      await choose(a.id);
      await reject(teacher,'watch',{...stale,matchId:b.id},/중계/);
      await reject(students.find(p=>p.f.cupPresentation.view!=='own'),'watch',{...auth(),matchId:b.id},/교사|관전/);
      await wait(()=>students.some(p=>p.f.cupPresentation.view==='own')&&
        students.filter(p=>p.f.cupPresentation.view==='host').length>=30-first,'personal plus shared',3);
      report.firstWaveOwn=students.filter(p=>p.f.cupPresentation.view==='own').length;
      await wait(()=>teacher.f.arenas[0]?.tick>0,'host playback started');
      await send(teacher,'pause');
      await wait(()=>peers.every(p=>p.state.room.paused),'all peers paused');
      const frozen=()=>[room.competition.tick,room.cup.playMs,room.cup.clock,teacher.f.arenas[0].tick,cp().playbackId];
      const before=frozen();
      const student=students.findIndex(p=>p.f.cupPresentation.view==='own');
      const own=students[student].f.arenas[0];
      students[student]=await restore(students[student],code);
      teacher=await restore(teacher,code);
      await sleep(250);
      assert.deepEqual(frozen(),before);
      assert.equal(students[student].f.arenas[0].id,own.id);
      assert.equal(students[student].f.arenas[0].tick,own.tick);
      assert.equal(room.members().filter(p=>p.role==='teacher'&&p.socket).length,1);
      report.pausedReconnect={teacher:true,student:true,simTick:before[0],hostTick:before[3],ownTick:own.tick};
      await send(teacher,'resumeGame');
      await wait(()=>peers.every(p=>!p.state.room.paused),'all peers resumed');
      await choose(b.id);
      await choose(a.id);
      await choose(a.id);
      pace(speed);
      report.switched='A/B/A/A, tick 0, duplicate ACK idempotent';
    }
    await wait(()=>cp().stage==='round-results'&&cp().canAdvance,'official results',260);
    const m=teacher.f.matches;
    assert.equal(m.length,count);
    assert.ok(m.every(x=>x.done&&room.completedDuels.has(x.id)));
    assert.equal(room.cup.recordings.size,count);
    const snapshot=()=>JSON.stringify([...room.duelReports.values()]);
    const before=snapshot(),ticks=room.competition.tick;
    const entry={round:i+1,matches:count,recordBytes:[...room.cup.recordings.values()].reduce((a,b)=>a+b.bytes,0)};
    report.rounds.push(entry);
    if(i===0||i===4){
      const last=m.at(-1);
      pace(1);
      await choose(last.id);
      entry.recipients=await shared(last.id);
      pace(speed);
      if(i===4){
        await wait(()=>teacher.f.bracket.some(b=>b.id===last.id&&b.viewState==='watched'),'completed replay',65);
        assert.equal(cp().stage,'round-results');
        entry.finishedPlayback=true;
      }
    }
    assert.equal(snapshot(),before);
    assert.equal(room.competition.tick,ticks);
    await send(teacher,'advance',{...auth(),confirm:true});
  }
  await phase('RESULTS');
  assert.equal(ownByMatch.size,29);
  assert.ok([...ownByMatch.values()].every(s=>s.size===2));
  report.ownViews=ownByMatch.size*2;
  report.ownFinalFrames=ownEnded.size;
  assert.equal(report.ownFinalFrames,58);
  report.hostRestarts=hostStarts.map(({tick,countdown})=>({tick,countdown}));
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
  if(prestigeRun){
    const {awards,league}=teacher.state.room.results;
    assert.deepEqual(league.map(p=>p.id),room.competition.seedOrder);
    assert.ok(league.every(p=>p.officialLeagueMatches===1&&p.activityPoints===3&&p.leagueScore===p.rating+3));
    for(const p of peers)assert.deepEqual(p.state.room.results.awards,awards);
    report.podiumSizes=Object.values(awards).map(a=>a.length);
    assert.deepEqual(report.podiumSizes,[3,4,3]);
    report.cupHash=createHash('sha256').update(JSON.stringify({league,table,awards})).digest('hex');
  }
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
  return {n:sorted.length,p50:sorted[Math.ceil(sorted.length*.5)-1],p95:sorted[Math.ceil(sorted.length*.95)-1],max:sorted.at(-1)};
}
// Opt-in local telemetry. No packet contents, student identities or command IDs.
const writes={},serialization=[],delays=channel('ballforge.delivery');
let skipped=0,loadDuels=0;
function profile({kind,ms,serializeMs}){
  if(kind==='skip'){skipped++;return;}
  if(serializeMs!=null)serialization.push(serializeMs);
  (writes[kind]??=[]).push(ms);
}
delays.subscribe(profile);
const workers=Array.from({length:process.argv.includes('--load')?6:0},()=>{
  const w=new Worker(new URL('duel-load-v395.mjs',import.meta.url));
  w.on('message',()=>loadDuels++);return w;
});
const timer=setInterval(sample,50);
try {
  await trial();
  report.ackMs=Object.fromEntries(Object.entries(timings).map(([key,v])=>[key,distribution(v)]));
  report.delivery={loadWorkers:workers.length,loadDuels,skipped,
    encodeMs:distribution(serialization),writeMs:Object.fromEntries(Object.entries(writes).map(([k,v])=>[k,distribution(v)]))};
  if(workers.length)assert.ok(loadDuels>0);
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
  console.error('limits',report.maxPacketBytes,report.maxBufferedBytes,report.rssPeak);
  console.error('views',peers.map(p=>p.f?.cupPresentation.view).join(' '));
  console.error('Failed phase',room?.phase,'commands',Object.keys(timings),'round',room?.cup?.snapshot().round,'after ms',Math.round(performance.now()-started));
  throw error;
} finally {
  Date.now=actualNow;
  lag.disable();delays.unsubscribe(profile);
  await Promise.all(workers.map(w=>w.terminate()));
  closing=true;clearInterval(timer);
  for(const peer of peers)peer.disconnect();
  await app.close();
  if(tls.listening)await new Promise(resolve=>tls.close(resolve));
}
