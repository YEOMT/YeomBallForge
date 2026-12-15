import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {cupFields} from '../tools/cup-controls.mjs';
import {SIGNATURE_RULESET,signatureName} from '../packages/content/signature-v3.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {signatureQuote} from '../packages/content/signature-economy.js';

function tournament(size){
  const room=new Room('330001',0,SIGNATURE_RULESET);
  const players=Array.from({length:size},(_,i)=>room.add('학생'+i));
  let now=0,seq=0;
  const command=(actor,type,args={})=>room.dispatch(actor,{runId:room.runId,type,commandId:'tx'+(++seq),...cupFields(room),...args},now);
  command(room.teacher,'settings',{mode:'tournament'});
  const tick=ms=>room.tick(now+=ms);
  const state=viewer=>room.state(viewer,now);
  const preset=(p,job,level,slot=0)=>{
    const b=p.inventory.slots[slot];
    Object.assign(b,signaturePreset(job,level),{revision:b.revision+1});
    return b;
  };
  return {room,players,command,tick,state,preset};
}

test('v3.3 · tournament preparation isolates choices and freezes the selected slot until awards',()=>{
  const {room,players:[p,q,r],command,tick,state,preset}=tournament(3);
  const removed=room.add('취소');
  command(room.teacher,'remove',{playerId:removed.id});
  command(room.teacher,'start');
  assert.equal(room.active().length,3);
  assert.equal(state(p).room.bankIsDefault,true);
  const question=p.rankingQuestion;
  command(p,'answer',{questionId:question.id,attemptId:question.attemptId,answerId:question.correctAnswer.id});
  assert.equal(p.inventory.tickets,12);
  tick(59999);assert.equal(room.phase,'QUIZ');tick(1);assert.equal(room.phase,'FORGE');
  command(p,'createBall',{slotId:1,generation:p.inventory.generations[1]});
  preset(p,'mace',19);
  const lower=preset(p,'crimson',15,1);
  command(p,'selectBattleSlot',signatureRef(lower));
  preset(q,'muhahan',19);
  command(q,'selectBattleSlot',signatureRef(q.inventory.slots[0]));
  room.signatureDraw=()=>0;
  command(r,'enhance',{...signatureRef(r.inventory.slots[0]),protect:false,quote:signatureQuote(r.inventory.slots[0],false)});
  assert.equal(r.inventory.slots[0].pendingChoice,'class');
  const host=state(room.teacher).room;
  assert.equal(host.players[0].readySlots,2);
  assert.equal(host.players[0].selectedSlot,1);
  assert.equal(host.players[0].entry.ballName,signatureName('crimson',15));
  assert.deepEqual(host.players[1].entry,{level:19,hidden:true,ballName:'무하한볼'});
  assert.equal(host.players[2].pendingSlots,1);
  assert.ok(host.announcements.some(x=>x.name===q.name&&x.kind==='hidden'));
  assert.ok(host.announcements.every(x=>x.name!==q.name||x.ballName==='무하한볼'));
  for(const other of state(r).room.players){
    for(const key of ['entry','pendingSlots','selectedSlot','readySlots','correct','answered','inventory','token','achievements']){
      assert.ok(!Object.hasOwn(other,key),key);
    }
  }
  tick(59999);assert.equal(room.phase,'FORGE');tick(1);
  assert.equal(room.choiceOnly,true);assert.equal(room.competition,null);
  tick(5000);assert.equal(room.phase,'LOCKED');
  assert.equal(room.competition.bracket.filter(m=>m.bye).length,1);
  assert.equal(room.add('대기').waiting,true);
  assert.equal(state(p).me.tournamentSelection.slotId,1);
  assert.equal(p.inventory.slots[1].locked,true);
  assert.equal(p.inventory.slots[0].locked,false);
  assert.equal(state(q).room.players[0].ballName,signatureName('crimson',15));
  assert.equal(r.build.classId,'basic');assert.equal(r.tournamentSelection.slotId,null);
  assert.equal(r.inventory.slots[0].pendingChoice,'class');
  tick(5000);assert.equal(room.phase,'BATTLE');
  for(let i=0;i<500&&room.phase!=='RESULTS';i++){
    tick(250);
    if(room.cup.stage==='round-results')command(room.teacher,'advance',{confirm:true});
  }
  assert.equal(room.phase,'RESULTS');
  assert.equal(room.completedDuels.size,2);
  assert.equal(p.inventory.slots[1].locked,false);
  assert.equal(r.inventory.slots[0].pendingChoice,'class');
  assert.equal(state(p).room.results.tournament.find(x=>x.id===p.id).ballName,signatureName('crimson',15));
  for(const pupil of [p,q,r])assert.equal(pupil.inventory.changePasses,undefined);
  const before=structuredClone(room.resultsFor(p));
  tick(2000);assert.deepEqual(room.resultsFor(p),before);
  command(room.teacher,'rematch');
  assert.equal(room.phase,'LOBBY');
  assert.equal(room.completedDuels.size,0);
  command(room.teacher,'start');
  assert.equal(room.active().length,4);
  assert.equal(p.inventory.changePasses,undefined);
  assert.equal(p.inventory.slots[0].locked,false);
});

