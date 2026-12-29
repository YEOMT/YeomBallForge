import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
import {unpackFrame} from '../apps/server/replay-record.js';
import {createPracticeLesson,tickPracticeLesson} from '../packages/content/practice-loop.js';

function classroom(count=6,prepare=()=>{}){
  const room=new Room('312000',0,'signature-v3');
  const players=Array.from({length:count},(_,i)=>room.add('학습자'+i));
  let now=0,serial=0;
  const tick=(ms=0)=>room.tick(now+=ms);
  const fields=()=>({runId:room.runId,phase:room.phase,phaseRevision:room.phaseRevision,
    stageRevision:room.teamFinal?.stageRevision,matchId:room.teamFinal?.currentMatchId});
  const cmd=(type,extra={},p=room.teacher)=>room.dispatch(p,{...fields(),type,commandId:String(++serial),...extra},now);
  const state=(p=room.teacher)=>room.state(p,now).room;
  const play=()=>{
    cmd('teamStartMatch');
    if(room.teamFinal.current.kind==='captain'){
      assert.equal(room.teamFinal.stage,'intro');tick(4000);
    }
    assert.equal(room.teamFinal.stage,'countdown');tick(3000);
    assert.equal(room.teamFinal.stage,'live');
    for(let i=0;i<41&&room.teamFinal.stage==='live';i++)tick(1000);
    assert.equal(room.teamFinal.stage,'holding');
    assert.throws(()=>cmd('teamNext'));tick(4499);
    assert.equal(room.teamFinal.stage,'holding');tick(1);
    assert.equal(room.teamFinal.stage,'result');
  };
  cmd('settings',{finalMode:'black_white'});cmd('start');
  tick(120000);
  assert.equal(room.phase,'ACTIVE');
  prepare(players,room);
  cmd('endSession',{confirm:true});
  tick();
  return {room,players,cmd,tick,state,fields,play};
}
const reveal=f=>{f.cmd('teamReveal');f.tick(3000);assert.equal(f.room.teamFinal.stage,'ready');};

for(const boundary of [2000,4000])test('FIN04 · intro pause, resume and exactly one countdown at '+boundary+'ms',()=>{
  const f=classroom(2),{room,players,cmd,tick,fields,state}=f;
  reveal(f);
  const tf=room.teamFinal,m=tf.current;
  const start={...fields(),commandId:'begin'};
  const ack=cmd('teamStartMatch',start);
  assert.deepEqual(cmd('teamStartMatch',start),ack);
  const {lockedPoints,seed}=m;
  assert.equal(tf.stage,'intro');assert.equal(m.attempts,1);
  tick(1900);assert.throws(()=>cmd('teamSkipIntro'),/2초/);
  assert.equal(tf.arena,null);assert.equal(tf.view(true).canSkipIntro,false);
  const stale=fields();
  cmd('pause');tick(60000);
  assert.equal(state(players[1]).teamFinal.remainingMs,2100);
  assert.throws(()=>cmd('teamSkipIntro'));
  cmd('resumeGame');tick(100);
  assert.equal(tf.view(true).canSkipIntro,true);assert.equal(tf.view(false).canSkipIntro,false);
  assert.throws(()=>cmd('teamSkipIntro',{},players[0]),/교사/);
  assert.throws(()=>cmd('teamSkipIntro',stale));
  for(const bad of [{matchId:'stale'},{stageRevision:0},{runId:'old'},{connectionEpoch:-1}]){
    assert.throws(()=>cmd('teamSkipIntro',bad));
  }
  const ref={...fields(),commandId:'skipIntro'};
  if(boundary===2000){
    const skipped=cmd('teamSkipIntro',ref);
    assert.deepEqual(cmd('teamSkipIntro',ref),skipped);
  }else{
    tick(1999);assert.equal(tf.remainingMs,1);tick(1);
    assert.throws(()=>cmd('teamSkipIntro',ref));
  }
  assert.throws(()=>cmd('teamSkipIntro'));
  assert.equal(tf.stage,'countdown');assert.equal(tf.remainingMs,3000);
  assert.equal(tf.stageRevision,ref.stageRevision+1);
  assert.equal(m.attempts,1);assert.equal(m.seed,seed);assert.equal(m.lockedPoints,lockedPoints);
  tick(2999);assert.equal(tf.arena.tick,0);
  tick(1);assert.equal(tf.arena.tick,0);assert.equal(tf.stage,'live');
  tf.record.storageBytes=3000000;tick(200);assert.equal(tf.stage,'void');
  cmd('teamStartMatch');tick(2000);
  assert.throws(()=>cmd('teamSkipIntro',{...ref,commandId:'delayed'}));
  assert.equal(m.attempts,2);assert.equal(m.seed,seed);assert.equal(tf.stage,'intro');
});

