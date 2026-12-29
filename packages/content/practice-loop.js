import {SIGNATURE_META,SIGNATURE_CLASSES,signatureFormName} from './signature-v3.js';
import {placementRating} from './league.js';
import {streakReward} from './signature-economy.js';
import {effectiveDisplayLevel,TICKETS_PER_CORRECT,signatureElement} from './economy.js';
import {rememberPracticeOffer,resumeOffers,signatureAction,signatureRef,signatureBuild,signatureOwnerView,expireSignatureOffer} from './signature-build.js';
import {createInventory,fundInventory,inventoryBuild,mutateBall,ensureInventoryCore,INVENTORY_SLOTS} from './inventory.js';
import {enhance,validateForgeQuote,forgeResultDelay,choosePath,chooseBall,chooseTrait,resolveHidden,finalizeBuild} from './forge.js';
import {ensure,PREPARATION} from '../protocol/index.js';

// Explicitly noncompetitive, in-memory practice. Answer keys are deliberately
// local here; this module never submits wins, rewards or Elo to the real room.
const shuffled=(values,draw)=>{
  const result=[...values];
  for(let i=result.length-1;i>0;i--){const value=draw();ensure(Number.isFinite(value)&&value>=0&&value<1,'연습 난수를 확인하세요.');const j=Math.floor(value*(i+1));[result[i],result[j]]=[result[j],result[i]];}
  return result;
};
export function createPracticeLesson(questions,prefix='practice',{now=0,draw=Math.random,freeMs=900000,rulesetId='legacy-v2'}={}) {
  ensure(Array.isArray(questions)&&questions.length>0,'연습 문항이 필요합니다.');
  ensure(Number.isFinite(now)&&Number.isFinite(freeMs)&&freeMs>=300000&&freeMs<=1800000,'연습 시간을 확인하세요.');
  ensure(questions.every(q=>typeof q[0]==='string'&&Array.isArray(q[1])&&q[1].length>=2&&Number.isInteger(q[2])&&q[2]>=0&&q[2]<q[1].length),'연습 문항 형식을 확인하세요.');
  const inventory=createInventory(prefix,rulesetId);fundInventory(inventory);
  return {phase:'QUIZ',phaseStartedAt:now,deadline:now+PREPARATION.quizMs,freeMs,clockAt:now,draw,
    questionOrder:shuffled(questions.map((_,i)=>i),draw),inventory,questions,correct:0,answered:0,serial:0,forgeSerial:0,
    initialAnswered:0,initialCorrect:0,initialCount:questions.length,seeded:false,
    current:null,answers:{},history:[],ledger:questions.map(()=>({lastAt:null,lastOrdinal:-1})),receipts:{}};
}
function startPracticeForge(lesson,at){
  lesson.phase='FORGE';lesson.phaseStartedAt=at;lesson.deadline=at+PREPARATION.forgeMs;}
