import test from 'node:test';
import assert from 'node:assert/strict';
import {createPracticeLesson,practiceQuestion,practiceAnswer,tickPracticeLesson,
  practiceForgeView,practiceForge,practiceReceipt,acknowledgePracticeForge} from '../packages/content/practice-loop.js';
import {SIGNATURE_RULESET} from '../packages/content/signature-v3.js';
import {forgeQuote,buildReady} from '../packages/content/forge.js';
import {createBall,selectBall,resetInventoryBall} from '../packages/content/inventory.js';

function lesson(){
  const l=createPracticeLesson([['Hello',['안녕하세요','사과'],0]],'test',{rulesetId:SIGNATURE_RULESET,draw:()=>.2});
  const q=practiceQuestion(l,0);
  practiceAnswer(l,q.attemptId,q.answerOrder.indexOf(0),1);
  assert.equal(l.phase,'FORGE');
  assert.equal(l.inventory.tickets,12);
  return l;
}
const grow=(l,at,draw)=>{
  const quote=forgeQuote(practiceForgeView(l,0));
  const r=practiceForge(l,0,'enhance',{quote},at,draw);
  assert.throws(()=>acknowledgePracticeForge(l,0,r.resultId,r.readyAt-1));
  acknowledgePracticeForge(l,0,r.resultId,r.readyAt);
  return r;
};

test('Local v3 lesson carries pending choices and duplicate-safe receipts across the first 60s',()=>{
  const l=lesson(),inv=l.inventory;
  const r=grow(l,59800);
  assert.equal(l.phase,'ACTIVE');
  assert.equal(l.initialLevel,2);
  assert.equal(inv.slots[0].pendingChoice,'class');
  assert.equal(buildReady(inv.slots[0]),false);
  assert.equal(practiceReceipt(l,0).acknowledged,true);
  acknowledgePracticeForge(l,0,r.resultId,r.readyAt);
  assert.equal(inv.tickets,11);
  assert.throws(()=>practiceForge(l,0,'chooseClass',{classId:'gravity'},60500));
  practiceForge(l,0,'chooseClass',{classId:'seed'},60600);
  assert.equal(buildReady(inv.slots[0]),true);
  assert.throws(()=>practiceForge(l,0,'chooseClass',{classId:'bolt'},60700));
  assert.equal(inv.slots[0].classId,'seed');
  assert.equal(inv.changePasses,0);
  assert.throws(()=>practiceForge(l,0,'changeClass',{classId:'bolt',confirm:true},60800));
  createBall(inv,1);selectBall(inv,1);
  assert.equal(inv.slots[1].classId,'basic');
  assert.equal(inv.slots[0].classId,'seed');
});

test('Local hidden expiry returns to the same pending augment, with no new roll or wallet credit',()=>{
  const l=lesson(),inv=l.inventory;
  grow(l,10);
  practiceForge(l,0,'chooseClass',{classId:'seed'},420);
  const draws=[.1,0,.1];
  const r=grow(l,430,()=>draws.shift());
  const offer=inv.slots[0].hiddenOffer;
  assert.equal(inv.slots[0].pendingChoice,'hidden-offer');
  assert.equal(draws.length,0);
  tickPracticeLesson(l,offer.expiresAt);
  assert.equal(inv.slots[0].classId,'seed');
  assert.equal(inv.slots[0].pendingChoice,'augment');
  assert.equal(practiceReceipt(l,0).resultId,r.resultId);
  assert.throws(()=>practiceForge(l,0,'hidden',{offerId:offer.offerId,accept:true},offer.expiresAt));
  practiceForge(l,0,'chooseAugment',{pick:'b'},offer.expiresAt+1);
  assert.deepEqual(inv.slots[0].augmentPicks,{3:'b'});
  resetInventoryBall(inv,0);
  assert.equal(practiceReceipt(l,0),null);
  assert.equal(inv.changePasses,0);
  assert.equal(inv.tickets,10);
});
