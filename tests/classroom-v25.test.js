import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Room} from '../tools/connected-room.js';
import {eloDelta} from '../apps/server/ranking.js';
import {createGameServer} from '../apps/server/index.js';
import {parseBank} from '../apps/server/quiz.js';
import {finalizeBuild} from '../packages/content/forge.js';
import {createBall} from '../packages/content/inventory.js';
import {TestPeer} from '../tools/ws-client.js';
import {commandFields} from './commands-v24.js';

function fixture(count=2,{mode='ranking',bank}={}){
  const room=new Room('250025',0);room.settings.mode=mode;if(bank)room.bank=parseBank(bank);
  const students=Array.from({length:count},(_,i)=>room.add('학생'+i));let serial=0;
  const op=(p,type,at=room.ranking?.lastAt??0,fields={},id='v25-'+(++serial))=>room.dispatch(p,{runId:room.runId,phase:room.phase,commandId:id,type,...commandFields(p,type,fields)},at);
  op(room.teacher,'start',0);
  return {room,students,op,answer(p,at=room.ranking.lastAt,id){const q=p.rankingQuestion;return op(p,'answer',at,{questionId:q.id,attemptId:q.attemptId,answerId:q.correctAnswer.id},id);}};
}
function setLevel(p,slot,publicLevel){if(!p.inventory.slots[slot])createBall(p.inventory,slot);const b=p.inventory.slots[slot];b.level=publicLevel-1;b.pendingChoice=true;finalizeBuild(b);b.locked=false;return b;}

test('60s quiz and 60s forge commit at receive-time boundaries, seed once and reject stale mutations',()=>{
  const {room,students:[p],op,answer}=fixture();
  assert.equal(room.phase,'QUIZ');assert.equal(room.state(p,0).room.remainingMs,60000);assert.equal(room.state(p,0).me.rank,null);
  assert.deepEqual(room.state(p,0).room.ranking.top10,[]);assert.equal(p.inventory.tickets,10);
  assert.throws(()=>op(p,'enhance',0,{slotId:0}),/지금은/);assert.throws(()=>op(p,'queue',0,{slotId:0}),/지금은/);
  const receipt=answer(p,59999,'last-answer');const q=p.rankingQuestion;
  assert.throws(()=>room.dispatch(p,{runId:room.runId,phase:'QUIZ',type:'answer',commandId:'late-answer',questionId:q.id,attemptId:q.attemptId,answerId:q.correctAnswer.id},60000),/단계/);
  assert.equal(room.phase,'FORGE');assert.equal(p.inventory.tickets,12);assert.equal(room.ranking.clockMs,60000);
  assert.deepEqual(room.dispatch(p,{runId:room.runId,phase:'QUIZ',type:'answer',commandId:'last-answer'},60000),receipt);
  assert.throws(()=>op(p,'answer',60000),/문제를/);assert.throws(()=>op(p,'queue',60000,{slotId:0}),/자유시간/);
  const forge=op(p,'enhance',119999,{slotId:0});assert.equal(p.inventory.tickets,11);
  assert.throws(()=>room.dispatch(p,{runId:room.runId,phase:'FORGE',type:'enhance',commandId:'after-deadline',...commandFields(p,'enhance',{slotId:0})},120000),/단계/);
  const expectedLevel=forge.success?2:1;
  assert.equal(room.phase,'ACTIVE');assert.equal(p.initialLevel,expectedLevel);assert.equal(p.initialRating,forge.success?1008:1000);assert.equal(p.inventory.slots[0].lastForge.acknowledged,true);
  assert.equal(room.ranking.seededAt,120000);assert.equal(room.ranking.endAt,1020000);assert.equal(p.inventory.slots[0].level,forge.level);
  const initial=structuredClone(room.ranking.initialStandings);room.tick(120001);room.ranking.join(p);
  assert.deepEqual(room.ranking.initialStandings,initial);assert.equal(p.inventory.tickets,11);
});

test('one completed pupil waits; disconnected pupils do not count as completed; all initial answers award 110 tickets',()=>{
  const {room,students:[a,b],answer,op}=fixture();
  for(let i=0;i<50;i++)answer(a,i);
  assert.equal(a.inventory.tickets,110);assert.equal(room.phase,'QUIZ');assert.equal(a.rankingQuestion,null);
  assert.equal(room.state(a,50).me.initialQuizComplete,true);assert.equal(room.state(room.teacher,50).room.ranking.initialQuiz.complete,1);
  b.socket=null;room.tick(1000);assert.equal(room.phase,'QUIZ');assert.throws(()=>op(a,'createBall',1000,{slotId:1}));
  for(let i=0;i<50;i++)answer(b,1001+i);
  assert.equal(room.phase,'FORGE');assert.equal(room.ranking.phaseEndAt,61050);assert.equal(b.inventory.tickets,110);
  op(a,'createBall',1051,{slotId:1});assert.equal(a.inventory.tickets,110);
  room.tick(61050);assert.equal(room.phase,'ACTIVE');assert.equal(a.rankingQuestion,null);
  room.tick(89999);assert.equal(a.rankingQuestion,null);room.tick(90000);assert.ok(a.rankingQuestion);answer(a,90000);assert.equal(a.inventory.tickets,112);
});

