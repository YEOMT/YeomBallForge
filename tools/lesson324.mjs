// One wall-clock training period. Use only the student's own public state and
// the bundled practice vocabulary, never the room's answer key or server clock.
import assert from 'node:assert/strict';
import {DEFAULT_PRACTICE_QUESTIONS} from '../packages/content/default-quiz.js';
import {signatureRef,signatureReady} from '../packages/content/signature-build.js';
import {signatureQuote} from '../packages/content/signature-economy.js';

const vocabulary=new Map(DEFAULT_PRACTICE_QUESTIONS.map(([word,choices,k])=>[word,choices[k]]));

function forgeStep({room,me},i){
  const b=me.inventory.slots[0],receipt=b.lastForge;
  const fields={...signatureRef(b),resultId:receipt?.resultId};
  if(receipt&&!receipt.acknowledged)return ['ackForge',fields];
  switch(b.pendingChoice){
    case 'class':{
      const {candidates,offerId}=b.classOffer;
      return ['chooseClass',{...fields,offerId,classId:candidates[i%candidates.length]}];
    }
    case 'hidden-offer':return ['hidden',{...fields,offerId:b.hiddenOffer.offerId,accept:false}];
    case 'augment':return ['chooseAugment',{...fields,pick:'abc'[(i+b.level)%3]}];
    case 'awakening':return ['chooseAwakening',{...fields,pick:'ab'[i%2]}];
    case 'bulk':return ['chooseBulk',{...fields,pick:'abc'[i%3]}];
    default:assert.ok(signatureReady(b),'unexpected pending choice');
  }
  // Leave time for the receipt, a possible hidden prompt and the subsequent
  // augment. One action every two seconds, even for the acknowledgement.
  if(room.choiceOnly||room.remainingMs<10000)return null;
  const protect=i%3===0&&b.level>=7;
  const quote=signatureQuote(b,protect);
  if(!quote.available||me.inventory.tickets<quote.totalCost)return null;
  return ['enhance',{...signatureRef(b),quote,protect}];
}

export async function prepareLesson({peers,send,wait,check,mark}){
  const seats=Array.from({length:peers.length-1},(_,i)=>i+1);
  const counts={students:seats.length,answers:0,correct:0,awarded:0,upgrades:0,spent:0,
    confirmed:0,classes:0,hidden:0,augments:0,awakenings:0,bulk:0,late:0};
  const all=phase=>peers.every(p=>p.state.room.phase===phase);
  assert.ok(all('QUIZ'));
  async function act(i,type,fields){
    const phase=peers[i].state.room.phase;
    try{return await send(i,type,fields);}
    catch(e){
      // Count only an explicit phase-boundary rejection. Never hide a lost
      // socket, missing ACK, or a receipt/choice validation error.
      if(!/단계가 변경|지금은 문제를|지금은 강화하거나/.test(e.message))throw e;
      await check(()=>peers[i].state.room.phase!==phase,3000);
      counts.late++;
      return null;
    }
  }
  await Promise.all(seats.map(async i=>{
    await wait(250+(i-1)*2500/seats.length);
    for(let n=0;n<20;n++){
      const {room,me}=peers[i].state,q=me.question;
      if(room.phase!=='QUIZ'||room.remainingMs<2400||!q)break;
      const correct=vocabulary.get(q.text);
      assert.ok(correct,'expected default bank');
      const expected=(i+n)%5!==0;
      const answer=q.answers.find(a=>(a.text===correct)===expected);
      const data=await act(i,'answer',{questionId:q.id,attemptId:q.attemptId,answerId:answer.id});
      if(!data)break;
      assert.equal(data.correct,expected);
      assert.equal(peers[i].state.me.answered,me.answered+1);
      assert.equal(peers[i].state.me.inventory.tickets,me.inventory.tickets+data.awarded);
      counts.answers++;counts.correct+=Number(data.correct);counts.awarded+=data.awarded;
      await wait(3000);
    }
  }));
  await check(()=>all('FORGE'),75000);
  mark?.('FORGE');
  const counter={ackForge:'confirmed',chooseClass:'classes',hidden:'hidden',chooseAugment:'augments',
    chooseAwakening:'awakenings',chooseBulk:'bulk',enhance:'upgrades'};
  await Promise.all(seats.map(async i=>{
    await wait(150+(i-1)*1700/seats.length);
    for(let n=0;n<32;n++){
      const state=peers[i].state;
      if(state.room.phase!=='FORGE')break;
      const action=forgeStep(state,i);
      if(!action)break;
      const [type,fields]=action;
      const data=await act(i,type,fields);
      if(!data)break;
      counts[counter[type]]++;
      const debit=fields.quote?.totalCost??0;
      if(type==='enhance')assert.equal(data.ticketCost,debit);
      assert.equal(peers[i].state.me.inventory.tickets,state.me.inventory.tickets-debit);
      counts.spent+=debit;
      await wait(2000);
    }
  }));
  await check(()=>all('ACTIVE'),75000);
  const entries=seats.map(i=>peers[i].state.me.inventory.slots[0]);
  assert.ok(entries.every(b=>signatureReady(b)&&b.classLocked),'every entrant must be ready');
  assert.equal(counts.upgrades,counts.confirmed);
  assert.equal(counts.classes,seats.length);
  const levels=entries.map(b=>1+b.level+(b.prestige??0));
  return {...counts,minLevel:Math.min(...levels),maxLevel:Math.max(...levels),
    distinctClasses:new Set(entries.map(b=>b.classId)).size};
}
