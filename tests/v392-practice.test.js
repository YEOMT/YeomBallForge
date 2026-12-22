import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPracticeLesson,tickPracticeLesson,acknowledgePracticeForge,practiceForge} from '../packages/content/practice-loop.js';
import {signaturePreset,migrateRetiredBomb,signatureReady} from '../packages/content/signature-build.js';

for(const decision of ['accept','decline','expire'])test('retired local receipt → '+decision+' → active slot',()=>{
  const lesson=createPracticeLesson([['word',['a','b'],1]],'local',{rulesetId:'signature-v3'});
  const at=lesson.deadline;
  tickPracticeLesson(lesson,at);
  const inv=lesson.inventory,slot=()=>inv.slots[0],wallet=inv.tickets;
  Object.assign(slot(),signaturePreset('crimson',4),{classId:'sig_bomb',abilityRevision:10,contentVersion:'3.9.1',
    lastForge:{readyAt:at+400,resultId:'paid',success:true,level:4,acknowledged:false},
    hiddenOffer:{offerId:'transfer',classId:'gravity',expiresAt:at+30400},pendingChoice:'hidden-offer'});
  assert.equal(migrateRetiredBomb(slot(),at),'');
  assert.throws(()=>acknowledgePracticeForge(lesson,0,'paid',at+399));
  acknowledgePracticeForge(lesson,0,'paid',at+400);
  assert.equal(migrateRetiredBomb(slot(),at+401),'');
  if(decision==='expire')tickPracticeLesson(lesson,at+30400);
  else practiceForge(lesson,0,'hidden',{offerId:'transfer',accept:decision==='accept',...(decision==='accept'?{classId:'gravity'}:{})},at+402);
  migrateRetiredBomb(slot(),at+30401);
  assert.equal(slot().classId,decision==='accept'?'gravity':'sig_pure_basic');
  assert.equal(slot().level,decision==='accept'?1:4);
  assert.equal(slot().abilityRevision,25);
  assert.equal(slot().lastForge.resolvedOffer.decision,decision==='accept'?'accepted':decision==='expire'?'expired':'declined');
  assert.equal(inv.tickets,wallet);
  assert.ok(signatureReady(slot()));
});
