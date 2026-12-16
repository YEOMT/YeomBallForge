import {readFileSync} from 'node:fs';
import {streakReward,nextStreakReward} from '../packages/content/signature-economy.js';
import {registerHooks} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {parseBank} from '../apps/server/quiz.js';

function classroom({mode='ranking',ruleset='signature-v3',bank}={}){
  const room=new Room('394301',0,ruleset);
  room.settings.mode=mode;
  if(bank)room.bank=parseBank(bank);
  const p=room.add('학생 하나'),other=room.add('학생 둘');
  room.startQuiz(0);
  let id=0;
  const send=(msg,at=0,actor=p)=>room.dispatch(actor,{runId:room.runId,commandId:'s'+(++id),...msg},at);
  const answer=(correct=true,at=0)=>send(packet(p,correct),at);
  return {room,p,other,answer,send};
}
function packet(p,correct=true){
  const q=p.rankingQuestion;
  return {type:'answer',questionId:q.id,attemptId:q.attemptId,
    answerId:q.answers.find(a=>(a.id===q.correctAnswer.id)===correct).id};
}

for(const mode of ['ranking','tournament'])test(mode+' awards 39 tickets for 10 correct, once each, in one shared wallet',()=>{
  const {room,p,other,answer,send}=classroom({mode});
  assert.equal(p.inventory.tickets,10);
  const grants=[];
  for(let n=1;n<=10;n++){
    const msg={...packet(p),commandId:'quiz-'+n};
    const ack=send(msg);
    assert.deepEqual(send(msg),ack);
    assert.throws(()=>send({...msg,commandId:'retry-'+n}),/첫 제출/);
    assert.equal(ack.streak,n);
    assert.equal(ack.awarded,2+ack.streakBonus);
    assert.deepEqual(ack,room.state(p,0).me.lastAnswer);
    grants.push(ack.awarded);
  }
  assert.deepEqual(grants,[2,2,3,3,4,4,5,5,5,6]);
  assert.equal(p.inventory.tickets,49);
  assert.equal(p.inventory.slots.length,2);
  assert.equal(p.quizLedger.size,10);
  assert.equal(p.answered,10);
  assert.deepEqual(room.state(p,0).me.streakBonusTotal,19);
  assert.equal(room.state(p,0).me.quizStreak,10);
  assert.equal(room.state(other,0).me.quizStreak,0);
  assert.ok(!JSON.stringify(room.state(other,0)).includes('[3,5,7,10]'));
  assert.equal(answer().awarded,6);
  assert.equal(other.inventory.tickets,10);
});

test('wrong answer breaks only the current streak, new run resets all claims',()=>{
  const {room,p,answer,send}=classroom();
  answer();answer();
  const third={...packet(p),commandId:'third'};
  const receipt=send(third);
  assert.equal(receipt.streakBonus,1);
  const wrong=answer(false);
  assert.deepEqual([wrong.streak,wrong.streakBonus,wrong.awarded],[0,0,0]);
  for(let i=1;i<=10;i++)assert.equal(answer().streakBonus,[3,5,7,10].filter(s=>s<=i).length);
  assert.deepEqual(send(third),receipt);
  assert.deepEqual(receipt.streakBonusTotal,1);
  assert.equal(p.inventory.tickets,56);
  const old=room.runId;
  room.setPhase('RESULTS',0);room.reset(0);room.startQuiz(0);
  assert.notEqual(old,room.runId);
  assert.throws(()=>send({...third,runId:old}),/이전 경기/);
  assert.equal(p.quizStreak,0);assert.deepEqual(p.streakBonusTotal,0);
  answer();answer();assert.equal(answer().streakBonus,1);
  assert.equal(p.inventory.tickets,17);
});

for(const close of ['deadline','teacher'])test('QUIZ '+close+' expires pending attempt, ACTIVE retains past payouts',()=>{
  const {room,p,send,answer}=classroom();
  answer();answer();answer();
  const pending=packet(p),at=close==='teacher'?1000:60000;
  if(close==='teacher')room.advance(at);
  else room.tick(at);
  assert.equal(room.phase,'FORGE');assert.equal(p.quizStreak,3);
  assert.equal(p.rankingQuestion,null);assert.equal(p.inventory.tickets,17);
  room.advance(at);
  assert.equal(room.phase,'ACTIVE');
  assert.throws(()=>send(pending,at),/첫 제출/);
  const rewards=Array.from({length:5},()=>answer(true,at).awarded);
  assert.deepEqual(rewards,[3,4,4,5,5]);
  assert.deepEqual(p.streakBonusTotal,12);
  assert.equal(p.inventory.tickets,38);
});

