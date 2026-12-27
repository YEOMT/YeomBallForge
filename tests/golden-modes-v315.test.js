import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Room} from '../tools/connected-room.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot,createCompetition} from '../packages/sim/index.js';
import {unpackFrame} from '../apps/server/replay-record.js';
import {CupPresentation} from '../apps/server/cup-presentation.js';
import {hasDuelResult} from '../public/end-presentation.js';

const build=()=>signaturePreset('sig_golden',19,'bbbbbbc','a');
const seed=63;
function classroom(team){
  const room=new Room('315000',0,'signature-v3');
  const students=Array.from({length:team?6:2},(_,i)=>room.add('득점왕'+i));
  let now=0,serial=0;
  const tick=ms=>room.tick(now+=ms);
  const cmd=(type,extra={})=>room.dispatch(room.teacher,{type,runId:room.runId,commandId:String(++serial),
    stageRevision:room.teamFinal?.stageRevision,matchId:room.teamFinal?.currentMatchId,
    phase:room.phase,phaseRevision:room.phaseRevision,...extra},now);
  if(team)cmd('settings',{finalMode:'black_white'});
  cmd('start');tick(120000);
  for(const p of students)Object.assign(p.inventory.slots[0],build());
  return {room,students,cmd,tick};
}

function check(record){
  const {matchId,frames,summary,snapshot}=record;
  assert.equal(summary.reasonCode,'golden_goal');
  assert.equal(summary.goals[summary.winnerId],3);
  assert.equal(summary.decisionTick,summary.durationTicks);
  const replay=createArena(snapshot.frozenBuilds,{id:matchId,seed:snapshot.seed,outcomePolicy:'ranking',limitTicks:2400});
  const events=[];
  let previous,frame;
  for(const packed of frames){
    frame=unpackFrame(packed);
    while(replay.tick<frame.tick&&!replay.done){stepArena(replay);events.push(...replay.tickEvents);}
    const expected=arenaSnapshot(replay,{sinceTick:previous});
    expected.events=[];
    assert.deepEqual(frame,JSON.parse(JSON.stringify(expected)));
    previous=frame.tick;
  }
  assert.ok(hasDuelResult(frame));
  assert.deepEqual(frame.outcome.goals,summary.goals);
  assert.equal(frame.outcome.winnerId,summary.winnerId);
  assert.ok(frame.balls.every(b=>b.alive&&b.hp>0));
  assert.deepEqual(record.events,JSON.parse(JSON.stringify(events)));
  const hash=createHash('sha256').update(JSON.stringify({frame,events,outcome:frame.outcome})).digest('hex');
  assert.equal(record.finalHash,hash);
}

test('315 golden · ranked duel, spectator and saved replay use the same single credited win',()=>{
  const {room,students,tick}=classroom(false),r=room.ranking;
  for(const p of students)p.queue={slotId:0,build:{...build(),id:p.id,name:p.name}};
  const m=r.startMatch(...students);
  // Replace only the random opening seed and its tick-zero capture.
  m.seed=seed;m.arena=createArena(m.builds,{id:m.id,seed,outcomePolicy:'ranking',limitTicks:2400});
  m.frames=[];r.recordFrame(m);
  for(let i=0;i<450&&r.active.size;i++)tick(100);
  assert.equal(m.status,'complete');
  check(r.replay(students[0],m.id));
  assert.equal(m.summary.winnerId,students[0].id);
  assert.deepEqual(r.pendingEndings.get(room.teacher.id).frame.outcome,m.arena.outcome);
  r.settle(m);
  assert.equal(students[0].wins,1);assert.equal(students[1].losses,1);
  assert.ok(students[0].rating>students[1].rating);
});

function cupDuel(skip){
  const room=new Room('315001',0,'signature-v3');
  const entrants=['L','R'].map(id=>({...build(),id,name:id}));
  room.competition=createCompetition(entrants,'tournament',28,'golden-cup');
  const cup=room.cup=new CupPresentation(room);
  room.setPhase('LOCKED',0,4);
  let now=0,serial=0;
  const tick=ms=>room.tick(now+=ms);
  const a=cup.c.active[0];
  const cmd=type=>room.dispatch(room.teacher,{type,matchId:a.id,commandId:String(++serial),
    runId:room.runId,phaseRevision:room.phaseRevision,stageId:cup.stageId,
    channelRevision:cup.channelRevision,round:cup.c.round},now);
  tick(4000);cmd('watch');tick(3001);
  if(skip)cmd('cupSkipResult');
  const rec=cup.recordings.get(a.id);
  for(let i=0;i<2400&&!rec.result;i++)tick(skip?17:250);
  assert.equal(rec.result.reason,'golden_goal');
  const {winnerId,goals}=rec.result,report=room.duelReports.get(a.id);
  assert.equal(report.winnerId,winnerId);assert.deepEqual(report.goals,goals);
  assert.deepEqual(rec.read().outcome,rec.result);
  assert.equal(cup.c.bracket[0].winnerId,winnerId);
  assert.equal(cup.c.results.tournament[0].id,winnerId);
  assert.equal(cup.c.results.tournament[0].wins,1);
  return {result:rec.result,hash:createHash('sha256').update(JSON.stringify(rec.frames)).digest('hex')};
}
test('315 golden · individual final live and skip give identical spectator recording and bracket',()=>{
  assert.deepEqual(cupDuel(false),cupDuel(true));
});

test('315 golden · black/white regular, vice, captain receive their locked points exactly once, including skip',()=>{
  const {room,cmd,tick}=classroom(true);
  cmd('endSession',{confirm:true});tick(0);cmd('teamReveal');tick(3000);
  const team=room.teamFinal;
  let awarded=0;
  for(const points of [1,4,5]){
    const m=team.current;
    if(points>1)cmd('teamSetPoints',{points});
    m.seed=seed;
    cmd('teamStartMatch');if(m.kind==='captain')tick(4000);tick(3000);
    if(points>1)cmd('teamSkipResult');
    for(let i=0;i<2400&&team.stage==='live';i++)tick(points>1?17:250);
    assert.equal(team.stage,'holding');
    assert.equal(m.reasonCode,'golden_goal');
    assert.equal(m.winnerId,m.blackId);
    assert.equal(m.goals[m.winnerId],3);
    assert.equal(team.view(false).matches.find(x=>x.matchId===m.matchId).decisionTick,m.decisionTick);
    tick(4500);assert.equal(team.stage,'result');
    assert.throws(()=>team.settle());
    awarded+=points;
    assert.deepEqual(team.score,{black:awarded,white:0});
    const record=team.replay(m.matchId);check(record);
    assert.equal(record.team.points,points);
    cmd('teamNext');
  }
  assert.equal(team.stage,'finished');
  assert.equal(team.result.winnerTeam,'black');
});