test('v3.7 · recommendation, reconnect and pause preserve a match until its ending; spectators follow one arena',()=>{
  const {room,players,command,tick,state,preset}=tournament(8);
  command(room.teacher,'start');tick(60000);
  players.forEach((p,i)=>preset(p,i%2?'gomu_pirate':'muhahan',19));
  tick(60000);tick(5000);
  const wave=room.competition.active;
  const chosen=wave.at(-1);
  command(room.teacher,'watch',{matchId:chosen.id});
  const first=players[0];
  const own=wave.find(a=>a.balls.some(b=>b.id===first.id));
  const other=wave.find(a=>a!==own);
  assert.throws(()=>command(first,'watch',{matchId:other.id}),/자신의 경기/);
  assert.equal(room.frame(first).arenas[0].id,own.id,'own live match keeps priority');
  tick(200);
  assert.ok(wave.every(a=>a.tick===12));
  command(room.teacher,'pause');tick(5000);
  assert.ok(wave.every(a=>a.tick===12));
  const resumed=state(first);
  assert.equal(resumed.room.battle.arenas[0].id,own.id);
  assert.equal(resumed.room.battle.arenas.length,1);
  assert.ok(!resumed.room.battle.featured);
  command(room.teacher,'resumeGame');
  for(let i=0;i<240&&room.competition.active===wave;i++){
    const frame=room.frame(room.teacher);
    if(!chosen.done||room.cup.holding(chosen.id))assert.equal(frame.arenas[0].id,chosen.id);
    assert.ok(frame.featured.every(x=>wave.find(a=>a.id===x.matchId&&!a.done)));
    tick(250);
    if(room.cup.stage==='round-results')command(room.teacher,'advance',{confirm:true});
  }
  assert.equal(room.competition.round,2);
  assert.equal(room.completedDuels.size,4);
  const next=room.frame(room.teacher);
  assert.equal(next.arenas.length,0);
  assert.equal(next.cupPresentation.stage,'round-intro');
  assert.equal(next.cupPresentation.watchMode,'bracket');
  tick(4000);
  assert.ok(!next.selectedResult);
  for(const p of players){
    const won=wave.some(a=>a.results[0].id===p.id);
    assert.equal(room.frame(p).arenas.length,won?1:0);
  }
});

test('v3.3 · single tournament entrant wins without a fabricated duel or a free change pass',()=>{
  const {room,players:[p],command,tick,state}=tournament(1);
  command(room.teacher,'start');tick(60000);tick(60000);
  assert.equal(room.phase,'LOCKED');tick(5000);
  assert.equal(room.phase,'RESULTS');
  assert.equal(state(p).room.results.tournament[0].id,p.id);
  assert.equal(p.inventory.slots[0].locked,false);
  assert.equal(p.inventory.changePasses,undefined);
  assert.equal(room.completedDuels.size,0);
});
