// Run from the checkout root: node tools/impact-wire-v39.mjs
// A private, single-process WSS classroom. The only fixture injection is the
// server-side roster of finished builds during FORGE. No clock overrides.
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
import {SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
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

const origin='https://127.0.0.1', password=randomUUID();
const app=createGameServer({production:true,password,origins:[origin]});
const {key,cert}=certificate();
const tls=createServer({key,cert});
tls.on('upgrade',(req,socket,head)=>app.server.emit('upgrade',req,socket,head));
const report={node:process.version,handshake:SIGNATURE_HANDSHAKE,transport:'TLS loopback',
  fixture:'server-local presets before ranking seeding',commands:0,acks:0,shortFrames:0,
  unexpectedDisconnects:0,maxPacketBytes:0,maxBufferedBytes:0,archiveBytesPeak:0,reservedBytesPeak:0,
  archiveLimit:RANKING_RULES.maxArchiveBytes,recordLimit:RANKING_RULES.maxRecordBytes};
const started=performance.now(), peers=[], timings={}, leagueViews=new Map(),cupViews=new Set();
const cupIntro=new Set(),manualViews=new Set(),roster=new Map();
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
  const battle=packet.room?.battle??packet.battle;
  if (!battle || !p.id) return;
  const cup=battle.cupPresentation, arena=battle.arenas[0];
  if(cup?.stage==='round-intro' && !arena && battle.bracket.length===31)cupIntro.add(p.id);
  if(battle.arenas.length>1 || packet.room?.players?.some(r=>r.inventory||r.acceptedHidden))invalidView=true;
  if(!arena || !arena.tick) return;
  report.shortFrames+=Number(packet.type==='battle');
  if(arena.balls.some(b=>b.classId!==roster.get(b.id)?.classId ||
    effectiveDisplayLevel(b)!==roster.get(b.id)?.level))invalidView=true;
  if(cup?.watchMode==='manual' && cup.selectedMatchId===arena.id)manualViews.add(p.id);
  if(p.host) return;
  const own=arena.balls.some(b=>b.id===p.id);
  if(own && cup)cupViews.add(p.id);
  if(own && !cup)leagueViews.set(p.id,arena.id);
  if(!own && (!cup || arena.id!==cup.selectedMatchId))invalidView=true;
}

async function send(p,type,fields={}) {
  const at=performance.now();
  report.commands++;
  const result=await p.send(type,{...(p.state?cupFields(p.state.room):{}),...fields,phaseRevision:p.state?.room.phaseRevision,
    connectionEpoch:p.epoch},randomUUID(),45000);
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
  await send(teacher,'advance',{confirm:true});
  await phase('FORGE');
  const jobs=Object.keys(SIGNATURE_CLASSES);
  students.forEach((p,i)=>{
    const classId=jobs[i%jobs.length],extra=i%3;
    Object.assign(room.students.get(p.id).inventory.slots[0],signaturePreset(classId,19,'abc'[i%3],'ab'[i%2],extra));
    roster.set(p.id,{classId,level:20+extra});
  });
  report.classes=jobs;
  report.levels=[...new Set([...roster.values()].map(b=>b.level))];
  assert.equal(jobs.length,24);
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
  await wait(()=>leagueViews.size===30,'all 30 personal league views');
  assert.equal(new Set(leagueViews.values()).size,15);
  report.leagueViewers=leagueViews.size;
  await wait(()=>r.completed.size===15 && students.every(p=>p.state.me.recentMatches?.length===1),'settlements',200);
  sample();
  report.settled=r.completed.size;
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
  // Leave a real seat offline, then reconnect before cup seeding. The
  // temporary token never leaves the fixture and is not part of the report.
  const away=students.at(-1), prior=away.state.me;
  const connected=()=>teacher.state.room.players.find(x=>x.id===away.id)?.connected;
  away.plannedDrop=true;
  const closed=once(away.ws,'close');
  away.ws.close(4001);
  await closed;
  await wait(()=>connected()===false&&app.wss.clients.size===30,'absent student');
  report.absentSockets=app.wss.clients.size;
  peers.splice(peers.indexOf(away),1);
  const back=await connect(false,{code,token:away.token});
  await wait(()=>connected()===true&&app.wss.clients.size===31,'restored student');
  assert.ok(back.id===away.id&&back.epoch>away.epoch);
  assert.equal(back.state.me.inventory.tickets,prior.inventory.tickets);
  assert.equal(back.state.me.recentMatches.length,1);
  assert.equal(back.state.me.recentMatches[0].finalHash,prior.recentMatches[0].finalHash);
  assert.equal(r.completed.size,15);
  report.restoredOnce=true;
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
  assert.equal(report.unexpectedDisconnects,0);
  assert.equal(invalidView,false);
  closing=true;
  await send(teacher,'close');
  await wait(()=>!app.wss.clients.size && !app.rooms.size,'cleanup');
  assert.equal(report.acks,report.commands);
  report.socketsAfter=app.wss.clients.size;
  report.roomsAfter=app.rooms.size;
}

const timer=setInterval(sample,50);
try {
  await trial();
  report.ackMs=Object.fromEntries(Object.entries(timings).map(([key,v])=>{
    v.sort((a,b)=>a-b);
    return [key,{n:v.length,p95:v[Math.ceil(v.length*.95)-1],max:v.at(-1)}];
  }));
  report.elapsedMs=Math.ceil(performance.now()-started);
  console.log(JSON.stringify({...report,status:'PASS'},null,2));
} finally {
  closing=true;clearInterval(timer);
  for(const peer of peers)peer.disconnect();
  await app.close();
  if(tls.listening)await new Promise(resolve=>tls.close(resolve));
}
