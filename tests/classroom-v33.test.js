import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {Room} from '../tools/connected-room.js';
import {defaultBank,publicQuestion,shuffle,assignQuestions} from '../apps/server/quiz.js';
import {DEFAULTS} from '../packages/protocol/index.js';
import {DEFAULT_PRACTICE_QUESTIONS} from '../packages/content/default-quiz.js';
import {signatureResetQuote} from '../packages/content/signature-economy.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {forgeQuote} from '../packages/content/forge.js';
import {SIGNATURE_CLASSES,SIGNATURE_HIDDEN_CLASSES,signatureName,SIGNATURE_RULESET} from '../packages/content/signature-v3.js';

test('v3.3 CSV is authoritative at all 340 levels, including descent and recovery',async()=>{
  const csv=await readFile(new URL('../spec/data/signature-v33-names.csv',import.meta.url),'utf8');
  const rows=csv.trim().split(/\r?\n/).slice(1).map(r=>r.split(','));
  assert.deepEqual(rows.map(r=>r[0]),Object.keys(SIGNATURE_CLASSES).filter(k=>!k.startsWith('sig_')));
  for(const [id,...fields] of rows){
    const names=fields.slice(0,5);
    assert.deepEqual(names,SIGNATURE_CLASSES[id].n);
    assert.equal(fields[5],SIGNATURE_CLASSES[id].hidden?'히든':'일반');
    assert.ok(names[0].endsWith('볼')&&names.slice(1).every(name=>!name.endsWith('볼')));
    for(const lv of [...Array.from({length:20},(_,i)=>20-i),5,10,16,20]){
      const expected=lv<2?'기본 공':names[lv<5?0:lv<10?1:lv<16?2:lv<20?3:4];
      assert.equal(signatureName(id,lv-1),expected);
      assert.equal(signaturePreset(id,lv-1).ballName,expected);
    }
  }
});

test('v3.3 vocabulary preserves all 40 words, shuffles unique distractors and keeps explanations private',async()=>{
  const {items}=defaultBank();
  assert.equal(items.length,50);
  assert.equal(DEFAULTS.questionCount,items.length);
  const original=await readFile(new URL('../examples/BALLFORGE_English_Vocabulary_40.txt',import.meta.url),'utf8');
  const byWord=new Map(items.map(q=>[q.text,q]));
  for(const row of original.trim().split(/\r?\n/)){
    const [word,correct]=row.split('|');
    assert.equal(byWord.get(word).answers[0].text,correct);
  }
  for(const [i,q] of items.entries()){
    const answers=q.answers.map(a=>a.text);
    assert.equal(new Set(answers).size,4);
    assert.ok(answers.every(a=>/[가-힣]/u.test(a)));
    assert.equal(q.explanation,q.text+': '+answers[0]);
    assert.equal(DEFAULT_PRACTICE_QUESTIONS[i][3],q.explanation);
    const shuffled=new Set();
    for(let target=0;target<4;target++){
      const order=shuffle(q.answers,n=>n===target+1?0:n-1);
      shuffled.add(order.indexOf(q.answers[0]));
    }
    assert.equal(shuffled.size,4);
  }
  for(const assigned of assignQuestions(items)){
    const shown=publicQuestion(assigned);
    assert.equal(shown.answers.filter(a=>a.id===assigned.correctAnswer.id).length,1);
    assert.ok(!('correctAnswer' in shown)&&!('explanation' in shown));
  }
});

test('v3.3 preserves uploaded questions, uses explicit reset, advances at 60s without completion',()=>{
  const room=new Room('330001',0,SIGNATURE_RULESET),student=room.add('솔');
  let n=0;
  const send=(p,fields)=>room.dispatch(p,{runId:room.runId,commandId:'custom-'+(++n),type:'bank',...fields},0);
  const fields={filename:'teacher.txt',text:'new|새로운|싫은|미래|달'};
  assert.throws(()=>send(student,fields));
  send(room.teacher,fields);
  assert.throws(()=>send(room.teacher,{text:'wrong|three|fields'}));
  assert.equal(room.bank.count,1);
  assert.equal(room.state(student,0).room.bankIsDefault,false);
  assert.equal(room.state(student,0).room.bank,undefined);
  room.startQuiz(0);
  assert.equal(room.state(student,0).me.question.text,'new');
  assert.throws(()=>send(room.teacher,{reset:true}));
  room.tick(59999);assert.equal(room.phase,'QUIZ');
  room.tick(60000);assert.equal(room.phase,'FORGE');assert.equal(student.inventory.tickets,10);
  room.tick(119999);assert.equal(room.phase,'FORGE');
  room.tick(120000);assert.equal(room.phase,'ACTIVE');
  room.ranking.finish();room.reset(120001);
  assert.equal(room.bank.count,1);
  room.dispatch(room.teacher,{runId:room.runId,commandId:'reset',type:'bank',reset:true},120002);
  assert.equal(room.bank.count,50);
  assert.equal(room.state(student,120002).room.bankIsDefault,true);
});

test('v3.3 server owns discoveries across refusal, reset, new round and room change',()=>{
  for(const [i,id] of SIGNATURE_HIDDEN_CLASSES.entries()){
    const room=new Room('330002',0,SIGNATURE_RULESET),a=room.add('첫째'),b=room.add('둘째');
    room.startQuiz(0);room.advance(0);
    const known=p=>room.state(p,now).me.achievements?.discovered?.filter(k=>SIGNATURE_HIDDEN_CLASSES.includes(k))??[];
    let now=0,count=0;
    const slot=()=>a.inventory.slots[0];
    const command=(type,fields={})=>({type,runId:room.runId,commandId:'select-'+(++count),
      ...signatureRef(slot()),resultId:slot().lastForge?.resultId,...fields});
    const send=packet=>room.dispatch(a,packet,now);
    assert.deepEqual(known(a),[]);
    for(const accept of [false,true]){
      Object.assign(slot(),signaturePreset('frost',3));
      const rng=[0,0,(i+.5)/SIGNATURE_HIDDEN_CLASSES.length];room.signatureDraw=()=>rng.shift();
      send(command('enhance',{quote:forgeQuote(slot()),protect:false}));
      now+=900;send(command('ackForge'));
      const offer=slot().hiddenOffer;
      assert.equal(offer.candidates[0],id);
      assert.deepEqual(known(a),[]);
      const decision=command('hidden',{offerId:offer.offerId,accept,...(accept?{classId:id}:{})});
      const receipt=send(decision);
      assert.deepEqual(send(decision),receipt);
      assert.deepEqual(known(a),accept?[id]:[]);
      assert.deepEqual(known(b),[]);
      assert.ok(!JSON.stringify(room.state(b,now)).includes(offer.offerId));
    }
    room.advance(now);send(command('resetBall',{confirm:true,quote:signatureResetQuote(slot())}));
    assert.deepEqual(known(a),[id]);
    room.ranking.finish();room.reset(++now);
    assert.deepEqual(known(a),[id]);
    room.startQuiz(++now);
    assert.deepEqual(known(a),[id]);assert.deepEqual(known(b),[]);
    const next=new Room('330003',0,SIGNATURE_RULESET),other=next.add('첫째');next.startQuiz(0);
    assert.deepEqual(next.state(other,0).me.achievements.discovered,['basic']);
  }
});
