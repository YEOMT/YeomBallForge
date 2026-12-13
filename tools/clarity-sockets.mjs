// Loopback integration only. Real ranking timers and compressed replays.
// --tournament advances the room battle clock 250 ms per runner call.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir,writeFile,readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { createGameServer,REPLAY_OUTPUT_LIMITS } from '../apps/server/index.js';
import { SIGNATURE_HANDSHAKE as handshake } from '../packages/protocol/index.js';
import { signatureRef } from '../packages/content/signature-build.js';
import { signatureQuote } from '../packages/content/signature-economy.js';
import { COMBAT } from '../packages/content/classes.js';
import { validateReplayRecord } from '../packages/replay/frame-codec.js';
import { TestPeer } from './ws-client.js';
import { studentPacketIssues,eventSequenceAudit } from './load-audit-v25.mjs';

import {monitorEventLoopDelay} from 'node:perf_hooks';
import {claritySummary} from '../packages/sim/replay.js';
const tournament=process.argv.includes('--tournament');
const out='docs/evidence-v3.4';
const p95=a=>Math.ceil([...a].sort((x,y)=>x-y)[Math.ceil(a.length*.95)-1]);
const midgame=!tournament&&process.argv.includes('--midgame');
const diagnostic=process.argv.includes('--drain-audit');
const deflate=!process.argv.includes('--without-deflate');
// Match public/session-network.js for a normal user command. Also count
// responses over the old socket harness's stricter 3.5 second deadline.
const commandDeadline=15000;
// A reliable state carrying the live arena replaces that tick's separate
// lossy battle packet. Either path is a real view for the browser.
const hasArena=(peer,id)=>peer.lastFrame?.arenas?.[0]?.id===id||
  peer.state?.room.battle?.arenas?.[0]?.id===id;

async function elimination({resume,room,teacher,peers,actor,audit,phase,send,twice}){
  await phase('LOCKED');
  const bracket=room.competition;
  audit.byes=bracket.bracket.filter(m=>m.bye).length;
  assert.equal(audit.byes,32-peers.length);
  for(const p of peers){
    const actual=bracket.byId.get(p.expectedId);
    assert.equal(p.state.me.entryPreview.displayLevel,actual.level+1);
    assert.equal(p.state.me.entryPreview.ballName,actual.ballName);
  }
  await phase('BATTLE',10000);
  const waiting=peers.find(p=>!room.focus(actor(p)));
  assert.ok(waiting);
  assert.equal(waiting.state.room.battle.arenas.length,0);
  const a=bracket.active[0];
  await send(teacher,'watch',{matchId:a.id});
  await teacher.until(p=>hasArena(p,a.id),commandDeadline);
  const index=peers.findIndex(p=>p.expectedId===a.balls[0].id);
  await resume(index,a.id);
  audit.liveResume=true;
  const matchId=bracket.active.at(-1).id;
  assert.notEqual(matchId,a.id);
  await send(teacher,'watch',{matchId});
  await teacher.until(p=>hasArena(p,matchId),commandDeadline);
  await waiting.until(p=>p.lastFrame?.broadcast?.id===matchId);
  audit.watchSwitch=true;
  assert.equal(waiting.lastFrame.broadcast.players.length,2);
  // Instrument only the game clock of this local room. Keep the real socket,
  // frame rate, draw, simulation, per-wave policy and finalization untouched.
  const tick=room.tick.bind(room);
  audit.peak=0;
  audit.finalSeen=false;
  room.tick=now=>{
    if(room.phase!=='BATTLE')return tick(now);
    const changed=tick(room.lastTickAt+250);
    audit.peak=Math.max(audit.peak,bracket.active.length);
    if(bracket.roundSize===2)audit.finalSeen=true;
    return changed;
  };
  await teacher.until(()=>bracket.round>=2,70000);
  const eliminated=peers.find(p=>bracket.totals.get(p.expectedId).eliminatedBy);
  assert.ok(eliminated);
  await twice(eliminated,'cheer',{emoji:'🔥'});
  const cheer=room.cheers.at(-1);
  assert.equal(room.cheers.length,1);
  await Promise.all([teacher,...peers].map(p=>p.until(x=>x.state.room.cheers?.[0]?.id===cheer.id)));
  assert.equal(eliminated.state.room.battle.arenas.length,0);
  audit.cheerRecipients=peers.length+1;
  const start=performance.now();
  await phase('RESULTS',150000);
  audit.round2ToResultsMs=Math.round(performance.now()-start);
  assert.ok(teacher.state.room.battle.selectedResult?.clarity);
  assert.ok(audit.finalSeen);
  assert.equal(audit.peak,COMBAT.concurrentDuels);
  audit.completed=room.completedDuels.size;
  assert.equal(audit.completed,peers.length-1);
  const results=teacher.state.room.results.tournament;
  assert.equal(results.length,peers.length);
  assert.equal(results.filter(x=>x.rank===1).length,1);
  assert.equal(results[0].id,bracket.bracket.at(-1).winnerId);
  for(const p of peers){
    assert.deepEqual(p.state.room.results.tournament,results);
    assert.ok(p.state.me.recentMatches.length>0);
    for(const m of p.state.me.recentMatches){
      assert.ok(m.players.some(x=>x.id===p.expectedId));
      assert.ok(m.clarity.top.length>0);
      assert.equal(m.winnerId,bracket.bracket.find(b=>b.id===m.matchId).winnerId);
    }
    assert.ok(p.frames>0&&!p.state.me.inventory.slots[0].locked);
  }
  audit.resultMismatches=0;
}

