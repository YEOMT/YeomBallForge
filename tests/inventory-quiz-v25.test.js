import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createInventory,fundInventory,createBall,deleteBall,selectBall,selectBattleBall,mutateBall,ensureInventoryCore,INVENTORY_SLOTS} from '../packages/content/inventory.js';
import {forgeQuote,enhance,finalizeBuild,initialBuild,forgeResultDelay} from '../packages/content/forge.js';
import {getBall,getBallChoices} from '../packages/content/balls.js';
import {DEFAULT_BANK_TEXT,DEFAULT_BANK_NAME,DEFAULT_PRACTICE_QUESTIONS} from '../packages/content/default-quiz.js';
import {defaultBank,parseBank,assignQuestions,publicQuestion} from '../apps/server/quiz.js';
import {createPracticeLesson,tickPracticeLesson,practiceQuestion,practiceAnswer,practiceForge,practiceEligibility} from '../packages/content/practice-loop.js';

test('v2.5 two-slot bounds and legacy inventory are rejected without truncation or spending',()=>{
  const inv=createInventory('slots');fundInventory(inv);createBall(inv,1);
  assert.equal(INVENTORY_SLOTS,2);assert.deepEqual([inv.slots.length,inv.generations.length,inv.hiddenLedger.length],[2,2,2]);
  for(const id of [2,-1,'0',1.5,null]){
    const before=structuredClone(inv);
    for(const operation of [()=>createBall(inv,id),()=>selectBall(inv,id),()=>mutateBall(inv,id,b=>enhance(b,()=>0)),()=>selectBattleBall(inv,id,inv.slots[0].instanceId,0)])assert.throws(operation);
    assert.deepEqual(inv,before);
  }
  assert.throws(()=>selectBattleBall(inv,1,inv.slots[0].instanceId,0));
  const old=structuredClone(inv);old.slots.push({...inv.slots[0],slotId:2});old.generations.push(0);old.hiddenLedger.push(false);
  const preserved=structuredClone(old);
  assert.throws(()=>fundInventory(old),/이전 버전/);assert.throws(()=>deleteBall(old,0),/이전 버전/);assert.throws(()=>ensureInventoryCore(old),/이전 버전/);
  assert.deepEqual(old,preserved);
});

test('empty two-slot recovery creates one core, retains hidden history and never refunds starting tickets',()=>{
  const inv=createInventory('recover');fundInventory(inv);inv.tickets=3;inv.slots[0].awakeningRolled=true;deleteBall(inv,0);
  assert.equal(inv.slots.filter(Boolean).length,0);assert.equal(ensureInventoryCore(inv),true);
  assert.equal(inv.slots[0].level,0);assert.equal(inv.slots[0].awakeningRolled,true);assert.equal(inv.tickets,3);
  assert.equal(inv.battleSlotId,0);assert.equal(ensureInventoryCore(inv),false);fundInventory(inv);assert.equal(inv.tickets,3);
});

test('deadline finalization preserves a legal previous profile and does not change an already confirmed choice',()=>{
  const b=initialBuild(),form=getBall('earth-5-mace');
  Object.assign(b,{level:15,ballId:form.id,formId:form.id,classId:form.classId,path:form.path,element:form.element,tickets:100,traitsEnabled:false});
  enhance(b,()=>0,()=>.5,{quote:forgeQuote(b)});
  assert.equal(b.pendingChoice,true);assert.ok(getBallChoices(b).some(x=>x.classId==='mace'));
  finalizeBuild(b);assert.equal(b.classId,'mace');assert.equal(b.level,16);
  const fixed=structuredClone(b);finalizeBuild(b);assert.deepEqual(b,fixed);
  assert.equal(forgeResultDelay({success:true,level:17}),750);assert.equal(forgeResultDelay({success:true,level:1}),400);
});

test('one UTF-8 English 50-question bank serves the server, practice and downloadable TXT',async()=>{
  assert.equal(await fs.readFile(new URL('../examples/BALLFORGE_English_Vocabulary_50.txt',import.meta.url),'utf8'),DEFAULT_BANK_TEXT+'\n');
  assert.equal(await fs.readFile(new URL('../public/sample-quiz.txt',import.meta.url),'utf8'),DEFAULT_BANK_TEXT+'\n');
  const bank=defaultBank();assert.equal(bank.count,50);assert.equal(bank.filename,DEFAULT_BANK_NAME);assert.deepEqual(bank.errors,[]);
  assert.equal(new Set(bank.items.map(q=>q.text)).size,50);assert.equal(DEFAULT_PRACTICE_QUESTIONS.length,50);
  for(let i=0;i<50;i++){const q=bank.items[i],p=DEFAULT_PRACTICE_QUESTIONS[i];assert.equal(q.text,p[0]);assert.match(q.text,/^[a-z]+$/);assert.deepEqual(q.answers.map(a=>a.text),p[1]);assert.equal(p[2],0);assert.equal(new Set(p[1]).size,4);assert.equal(q.explanation,p[3]);}
  assert.equal(parseBank('\uFEFF'+DEFAULT_BANK_TEXT.replaceAll('\n','\r\n')).count,50);
  assert.ok(parseBank(DEFAULT_BANK_TEXT+'\n'+DEFAULT_BANK_TEXT.split('\n')[0]).errors.length);
  for(const q of assignQuestions(bank.items)){const visible=publicQuestion(q);assert.deepEqual(Object.keys(visible).sort(),['answers','attemptId','id','text']);assert.equal(visible.answers.length,4);assert.equal(q.correctAnswer.text,bank.items.find(x=>x.id===q.id).answers[0].text);}
});

