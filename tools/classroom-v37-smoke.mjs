// Localhost protocol smoke, real Date.now() and real WebSocket traffic.
// No production endpoint, credentials, simulated clock or preset builds.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
import {signatureRef} from '../packages/content/signature-build.js';
import {TestPeer} from './ws-client.js';
import {studentPacketIssues} from './load-audit-v25.mjs';

const started=performance.now(),cpu=process.cpuUsage(),peers=[],connections=[];
const observations={status:'RUNNING',versions:SIGNATURE_HANDSHAKE,participants:{teachers:1,students:30},
  environment:'One isolated localhost ws:// server, 31 synthetic clients in the same Node process; not AWS, TLS, school Wi-Fi, physical devices or a browser render test.',
  timing:'Real wall clock and ordinary protocol messages. Teacher advance commands skip the two preparation stages. No test clock, combat presets, forced winners, seeded wallet, RAM-limit bypass or game-state injection.',
  startedAt:new Date().toISOString(),checks:[],commands:0,accepted:0,expectedRejected:0,unexpectedErrors:[],
  ackLatencyMs:[],byCommand:{},wire:{receivedBytes:0,messages:0,maxPacketBytes:0,maxArenas:0,privacyIssues:[]},
  memory:{scope:'Server plus all synthetic WebSocket clients and test instrumentation in this process',rssStart:process.memoryUsage().rss,rssPeak:0,heapPeak:0}};
