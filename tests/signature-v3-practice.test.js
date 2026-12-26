import test from 'node:test';
import assert from 'node:assert/strict';
import {createPracticeLesson,practiceQuestion,practiceAnswer,tickPracticeLesson,
  practiceForgeView,practiceForge,practiceReceipt,acknowledgePracticeForge} from '../packages/content/practice-loop.js';
import {SIGNATURE_RULESET,SIGNATURE_META} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {forgeQuote,buildReady} from '../packages/content/forge.js';
import {createBall,selectBall,resetInventoryBall} from '../packages/content/inventory.js';

function lesson(){
  const l=createPracticeLesson([['Hello',['안녕하세요','사과'],0]],'test',{rulesetId:SIGNATURE_RULESET,draw:()=>.2});
  const q=practiceQuestion(l,0);
  practiceAnswer(l,q.attemptId,q.answerOrder.indexOf(0),1);
  assert.equal(l.phase,'FORGE');
  assert.equal(l.inventory.tickets,12);
  l.candidateDraw=()=>.11;return l;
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
  assert.equal(inv.changePasses,undefined);
  assert.throws(()=>practiceForge(l,0,'changeClass',{classId:'bolt',confirm:true},60800));
  createBall(inv,1);selectBall(inv,1);
  assert.equal(inv.slots[1].classId,'basic');
  assert.equal(inv.slots[0].classId,'seed');
});

test('Practice offers the same sixteen candidates only after confirmation of a paid Lv.5 success',()=>{
  const jobs=["sig_angler","gomu_pirate","muhahan","sig_siege","sig_warlord","sig_golden_spin","sig_daldong","sig_eclosion","sig_slot","sig_golden","sig_bido","sig_judge","sig_stormcloud","sig_blackfang","sig_tagbomb","sig_baseball"];
  for(const [index,classId] of jobs.entries()){
    const l=lesson(),inv=l.inventory;
    const draws=[0,0,0,0,.029999,(index+.5)/jobs.length];
    const draw=()=>{assert.ok(draws.length);return draws.shift();};
    grow(l,10,draw);
    practiceForge(l,0,'chooseClass',{classId:'seed'},420);
    grow(l,430,draw);
    practiceForge(l,0,'chooseAugment',{pick:'a'},840);
    grow(l,850,draw);
    const quote=forgeQuote(practiceForgeView(l),true);
    assert.equal(quote.version,SIGNATURE_META.economyVersion);
    const r=practiceForge(l,0,'protectedEnhance',{quote},1260,draw);
    assert.equal(r.displayLevel,5);
    assert.equal(practiceForgeView(l).hiddenOffer,null);
    acknowledgePracticeForge(l,0,r.resultId,r.readyAt);
    const offer=practiceForgeView(l).hiddenOffer;
    assert.equal(offer.candidates[0],classId);
    assert.equal(offer.expiresAt,r.readyAt+30000);
    const answer={offerId:offer.offerId,accept:true,classId:offer.candidates[0]};
    practiceForge(l,0,'hidden',answer,r.readyAt+1);
    assert.throws(()=>practiceForge(l,0,'hidden',answer,r.readyAt+2));
    assert.equal(inv.slots[0].classId,classId);
    assert.equal(practiceForgeView(l).pendingForge.resolvedOffer,undefined);
    assert.equal(inv.slots[0].level,1);
    assert.equal(inv.slots[0].investedTickets,0);
    assert.deepEqual(inv.slots[0].augmentPicks,{});
    assert.equal(draws.length,0);
    assert.equal(inv.tickets,7);
    assert.equal(buildReady(inv.slots[0]),true);
  }
});

test('Local hidden expiry returns to the same pending augment, with no new roll or wallet credit',()=>{
  const l=lesson(),inv=l.inventory;
  grow(l,10);
  practiceForge(l,0,'chooseClass',{classId:'seed'},420);
  grow(l,430);
  practiceForge(l,0,'chooseAugment',{pick:'a'},840);
  grow(l,850);
  grow(l,1260);
  const draws=[.1,.034999,1.5/16];
  const r=grow(l,1670,()=>draws.shift());
  const offer=inv.slots[0].hiddenOffer;
  assert.equal(offer.candidates[0],'gomu_pirate');
  assert.equal(offer.expiresAt,r.readyAt+30000);
  assert.equal(inv.slots[0].pendingChoice,'hidden-offer');
  assert.equal(draws.length,0);
  tickPracticeLesson(l,offer.expiresAt);
  assert.equal(inv.slots[0].classId,'seed');
  assert.equal(inv.slots[0].pendingChoice,'augment');
  assert.equal(practiceReceipt(l,0).resultId,r.resultId);
  assert.throws(()=>practiceForge(l,0,'hidden',{offerId:offer.offerId,accept:true,classId:offer.candidates[0]},offer.expiresAt));
  practiceForge(l,0,'chooseAugment',{pick:'b'},offer.expiresAt+1);
  assert.deepEqual(inv.slots[0].augmentPicks,{3:'a',6:'b'});
  assert.equal(inv.tickets,7,'expiry and choices have no currency reward');
  resetInventoryBall(inv,0);
  assert.equal(practiceReceipt(l,0),null);
  assert.equal(inv.changePasses,undefined);
  assert.equal(inv.tickets,10,'manual reset refunds 60% of the five paid tickets, rounded down');
  assert.equal(inv.slots[0].investedTickets,0);
});

test('Practice carries the highest prestige to the 60s standing and cannot pay to go above Lv.23',()=>{
  const l=lesson(),inv=l.inventory;
  Object.assign(inv.slots[0],signaturePreset('mace',19));
  Object.assign(createBall(inv,1),signaturePreset('sig_brawler',19,'abc','a',1));
  const draws=[.079999,.5,.059999,.5,.039999,.5];
  for (const [time,target] of [[10,21],[430,22],[900,23]]) {
    const r=grow(l,time,()=>draws.shift());
    assert.equal(r.displayLevel,target);
    assert.equal(r.ticketCost,3);
    assert.equal(inv.slots[0].pendingChoice,target===23?'bulk':null);
  }
  practiceForge(l,0,'chooseBulk',{pick:'b'},1310);
  assert.equal(inv.slots[0].finalBulkPick,'b');
  assert.equal(draws.length,0);
  assert.throws(()=>grow(l,1500,()=>0));
  assert.equal(inv.tickets,3);
  tickPracticeLesson(l,60001);
  assert.equal(l.initialLevel,23);
  assert.equal(l.initialRating,1110);
  assert.equal(l.initialSnapshot.prestige,3);
  assert.equal(l.initialSnapshot.classId,'mace');
});
