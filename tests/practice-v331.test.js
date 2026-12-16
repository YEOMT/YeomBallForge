import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {SIGNATURE_RULESET} from '../packages/content/signature-v3.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {forgeQuote} from '../packages/content/forge.js';
import {createPracticeLesson,practiceQuestion,practiceAnswer,practiceForge,practiceForgeView,acknowledgePracticeForge} from '../packages/content/practice-loop.js';

test('classroom and local practice agree on paid rolls, receipt, wallet and pending choice',()=>{
  let checked=0;
  for(let lv=1;lv<=19;lv++)for(const protect of [false,true])for(const roll of [0,.999]){
    const room=new Room('331100',0,SIGNATURE_RULESET);
    room.settings.mode='ranking';
    const student=room.add('대표');
    room.add('상대');
    room.startQuiz(0);room.advance(0);
    const lesson=createPracticeLesson([['A',['1','2'],0]],student.inventory.prefix,{rulesetId:SIGNATURE_RULESET});
    const q=practiceQuestion(lesson,0);
    practiceAnswer(lesson,q.attemptId,q.answerOrder.indexOf(0),0);
    for(const inv of [student.inventory,lesson.inventory]){
      inv.tickets=80;
      Object.assign(inv.slots[0],signaturePreset('crimson',lv-1,'abc','a'));
    }
    const live=student.inventory.slots[0],quote=forgeQuote(live,protect);
    assert.deepEqual(forgeQuote(practiceForgeView(lesson),protect),quote);
    if(!quote.available)continue;
    const seq=[roll,.029,.8],seq2=[...seq];
    room.signatureDraw=()=>seq.shift();room.signatureCandidateDraw=lesson.candidateDraw=()=>.11;
    const dispatch=(type,now,fields={})=>{
      const b=student.inventory.slots[0];
      return room.dispatch(student,{runId:room.runId,commandId:'same-'+type,type,
        ...signatureRef(b),resultId:b.lastForge?.resultId,...fields},now);
    };
    dispatch('enhance',0,{protect,quote});
    practiceForge(lesson,0,protect?'protectedEnhance':'enhance',{quote},0,()=>seq2.shift());
    assert.deepEqual(seq,seq2);
    const local=()=>lesson.inventory.slots[0],server=()=>student.inventory.slots[0];
    const receipt=b=>{
      const {commandId,resultId,...content}=b.lastForge;
      return content;
    };
    assert.deepEqual(receipt(local()),receipt(server()));
    assert.equal(lesson.inventory.tickets,student.inventory.tickets);
    assert.equal(lesson.inventory.tickets,80-quote.totalCost);
    const at=local().lastForge.readyAt;
    room.tick(at);
    dispatch('ackForge',at);
    acknowledgePracticeForge(lesson,0,local().lastForge.resultId,at);
    assert.equal(local().level,server().level);
    assert.equal(local().pendingChoice,server().pendingChoice);
    assert.deepEqual(local().hiddenOffer?.candidates,server().hiddenOffer?.candidates);
    assert.equal(local().hiddenOffer?.expiresAt,server().hiddenOffer?.expiresAt);
    checked++;
  }
  assert.equal(checked,72);
});