async function classroom(size) {
  const password=randomUUID(),app=createGameServer({production:false,password,origins:[]});
  app.server.listen(0,'127.0.0.1');
  await once(app.server,'listening');
  const url='ws://127.0.0.1:'+app.server.address().port+'/ws';
  const peers=[],started=performance.now(),latencies=[];
  const audit={students:size,deflate,commands:0,acks:0,retries:0,over3500ms:0,privacyIssues:0,maxMessageBytes:0,studentStates:0};
  const byCommand={},queue=[],views=[],first=new Map();
  let wave=0;
  const loop=monitorEventLoopDelay({resolution:10});
  loop.enable();
  let clock=performance.now(),cpu=process.cpuUsage();
  // Same Node process includes clients. Peak sampled every 250 ms, CPU 100 = one core.
  function profile(){
    const now=performance.now(),used=process.cpuUsage(cpu);
    if(now-clock>=100)audit.peakCpuPct=Math.max(audit.peakCpuPct||0,Math.ceil((used.user+used.system)/(now-clock)/10));
    audit.peakRssMiB=Math.max(audit.peakRssMiB||0,Math.ceil(process.memoryUsage.rss()/1048576));
    clock=now;cpu=process.cpuUsage();
  }
  const sampler=setInterval(profile,250);
  const socketStats={clientClosed:0,serverClosed:0,lastCode:null};
  const watchClose=ws=>ws.on('close',code=>{
    if(code!==4001&&!finished){socketStats.clientClosed++;socketStats.lastCode=code;}
  });
  let finished=false;
  app.wss.on('connection',ws=>ws.on('close',code=>{
    if(code!==4001&&!finished){socketStats.serverClosed++;socketStats.lastCode=code;}
  }));
  const send=async (peer,type,fields={},id=randomUUID())=>{
    audit.commands++;
    const t=performance.now();
    const ack=await peer.send(type,fields,id,type==='replay'?REPLAY_OUTPUT_LIMITS.timeoutMs:commandDeadline);
    const elapsed=performance.now()-t;
    if(elapsed>3500)audit.over3500ms++;
    latencies.push(elapsed);
    (byCommand[type]??=[]).push(elapsed);
    if(type==='queue'&&!peer.queueAck){peer.queueAck=true;queue.push(elapsed);}
    if(type==='replay')audit.maxReplayMs=Math.max(audit.maxReplayMs??0,Math.ceil(elapsed));
    else audit.maxCommandMs=Math.max(audit.maxCommandMs??0,Math.ceil(elapsed));
    audit.acks++;
    return ack;
  };
  const twice=async (peer,type,fields)=>{
    // Simulate losing the first ACK at the sender. Same command ID, one debit.
    const id=randomUUID(),ack=await send(peer,type,fields,id);
    assert.deepEqual(await send(peer,type,fields,id),ack);
    audit.retries++;
    return ack;
  };
  const student=async (type,fields)=>{
    const peer=await TestPeer.connect(url,{perMessageDeflate:deflate});
    watchClose(peer.ws);
    peer.ws.on('message',raw=>{
      const packet=JSON.parse(raw);
      if(packet.type==='ack'&&packet.data?.playerId)peer.expectedId=packet.data.playerId;
      if(packet.type==='state'||packet.type==='battle'){
        audit.maxSnapshotBytes=Math.max(audit.maxSnapshotBytes||0,raw.length);
        const arena=(packet.room?.battle??packet.battle)?.arenas?.[0];
        if(arena&&wave&&!first.has(peer.expectedId)){
          first.set(peer.expectedId,performance.now());views.push(performance.now()-wave);
        }
      }
      if(packet.type==='state') {
        audit.studentStates++;
        if(packet.room.players.some(x=>'wrongAnswers' in x||'review' in x||'pendingSlots' in x||'acceptedHidden' in x||'tickets' in x))audit.privacyIssues++;
      }
      audit.maxMessageBytes=Math.max(audit.maxMessageBytes,raw.length);
      audit.privacyIssues+=studentPacketIssues(packet,peer.expectedId).length;
    });
    const identity=await send(peer,type,{...handshake,...fields});
    peer.resume=identity.token;
    await peer.until(p=>p.state?.me.id===identity.playerId);
    return peer;
  };
  const teacher=await TestPeer.connect(url,{perMessageDeflate:deflate});
  assert.equal(teacher.ws.extensions.includes('permessage-deflate'),deflate);
  watchClose(teacher.ws);
  try {
    const {code}=await send(teacher,'create',{...handshake,password});
    await teacher.until(p=>p.state);
    const room=app.rooms.get(code),actor=p=>room.students.get(p.expectedId);
    const resume=async(index,matchId)=>{
      const old=peers[index];
      old.ws.close(4001);
      await once(old.ws,'close');
      const replacement=await student('resume',{code,token:old.resume});
      peers[index]=replacement;
      assert.equal(replacement.expectedId,old.expectedId);
      if(!tournament)assert.equal(replacement.state.me.currentMatch,matchId);
      await replacement.until(p=>hasArena(p,matchId),commandDeadline);
    };
    const phase=(name,limit=5000)=>Promise.all([teacher,...peers].map(p=>
      p.until(x=>x.state?.room.phase===name&&x.state.room.runId===room.runId,limit)));
    const all=fn=>Promise.all(peers.map(fn));
    const slot=p=>p.state.me.inventory.slots[0];
    const advance=()=>send(teacher,'advance',{confirm:true,phaseRevision:teacher.state.room.phaseRevision});
    if(tournament)await send(teacher,'settings',{mode:'tournament'});
    for(let i=0;i<size;i++)peers.push(await student('join',{code,name:'검증'+(i+1)}));
    await send(teacher,'start');
    await phase('QUIZ');
    await all(async(p,i)=>{
      // Resolve desired answer IDs in this fixture only, never from another pupil's state.
      const q=actor(p).rankingQuestion;
      const answerId=i===0?q.answers.find(a=>a.id!==q.correctAnswer.id).id:q.correctAnswer.id;
      const ack=await twice(p,'answer',{questionId:q.id,attemptId:q.attemptId,answerId});
      assert.equal(ack.correct,i!==0);
      assert.equal(actor(p).answered,1);
    });
    await advance();
    await phase('FORGE');
    await all(async(p,i)=>{
      const b=slot(p),quote=signatureQuote(b,false),before=p.state.me.inventory.tickets;
      const receipt=await twice(p,'enhance',{...signatureRef(b),protect:false,quote});
      await p.until(()=>slot(p).lastForge?.resultId===receipt.resultId);
      assert.equal(p.state.me.inventory.tickets,before-quote.totalCost);
      await delay(receipt.readyAt-receipt.createdAt+80);
      const {resultId}=receipt;
      await send(p,'ackForge',{...signatureRef(slot(p)),resultId});
      await p.until(()=>slot(p).lastForge?.acknowledged);
      if(receipt.success){
        const ids=receipt.immutableCandidates.classes,classId=ids[i%ids.length];
        await send(p,'chooseClass',{...signatureRef(slot(p)),resultId,classId});
        await p.until(()=>slot(p).classId===classId&&!slot(p).pendingChoice);
      }
    });
    const runId=room.runId;
    if(tournament)wave=performance.now();
    await advance();
    const ranking=room.ranking,pairs=Math.floor(size/2);
    assert.equal(ranking.learning.normalAttempts,size);
    assert.equal(ranking.learning.answers,size);
    assert.equal(ranking.learning.correct,size-1);
    if(tournament)await elimination({resume,room,teacher,peers,actor,audit,phase,send,twice});
    else {
      await phase('ACTIVE');
      const queuedAt=wave=performance.now();
      await all(p=>twice(p,'queue',signatureRef(slot(p))));
      const matches=[...ranking.active.values()],ids=matches.flatMap(m=>m.builds.map(b=>b.id));
      audit.concurrent=matches.length;
      audit.waiting=room.active().filter(p=>p.queue).length;
      audit.duplicateAssignments=ids.length-new Set(ids).size;
      assert.equal(audit.concurrent,pairs);
      assert.equal(audit.waiting,size%2);
      assert.equal(audit.duplicateAssignments,0);
      for(const m of matches)for(const b of m.builds){
        const p=room.students.get(b.id);
        assert.equal(p.currentMatch,m.id);
        assert.equal(p.queue,null);
        for(const key of ['level','classId','generation','instanceId'])assert.equal(b[key],p.inventory.slots[0][key]);
      }
      await all(p=>p.until(x=>actor(p).queue?!!x.state.me.queue:hasArena(x,actor(p).currentMatch),commandDeadline));
      audit.queueToAllViewsMs=Math.round(performance.now()-queuedAt);
      // Resume one combatant while everyone else continues on the same clock.
      const index=peers.findIndex(p=>actor(p).currentMatch),old=peers[index],matchId=actor(old).currentMatch;
      const other=matches.find(m=>m.id!==matchId).id;
      await send(teacher,'watch',{matchId:other});
      await teacher.until(p=>hasArena(p,other),commandDeadline);
      await resume(index,matchId);
      audit.watchSwitch=true;
      await send(teacher,'watch',{matchId});
      await teacher.until(p=>hasArena(p,matchId),commandDeadline);
      audit.liveResume=true;
      // Optional mid-class ending exercises the existing 45 s drain with
      // partially completed games. Default is the earliest possible finish.
      if(midgame){
        await teacher.until(()=>matches.every(m=>m.arena.done||m.arena.tick>=600),90000);
        // Distinct from a pure end-of-class load. Exercise the question
        // ledger under active broadcasts, with one retry per participant.
        await all(async p=>{
          const q=actor(p).rankingQuestion;
          const ack=await twice(p,'answer',{questionId:q.id,attemptId:q.attemptId,answerId:q.correctAnswer.id});
          assert.equal(ack.correct,true);
          assert.equal(actor(p).answered,2);
        });
        audit.freePlayAnswers=ranking.learning.answers-size;
        assert.equal(audit.freePlayAnswers,size);
        await teacher.until(()=>matches.every(m=>m.arena.done||m.arena.tick>=1200),120000);
      }
      // The odd pupil explicitly cancels and reapplies at the closing boundary.
      // With an even roster the full class wave directly precedes the manual close.
      const waiting=peers.find(p=>actor(p).queue);
      if(waiting){
        await twice(waiting,'cancelQueue',{});
        await waiting.until(p=>!p.state.me.queue&&!slot(p).locked);
        await twice(waiting,'queue',signatureRef(slot(waiting)));
        assert.ok(actor(waiting).queue);audit.lastSecondRequeue=true;
      }
      const draining=performance.now();
      if(diagnostic){
        const finish=ranking.finish.bind(ranking);
        ranking.finish=()=>{
          audit.serverEndMs=Math.round(performance.now()-draining);
          audit.remainingAtFinalization=ranking.active.size;
          audit.serverClockMs=45000+ranking.clockMs-ranking.drainAt;
          return finish();
        };
      }
      assert.equal(queue.length,size);
      audit.queueAckP95Ms=p95(queue);
      audit.queueAckMaxMs=Math.ceil(Math.max(...queue));
      audit.activeMs=Math.round(performance.now()-queuedAt);
      audit.drainStartTick=Math.min(...matches.filter(m=>!m.arena.done).map(m=>m.arena.tick));
      await send(teacher,'endSession',{confirm:true});
      await phase('DRAINING');
      assert.ok(room.active().every(p=>!p.queue));
      await phase('RESULTS',60000);
      audit.cleanupMs=Math.ceil(performance.now()-draining);
      if(diagnostic){
        audit.lastSettlementMs=45000+ranking.lastWinAt-ranking.drainAt;
        assert.equal(audit.remainingAtFinalization,0);
        assert.ok(audit.lastSettlementMs<=45000);
      }
      const final=ranking.finalStandings;
      audit.finalTicks=matches.map(m=>m.arena.tick);
      audit.voids=matches.filter(m=>m.summary?.status!=='complete').map(m=>m.summary?.reason);
      if(audit.voids.length)console.error(audit);
      assert.equal(final.length,pairs*2);
      assert.equal(ranking.completed.size,pairs);
      assert.equal(ranking.records.size,pairs);
      assert.equal(ranking.active.size,0);
      assert.equal(room.active().reduce((sum,p)=>sum+p.wins,0),pairs);
      assert.equal(room.active().reduce((sum,p)=>sum+p.losses,0),pairs);
      assert.deepEqual(teacher.state.room.results.ranking,final);
      assert.deepEqual(teacher.state.room.ranking.top10.map(r=>r.id),final.slice(0,10).map(r=>r.id));
      assert.equal(teacher.state.me.recentMatches[0].matchId,matchId);
      audit.events=0;
      audit.replays=0;
      for(const m of matches){
        const {events,missing,duplicate,outOfOrder,tailMismatch}=eventSequenceAudit(m);
        assert.equal(missing+duplicate+outOfOrder+Number(tailMismatch),0);
        audit.events+=events;
        const replay=await send(peers.find(p=>p.expectedId===m.builds[0].id),'replay',{matchId:m.id});
        validateReplayRecord(replay);
        assert.deepEqual(replay.events,JSON.parse(JSON.stringify(m.events)));
        assert.equal(replay.summary.status,'complete');
        assert.deepEqual(replay.summary.clarity,claritySummary(replay.events,m.builds,m.arena.tick));
        assert.equal(replay.summary.finalHash,m.summary.finalHash);
        assert.equal(replay.summary.winnerId,m.arena.outcome?.winnerId??m.arena.results[0]?.id);
        assert.equal(replay.summary.players[0].delta+replay.summary.players[1].delta,0);
        audit.replays++;
      }
      for(const [i,p] of peers.entries()){
        const {room:view,me}=p.state,rank=final.find(row=>row.id===me.id);
        assert.deepEqual(view.results.ranking,final);
        assert.deepEqual(view.ranking.top10,teacher.state.room.ranking.top10);
        assert.equal(me.wrongAnswers.length,i===0?1:0);
        assert.equal(me.rank,rank?.rank??null);
        assert.equal(me.achievements.matches,Number(!!rank));
        if(!rank){assert.equal(me.recentMatches.length,0);continue;}
        assert.ok(p.frames>0);
        assert.equal(me.rating,rank.rating);
        const recent=me.recentMatches[0],m=matches.find(x=>x.id===recent.matchId);
        assert.equal(recent.winnerId,m.summary.winnerId);
        assert.equal(recent.finalHash,m.summary.finalHash);
        assert.equal(recent.result,me.id===m.summary.winnerId?'win':'loss');
        assert.equal(recent.summary.ratingAfter,rank.rating);
        assert.equal(recent.entryIdentity.instanceId,slot(p).instanceId);
        assert.equal(recent.summary.hp,Math.max(0,Math.round(m.arena.balls.find(b=>b.id===me.id).hp*10)/10));
      }
      audit.eligible=final.length;
      audit.resultMismatches=0;
    }
    await send(teacher,'rematch');
    await phase('LOBBY');
    assert.notEqual(room.runId,runId);
    assert.equal(room.students.size,size);
    assert.ok(peers.every(p=>!p.state.room.results&&!p.state.me.wrongAnswers&&!p.state.me.recentMatches));
    await send(teacher,'start');
    await phase('QUIZ');
    assert.ok(peers.every(p=>!p.state.me.answered&&p.state.me.recentMatches.length===0));
    audit.rematchStudents=room.active().length;
    audit.unacknowledged=audit.commands-audit.acks;
    assert.equal(audit.unacknowledged,0);
    assert.equal(audit.privacyIssues,0);
    audit.socketStats=socketStats;
    assert.equal(socketStats.clientClosed+socketStats.serverClosed,0);
    audit.ackP95Ms=Math.ceil(latencies.sort((a,b)=>a-b)[Math.floor(latencies.length*.95)]);
    profile();
    audit.eventLoopMaxMs=Math.ceil(loop.max/1e6);
    audit.eventLoopP95Ms=Math.ceil(loop.percentile(95)/1e6);
    audit.firstViewP95Ms=p95(views);
    audit.firstViewCount=views.length;
    assert.equal(views.length,tournament?size:size-size%2);
    audit.byTypeP95=Object.fromEntries(Object.entries(byCommand).map(([type,values])=>[type,p95(values)]));
    audit.elapsedMs=Math.round(performance.now()-started);
    return audit;
  } catch(error){
    console.error({audit,socketStats,phase:teacher.state?.room.phase,elapsedMs:Math.round(performance.now()-started)});
    throw error;
  } finally {
    clearInterval(sampler);loop.disable();
    finished=true;
    for(const p of [teacher,...peers])p.disconnect();
    await app.close();
  }
}


const reps=Number(process.env.REPS||3);
const sizes=(process.env.SIZES||'20,25,30').split(',').map(Number);
const scope=tournament?'local loopback tournament, 250 ms per battle tick after resume and host switch':
  'local loopback ranking, real time';
const name=(tournament?'sockets-tournament':'sockets-ranking')+(deflate?'':'-plain')+(midgame?'-mid':'')+(diagnostic?'-audit':'');
await mkdir(out,{recursive:true});
const file=out+'/'+name+'.json';
const runs=process.argv.includes('--resume')?JSON.parse(await readFile(file,'utf8')).runs:[];
for(let round=1;round<=reps;round++)for(const size of sizes){
  if(runs.some(r=>r.round===round&&r.students===size))continue;
  const result=await classroom(size);
  runs.push({round,...result});
  console.log({round,size,elapsed:result.elapsedMs,queueP95:result.queueAckP95Ms,ackP95:result.ackP95Ms});
  await writeFile(file,JSON.stringify({scope,runs},null,2)+'\n');
}