test('ACTIVE repeats after 90 seconds count, while pause, tab changes and reconnect keep the attempt',()=>{
  const {room,p,send,answer}=classroom({bank:'하나|정답|오답1|오답2|오답3'});
  room.advance(0);room.advance(0);
  const first=packet(p);
  send(first);
  assert.equal(p.rankingQuestion,null);
  room.tick(89999);assert.equal(p.rankingQuestion,null);
  room.tick(90000);
  const next=packet(p);
  assert.equal(first.questionId,next.questionId);
  assert.notEqual(first.attemptId,next.attemptId);
  assert.throws(()=>send(first,90000),/첫 제출/);
  send({type:'pause'},90000,room.teacher);
  assert.throws(()=>send(next,99000),/일시정지/);
  send({type:'resumeGame'},100000,room.teacher);
  const oldEpoch=p.epoch;
  p.socket.close();p.epoch++;p.socket={readyState:1};
  assert.throws(()=>send({...next,connectionEpoch:oldEpoch},100000),/이전 연결/);
  assert.equal(send({type:'nextQuestion'},100000).question.attemptId,next.attemptId);
  assert.equal(send(next,100000).streak,2);
  room.tick(190000);assert.equal(answer(true,190000).awarded,3);
  assert.equal(p.inventory.tickets,17);
});

test('legacy classrooms keep their original payouts',()=>{
  const {p,answer}=classroom({ruleset:'legacy-v2'});
  for(let n=0;n<10;n++)assert.equal(answer().awarded,2);
  assert.equal(p.inventory.tickets,30);
  assert.equal(p.quizStreak,undefined);
});

test('quiz feedback follows the server receipt and next sustained threshold, keeping practice separate',async()=>{
  const mount=new URL('../public/packages/',import.meta.url).href;
  const hooks=registerHooks({resolve(name,ctx,next){
    if(name.startsWith('./packages/')&&new URL(name,ctx.parentURL).href.startsWith(mount))
      return next(new URL('../'+name.slice(2),import.meta.url).href,ctx);
    return next(name,ctx);
  }});
  try{
    const {quizMarkup}=await import('../public/quiz-v331.js');
    const {p,answer}=classroom();
    answer();answer();
    const q=p.rankingQuestion;
    const feedback=answer();
    const args={q,number:3,correct:3,tickets:p.inventory.tickets};
    const html=quizMarkup({...args,feedback});
    assert.match(html,/정답 \+2장 · 연속 정답 3회! 보너스 \+1장/);
    assert.match(html,/다음 5연속부터 4장/);
    assert.match(html,/강화권 17장/);
    const practice=quizMarkup({...args,feedback:{correct:true}});
    assert.match(practice,/정답 \+2장/);
    assert.doesNotMatch(practice,/연속/);
  }finally{hooks.deregister();}
});

test('REV B · every receipt on the 40-row reference, retries and reconnects keep one ledger',()=>{
  const rows=readFileSync(new URL('./fixtures/streak-v313.csv',import.meta.url),'utf8').trim().split('\n').slice(1);
  assert.equal(rows.length,40);
  const bank=Array.from({length:45},(_,i)=>'단어'+i+'|정답|오답1|오답2|오답3').join('\n');
  for(const mode of ['ranking','tournament']){
    const {room,p,send}=classroom({mode,bank}),hit=[];
    for(const row of rows){
      const [s,base,bonus,awarded]=row.split(',').map(Number);
      const msg={...packet(p),commandId:'repeat'+s};
      const ack=send(msg);
      assert.deepEqual([ack.streak,ack.awarded-ack.streakBonus,ack.streakBonus,ack.awarded],[s,base,bonus,awarded]);
      if(bonus)hit.push(s);
      if(s===13){p.socket.close();p.epoch++;p.socket={readyState:1};}
      assert.deepEqual(send(msg),ack);
      assert.throws(()=>send({...msg,commandId:'retry'+s}),/첫 제출/);
      const me=room.state(p,0).me;
      assert.equal(me.inventory.tickets,10+2*s+hit.reduce((sum,n)=>sum+streakReward(n),0));
      assert.equal(me.quizStreak,s);
      assert.equal(me.streakBonusTotal,hit.reduce((sum,n)=>sum+streakReward(n),0));
      if(s%10===0)assert.equal(me.inventory.tickets-10,39+(s-10)*6);
    }
    assert.deepEqual(hit,Array.from({length:38},(_,i)=>i+3));
    assert.equal(p.quizLedger.size,40);
    assert.equal(room.ranking.learning.streakBonuses,139);
  }
  assert.equal(nextStreakReward(10),null);
  assert.equal(nextStreakReward(10000),null);
  assert.equal(streakReward(10000),4);
  assert.equal(streakReward(10001),4);
});
