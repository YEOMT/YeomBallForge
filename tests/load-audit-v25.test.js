import test from 'node:test';
import assert from 'node:assert/strict';
import {studentPacketIssues,eventSequenceAudit,LoadLedgerAudit,ActiveTickAudit} from '../tools/load-audit-v25.mjs';

function packet(){return {type:'state',room:{players:[{id:'me',name:'나',rating:1000}],ranking:{top10:[]},battle:{arenas:[{balls:[{id:'me'},{id:'opponent'}]}]}},me:{id:'me',role:'student',inventory:{slots:[{instanceId:'me-0-0'},null]},initialBuilds:[{instanceId:'me-0-0'},null],question:{id:'q',answers:[{id:'a',text:'정답'}]}}};}

test('privacy auditor covers embedded state arenas as well as standalone battle packets',()=>{
  assert.deepEqual(studentPacketIssues(packet(),'me'),[]);
  const p=packet();p.room.battle.arenas[0].balls=[{id:'other-a'},{id:'other-b'}];
  assert.ok(studentPacketIssues(p,'me').includes('foreign-arena'));
  assert.ok(studentPacketIssues({type:'battle',battle:p.room.battle},'me').includes('foreign-arena'));
});

test('privacy auditor catches teacher-only summaries, hidden answer keys and foreign own-state copies',()=>{
  const p=packet();p.me.id='other';p.me.inventory.slots[0].instanceId='other-0-0';
  p.me.question.correctAnswer={id:'a'};p.room.ranking.featured=[];p.room.ranking.initialStandings=[];p.room.players[0].correct=4;
  const issues=studentPacketIssues(p,'me');
  for(const expected of ['foreign-me','foreign-inventory','unsubmitted-answer','teacher-featured','teacher-initial-roster','private-roster'])assert.ok(issues.includes(expected),expected);
});

test('original event audit distinguishes dropped, duplicated, reordered and missing final sequences',()=>{
  assert.deepEqual(eventSequenceAudit({events:[{seq:1},{seq:2}],lastSeq:2,arena:{seq:2}}),{events:2,missing:0,duplicate:0,outOfOrder:0,tailMismatch:false,lastSeq:2,arenaSeq:2});
  const bad=eventSequenceAudit({events:[{seq:1},{seq:3},{seq:3},{seq:2}],lastSeq:3,arena:{seq:4}});
  assert.equal(bad.missing,2);assert.equal(bad.duplicate,1);assert.equal(bad.outOfOrder,1);assert.equal(bad.tailMismatch,true);
});

function ledgerFixture(){
  const a={id:'a',inventory:{tickets:10},rating:1000,initialRating:1000,rankingQuestion:{correctAnswer:{id:'yes'}}};
  const b={id:'b',inventory:{tickets:10},rating:1000,initialRating:1000};
  const room={runId:'run-1',active:()=>[a,b],students:new Map([['a',a],['b',b]])},ledger=new LoadLedgerAudit();ledger.register(room);return {a,b,room,ledger};
}

test('independent wallet ledger accounts for exact rewards, accepted quote costs and no-cost slot operations',()=>{
  const {a,room,ledger}=ledgerFixture();
  let entry=ledger.capture(room,a,'answer',{answerId:'yes'});a.inventory.tickets=12;ledger.observe(a,entry,{awarded:2});
  entry=ledger.capture(room,a,'enhance',{quote:{totalCost:2}});a.inventory.tickets=10;ledger.observe(a,entry,{ticketCost:2,walletAfter:{tickets:10}});
  ledger.observe(a,ledger.capture(room,a,'createBall',{}),{});ledger.check(room);
  const row=ledger.snapshot()[0];assert.equal(row.awarded,2);assert.equal(row.spent,2);assert.equal(row.walletChecks,3);
  a.inventory.tickets=20;assert.throws(()=>ledger.check(room));
});

test('settlement audit rejects zero-sum but reversed or double-applied ratings',()=>{
  const {a,b,room,ledger}=ledgerFixture();a.rating=1016;b.rating=984;
  const match={summary:{status:'complete',winnerId:'a',draw:false,players:[{id:'a',ratingBefore:1000,ratingAfter:1016,delta:16},{id:'b',ratingBefore:1000,ratingAfter:984,delta:-16}]}};
  ledger.settle(room,match);ledger.check(room);assert.throws(()=>ledger.settle(room,match));
  const x=ledgerFixture();x.a.rating=984;x.b.rating=1016;
  assert.throws(()=>x.ledger.settle(x.room,{summary:{status:'complete',winnerId:'a',draw:false,players:[{id:'a',ratingBefore:1000,ratingAfter:984,delta:-16},{id:'b',ratingBefore:1000,ratingAfter:1016,delta:16}]}}));
});

test('new-run audit keeps prior evidence and starts a separate once-funded ledger',()=>{
  const {a,b,room,ledger}=ledgerFixture();room.runId='run-2';ledger.register(room);ledger.register(room);
  assert.equal(ledger.snapshot().length,4);assert.ok(ledger.snapshot().every(r=>r.initialTickets===10));
  a.inventory.tickets=12;assert.throws(()=>ledger.check(room));b.rating=1020;assert.throws(()=>ledger.check(room));
});

test('tick audit excludes idle room steps and counts a settled arena through its retained reference',()=>{
  const a={tick:10},b={tick:20},ranking={room:{phase:'ACTIVE',paused:false},active:new Map([['a',{arena:a}],['b',{arena:b}]]),metrics:{ticks:0,tickMs:[]}},audit=new ActiveTickAudit();
  audit.observe(ranking,()=>{ranking.metrics.tickMs.push(.01);});
  audit.observe(ranking,()=>{a.tick+=3;b.tick+=1;ranking.active.delete('b');ranking.metrics.ticks+=3;ranking.metrics.tickMs.push(2);});
  ranking.active.clear();audit.observe(ranking,()=>{ranking.metrics.ticks+=6;ranking.metrics.tickMs.push(.02);});
  assert.deepEqual(audit.summary(),{calls:3,zeroArenaStepCalls:2,nonemptyCalls:1,arenaSteps:4,roomSteps:9});
  assert.deepEqual(audit.worked,[2]);assert.deepEqual(audit.raw,[.01,2,.02]);
});