test('pause preserves prep deadlines and every clock, teacher advance/end require explicit confirmation',()=>{
  const {room,students:[p],op}=fixture();
  assert.throws(()=>op(room.teacher,'advance',1000),/확인/);op(room.teacher,'pause',10000);room.tick(100000);
  assert.equal(room.ranking.clockMs,10000);assert.equal(room.state(p,100000).room.remainingMs,50000);assert.throws(()=>op(p,'answer',100001),/일시정지/);
  op(room.teacher,'resumeGame',100000);room.tick(149999);assert.equal(room.phase,'QUIZ');room.tick(150000);assert.equal(room.phase,'FORGE');
  op(room.teacher,'pause',160000);room.tick(250000);assert.equal(room.state(p,250000).room.remainingMs,50000);
  op(room.teacher,'resumeGame',250000);room.tick(300000);assert.equal(room.phase,'ACTIVE');assert.equal(room.ranking.seededAt,120000);
  assert.throws(()=>op(room.teacher,'endSession',300000),/확인/);op(room.teacher,'endSession',300001,{confirm:true});room.tick(300002);assert.equal(room.phase,'RESULTS');
});

test('fixed initial rankings use owned Lv12/Lv12/Lv9/Lv1, correct count, and seed order; history/growth never reseeds',()=>{
  const {room,students:[a,b,c,d],op}=fixture(4);room.tick(60000);
  for(const [p,level] of [[a,12],[b,12],[c,9],[d,1]])setLevel(p,0,level);
  a.initialCorrect=2;b.initialCorrect=4;d.inventory.highestBuild={...c.inventory.slots[0],level:17};d.inventory.slots[0].best=17;
  room.tick(120000);assert.deepEqual(room.ranking.initialStandings.map(x=>x.id),[b.id,a.id,c.id,d.id]);
  assert.deepEqual([a.initialRating,b.initialRating,c.initialRating,d.initialRating],[1088,1088,1064,1000]);
  const fixed=room.ranking.initialStandings;setLevel(d,0,20);op(d,'resetBall',120001,{slotId:0});assert.equal(d.rating,1000);assert.equal(d.initialLevel,1);
  a.rating=b.rating=1200;assert.deepEqual(room.ranking.standings().slice(0,2).map(x=>x.id),[b.id,a.id]);assert.equal(room.ranking.initialStandings,fixed);
  const late=room.add('나중');assert.equal(late.rating,1000);assert.equal(late.initialRank,5);room.ranking.join(late);assert.equal(late.inventory.tickets,10);
  assert.deepEqual(room.ranking.standings().slice(-2).map(x=>x.id),[d.id,late.id]);
});

test('equal seeded students retain seed-derived tie order independent of names and current slot selection',()=>{
  const {room,students,op}=fixture(8);room.tick(60000);
  students.forEach((p,i)=>p.name='이름'+(8-i));const expected=[...students].sort((a,b)=>room.ranking.seedOrder(a.id).localeCompare(room.ranking.seedOrder(b.id))).map(p=>p.id);
  room.tick(120000);assert.deepEqual(room.ranking.initialStandings.map(x=>x.id),expected);
  for(const p of students)op(p,'selectSlot',120001,{slotId:0});assert.deepEqual(room.ranking.standings().map(x=>x.id),expected);
});

test('late ranking preparation joins share remaining time, active joins start fresh and empty inventory recovers without funds',()=>{
  const {room,students:[p],op}=fixture();room.tick(50000);const q=room.add('늦은 문제');assert.equal(q.inventory.tickets,10);assert.equal(room.state(q,50000).room.remainingMs,10000);
  room.tick(60000);const f=room.add('늦은 강화');assert.equal(f.rankingQuestion,null);assert.equal(f.inventory.tickets,10);
  op(p,'deleteBall',60001,{slotId:0});assert.equal(p.inventory.slots.filter(Boolean).length,0);room.tick(120000);
  assert.equal(p.inventory.slots.filter(Boolean).length,1);assert.equal(p.inventory.tickets,10);assert.equal(p.initialLevel,1);
  assert.equal(q.initialRank!==null,true);assert.equal(f.initialRank!==null,true);assert.equal(room.state(q,120000).me.question!==null,true);
});

test('tournament freezes explicitly selected owned ball, invalidated selection falls back to highest current owned ball',()=>{
  const {room,students:[a,b,c],op}=fixture(3,{mode:'tournament'});room.tick(60000);
  for(const p of [a,b,c]){setLevel(p,0,9);setLevel(p,1,12);}
  op(a,'selectBattleSlot',60001,{slotId:0});op(b,'selectBattleSlot',60001,{slotId:0});op(b,'resetBall',60002,{slotId:0});
  room.tick(120000);assert.equal(room.phase,'LOCKED');assert.equal(room.ranking.endAt,null);
  assert.equal(a.build.level,8);assert.equal(a.tournamentSelection.automatic,false);
  assert.equal(b.build.level,11);assert.equal(b.tournamentSelection.automatic,true);assert.equal(c.build.level,11);
  assert.equal(room.competition.bracket.filter(x=>x.bye).length,1);assert.equal(room.add('다음 판').waiting,true);
  room.tick(125000);assert.equal(room.phase,'BATTLE');assert.ok(room.competition.active.every(a=>a.limitTicks===2400));
});