test('freeze after choice grace uses the previous complete build or temporary core, and no private assignment escapes',()=>{
  const f=classroom(7,([a,b])=>{
    const slot=a.inventory.slots[0];
    Object.assign(slot,signaturePreset('blade',13));
    a.completeEntries[0]={...structuredClone(slot),locked:true};
    Object.assign(slot,{pendingChoice:'augment',level:14,lastForge:{resultId:'pending',acknowledged:true}});
    Object.assign(b.inventory.slots[0],{pendingChoice:'class',level:1,classLocked:false});
  });
  const {room,players:[a,b],tick,state,cmd}=f;
  assert.equal(room.phase,'DRAINING');
  tick(4999);assert.equal(room.phase,'DRAINING');
  assert.equal(state().ranking.pendingStudents,2);
  room.ranking.advanceClock(room.ranking.lastAt+1);
  assert.equal(state().ranking.pendingStudents,0);
  assert.deepEqual(room.ranking.state(a).me.choiceSlots,[]);
  tick(1);assert.equal(room.phase,'LOCKED');
  assert.equal(a.build.level,13);assert.equal(b.build.level,0);
  assert.equal(room.teamFinal.builds.get(a.id).level,13);
  assert.equal(room.ranking.leagueStandings.length,7);
  assert.ok(room.ranking.leagueStandings.every(p=>p.officialLeagueMatches===0));
  const before=state(a).teamFinal;
  assert.deepEqual(before.teams,[]);assert.deepEqual(before.matches,[]);
  assert.equal(before.currentMatchId,null);
  assert.throws(()=>cmd('teamReveal',{},a));
  assert.throws(()=>cmd('advance',{confirm:true}));
  const late=room.add('관중');assert.equal(late.waiting,true);
  const first=room.teamFinal;
  room.ranking.finish();assert.equal(room.teamFinal,first);
  cmd('teamReveal');tick(500);cmd('pause');tick(10000);
  assert.equal(first.remainingMs,2500);cmd('resumeGame');tick(2500);
  assert.equal(first.stage,'ready');
  const publicState=state(late).teamFinal;
  assert.equal(publicState.teams.flatMap(t=>t.members).length,7);
  assert.doesNotMatch(JSON.stringify(publicState),/tickets|hiddenOffer|acceptedHidden|socket|token|lastForge|instanceId|wallet|answer|augmentPicks/);
  assert.equal(publicState.canStart,false);
  assert.throws(()=>cmd('enhance',{slotId:0},a));
});

test('one remaining participant cannot receive a fabricated championship',()=>{
  const f=classroom(2,([,b])=>{b.waiting=true;});
  assert.equal(f.room.phase,'RESULTS');
  assert.equal(f.state().teamFinal.stage,'unavailable');
  assert.equal(f.state().teamFinal.winnerTeam,undefined);
  f.cmd('rematch');assert.equal(f.room.phase,'LOBBY');
  assert.equal(f.room.settings.finalMode,'black_white');
});