function finalizePracticeInventory(lesson){
  ensureInventoryCore(lesson.inventory);
  // V3 never picks a class on behalf of a student at a phase boundary.
  if(signatureBuild(lesson.inventory))return;
  for(let slotId=0;slotId<INVENTORY_SLOTS;slotId++){
    const ball=lesson.inventory.slots[slotId];
    if(!ball||ball.locked)continue;
    mutateBall(lesson.inventory,slotId,b=>{if(b.lastForge)Object.assign(b.lastForge,{acknowledged:true,automatic:true});finalizeBuild(b);});
    if(lesson.receipts[slotId])Object.assign(lesson.receipts[slotId],{acknowledged:true,automatic:true});
  }
}
// The only resumable growth state is the private, in-memory practice lesson.
// Reissue combat metadata only. Never upgrade a packet, a frozen loadout,
// a running match or a replay. Receipts and hidden offers keep their clocks.
function resumePracticeSlot(b,now){
  const previous=b?.abilityRevision===28&&['3.23.0','3.24.0'].includes(b.buildVersion)?b.buildVersion:b?.abilityRevision===27?'3.22.0':b?.abilityRevision===26?'3.21.0':b?.abilityRevision===25&&['3.18.0','3.19.0','3.20.0'].includes(b.buildVersion)
    ?b.buildVersion:b?.abilityRevision===24?'3.17.0':b?.abilityRevision===23?'3.16.1':b?.abilityRevision===22?'3.16.0':b?.abilityRevision===21?'3.15.0':b?.abilityRevision===20?'3.14.0':b?.abilityRevision===19?'3.13.2':b?.abilityRevision===18?'3.13.0':b?.abilityRevision===17&&['3.12.0','3.11.1'].includes(b.buildVersion)?b.buildVersion:b?.abilityRevision===16?'3.11.0':b?.abilityRevision===15?'3.10.0':b?.abilityRevision===14?'3.9.5':b?.abilityRevision===13?'3.9.4':b?.abilityRevision===12?'3.9.3':b?.abilityRevision===11?'3.9.2':null;
  if(!previous||!signatureBuild(b)||b.locked||b.storageLocked||
    b.buildVersion!==previous||b.contentVersion!==previous||b.combatVersion!==(previous==='3.12.0'?'3.11.1':previous)||
    b.economyVersion!==(b.abilityRevision===28?'signature-economy-v3.23.0':b.abilityRevision>=25?'signature-economy-v3.18.0':b.abilityRevision>=21?'signature-economy-v3.15.0':b.abilityRevision===20?'signature-economy-v3.14.0':b.abilityRevision>=18?'signature-economy-v3.13.0':b.abilityRevision>=16?'signature-economy-v3.11.0':b.abilityRevision===15?'signature-economy-v3.10.0':b.abilityRevision>=13?'signature-economy-v3.9.4':'signature-economy-v3.9.2')||
    (b.classId!=='basic'&&!Object.hasOwn(SIGNATURE_CLASSES,b.classId)))return;
  rememberPracticeOffer(b);
  if(SIGNATURE_CLASSES[b.classId]?.fixedName)b.ballName=signatureFormName(b.classId,b.level);
  Object.assign(b,SIGNATURE_META,{element:signatureElement(b.classId)});
  resumeOffers(b,now,Math.random);
}

