import assert from 'node:assert/strict';
import test from 'node:test';
import {award,expected,session} from '../tools/economy-v394.mjs';
import * as live from '../packages/content/signature-economy.js';

test('v3.9.4 economy model shares the exact streak rule, across breaks',()=>{
  const marks=live.STREAK_MILESTONES;
  assert.deepEqual(marks,[3,5,7,10]);
  assert.equal(award(Array(10).fill(true),marks),24);
  assert.equal(award([1,1,1,0,1,1,1],marks),13);
  assert.equal(award(Array(40).fill(true),marks),84);
});

test('v3.10.0 absorbing recurrence charges protected geometric fees and never refunds a failed normal upgrade',()=>{
  const p=goal=>expected(live,goal,9);
  const a=p(19),b=p(20);
  assert.equal(b.failureRefund,0);
  assert.ok(Math.abs((b.gross-a.gross)-8/.10)<1e-6);
  assert.ok(Math.abs((b.attempts-a.attempts)-1/.10)<1e-6);
  assert.equal(b.loss10PlusPct,0);
  assert.equal(b.expectedMinutesMin,b.expectedMinutesMax);
  const risky=expected(live,20,99);
  assert.equal(risky.lossOver10Pct,0);
  // A still-unused shared safety floor can turn the first 18 → 8 into 18 → 9.
  assert.equal(risky.loss10PlusPct,98.49892649);
  assert.equal(risky.net,risky.gross);
  assert.equal(risky.failureRefund,0);
});

test('v3.9.4 paid attempt DP matches independent fixed-seed completed trials',()=>{
  const x=expected(live,10,9),[mc]=session(live,9,150,3000);
  assert.equal(mc.hits,mc.count);
  assert.ok(Math.abs(mc.successSeconds-60*x.expectedMinutesMin)<2);
  assert.equal(mc.startingPlusEarned,314);
});