test('one-student tournament terminates as a single entrant without a phantom duel',()=>{
  const {room,students:[p]}=fixture(1,{mode:'tournament'});room.tick(120000);assert.equal(room.phase,'LOCKED');assert.equal(room.competition.active.length,0);
  room.tick(125000);assert.equal(room.phase,'RESULTS');assert.equal(room.state(p,125000).room.results.tournament[0].id,p.id);
});

test('retired settings/start, malformed upload and out-of-range inventory slots cannot mutate a new run',()=>{
  for(const mode of ['rumble','combined']){const room=new Room('250001',0);room.add('학생');assert.throws(()=>room.teacherAction({type:'settings',mode},0));room.settings.mode=mode;assert.throws(()=>room.startQuiz(0));assert.equal(room.ranking,null);}
  const room=new Room('250002',0),previous=room.bank;
  assert.throws(()=>room.teacherAction({type:'bank',text:'good|yes|no|bad|wrong\nbroken',filename:'bad.txt'},0));assert.equal(room.bank,previous);
  for(const text of ['', '\uFEFF\r\n  \r\n']){assert.throws(()=>room.teacherAction({type:'bank',text,filename:'empty.txt'},0));assert.equal(room.bank,previous);}
  const {room:r,students:[p],op}=fixture();r.tick(60000);
  for(const slotId of [2,-1,'0',null])assert.throws(()=>op(p,'createBall',60000,{slotId}));
  assert.equal(p.inventory.slots.length,2);assert.equal(p.inventory.tickets,10);
});

test('normal Elo always has a minimum one-point zero-sum transfer at extreme rating differences',()=>{
  assert.equal(eloDelta(10000,-10000,1),1);assert.equal(eloDelta(-10000,10000,0),-1);assert.equal(eloDelta(1000,1000,1),16);
});

test('31 real sockets share authoritative prep, hide private state, run 15 duels and restore the same locked inventory',async t=>{
  const app=createGameServer({password:'v25-local-test'});app.server.listen(0,'127.0.0.1');await once(app.server,'listening');t.after(()=>app.close());
  const url='ws://127.0.0.1:'+app.server.address().port+'/ws',host=await TestPeer.connect(url),identity=await host.send('create',{password:'v25-local-test'});await host.until(p=>p.state);
  const peers=await Promise.all(Array.from({length:30},()=>TestPeer.connect(url))),identities=[];
  await Promise.all(peers.map(async(p,i)=>{identities[i]=await p.send('join',{code:identity.code,name:'참가'+i});await p.until(x=>x.state);}));
  await host.send('start');await Promise.all(peers.map(p=>p.until(x=>x.state.room.phase==='QUIZ')));
  await assert.rejects(peers[0].send('enhance',commandFields(peers[0],'enhance')),/지금은/);
  for(const p of peers){assert.equal(p.state.me.inventory.slots.length,2);assert.equal(p.state.me.inventory.tickets,10);assert.equal(p.state.me.question.correctAnswer,undefined);assert.ok(p.state.room.players.every(x=>x.inventory===undefined&&x.token===undefined&&x.correct===undefined));}
  await host.until(p=>p.state.room.phase==='QUIZ');await host.send('advance',{confirm:true});await host.until(p=>p.state.room.phase==='FORGE');await host.send('advance',{confirm:true});
  await Promise.all(peers.map(p=>p.until(x=>x.state.room.phase==='ACTIVE')));await Promise.all(peers.map(p=>p.send('queue',commandFields(p,'queue',{slotId:0}))));
  await Promise.all(peers.map(p=>p.until(x=>x.lastFrame?.arenas.length===1)));const room=app.rooms.get(identity.code);assert.equal(room.ranking.active.size,15);
  const old=peers[0],mine=old.state.me.id,match=old.lastFrame.arenas[0].id,replacement=await TestPeer.connect(url);await replacement.send('resume',identities[0]);await replacement.until(p=>p.state?.me.currentMatch===match);
  assert.equal(replacement.state.me.id,mine);assert.equal(replacement.state.me.inventory.tickets,10);assert.equal(replacement.state.me.inventory.slots[0].locked,true);
  for(const p of peers.slice(1)){assert.equal(p.lastFrame.matches.length,1);assert.equal(p.lastFrame.arenas.length,1);assert.equal(p.state.me.rank>=1,true);}
  assert.equal(room.students.size,30);await host.send('pause');await host.until(p=>p.state.room.paused);const ticks=[...room.ranking.active.values()].map(m=>m.arena.tick);
  await new Promise(resolve=>setTimeout(resolve,50));assert.deepEqual([...room.ranking.active.values()].map(m=>m.arena.tick),ticks);
  await host.send('resumeGame');await host.until(p=>!p.state.room.paused);await host.send('close');assert.equal(app.rooms.size,0);
});
