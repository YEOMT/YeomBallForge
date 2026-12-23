import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {Room} from '../tools/connected-room.js';
import {continueCup} from '../tools/cup-controls.mjs';
import {SIGNATURE_RULESET} from '../packages/content/signature-v3.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {createCompetition} from '../packages/sim/index.js';
import {createGameServer} from '../apps/server/index.js';
import {TestPeer} from '../tools/ws-client.js';
import {SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
import {RANKING_RULES} from '../apps/server/ranking.js';
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';
import {validateReplayRecord} from '../packages/replay/frame-codec.js';

function lesson(count=3,{finalTournament=false,minutes=1}={}){
  const room=new Room('370001',0,SIGNATURE_RULESET);
  const players=Array.from({length:count},(_,i)=>room.add('학생'+(i+1)));
  let now=0,serial=0;
  const command=(p,type,fields={},commandId='v37-'+(++serial))=>room.dispatch(p,{type,commandId,runId:room.runId,...fields},now);
  command(room.teacher,'settings',{mode:'ranking',sessionMinutes:minutes,finalTournament});
  command(room.teacher,'start');room.advance(now);room.advance(now);
  const at=ms=>{assert.ok(ms>=now);room.tick(now=ms);};
  const act=(p,type,fields={},id)=>command(p,type,{...signatureRef(p.inventory.slots[p.inventory.battleSlotId??0]),...fields},id);
  return {room,players,command,act,at,time:()=>now,state:p=>room.state(p,now)};
}

test('league duration accepts 1–60 whole minutes and freezes it at start',()=>{
  const room=new Room('370002',0,SIGNATURE_RULESET);
  for(const sessionMinutes of [1,15,60])room.teacherAction({type:'settings',sessionMinutes,finalTournament:true},0);
  for(const sessionMinutes of [0,61,1.5,NaN,'15'])assert.throws(()=>room.teacherAction({type:'settings',sessionMinutes},0));
  assert.throws(()=>room.teacherAction({type:'settings',finalTournament:'true'},0));
  room.add('학생');room.startQuiz(0);
  assert.equal(room.settings.sessionMinutes,60);
  assert.throws(()=>room.teacherAction({type:'settings',sessionMinutes:2},0),/로비/);
});

test('full standings expose target availability without private wallets, choices or connection secrets',()=>{
  const f=lesson(30),{room,players,act,state}=f;
  act(players[1],'queue');
  players[2].socket=null;
  players[3].inventory.slots[0].pendingChoice='class';
  const rows=state(players[0]).room.ranking.standings;
  assert.equal(rows.length,30);assert.equal(state(players[0]).room.ranking.top10.length,10);
  assert.deepEqual(rows.map(r=>r.rank),Array.from({length:30},(_,i)=>i+1));
  const byId=new Map(rows.map(r=>[r.id,r]));
  assert.equal(byId.get(players[0].id).challengeable,false);
  assert.equal(byId.get(players[1].id).availability,'queued');
  assert.equal(byId.get(players[1].id).challengeable,false);
  assert.equal(byId.get(players[2].id).availability,'offline');
  assert.equal(byId.get(players[3].id).availability,'unready');
  assert.equal(byId.get(players[3].id).entryBall,undefined);
  const wire=JSON.stringify(rows);
  for(const privateKey of ['tickets','token','pendingChoice','generation','instanceId','hiddenOffer'])assert.ok(!wire.includes(privateKey));
  assert.ok(Buffer.byteLength(JSON.stringify(state(room.teacher)))<128*1024);
});

test('direct consent excludes queued targets and atomically locks only on recipient approval',()=>{
  const {room,players:[a,b,c],act}=lesson();
  act(b,'queue');
  assert.throws(()=>act(a,'challenge',{targetId:b.id}),/빠른 매칭/);
  act(b,'cancelQueue');
  const result=act(a,'challenge',{targetId:b.id},'challenge-once');
  assert.equal(room.ranking.active.size,0);
  const accepted=act(b,'challengeRespond',{inviteId:result.inviteId,accept:true});
  assert.equal(accepted.matchId,a.currentMatch);assert.equal(a.currentMatch,b.currentMatch);
  assert.equal(b.queue,null);assert.equal(room.ranking.active.size,1);
  const before=structuredClone(c.inventory);
  assert.throws(()=>act(c,'challenge',{targetId:b.id}),/경기 중/);
  assert.deepEqual(c.inventory,before);assert.equal(c.currentMatch,null);
  assert.deepEqual(act(a,'challenge',{targetId:c.id},'challenge-once'),result);
  assert.equal(room.ranking.active.size,1);
  assert.throws(()=>act(b,'cancelQueue'),/배정/);
});

test('failed direct challenges do not lock or debit an otherwise ready challenger',()=>{
  const {players:[a,b],act}=lesson(2);
  const before=structuredClone(a.inventory);
  for(const targetId of [a.id,'missing'])assert.throws(()=>act(a,'challenge',{targetId}));
  b.socket=null;assert.throws(()=>act(a,'challenge',{targetId:b.id}),/접속 끊김/);
  b.socket={readyState:1};b.inventory.slots[0].pendingChoice='class';
  assert.throws(()=>act(a,'challenge',{targetId:b.id}),/선택 중/);
  b.inventory.slots[0].pendingChoice=null;
  assert.throws(()=>act(a,'challenge',{targetId:b.id,buildRevision:999}),/변경/);
  assert.deepEqual(a.inventory,before);assert.equal(a.queue,null);
});

test('automatic matcher releases disconnected queues and explains an unmatched odd entrant',()=>{
  const {room,players:[a,b,c],act,state}=lesson();
  act(a,'queue');a.socket.readyState=3;
  act(b,'queue');
  assert.equal(a.queue,null);assert.equal(a.queueCancelled,true);assert.equal(a.inventory.slots[0].locked,false);
  assert.ok(b.queue);assert.match(state(b).room.ranking.queueNotice,/순위표/);
  act(c,'queue');assert.equal(b.currentMatch,c.currentMatch);assert.ok(b.currentMatch);
});

test('server countdown holds the simulation at tick zero and pause preserves remaining time',()=>{
  const {room,players:[a,b],act,at,command,state}=lesson(2);
  act(b,'challengeRespond',{inviteId:act(a,'challenge',{targetId:b.id}).inviteId,accept:true});
  const match=room.ranking.active.get(a.currentMatch);
  assert.equal(state(a).room.battle.countdownRemainingMs,3000);
  at(1000);assert.equal(match.arena.tick,0);
  command(room.teacher,'pause');at(50000);
  assert.equal(state(a).room.battle.countdownRemainingMs,2000);
  command(room.teacher,'resumeGame');at(51999);
  assert.equal(match.arena.tick,0);assert.equal(state(a).room.battle.countdownRemainingMs,1);
  at(52020);assert.ok(match.arena.tick>0);assert.equal(state(a).room.battle.countdownRemainingMs,0);
});

test('teacher follows the next live match after the terminal hold and manual auto toggle persists',()=>{
  const f=lesson(4),{room,players:[a,b,c,d],act,at,command}=f;
  act(b,'challengeRespond',{inviteId:act(a,'challenge',{targetId:b.id}).inviteId,accept:true});
  const first=room.ranking.active.get(a.currentMatch);
  act(d,'challengeRespond',{inviteId:act(c,'challenge',{targetId:d.id}).inviteId,accept:true});
  const next=room.ranking.active.get(c.currentMatch);
  // A technical void is still an authentic completed record; pin its frame
  // for the same presentation window without fabricating a combat winner.
  room.ranking.settle(first,true,'fixture ended');
  assert.equal(room.teacher.focus,first.id);
  next.playAt=10000;
  at(4499);assert.equal(room.teacher.focus,first.id);
  at(4500);assert.equal(room.teacher.focus,next.id);
  command(room.teacher,'watchMode',{enabled:false});
  room.teacher.focus=first.id;at(4600);assert.equal(room.teacher.focus,first.id);
  command(room.teacher,'watchMode',{enabled:true});assert.equal(room.teacher.focus,next.id);
  assert.throws(()=>command(a,'watchMode',{enabled:false}),/교사/);
});

test('paused deadline transitions once into finals using every league entrant, including disconnected and zero-match students',()=>{
  const {room,players,at,command,state}=lesson(15,{finalTournament:true});
  players.forEach((p,i)=>p.rating=1500-i*10);
  players[8].socket=null;
  at(10000);command(room.teacher,'pause');at(40000);
  assert.equal(state(players[0]).room.remainingMs,50000);
  command(room.teacher,'resumeGame');at(89999);assert.equal(room.phase,'ACTIVE');
  at(90000);assert.equal(room.phase,'LOCKED');
  assert.equal(room.ranking.finalsStarted,true);assert.equal(room.ranking.leagueStandings.length,15);
  assert.equal(room.competition.builds.length,15);
  assert.deepEqual(room.competition.seedOrder,players.map(p=>p.id));
  const bye=room.competition.bracket.find(m=>m.bye);
  assert.deepEqual(bye.ids,[players[0].id]);
  const bracket=room.competition;
  assert.equal(room.add('늦은 학생').waiting,true);
  at(93999);assert.equal(room.phase,'LOCKED');at(94000);assert.equal(room.phase,'BATTLE');
  assert.equal(room.competition,bracket);assert.equal(state(players[0]).room.ranking.leagueStandings.length,15);
  assert.throws(()=>command(players[0],'answer',{}),/문제를 풀 수 없습니다/);
});

test('league cutoff drains the accepted countdown match and then preserves its Elo before seeding',()=>{
  const f=lesson(2,{finalTournament:true}),{room,players:[a,b],at,act}=f;
  at(59000);act(b,'challengeRespond',{inviteId:act(a,'challenge',{targetId:b.id}).inviteId,accept:true});const id=a.currentMatch;
  at(60000);assert.equal(room.phase,'DRAINING');
  assert.throws(()=>act(a,'challenge',{targetId:b.id}));
  for(let n=0;n<600&&room.phase==='DRAINING';n++)at(f.time()+100);
  assert.equal(room.phase,'LOCKED');
  assert.equal(room.ranking.records.get(id).summary.status,'complete');
  assert.equal(room.ranking.records.get(id).summary.damageChart.length,2);
  assert.equal(room.battleBook.totals.size,2);
  assert.equal(a.wins+a.losses,1);assert.equal(b.wins+b.losses,1);
  assert.equal(room.ranking.leagueStandings[0].rating,Math.max(a.rating,b.rating));
});

test('finals pending choice grace uses last complete entry without choosing an ability for the student',()=>{
  const {room,players:[a],at,act}=lesson(1,{finalTournament:true});
  const b=a.inventory.slots[0];Object.assign(b,signaturePreset('blade',13));
  act(a,'selectBattleSlot');
  a.completeEntries[0]={...structuredClone(b),locked:true};
  b.pendingChoice='augment';b.level=14;b.lastForge={resultId:'pending',acknowledged:true};
  at(60000);assert.equal(room.phase,'DRAINING');
  at(64999);assert.equal(room.phase,'DRAINING');at(65000);assert.equal(room.phase,'LOCKED');
  assert.equal(a.build.level,13);assert.equal(b.pendingChoice,'augment');
  assert.equal(room.competition.builds.length,1);
});

test('seeded bracket has one occurrence per student, byes only for top seeds and opposite halves for top two',()=>{
  for(let count=2;count<=30;count++){
    const builds=Array.from({length:count},(_,i)=>({...signaturePreset('blade',8),id:'p'+i,name:'학생'+i}));
    const ids=builds.map(b=>b.id),cup=createCompetition(builds,'tournament',37,'seeded',{seedOrder:ids});
    const first=cup.bracket.filter(m=>m.round===1),all=first.flatMap(m=>m.ids);
    assert.equal(all.length,count);assert.equal(new Set(all).size,count);
    assert.ok(first.every(m=>m.ids.length>=1));
    assert.deepEqual(first.filter(m=>m.bye).flatMap(m=>m.ids).sort(),ids.slice(0,cup.roundSize-count).sort());
    const a=first.findIndex(m=>m.ids.includes(ids[0])),b=first.findIndex(m=>m.ids.includes(ids[1]));
    if(count>2)assert.ok(a<first.length/2&&b>=first.length/2);
  }
});

test('league finals finish with one champion and preserve independent league standings',()=>{
  const f=lesson(5,{finalTournament:true}),{room,players,at,state}=f;
  players.forEach(p=>Object.assign(p.inventory.slots[0],signaturePreset('blade',8)));
  at(60000);at(63000);
  for(let i=0;i<1600&&room.phase!=='RESULTS';i++){
    at(f.time()+250);
    continueCup(room,f.time());
  }
  assert.equal(room.phase,'RESULTS');assert.equal(room.completedDuels.size,4);
  const results=state(room.teacher).room.results;
  assert.equal(results.tournament.length,5);assert.equal(results.league.length,5);
  assert.equal(results.tournament.filter(row=>row.rank===1).length,1);
  for(const p of players){
    assert.deepEqual(state(p).room.results,results);assert.equal(p.inventory.slots[0].locked,false);
  }
});

test('real WebSocket creation opts into finals and a direct challenge delivers one shared countdown without leaking to bystanders',async t=>{
  const app=createGameServer({password:'league-test-only',production:false,origins:[]});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const peers=[];t.after(async()=>{for(const peer of peers)peer.disconnect();await app.close();});
  const connect=async()=>{const p=await TestPeer.connect('ws://127.0.0.1:'+app.server.address().port+'/ws');peers.push(p);return p;};
  const host=await connect();
  const {code}=await host.send('create',{...SIGNATURE_HANDSHAKE,password:'league-test-only',finalTournament:true});
  const students=[];
  for(let i=0;i<3;i++){const p=await connect();await p.send('join',{...SIGNATURE_HANDSHAKE,code,name:'실시간'+i});students.push(p);}
  await host.until(p=>p.state?.room.players.length===3);
  assert.equal(host.state.room.settings.finalTournament,true);
  await host.send('settings',{sessionMinutes:1});
  await host.send('start');await host.until(p=>p.state.room.phase==='QUIZ');
  await host.send('advance',{confirm:true});await host.until(p=>p.state.room.phase==='FORGE');
  await host.send('advance',{confirm:true});
  await Promise.all(students.map(p=>p.until(x=>x.state.room.phase==='ACTIVE')));
  const [a,b,c]=students;
  const {inviteId}=await a.send('challenge',{...signatureRef(a.state.me.inventory.slots[0]),targetId:b.state.me.id});
  await b.until(x=>x.state.me.incomingChallenge?.inviteId===inviteId);
  assert.equal(app.rooms.get(code).ranking.active.size,0);
  assert.ok(!JSON.stringify(c.state).includes(inviteId));
  const {matchId}=await b.send('challengeRespond',{inviteId,accept:true});
  await Promise.all([a,b].map(p=>p.until(x=>x.state.me.currentMatch===matchId)));
  assert.equal(a.state.room.battle.arenas[0].tick,0);
  assert.ok(a.state.room.battle.countdownRemainingMs>0);
  assert.equal(b.state.room.battle.arenas[0].id,matchId);
  assert.equal(c.state.room.battle.arenas.length,0);
  await assert.rejects(c.send('challenge',{...signatureRef(c.state.me.inventory.slots[0]),targetId:b.state.me.id}),/경기 중/);
  await host.send('pause');await host.until(p=>p.state.room.paused);
  assert.equal(host.state.room.ranking.finalTournament,true);
  assert.equal(app.rooms.get(code).ranking.active.size,1);
});

function finishFirstHit(f,a,b){
  f.act(b,'challengeRespond',{inviteId:f.act(a,'challenge',{targetId:b.id}).inviteId,accept:true});
  const match=f.room.ranking.active.get(a.currentMatch);
  f.at(f.time()+3000);
  const [source,target]=match.arena.balls;target.hp=1;
  match.arena.pending.push({source,target,kind:'body',power:100,nx:1,ny:0,x:target.x,y:target.y,attackId:'last-hit',reactive:true});
  f.at(f.time()+17);assert.equal(match.status,'complete');return match;
}

test('queued rematch preserves the final frame until the full winner hold has elapsed',()=>{
  const f=lesson(2),[a,b]=f.players,m=finishFirstHit(f,a,b),{room}=f;
  const ending=room.ranking.pendingEndings.get(a.id);
  f.act(a,'queue');f.act(b,'queue');
  assert.equal(room.ranking.active.size,0);assert.ok(a.queue&&b.queue);
  assert.equal(room.ranking.pendingEndings.get(a.id),ending);
  assert.equal(room.state(a,f.time()).room.battle.finalArena.id,m.id);
  const readyAt=a.matchReadyAt;f.at(readyAt-1);assert.equal(room.ranking.active.size,0);
  f.at(readyAt);assert.equal(room.ranking.active.size,1);
  assert.notEqual(a.currentMatch,m.id);assert.equal(a.currentMatch,b.currentMatch);
});

test('bounded automatic broadcast metadata is teacher-only and reports actual replay availability',()=>{
  const f=lesson(2),[a,b]=f.players,m=finishFirstHit(f,a,b);
  const state=f.state(f.room.teacher),row=state.room.ranking.broadcastQueue[0];
  assert.deepEqual(row,{matchId:m.id,status:'complete',replayAvailable:true,participants:m.summary.participants,endedAt:f.time()});
  assert.equal(f.state(a).room.ranking.broadcastQueue,undefined);
  const record=f.room.ranking.records.get(m.id);
  f.room.ranking.recordBytes-=record.bytes.length;record.bytes=Buffer.alloc(0);record.expired=true;
  assert.equal(f.state(f.room.teacher).room.ranking.broadcastQueue[0].replayAvailable,false);
  assert.equal(f.state(a).me.recentMatches[0].replayAvailable,false);
});

test('full valid replay archive evicts old payloads and admits another match within the unchanged 64 MiB budget',()=>{
  const f=lesson(30),[a,b]=f.players,{room}=f,ranking=room.ranking;
  const match=finishFirstHit(f,a,b),source=ranking.replay(a,match.id);
  ranking.pendingEndings.clear();ranking.records.clear();ranking.recordBytes=0;ranking.broadcastHistory=[];
  room.teacher.focus=null;
  for(const p of f.players){p.recentMatches=[];p.matchReadyAt=0;}
  // Large, valid encoded recordings exercise the real archive accounting.
  // Incompressible optional fixture data fills each record near its accepted
  // limit; frames, outcome and the complete source event ledger remain valid.
  const padding=randomBytes(1450000).toString('base64'),ids=[],owners=[];
  const rename=(value,id,x,y)=>JSON.stringify(value).replaceAll(match.id,id)
    .replaceAll(a.id,x.id).replaceAll(b.id,y.id)
    .replaceAll(JSON.stringify(a.name),JSON.stringify(x.name)).replaceAll(JSON.stringify(b.name),JSON.stringify(y.name));
  while(ranking.recordBytes+RANKING_RULES.maxRecordBytes<=RANKING_RULES.maxArchiveBytes){
    const index=ids.length,id=randomUUID(),x=f.players[index%15],y=f.players[15+index%15];
    const record=JSON.parse(rename(source,id,x,y));
    record.frames=source.frames.map(encoded=>packFrame(JSON.parse(rename(unpackFrame(encoded),id,x,y))));
    const finalFrame=unpackFrame(record.frames.at(-1));
    record.finalHash=record.summary.finalHash=createHash('sha256').update(JSON.stringify({frame:finalFrame,events:record.events,outcome:finalFrame.outcome})).digest('hex');
    record.fixturePadding=padding;validateReplayRecord(record);
    const bytes=deflateSync(JSON.stringify(record),{level:1});
    assert.ok(ranking.recordBytes+bytes.length<=RANKING_RULES.maxArchiveBytes);
    ranking.records.set(id,{bytes,summary:record.summary,endedAt:index});ranking.recordBytes+=bytes.length;
    ids.push(id);owners.push(x);
    for(const p of [x,y])p.recentMatches=[id,...p.recentMatches].slice(0,3);
  }
  assert.ok(ids.length>=30&&ids.length<=45);
  ranking.broadcastHistory=ids.slice(-12);room.teacher.focus=ids.at(-1);
  assert.equal(ranking.capacityAvailable(),false);
  const results=ids.map(id=>structuredClone(ranking.records.get(id).summary)),ratings=f.players.map(p=>p.rating);
  f.act(a,'queue');f.act(b,'queue');
  assert.equal(ranking.active.size,1);assert.equal(a.currentMatch,b.currentMatch);
  assert.ok(ranking.recordBytes+ranking.active.size*RANKING_RULES.maxRecordBytes<=RANKING_RULES.maxArchiveBytes);
  assert.ok(ranking.metrics.archiveEvictions>0);
  const evicted=ids.find(id=>ranking.records.get(id)?.expired);
  assert.ok(evicted);const owner=owners[ids.indexOf(evicted)];
  assert.equal(f.state(owner).me.recentMatches.find(row=>row.matchId===evicted).replayAvailable,false);
  assert.throws(()=>ranking.replay(owner,evicted),/오래된 영상 기록/);
  assert.deepEqual(ids.map(id=>ranking.records.get(id).summary),results);
  assert.deepEqual(f.players.map(p=>p.rating),ratings);
  assert.ok(f.state(room.teacher).room.ranking.broadcastQueue.length<=12);
});

test('v310 · official projections, Elo-only expectation, five per pair and thirty total credits',async()=>{
  const {eloDelta}=await import('../apps/server/ranking.js');
  assert.equal(eloDelta(1000,1000,1),20);
  assert.ok(eloDelta(1000,1100,1)>20);
  assert.ok(eloDelta(1000,1200,1)>eloDelta(1000,1100,1));
  const f=lesson(30,{minutes:60}),[a,b,other]=f.players,r=f.room.ranking;
  other.rating=1022;
  for(let n=0;n<37;n++){
    const q=f.players[1+Math.floor(n/6)];
    if(n)f.at(f.time()+21000); // respect three invitations per minute
    const old=a.rating,prior=q.rating;
    const match=finishFirstHit(f,a,q);
    const [one,two]=[a,q].map(p=>match.summary.players.find(v=>v.id===p.id));
    assert.equal(match.summary.winnerId,a.id);
    assert.equal(one.delta,eloDelta(old,prior,1));
    assert.equal(two.delta,-one.delta);
    assert.equal(one.activityDelta,n<36&&n%6<5?3:0);
    assert.equal(two.activityDelta,n%6<5?3:0);
    assert.equal(one.leagueDelta,one.delta+one.activityDelta);
    const state=f.state(a),board=state.room.ranking.standings;
    assert.equal(state.me.officialLeagueMatches,n+1);
    assert.equal(state.me.leagueScore,one.leagueAfter);
    assert.equal(one.rankAfter,state.me.rank);
    assert.equal(one.rankAfter,board.find(v=>v.id===a.id).rank);
    assert.equal(two.rankAfter,board.find(v=>v.id===q.id).rank);
    if(!n){
      assert.deepEqual([one.leagueDelta,two.leagueDelta],[23,-17]);
      assert.equal(board[0].id,a.id);
      assert.ok(a.rating<other.rating);
      assert.equal(f.state(f.room.teacher).room.ranking.top10[0].leagueScore,1023);
    }
    r.settle(match);r.replay(a,match.id);
    assert.equal(a.activityPoints,one.activityAfter);
    assert.equal(a.rating,one.ratingAfter);
    assert.equal(f.state(a).me.officialLeagueMatches,n+1);
  }
  assert.equal(a.activityPoints,90);
  assert.equal(b.activityPoints,15);
  assert.equal(a.leagueOpponents.get(b.id),6);
  assert.equal(b.losses,6);
});

test('v310 · unreadable and cancelled records do not earn Elo or attendance, rematch clears pair ledger',()=>{
  const f=lesson(2),[a,b]=f.players,r=f.room.ranking;
  f.act(a,'queue');f.act(b,'queue');
  const m=r.active.get(a.currentMatch);
  assert.equal(f.state(a).me.officialLeagueMatches,0);
  m.recordLimited=true;r.settle(m,true);
  assert.equal(m.summary.status,'void');
  assert.ok(m.summary.players.every(p=>p.leagueDelta===0&&p.activityDelta===0));
  assert.equal(a.leagueOpponents.size,0);
  assert.equal(b.activityPoints,0);
  finishFirstHit(f,a,b);
  f.command(f.room.teacher,'endSession',{confirm:true});
  f.at(f.time()+5000);
  assert.equal(f.room.phase,'RESULTS');
  f.command(f.room.teacher,'rematch');
  if(f.room.phase==='LOBBY')f.command(f.room.teacher,'start');
  assert.equal(a.activityPoints,0);
  assert.equal(a.leagueOpponents.size,0);
});
