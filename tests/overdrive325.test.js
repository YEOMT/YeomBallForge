import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Room} from '../tools/connected-room.js';
import {createGameServer} from '../apps/server/index.js';
import {TestPeer} from '../tools/ws-client.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {createBall,fundInventory} from '../packages/content/inventory.js';
import {signatureQuote,signatureResetRefund} from '../packages/content/signature-economy.js';
import {createPracticeLesson,tickPracticeLesson} from '../packages/content/practice-loop.js';

function fixture(settings={}){
  const r=new Room('254321',0,meta.rulesetId);
  r.teacherAction({type:'settings',...settings},0);
  const p=r.add('학생');
  r.add('친구');
  r.startQuiz(0);
  let serial=0;
  const answer=(correct=true,now=0)=>{
    const q=p.rankingQuestion;
    const packet={type:'answer',commandId:'quiz'+(++serial),questionId:q.id,attemptId:q.attemptId,
      runId:r.runId,answerId:q.answers.find(a=>(q.correctAnswer.id===a.id)===correct).id};
    const result=r.dispatch(p,packet,now);
    assert.deepEqual(r.dispatch(p,packet,now),result);
    assert.throws(()=>r.dispatch(p,{...packet,commandId:'dup'+serial},now),/첫 제출/);
    return result;
  };
  return {p,r,answer};
}

for(const mode of ['ranking','tournament'])for(const overdrive of [false,true]){
  test('3.25 quiz payout once per question · '+mode+' overdrive='+overdrive,()=>{
    const {r,p,answer}=fixture({mode,overdrive,lastPick:true,finalTournament:true});
    const inv=p.inventory;
    assert.equal(inv.tickets,overdrive?50:10);
    const receipts=Array.from({length:20},()=>answer());
    const multiplier=overdrive?2:1;
    assert.deepEqual(receipts.map(a=>a.awarded),[2,2,3,3,4,4,5,5,5,...Array(11).fill(6)].map(n=>n*multiplier));
    assert.equal(inv.tickets,overdrive?248:109);
    assert.equal(p.streakBonusTotal,59*multiplier);
    assert.equal(r.ranking.learning.streakBonuses,59*multiplier);
    assert.equal(answer(false).awarded,0);
    assert.equal(p.quizStreak,0);
    assert.equal(answer().awarded,2*multiplier);
    const total=inv.tickets;
    createBall(inv,1);
    r.ranking.join(p);
    assert.equal(fundInventory(inv,50),total);
    assert.equal(signatureResetRefund(inv.slots[0]),0);
    assert.equal(signatureResetRefund(inv.slots[1]),0);
    assert.equal(signatureQuote(inv.slots[1]).chance,90);
    assert.equal(signatureQuote(inv.slots[1]).totalCost,1);
    assert.equal(r.state(p,0).me.inventory.tickets,total);
    assert.throws(()=>r.teacherAction({type:'settings',overdrive:!overdrive},1),/로비/);
    r.setPhase('RESULTS',1);r.reset(2);r.startQuiz(3);
    assert.equal(p.inventory.tickets,overdrive?50:10);
    assert.equal(p.streakBonusTotal,0);
  });
}

test('3.25 overdrive · active league, late arrival and ordinary practice isolation',()=>{
  const {r,p,answer}=fixture({overdrive:true,finalMode:'league_only'});
  answer();answer();answer();
  r.tick(120000);
  assert.equal(r.phase,'ACTIVE');
  assert.equal(answer(true,120000).awarded,6);
  assert.equal(p.inventory.tickets,70);
  const late=r.add('늦게 참가');
  assert.equal(late.inventory.tickets,50);
  assert.equal(late.quizStreak,0);
  const lesson=createPracticeLesson([['A',['1','2'],0]],'local',{rulesetId:meta.rulesetId});
  const b=lesson.inventory.slots[0];
  for(const key of ['buildVersion','combatVersion','contentVersion'])b[key]='3.24.0';
  tickPracticeLesson(lesson,1);
  assert.equal(b.buildVersion,meta.buildVersion);
  assert.equal(lesson.inventory.tickets,10);
});

test('3.25 WebSocket · two flags validated and isolated, room wallet survives reconnection',async t=>{
  const app=createGameServer({production:false,origins:[]});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const url='ws://127.0.0.1:'+app.server.address().port+'/ws';
  t.after(()=>app.close());
  const a=await TestPeer.connect(url),b=await TestPeer.connect(url);
  for(const fields of [{overdrive:1},{lastPick:'true'}])
    await assert.rejects(a.send('create',{...meta,...fields}),/특별 규칙/);
  const host=await a.send('create',{...meta,overdrive:true,lastPick:true,finalTournament:true});
  const other=await b.send('create',meta);
  const r=app.rooms.get(host.code);
  assert.ok(r.settings.overdrive&&r.settings.lastPick);
  assert.equal(app.rooms.get(other.code).settings.overdrive,false);
  const student=await TestPeer.connect(url);
  const seat=await student.send('join',{...meta,code:r.code,name:'테스트'});
  await student.until(c=>c.state);
  await assert.rejects(student.send('settings',{overdrive:false}));
  await a.until(c=>c.state);
  await a.send('start');
  await student.until(c=>c.state?.room.phase==='QUIZ');
  const p=r.students.get(seat.playerId),q=p.rankingQuestion;
  await student.send('answer',{questionId:q.id,attemptId:q.attemptId,answerId:q.correctAnswer.id,awarded:9999});
  student.disconnect();
  const resumed=await TestPeer.connect(url);
  await resumed.send('resume',{...meta,code:r.code,token:seat.token});
  await resumed.until(c=>c.state);
  assert.equal(resumed.state.me.inventory.tickets,54);
  assert.equal(resumed.state.me.lastAnswer.awarded,4);
});