test('practice shares 60/60 preparation, 110 tickets at fifty correct, no early forge and exactly-once seed',()=>{
  const lesson=createPracticeLesson(DEFAULT_PRACTICE_QUESTIONS,'v25',{now:0,draw:()=>.25});
  assert.equal(lesson.phase,'QUIZ');assert.equal(lesson.inventory.tickets,10);
  assert.throws(()=>practiceForge(lesson,0,'enhance',{quote:forgeQuote(lesson.inventory.slots[0])},0,()=>0));
  const indexes=[];
  for(let i=0;i<50;i++){
    const q=practiceQuestion(lesson,i*100,true);indexes.push(q.index);const answer=q.answerOrder.indexOf(0);
    const r=practiceAnswer(lesson,q.attemptId,answer,i*100);assert.equal(r.correct,true);
    assert.equal(practiceAnswer(lesson,q.attemptId,answer,i*100),r);
  }
  assert.equal(new Set(indexes).size,50);assert.notDeepEqual(indexes,Array.from({length:50},(_,i)=>i));
  assert.equal(lesson.inventory.tickets,110);assert.equal(lesson.initialCorrect,50);assert.equal(lesson.phase,'FORGE');
  assert.equal(lesson.deadline,64900);assert.equal(practiceQuestion(lesson,5000,true),null);
  practiceForge(lesson,0,'enhance',{quote:forgeQuote(lesson.inventory.slots[0])},64899,()=>0);
  assert.equal(tickPracticeLesson(lesson,64900),'ACTIVE');assert.equal(lesson.initialLevel,2);assert.equal(lesson.initialRating,1008);
  assert.equal(lesson.inventory.slots[0].lastForge.automatic,true);assert.equal(lesson.inventory.tickets,109);
  const initial=structuredClone(lesson.initialSnapshot);
  practiceForge(lesson,0,'enhance',{quote:forgeQuote(lesson.inventory.slots[0])},64901,()=>0);
  tickPracticeLesson(lesson,65000);assert.deepEqual(lesson.initialSnapshot,initial);assert.equal(lesson.initialRating,1008);
  assert.equal(practiceEligibility(lesson,indexes[0],89999).eligible,false);
  assert.equal(practiceEligibility(lesson,indexes[0],90000).eligible,true);
});

test('practice late timer catches stage deadlines and rejects stale rewards without losing approved growth',()=>{
  const lesson=createPracticeLesson(DEFAULT_PRACTICE_QUESTIONS,'late',{now:1000,draw:()=>.999});
  const q=practiceQuestion(lesson,1000);
  assert.throws(()=>practiceAnswer(lesson,q.attemptId,0,61000),/문제 풀이/);assert.equal(lesson.inventory.tickets,10);
  practiceForge(lesson,0,'enhance',{quote:forgeQuote(lesson.inventory.slots[0])},120999,()=>0);
  assert.equal(tickPracticeLesson(lesson,121000),'ACTIVE');assert.equal(lesson.inventory.slots[0].level,1);
  assert.equal(lesson.initialRating,1008);assert.equal(lesson.deadline,1021000);
  const bank=practiceQuestion(lesson,121001);assert.equal(bank.index,q.index);practiceAnswer(lesson,bank.attemptId,0,121002);
  const funds=lesson.inventory.tickets;tickPracticeLesson(lesson,1021000);assert.equal(lesson.phase,'DRAINING');
  assert.throws(()=>practiceForge(lesson,0,'enhance',{quote:forgeQuote(lesson.inventory.slots[0])},1021001,()=>0));assert.equal(lesson.inventory.tickets,funds);
});

test('practice draining completes only outstanding approved selections, never edits a completed trait',()=>{
  const lesson=createPracticeLesson(DEFAULT_PRACTICE_QUESTIONS,'drain',{now:0});tickPracticeLesson(lesson,120000);
  const b=lesson.inventory.slots[0],form=getBall('common-11-crystal');
  Object.assign(b,{level:9,ballId:form.id,formId:form.id,classId:form.classId,path:form.path,element:form.element,awakeningRolled:true});
  lesson.inventory.tickets=20;
  const receipt=practiceForge(lesson,0,'enhance',{quote:forgeQuote(b)},120001,()=>0);
  receipt.acknowledged=true;lesson.inventory.slots[0].lastForge.acknowledged=true;lesson.phase='DRAINING';
  practiceForge(lesson,0,'choosePath','earth',121000);
  practiceForge(lesson,0,'chooseBall','earth-10-mace',121000);
  practiceForge(lesson,0,'chooseTrait','long_reach',121001);
  const before=structuredClone(lesson.inventory);
  assert.throws(()=>practiceForge(lesson,0,'chooseTrait','stability',121002),/남은 선택/);
  assert.deepEqual(lesson.inventory,before);
  lesson.inventory.slots[0].pendingTrait=true;lesson.receipts[0]={...receipt,instanceId:'foreign-instance'};
  assert.throws(()=>practiceForge(lesson,0,'chooseTrait','stability',121003),/승인된 공/);
});
