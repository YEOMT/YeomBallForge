import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SIGNATURE_META} from '../packages/content/signature-v3.js';
import {checkCompatibility,SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
import {createPracticeLesson,tickPracticeLesson,acknowledgePracticeForge,practiceForge} from '../packages/content/practice-loop.js';
import {signaturePreset,validateSignatureRef,signatureRef} from '../packages/content/signature-build.js';
import {createBall} from '../packages/content/inventory.js';
import {entryReady} from '../apps/server/tournament-entry.js';

const old={...SIGNATURE_META,buildVersion:'3.9.2',combatVersion:'3.9.2',contentVersion:'3.9.2',abilityRevision:11,economyVersion:'signature-economy-v3.9.2'};
const fixture=()=>{
  const lesson=createPracticeLesson([['meaning',['a','b'],1]],'saved',{rulesetId:'signature-v3'});
  const inv=lesson.inventory;
  createBall(inv,1);
  const [one,two]=inv.slots;
  Object.assign(one,signaturePreset('sig_pure_basic',19,'abc','b',2),old,{investedTickets:83,
    revision:19,lastForge:{acknowledged:true,level:19,prestige:2,resultId:'paid',version:'3.9.2'}});
  Object.assign(two,signaturePreset('sig_rail',4,'b'),old,{investedTickets:4,revision:6});
  inv.highestBuild=structuredClone(one);
  Object.assign(inv,{tickets:51,changePasses:1,selectedSlotId:1,growSlotId:1,battleSlotId:0});
  return lesson;
};

test('3.9.2 online packets and mutable loadouts cannot opt into a new server by sending old metadata',()=>{
  const rules=JSON.parse(readFileSync(new URL('../spec/rules.json',import.meta.url)));
  const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url)));
  assert.equal(rules.version,pkg.version);
  assert.equal(rules.version,SIGNATURE_META.buildVersion);
  assert.equal(rules.abilityRevision,28);
  assert.equal(rules.economyVersion,'signature-economy-v3.23.0');
  assert.throws(()=>checkCompatibility({...old,version:6},{}),e=>e.code==='VERSION_MISMATCH'&&e.message.includes('새로고침'));
  assert.equal(checkCompatibility(SIGNATURE_HANDSHAKE,{}),'signature-v3');
  const b=fixture().inventory.slots[0];
  assert.throws(()=>validateSignatureRef(b,signatureRef(b)));
  assert.equal(entryReady(b),false);
});

test('v3.9.2 practice updates only metadata once and defers locked, stored and foreign slots',()=>{
  for(const flag of ['locked','storageLocked']){
    const lesson=fixture(),inv=lesson.inventory;
    inv.slots[1][flag]=true;
    const expected=structuredClone(inv);
    Object.assign(expected.slots[0],SIGNATURE_META);
    tickPracticeLesson(lesson,1);
    tickPracticeLesson(lesson,2);
    assert.deepEqual(inv,expected);
    assert.ok(entryReady(inv.slots[0]));
    inv.slots[1][flag]=false;
    inv.slots[1].economyVersion='unknown';
    tickPracticeLesson(lesson,3);
    assert.equal(inv.slots[1].abilityRevision,11);
    inv.slots[1].economyVersion=old.economyVersion;
    tickPracticeLesson(lesson,4);
    assert.equal(inv.slots[1].abilityRevision,28);
  }
});

for(const decision of ['accept','decline','expire'])test('v3.9.2 practice keeps outstanding receipt and hidden offer until '+decision,()=>{
  const lesson=fixture(),inv=lesson.inventory,now=lesson.deadline;
  const slot=()=>inv.slots[1];
  Object.assign(slot(),{lastForge:{readyAt:now+400,resultId:'r',success:true,level:4,acknowledged:false},
    hiddenOffer:{offerId:'h',classId:'sig_golden_spin',expiresAt:now+30400},pendingChoice:'hidden-offer'});
  const expected=structuredClone(slot());expected.hiddenOffer.candidates=['sig_golden_spin'];
  tickPracticeLesson(lesson,now);
  const {localOffer,...live}=slot();
  assert.equal(localOffer.offerId,'h');
  assert.deepEqual(live,{...expected,...SIGNATURE_META});
  acknowledgePracticeForge(lesson,1,'r',now+400);
  assert.deepEqual(slot().hiddenOffer,expected.hiddenOffer);
  if(decision==='expire')tickPracticeLesson(lesson,now+30400);
  else practiceForge(lesson,1,'hidden',{offerId:'h',accept:decision==='accept',...(decision==='accept'?{classId:'sig_golden_spin'}:{})},now+401);
  assert.equal(slot().hiddenOffer,null);
  assert.equal(slot().classId,decision==='accept'?'sig_golden_spin':'sig_rail');
  assert.equal(slot().investedTickets,decision==='accept'?0:4);
  assert.equal(inv.tickets,51);
  assert.equal(inv.slots[0].investedTickets,83);
});
