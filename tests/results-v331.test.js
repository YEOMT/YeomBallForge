import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {SIGNATURE_RULESET} from '../packages/content/signature-v3.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/index.js';

function setup(count=4){
  const room=new Room('331001',0,SIGNATURE_RULESET),host=room.teacher;
  const pupils=Array.from({length:count},(_,i)=>room.add('학생'+i));
  let clock=0,next=0;
  const at=ms=>room.tick(clock+=ms);
  const cmd=(person,type,options={})=>room.dispatch(person,{runId:room.runId,commandId:'cmd'+(++next),type,...options},clock);
  const queue=p=>cmd(p,'queue',signatureRef(p.inventory.slots[0]));
  const challenge=(a,b)=>{
    const wait=Math.max(a.matchReadyAt??0,b.matchReadyAt??0)-room.ranking.clockMs;
    if(wait>0)at(wait);
    queue(a);queue(b);return room.ranking.active.get(a.currentMatch);
  };
  const state=p=>room.state(p,clock);
  const finishMatch=()=>{for(let i=0;i<170&&room.ranking.active.size;i++)at(250);assert.equal(room.ranking.active.size,0);};
  return {room,host,pupils,at,cmd,queue,challenge,finishMatch,state};
}

test('R01 · DRAINING counts a real loss, not a void match, cancellation or an idle 1112',()=>{
  const {room,host,pupils:[a,b,idle,cancelled],at,cmd,queue,challenge,finishMatch,state}=setup();
  cmd(host,'start');at(60000);
  Object.assign(idle.inventory.slots[0],signaturePreset('blade',14));
  for(const p of [a,b])Object.assign(p.inventory.slots[0],signaturePreset('blade',9));
  at(60000);
  assert.equal(room.phase,'ACTIVE');
  assert.equal(state(idle).me.rank,1);
  assert.equal(state(idle).me.rating,1112);
  queue(cancelled);cmd(cancelled,'cancelQueue');
  const voided=challenge(cancelled,idle);
  room.ranking.settle(voided,true,'무효');
  assert.equal(voided.summary.winnerId,null);
  assert.equal(voided.summary.highlights.length,0);
  assert.equal(state(cancelled).me.achievements.matches,0);
  assert.equal(state(idle).me.rating,1112);
  const match=challenge(a,b);
  cmd(host,'endSession',{confirm:true});
  assert.equal(room.phase,'DRAINING');
  assert.throws(()=>queue(idle));
  finishMatch();
  const winner=match.summary.winnerId===a.id?a:b,loser=winner===a?b:a;
  assert.equal(room.phase,'DRAINING');
  assert.equal(state(winner).room.battle.finalArena.id,match.id);
  assert.equal(state(winner).me.rank,2);
  assert.equal(state(loser).me.rank,3);
  assert.equal(state(winner).me.recentMatches[0].entryIdentity.instanceId,winner.inventory.slots[0].instanceId);
  for(const p of [winner,loser]){
    const own=state(p).me.recentMatches[0].summary;
    assert.equal(own.hp,Math.max(0,Math.round(match.arena.balls.find(b=>b.id===p.id).hp*10)/10));
    assert.equal(own.maxHp,match.arena.balls.find(b=>b.id===p.id).maxHp);
  }
  at(4499);assert.equal(room.phase,'DRAINING');at(1);
  assert.equal(room.phase,'RESULTS');
  const frozen=state(host).room.results.ranking;
  assert.equal(Object.isFrozen(frozen),true);
  assert.deepEqual(frozen.map(({rank,rating})=>[rank,rating]),[[1,1088],[2,1056]]);
  assert.equal(state(winner).me.rank,1);assert.equal(state(loser).me.rank,2);
  assert.equal(state(idle).me.rank,null);assert.equal(state(cancelled).me.rank,null);
  assert.equal(state(loser).me.losses,1);assert.equal(state(winner).me.wins,1);
  assert.equal(state(winner).me.recentMatches[0].summary.rankAfter,2);
  assert.equal(state(idle).me.rating,1112);
  assert.deepEqual(state(host).room.ranking.top10.map(row=>row.id),[winner.id,loser.id]);
  for(const p of [host,a,b,idle,cancelled]){
    p.epoch++;assert.deepEqual(state(p).room.results.ranking,frozen);
  }
  assert.throws(()=>queue(a));
  const before=state(a).me.rating;
  const replay=cmd(a,'replay',{matchId:match.id});
  assert.equal(replay.summary.finalHash,match.summary.finalHash);
  assert.equal(state(a).me.rating,before);
  cmd(host,'rematch');cmd(host,'start');
  assert.equal(state(a).me.wins+state(a).me.losses,0);assert.equal(state(a).me.recentMatches.length,0);
  assert.equal(state(a).room.results,null);
});

test('R01 · cumulative results exceed the recent replay list and omit void-only participants',()=>{
  const {room,host,pupils:[a,b,idle],at,cmd,challenge,finishMatch,state}=setup(3);
  cmd(host,'start');at(60000);
  for(const p of [a,b])Object.assign(p.inventory.slots[0],signaturePreset('mace',19));
  at(60000);
  for(let i=0;i<4;i++){challenge(a,b);finishMatch();}
  assert.equal(state(a).me.recentMatches.length,3);
  for(const p of [a,b]){
    assert.equal(state(p).me.achievements.matches,4);
    assert.equal(state(p).me.wins+state(p).me.losses,4);
  }
  const voided=challenge(a,idle);
  room.ranking.settle(voided,true,'무효');
  cmd(host,'endSession',{confirm:true});at(4500);
  assert.equal(state(idle).room.results.ranking.length,2);assert.equal(state(idle).me.rank,null);
  assert.equal(state(a).me.achievements.matches,4);
});