const check=(condition,label)=>{assert.ok(condition,label);observations.checks.push(label);};
// The transient password stays only in this process and is never written out.
const password=randomUUID();
const server=createGameServer({production:false,password,origins:[]});
server.server.listen(0,'127.0.0.1');await once(server.server,'listening');
const url='ws://127.0.0.1:'+server.server.address().port+'/ws';
const sample=setInterval(()=>{const m=process.memoryUsage();observations.memory.rssPeak=Math.max(observations.memory.rssPeak,m.rss);observations.memory.heapPeak=Math.max(observations.memory.heapPeak,m.heapUsed);},200);
const stamp=label=>console.log(JSON.stringify({stage:label,elapsedMs:Math.round(performance.now()-started)}));
let host,room;
async function connect(role){
  const peer=await TestPeer.connect(url);connections.push(peer);peer.role=role;peer.ackStates=new Set();peer.firstMotion=new Map();
  const receive=peer.receive.bind(peer);
  peer.receive=raw=>{
    observations.wire.receivedBytes+=raw.length;observations.wire.messages++;
    observations.wire.maxPacketBytes=Math.max(observations.wire.maxPacketBytes,raw.length);
    const msg=JSON.parse(raw);
    if(msg.type==='state'&&msg.ackCommandId)peer.ackStates.add(msg.ackCommandId);
    const battle=msg.type==='state'?msg.room?.battle:msg.type==='battle'?msg.battle:null;
    if(battle){
      observations.wire.maxArenas=Math.max(observations.wire.maxArenas,battle.arenas?.length??0);
      for(const arena of battle.arenas??[])if(arena.tick>0&&!peer.firstMotion.has(arena.id))peer.firstMotion.set(arena.id,performance.now());
    }
    if(role==='student'&&['state','battle'].includes(msg.type)){
      const issues=studentPacketIssues(msg,peer.identity?.playerId).filter(issue=>issue!=='foreign-arena'||battle?.mode!=='tournament');
      for(const issue of issues)observations.wire.privacyIssues.push(issue);
      const rows=msg.room?.ranking?.standings??[];
      if(rows.some(row=>['tickets','token','hiddenOffer','inventory','pendingChoice','instanceId'].some(k=>Object.hasOwn(row,k))))observations.wire.privacyIssues.push('private-leaderboard');
    }
    receive(raw);
  };
  return peer;
}
async function send(peer,type,fields={},id=randomUUID(),expectedReject=false){
  const at=performance.now();observations.commands++;let accepted=false;
  try{
    const result=await peer.send(type,{...SIGNATURE_HANDSHAKE,...fields},id,10000);
    accepted=true;
    const ms=performance.now()-at;
    observations.accepted++;observations.ackLatencyMs.push(ms);(observations.byCommand[type]??=[]).push(ms);
    if(expectedReject)throw Error('Unexpected acceptance: '+type);
    if(!['watch','replay','probe'].includes(type))await peer.until(p=>p.ackStates.has(id),10000);
    return result;
  }catch(error){
    if(expectedReject&&!accepted&&/지금은 강화하거나 대결할 수 없습니다|리그 진행 중/.test(error.message)){
      observations.expectedRejected++;return {rejected:true,message:error.message};
    }
    observations.unexpectedErrors.push({type,message:error.message});throw error;
  }
}
const own=peer=>peer.state.me.inventory.slots[peer.state.me.inventory.battleSlotId??0];
const waitAll=async predicate=>{await Promise.all([host,...peers].map(p=>p.until(predicate,10000)));};
async function fingerprint(){
  const hash=createHash('sha256');
  for(const base of ['apps/server','packages'])for(const file of (await readdir(base,{recursive:true})).filter(f=>f.endsWith('.js')).sort())hash.update(base+'/'+file+'\n').update(await readFile(base+'/'+file));
  return hash.digest('hex');
}
try{
  observations.sourceFingerprint=await fingerprint();
  host=await connect('teacher');host.identity=await send(host,'create',{password,finalTournament:true});
  for(let i=0;i<30;i++){
    const p=await connect('student');p.identity=await send(p,'join',{code:host.identity.code,name:'검사학생'+String(i+1).padStart(2,'0')});peers.push(p);
  }
  room=server.rooms.get(host.identity.code);
  check(room.students.size===30,'30 participants joined through the public WebSocket protocol');
  await send(host,'settings',{mode:'ranking',sessionMinutes:1,finalTournament:true});
  await send(host,'start');await waitAll(p=>p.state?.room.phase==='QUIZ');
  await send(host,'advance',{confirm:true});await waitAll(p=>p.state?.room.phase==='FORGE');
  await send(host,'advance',{confirm:true});await waitAll(p=>p.state?.room.phase==='ACTIVE');
  check(peers.every(p=>p.state.room.ranking.standings.length===30),'all 30 students receive the complete ranked list');
  check(peers.every(p=>p.state.me.inventory.tickets===10),'no quiz income or forge presets were injected');
  stamp('joined-and-ranked');

  let queued=peers[0];
  await send(queued,'queue',signatureRef(own(queued)));
  check(Boolean(queued.state.me.queue),'a lone participant really enters the matchmaking queue');
  queued.disconnect();
  const disconnectedId=queued.identity.playerId;
  await host.until(()=>room.students.get(disconnectedId).socket===null,5000);
  const resumed=await connect('student');resumed.identity=await send(resumed,'resume',queued.identity);peers[0]=resumed;
  check(resumed.identity.playerId===disconnectedId&&!resumed.state.me.queue&&!own(resumed).locked,'queued disconnect resumes the same identity without a stuck lock or auto-requeue');
  check(resumed.state.me.queueCancelled===true,'queue cancellation is explicit after reconnection');
  observations.resumes=1;

  const target=peers[1],contestants=[peers[0],peers[2]],race=[];
  for(const peer of contestants)race.push({peer,id:randomUUID(),fields:{...signatureRef(own(peer)),targetId:target.identity.playerId}});
  const raceResults=await Promise.all(race.map(async r=>{
    const t=performance.now();observations.commands++;
    try{const result=await r.peer.send('challenge',{...SIGNATURE_HANDSHAKE,...r.fields},r.id,10000);
      const ms=performance.now()-t;observations.accepted++;observations.ackLatencyMs.push(ms);(observations.byCommand.challenge??=[]).push(ms);
      await r.peer.until(p=>p.ackStates.has(r.id),10000);return {accepted:true,result,...r};}
    catch(error){assert.match(error.message,/경기 중/);observations.expectedRejected++;return {accepted:false,message:error.message,...r};}
  }));
  check(raceResults.filter(r=>r.accepted).length===1,'two simultaneous challenges to one target allocate exactly one match');
  const winning=raceResults.find(r=>r.accepted);
  const duplicate=await send(winning.peer,'challenge',winning.fields,winning.id);
  check(duplicate.matchId===winning.result.matchId&&room.ranking.active.size===1,'replayed successful challenge returns the same match without another allocation');
  const free=peers.filter(p=>!room.students.get(p.identity.playerId).currentMatch);
  check(free.length===28,'the rejected challenger remains available and unlocked');
  const pairResults=await Promise.all(Array.from({length:14},(_,i)=>{
    const a=free[i*2],b=free[i*2+1];
    return send(a,'challenge',{...signatureRef(own(a)),targetId:b.identity.playerId});
  }));
  check(new Set([winning.result.matchId,...pairResults.map(x=>x.matchId)]).size===15&&room.ranking.active.size===15,'15 distinct simultaneous matches lock all 30 players exactly once');
  await waitAll(p=>p.role==='teacher'||Boolean(p.state.me.currentMatch));
  await send(host,'pause');await waitAll(p=>p.state.room.paused);
  const pausedClock=room.ranking.clockMs,pausedTicks=[...room.ranking.active.values()].map(m=>m.arena.tick);
  check(pausedTicks.every(t=>t===0),'all 15 matches remain at simulation tick zero during their entrance countdown');
  await sleep(300);
  check(room.ranking.clockMs===pausedClock&&[...room.ranking.active.values()].every(m=>m.arena.tick===0),'pause freezes countdown and simulation on the actual wire');
  observations.pauseWallMs=300;
  await send(host,'resumeGame');await waitAll(p=>!p.state.room.paused);
  await Promise.all(peers.map(p=>p.until(q=>q.firstMotion.has(q.state.me.currentMatch),6000)));
  check([...room.ranking.active.values()].every(m=>m.arena.tick>0),'all 15 matches start after the server countdown resumes');
  observations.peakConcurrentMatches=room.ranking.metrics.maxActive;
  stamp('15-matches-running');

  await send(host,'endSession',{confirm:true});await waitAll(p=>p.state.room.phase==='DRAINING');
  const drainStart=performance.now();
  await send(peers[0],'challenge',{...signatureRef(own(peers[0])),targetId:peers[1].identity.playerId},randomUUID(),true);
  const drainLimit=performance.now()+60000;
  while(room.phase==='DRAINING'){
    if(performance.now()>drainLimit)throw Error('accepted matches did not finish draining in 60 seconds');
    await sleep(500);
  }
  observations.drainWallMs=Math.round(performance.now()-drainStart);
  await waitAll(p=>['LOCKED','BATTLE'].includes(p.state.room.phase));
  check(room.ranking.finalsStarted&&room.ranking.leagueStandings.length===30,'drain transitions once into the 30-player final tournament');
  check(room.ranking.records.size===15&&[...room.ranking.records.values()].every(r=>r.summary.status==='complete'),'all 15 accepted matches settle normally before finals');
  check(room.active().every(p=>p.wins+p.losses===1),'all 30 players receive exactly one league result');
  check(room.competition.builds.length===30&&new Set(room.competition.seedOrder).size===30,'all 30 frozen competitors appear once in the seeded bracket');
  assert.deepEqual(room.competition.seedOrder,room.ranking.leagueStandings.map(p=>p.id));
  check(room.competition.bracket.filter(m=>m.bye).length===2,'32-slot bracket assigns the two expected byes');
  assert.deepEqual(room.competition.bracket.filter(m=>m.bye).map(m=>m.ids[0]).sort(),room.ranking.leagueStandings.slice(0,2).map(p=>p.id).sort());
  observations.league={matches:room.ranking.records.size,standings:room.ranking.leagueStandings.length,
    totalWins:room.active().reduce((n,p)=>n+p.wins,0),totalLosses:room.active().reduce((n,p)=>n+p.losses,0),
    recordBytes:room.ranking.recordBytes,metricsMaxActive:room.ranking.metrics.maxActive};
  const cup=room.competition;
  await waitAll(p=>p.state.room.phase==='BATTLE');
  check(room.competition===cup,'final tournament starts without being recreated or re-seeded');
  await sleep(250);
  check(observations.wire.maxArenas<=1,'every full or incremental packet contains at most one arena');
  check(observations.wire.privacyIssues.length===0,'student snapshots disclose no private roster, wallet, offer or answer-key fields');
  assert.equal(observations.commands,observations.accepted+observations.expectedRejected);
  observations.sourceFingerprintAfter=await fingerprint();
  assert.equal(observations.sourceFingerprintAfter,observations.sourceFingerprint,'server source changed during the measured run');
  observations.finalsScope='Verified all 30 seeded entrants, top-two byes, transition and initial final-tournament live packets. Did not run the full 30-person bracket to champion; the focused 5-entrant unit test covers full completion.';
  observations.status='PASS';stamp('30-player-finals-started');
}catch(error){
  observations.status='FAIL';observations.failure={message:error.message,stack:error.stack?.split('\n').slice(0,7)};
  console.error(error.message);process.exitCode=1;
}finally{
  clearInterval(sample);observations.wallMs=Math.round(performance.now()-started);
  const use=process.cpuUsage(cpu);observations.cpuMs={user:use.user/1000,system:use.system/1000};
  const summarize=values=>{const v=[...values].sort((a,b)=>a-b);return {count:v.length,median:v[Math.floor(v.length*.5)]??0,p95:v[Math.max(0,Math.ceil(v.length*.95)-1)]??0,max:v.at(-1)??0};};
  observations.ackLatencyMs=summarize(observations.ackLatencyMs);
  observations.byCommand=Object.fromEntries(Object.entries(observations.byCommand).map(([k,v])=>[k,summarize(v)]));
  for(const p of connections)p.disconnect();await server.close();
  await mkdir('docs/evidence-v3.7.0',{recursive:true});
  await writeFile('docs/evidence-v3.7.0/classroom.json',JSON.stringify(observations,null,2)+'\n');
  console.log(JSON.stringify({status:observations.status,checks:observations.checks.length,commands:observations.commands,accepted:observations.accepted,expectedRejected:observations.expectedRejected,wallMs:observations.wallMs,ackLatencyMs:observations.ackLatencyMs}));
}