test('real sole captain duel · pause, discard damaged archive, retry same seed and verify replay',()=>{
  const f=classroom(2,players=>players.forEach((p,i)=>Object.assign(p.inventory.slots[0],
    signaturePreset(i?'sig_warlord':'sig_pendulum',19,'acbcacc',i?'a':'b',3,'a'))));
  const {room,players,cmd,tick,fields,state}=f;
  reveal(f);
  const t=room.teamFinal,m=t.current;
  assert.equal(m.kind,'captain');
  for(const bad of [{matchId:'stale'},{stageRevision:0},{phaseRevision:0},{runId:'old'},{phaseRevision:undefined}])
    assert.throws(()=>cmd('teamStartMatch',bad));
  assert.throws(()=>cmd('teamSetPoints',{points:4},players[1]));
  const original=fields(),req={...original,commandId:'five',points:5};
  const ack=cmd('teamSetPoints',req);
  assert.deepEqual(cmd('teamSetPoints',req),ack);
  assert.throws(()=>cmd('teamSetPoints',{...original,points:3}));
  cmd('teamStartMatch');
  const seed=m.seed,playback=t.playbackId;
  tick(4000);assert.equal(t.stage,'countdown');
  tick(1500);cmd('pause');tick(90000);
  assert.equal(t.remainingMs,1500);
  cmd('resumeGame');tick(1500);
  assert.equal(t.arena.tick,0);
  assert.throws(()=>cmd('teamSetPoints',{points:3}));
  t.record.storageBytes=3000000;tick(200);
  assert.equal(t.stage,'void');assert.equal(t.arena,null);
  assert.equal(t.records.size,0);assert.deepEqual(t.score,{black:0,white:0});
  assert.throws(()=>cmd('teamNext'));
  assert.throws(()=>cmd('teamSetPoints',{points:4}));
  f.play();
  assert.equal(m.seed,seed);assert.notEqual(t.playbackId,playback);
  assert.equal(m.lockedPoints,5);assert.equal(t.score[m.winnerTeam],5);
  assert.equal(state().teamFinal.winnerTeam,undefined);
  const rec=cmd('replay',{matchId:m.matchId},players[1]);
  assert.equal(rec.team.score[m.winnerTeam],5);
  const a=createArena(rec.snapshot.frozenBuilds,{id:m.matchId,seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  const events=[];
  let sinceTick;
  for(const packed of rec.frames){
    while(a.tick<packed.tick&&!a.done){stepArena(a);events.push(...a.tickEvents);}
    // Each record carries contacts since the preceding sample, not the live 12-tick tail.
    const expected={...arenaSnapshot(a,{sinceTick}),events:[]};
    assert.deepEqual(unpackFrame(packed),JSON.parse(JSON.stringify(expected)));
    sinceTick=packed.tick;
  }
  assert.equal(a.done,true);
  assert.deepEqual(rec.events,JSON.parse(JSON.stringify(events)));
  const next={...fields(),commandId:'award'};
  cmd('teamNext',next);cmd('teamNext',next);
  assert.equal(room.phase,'RESULTS');
  assert.equal(state().teamFinal.winnerTeam,m.winnerTeam);
  assert.equal(state().teamFinal.score[m.winnerTeam],5);
  assert.deepEqual(state().results.awards,{league:[]});
  assert.ok(players.every(p=>!p.inventory.slots[0].locked));
});

test('a corrupted intermediate compressed frame voids a captain duel before settlement',()=>{
  const f=classroom(2);reveal(f);
  const team=f.room.teamFinal;
  f.cmd('teamStartMatch');f.tick(4000);f.tick(3000);f.tick(300);
  const frame=team.record.frames[1];
  // Still valid base64, but the recorded deflate stream cannot be decoded.
  team.record.frames[1]={...frame,data:'AAAA'+frame.data.slice(4)};
  for(let i=0;i<41&&team.stage==='live';i++)f.tick(1000);
  assert.equal(team.stage,'void');
  assert.deepEqual(team.score,{black:0,white:0});
  assert.equal(team.records.size,0);
  assert.equal(team.current.resultCommitted,false);
});

test('a repeated invalid round can be ended without points or a guessed winner',()=>{
  const f=classroom(3);reveal(f);
  const {room,cmd,tick,state}=f;
  for(let i=0;i<2;i++){
    cmd('teamStartMatch');tick(4000);tick(3000);
    room.teamFinal.arena.balls[0].hp=NaN;tick(100);
    assert.equal(room.teamFinal.stage,'void');
  }
  assert.throws(()=>cmd('endSession',{confirm:true,stageRevision:0}));
  cmd('endSession',{confirm:true});
  assert.equal(room.phase,'RESULTS');
  assert.equal(state().results.team,null);
  assert.deepEqual(state().teamFinal.score,{black:0,white:0});
  assert.equal(state().teamFinal.winnerTeam,undefined);
});

// Select deterministic starting trajectories with the real arena. No result or hit is injected.
for(const tie of [true,false])test(tie?'3–3 tie waits for award and uses captain winner':'5–0 lead cannot skip the final captain duel',()=>{
  const f=classroom(6);reveal(f);
  const team=f.room.teamFinal;
  for(const [i,kind] of ['regular','vice1','captain'].entries()){
    const m=team.current;
    assert.equal(m.kind,kind);
    if(i===0)assert.throws(()=>f.cmd('teamSetPoints',{points:2}));
    if(!tie&&i>0)f.cmd('teamSetPoints',{points:i===1?4:2});
    const builds=[team.builds.get(m.blackId),team.builds.get(m.whiteId)];
    const intended=i===2?m.whiteId:m.blackId;
    for(let seed=1;seed<=32;seed++){
      const a=createArena(builds,{id:m.matchId,seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
      while(!a.done)stepArena(a);
      if(a.outcome.winnerId===intended){m.seed=seed;break;}
    }
    assert.ok(m.seed);
    f.play();
    assert.equal(m.winnerId,intended);
    assert.equal(f.state().teamFinal.winnerTeam,undefined);
    assert.throws(()=>f.cmd('teamNext',{},f.players[0]));
    f.cmd('teamNext');
    if(i<2)assert.equal(team.stage,'ready');
  }
  assert.equal(f.room.phase,'RESULTS');
  assert.deepEqual(team.score,tie?{black:3,white:3}:{black:5,white:2});
  assert.deepEqual(f.state().results.team,{winnerTeam:tie?'white':'black',captainWinner:'white',tieBreak:tie?'captain':'score'});
});

test('practice v3.11.1 keeps class, pending choices, slot IDs and the combat revision',()=>{
  const lesson=createPracticeLesson([['word',['a','b'],1]],'old',{rulesetId:'signature-v3'});
  const b=lesson.inventory.slots[0];
  Object.assign(b,signaturePreset('sig_sporearmor',19),{contentVersion:'3.11.1',buildVersion:'3.11.1',abilityRevision:17,combatVersion:'3.11.1',economyVersion:'signature-economy-v3.11.0',
    pendingChoice:'bulk',lastForge:{resultId:'paid',readyAt:500}});
  const expected=structuredClone(b);
  tickPracticeLesson(lesson,1);
  assert.deepEqual(b,{...expected,contentVersion:'3.25.0',buildVersion:'3.25.0',combatVersion:'3.25.0',abilityRevision:28,economyVersion:'signature-economy-v3.23.0'});
});

test('v313 · scheduled skip preserves locked points, frame hashes, events and retry seed',()=>{
  const f=classroom(2,players=>players.forEach((p,i)=>Object.assign(p.inventory.slots[0],
    signaturePreset(i?'sig_daldong':'sig_shooter',19,'acbcacc',i?'a':'b',3,'a'))));
  const {room,players,cmd,tick,fields}=f;
  reveal(f);
  const t=room.teamFinal,m=t.current;
  cmd('teamSetPoints',{points:5});cmd('teamStartMatch');
  const seed=m.seed;
  assert.throws(()=>cmd('teamSkipResult'));tick(4000);
  assert.throws(()=>cmd('teamSkipResult'));tick(3000);
  assert.throws(()=>cmd('teamSkipResult',{},players[0]));
  for(const bad of [{matchId:'stale'},{stageRevision:0},{phaseRevision:0},{runId:'old'}])
    assert.throws(()=>cmd('teamSkipResult',bad));
  cmd('teamSkipResult');t.record.storageBytes=3000000;tick(200);
  assert.equal(t.stage,'void');assert.equal(t.records.size,0);
  assert.deepEqual(t.score,{black:0,white:0});
  cmd('teamStartMatch');tick(4000);tick(3000);
  assert.equal(m.seed,seed);
  const req={...fields(),commandId:'skip'},ack=cmd('teamSkipResult',req);
  for(let i=0;i<10;i++)assert.deepEqual(cmd('teamSkipResult',req),ack);
  assert.throws(()=>cmd('teamSkipResult'));
  assert.equal(t.arena.tick,0);
  cmd('pause');tick(5000);assert.equal(t.arena.tick,0);cmd('resumeGame');
  room.teacher.epoch=1;tick(2000);assert.equal(t.arena.tick,0);room.teacher.epoch=0;
  for(let i=0;i<2400&&t.stage==='live';i++){
    const a=t.arena,start=a.tick;tick(17);
    assert.ok(a.tick-start<=122);
  }
  assert.equal(t.stage,'holding');
  assert.throws(()=>cmd('teamNext'));tick(1799);assert.equal(t.stage,'holding');
  tick(1);tick(60000);assert.equal(t.stage,'result');assert.equal(t.records.size,1);
  assert.throws(()=>cmd('teamSkipResult'));
  assert.equal(t.score[m.winnerTeam],5);
  const rec=cmd('replay',{matchId:m.matchId},players[1]);
  assert.equal(rec.team.score[m.winnerTeam],5);
  const a=createArena(rec.snapshot.frozenBuilds,{id:m.matchId,seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  const events=[];
  let sinceTick;
  for(const packed of rec.frames){
    while(a.tick<packed.tick&&!a.done){stepArena(a);events.push(...a.tickEvents);}
    // Each record carries contacts since the preceding sample, not the live 12-tick tail.
    const expected={...arenaSnapshot(a,{sinceTick}),events:[]};
    assert.deepEqual(unpackFrame(packed),JSON.parse(JSON.stringify(expected)));
    sinceTick=packed.tick;
  }
  assert.equal(a.done,true);
  assert.deepEqual(rec.events,JSON.parse(JSON.stringify(events)));
});