test('R02 · no winners without a valid duel and only the owner sees the latest three unresolved answers',()=>{
  const {host,pupils:[p,q],at,cmd,state}=setup(2);
  const source=Array.from({length:5},(_,i)=>'word'+i+'|정답'+i+'|가|나|다').join('\n');
  cmd(host,'bank',{filename:'quiz.txt',text:source});cmd(host,'start');
  const answer=correct=>{
    const question=p.rankingQuestion;
    const msg={questionId:question.id,attemptId:question.attemptId,answerId:question.answers.find(x=>(x.id===question.correctAnswer.id)===correct).id};
    cmd(p,'answer',msg);
    assert.throws(()=>cmd(p,'answer',msg));
    return {text:question.text,correctText:question.correctAnswer.text};
  };
  const wrong=Array.from({length:5},()=>answer(false));
  assert.equal(state(p).me.wrongAnswers,undefined);
  at(120000);
  assert.deepEqual(answer(true),wrong[0]);
  assert.deepEqual(answer(true),wrong[1]);
  assert.deepEqual(answer(true),wrong[2]);
  assert.equal(state(p).me.inventory.tickets,17);
  assert.deepEqual(state(p).me.claimedStreakMilestones,[3]);
  cmd(host,'endSession',{confirm:true});at(1);
  const record=state(p).me.wrongAnswers;
  assert.deepEqual(record,[wrong[4],wrong[3]]);
  assert.deepEqual(state(q).me.wrongAnswers,[]);
  assert.equal(state(host).me.wrongAnswers,undefined);
  assert.ok(!JSON.stringify(state(q)).includes('정답'));
  assert.equal(state(p).me.rank,null);
  assert.deepEqual(state(p).room.results.ranking,[]);
  assert.equal(state(host).room.ranking.top10.length,0);
  cmd(host,'rematch');cmd(host,'start');
  assert.equal(p.review.size,0);
  for(let i=0;i<5;i++)answer(false);
  cmd(host,'endSession',{confirm:true});
  assert.equal(state(p).me.wrongAnswers.length,3);
});

test('R02 · a stale teacher confirmation cannot skip another stage or another revision',()=>{
  const {room,host,at,cmd}=setup();
  cmd(host,'start');
  const phaseRevision=room.phaseRevision;
  at(59999);cmd(host,'pause');
  assert.throws(()=>cmd(host,'advance',{confirm:true}));
  cmd(host,'resumeGame');
  assert.throws(()=>cmd(host,'advance',{confirm:true,phaseRevision}));
  at(1);assert.equal(room.phase,'FORGE');
  assert.throws(()=>cmd(host,'advance',{confirm:true,phaseRevision}));
  assert.equal(room.phase,'FORGE');
  const ok={confirm:true,phaseRevision:room.phaseRevision,commandId:'once'};
  cmd(host,'advance',ok);cmd(host,'advance',ok);
  assert.equal(room.phase,'ACTIVE');
});

test('R01 · missed drain time is recovered in bounded steps, preserving the actual duel',()=>{
  const {room,host,pupils:[a,b],at,cmd,challenge}=setup(2);
  cmd(host,'start');at(120000);
  const m=challenge(a,b);
  const reference=createArena(m.builds,{id:m.id,seed:m.seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  while(!reference.done&&reference.tick<2400)stepArena(reference);
  cmd(host,'endSession',{confirm:true});
  const {drainAt}=room.ranking;
  assert.equal(drainAt-room.ranking.clockMs,45000);
  at(10000);
  assert.equal(m.arena.tick,15);
  assert.equal(room.ranking.drainBacklogMs,9750);
  cmd(host,'pause');at(90000);cmd(host,'resumeGame');at(0);
  assert.equal(room.ranking.drainBacklogMs,9750);
  assert.equal(drainAt-room.ranking.clockMs,35000);
  for(let i=0;i<50;i++){
    const previous=m.arena.tick;
    at(16);
    assert.ok(m.arena.tick-previous<=15);
  }
  assert.equal(room.ranking.drainBacklogMs,0);
  // The 3 s countdown is never converted into recovered combat time.
  assert.equal(m.arena.tick,Math.min(468,reference.tick));
  // A completed duel keeps its terminal 4.5 s presentation even when the
  // countdown moved its last hit close to the 45 s admission drain boundary.
  for(let i=0;i<155&&room.phase==='DRAINING';i++)at(250);
  assert.equal(room.phase,'RESULTS');
  assert.ok(room.ranking.clockMs<=drainAt+4500);
  assert.equal(m.summary.status,'complete');
  assert.equal(m.summary.durationTicks,reference.tick);
  assert.equal(m.summary.winnerId,reference.outcome.winnerId);
  assert.equal(room.ranking.drainAt,drainAt);
});

test('R01 · no debt before drain and an expired 45 s window still voids unfinished matches',()=>{
  const {room,host,pupils:[a,b],at,cmd,challenge}=setup(2);
  cmd(host,'start');at(120000);
  const m=challenge(a,b);
  at(10000);
  assert.equal(m.arena.tick,15);
  assert.equal(room.ranking.drainBacklogMs,0);
  cmd(host,'endSession',{confirm:true});
  at(44999);assert.equal(room.phase,'DRAINING');assert.equal(m.arena.tick,30);
  at(1);assert.equal(room.phase,'RESULTS');assert.ok(m.arena.tick<=45);
  assert.equal(m.summary.status,'void');
  assert.equal(m.summary.winnerId,null);
  assert.equal(room.ranking.finalStandings.length,0);
});