export function tickPracticeLesson(lesson,now){
  ensure(Number.isFinite(now)&&now>=lesson.clockAt,'연습 시계를 확인하세요.');lesson.clockAt=now;
  if(signatureBuild(lesson.inventory))for(const b of lesson.inventory.slots)resumePracticeSlot(b,now);
  for(const b of lesson.inventory.slots)if(signatureBuild(b)&&!b.locked&&!b.storageLocked&&
    (b.classId==='sig_bomb'||b.abilityRevision===SIGNATURE_META.abilityRevision)&&b.hiddenOffer&&now>=b.hiddenOffer.expiresAt)
    mutateBall(lesson.inventory,b.slotId,copy=>expireSignatureOffer(copy,now));
  if(lesson.phase==='QUIZ'&&now>=lesson.deadline)startPracticeForge(lesson,lesson.deadline);
  if(lesson.phase==='FORGE'&&now>=lesson.deadline){
    finalizePracticeInventory(lesson);
    const best=lesson.inventory.slots.filter(Boolean).sort((a,b)=>effectiveDisplayLevel(b)-effectiveDisplayLevel(a)||a.slotId-b.slotId)[0];
    lesson.initialLevel=effectiveDisplayLevel(best);lesson.initialRating=placementRating(lesson.initialLevel,signatureBuild(lesson.inventory));lesson.initialRank=1;
    lesson.initialSnapshot=structuredClone(best);lesson.seeded=true;
    lesson.phase='ACTIVE';lesson.phaseStartedAt=lesson.deadline;lesson.deadline+=lesson.freeMs;
  }
  if(lesson.phase==='ACTIVE'&&now>=lesson.deadline){lesson.phase='DRAINING';lesson.phaseStartedAt=lesson.deadline;}
  return lesson.phase;
}
export function practiceEligibility(lesson,index,now) {
  const entry=lesson.ledger[index];if(entry.lastAt===null)return {eligible:true,at:now,otherRequired:0,otherAnswered:0};
  const required=Math.min(4,lesson.questions.length-1);
  const others=new Set(lesson.history.slice(entry.lastOrdinal+1).filter(id=>id!==index)).size;
  return {eligible:now>=entry.lastAt+90000&&others>=required,at:entry.lastAt+90000,otherRequired:required,otherAnswered:others};
}
export function practiceQuestion(lesson,now,advance=false) {
  tickPracticeLesson(lesson,now);
  if(!['QUIZ','ACTIVE'].includes(lesson.phase))return null;
  if(lesson.current&&!advance)return lesson.current;
  if(lesson.current&&!lesson.current.result)return lesson.current;
  lesson.current=null;
  let index=lesson.questionOrder.find(i=>lesson.ledger[i].lastAt===null);
  if(index===undefined&&lesson.phase==='ACTIVE')index=lesson.questionOrder.find(i=>practiceEligibility(lesson,i,now).eligible);
  if(index===undefined)return null;
  const [text,answers]=lesson.questions[index];
  const answerOrder=shuffled(answers.map((_,i)=>i),lesson.draw);
  lesson.current={index,attemptId:`practice-question-${++lesson.serial}`,text,answers:answerOrder.map(i=>answers[i]),answerOrder,result:null};
  return lesson.current;
}
export function practiceAnswer(lesson,attemptId,answer,now) {
  tickPracticeLesson(lesson,now);
  if(lesson.answers[attemptId])return lesson.answers[attemptId];
  ensure(['QUIZ','ACTIVE'].includes(lesson.phase),'지금은 문제 풀이 시간이 아닙니다.');
  const current=lesson.current;
  ensure(current&&current.attemptId===attemptId&&!current.result,'현재 연습 문항을 확인하세요.');
  ensure(Number.isInteger(answer)&&answer>=0&&answer<current.answers.length,'답안을 선택하세요.');
  const q=lesson.questions[current.index],correct=current.answerOrder[answer]===q[2];
  const local=signatureBuild(lesson.inventory);
  if(local)lesson.quizStreak=correct?(lesson.quizStreak??0)+1:0;
  const bonus=local?streakReward(lesson.quizStreak):0;
  const result={attemptId,correct,answer,correctAnswer:current.answerOrder.indexOf(q[2]),explanation:q[3],
    ticketsAwarded:correct?TICKETS_PER_CORRECT+bonus:0,...(local?{streak:lesson.quizStreak,streakBonus:bonus}:{})};
  lesson.history.push(current.index);lesson.ledger[current.index]={lastAt:now,lastOrdinal:lesson.history.length-1};
  lesson.answered++;if(correct){lesson.correct++;lesson.inventory.tickets+=result.ticketsAwarded;}
  current.result=result;lesson.answers[attemptId]=result;
  if(lesson.phase==='QUIZ'){lesson.initialAnswered++;if(correct)lesson.initialCorrect++;if(lesson.initialAnswered===lesson.initialCount)startPracticeForge(lesson,now);}
  return result;
}
export function practiceReceipt(lesson,slotId=lesson.inventory.selectedSlotId) {
  return signatureBuild(lesson.inventory)?lesson.inventory.slots[slotId]?.lastForge||null:lesson.receipts[slotId]||null;
}
function applyLocal(lesson,slotId,msg,now,draw=lesson.draw){
  ensure(['FORGE','ACTIVE','DRAINING'].includes(lesson.phase),'지금은 연습 강화 시간이 아닙니다.');
  return mutateBall(lesson.inventory,slotId,b=>{
    // Only the local owner can finish the two pending decisions on a retired
    // slot. Leave its old version intact until conversion or explicit transfer.
    const settle=b.classId==='sig_bomb'&&['ackForge','hidden'].includes(msg.type);
    const draft=settle?{...b,...SIGNATURE_META}:b;
    const result=signatureAction(draft,{
      ...signatureRef(b),resultId:b.lastForge?.resultId,...msg,commandId:'practice-'+(++lesson.forgeSerial)
    },now,{draw,practice:true,retiredPractice:settle,candidateDraw:lesson.candidateDraw,allowNew:lesson.phase!=='DRAINING'});
    if(settle){
      if(draft.classId==='sig_bomb')for(const k of Object.keys(SIGNATURE_META))draft[k]=b[k];
      Object.assign(b,draft);
    }
    return result;
  });
}
export function acknowledgePracticeForge(lesson,slotId,resultId,now) {
  tickPracticeLesson(lesson,now);
  const receipt=practiceReceipt(lesson,slotId);
  ensure(receipt&&receipt.resultId===resultId,'강화 결과를 확인하세요.');
  ensure(receipt.acknowledged||now>=receipt.readyAt,'강화 결과가 표시된 뒤 확인하세요.');
  if(signatureBuild(lesson.inventory)){
    if(!receipt.acknowledged)applyLocal(lesson,slotId,{type:'ackForge',resultId},now);
    return practiceReceipt(lesson,slotId);
  }
  receipt.acknowledged=true;return receipt;
}
export function practiceForge(lesson,slotId,action,value,now,draw=lesson.draw) {
  tickPracticeLesson(lesson,now);
  if(signatureBuild(lesson.inventory)){
    const enhance=action==='enhance'||action==='protectedEnhance';
    const msg=enhance?{type:'enhance',protect:action==='protectedEnhance',quote:value.quote}:{...value,type:action};
    return applyLocal(lesson,slotId,msg,now,draw);
  }
  const previous=practiceReceipt(lesson,slotId);
  const selection=['choosePath','chooseBall','hidden','chooseTrait'].includes(action);
  ensure(['FORGE','ACTIVE'].includes(lesson.phase)||(lesson.phase==='DRAINING'&&selection&&previous),'지금은 신규 강화를 할 수 없습니다.');
  if(lesson.phase==='DRAINING'){
    const b=inventoryBuild(lesson.inventory,slotId),hiddenPending=Boolean(b.hiddenOffer&&b.hiddenDecision===null);
    ensure(previous.instanceId===b.instanceId&&previous.resultId===b.lastForge?.resultId,'종료 정리 중에는 승인된 공의 선택만 마칠 수 있습니다.');
    const remaining={choosePath:b.pendingChoice&&!b.path,chooseBall:b.pendingChoice,hidden:!b.pendingChoice&&hiddenPending,chooseTrait:b.pendingTrait&&!b.pendingChoice&&!hiddenPending};
    ensure(remaining[action],'종료 정리 중에는 아직 남은 선택만 마칠 수 있습니다.');
  }
  ensure(!previous||previous.acknowledged,'강화 결과부터 확인하세요.');
  let result;
  result=mutateBall(lesson.inventory,slotId,b=>{
    if(action==='enhance'||action==='protectedEnhance'){
      const protect=action==='protectedEnhance';validateForgeQuote(b,value?.quote,protect);
      return enhance(b,draw,draw,{protect,quote:value.quote});
    }
    if(action==='choosePath')return choosePath(b,value);
    if(action==='chooseBall')return chooseBall(b,value);
    if(action==='chooseTrait')return chooseTrait(b,value);
    if(action==='hidden')return resolveHidden(b,value===true||value==='yes');
    throw new Error('지원하지 않는 연습 강화 명령입니다.');
  });
  if(action==='enhance'||action==='protectedEnhance'){
    const receipt={...result,instanceId:lesson.inventory.slots[slotId].instanceId,resultId:`practice-forge-${++lesson.forgeSerial}`,acknowledged:false,readyAt:now+forgeResultDelay(result)};
    lesson.inventory.slots[slotId].lastForge=receipt;
    lesson.receipts[slotId]=receipt;return receipt;
  }
  return result;
}
export function practiceForgeView(lesson,slotId=lesson.inventory.selectedSlotId) {
  const b=inventoryBuild(lesson.inventory,slotId);
  if(signatureBuild(b)){
    const view=signatureOwnerView(b);
    return {...view,correct:lesson.correct,pendingForge:view.lastForge};
  }
  return {...b,correct:lesson.correct,pendingForge:practiceReceipt(lesson,slotId)};
}
export function finishPracticeLesson(lesson) {
  finalizePracticeInventory(lesson);
  lesson.phase='RESULTS';
}
