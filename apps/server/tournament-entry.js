import {effectiveDisplayLevel} from '../../packages/content/economy.js';
import {SIGNATURE_META,signatureName} from '../../packages/content/signature-v3.js';
import {signatureReady,combatElement,signatureCombatFields,initialSignature,expireSignatureOffer} from '../../packages/content/signature-build.js';

// The tournament can use a resolved outcome while its animation is still
// visible. Queue admission, further forging and the owner's receipt are unchanged.
const currentRules=ball=>!!ball&&Object.keys(SIGNATURE_META).every(k=>ball[k]===SIGNATURE_META[k]);
export function entryReady(ball){return currentRules(ball)&&signatureReady({...ball,lastForge:null});}
function snapshot(ball){
  const {slotId,instanceId,generation,level,classId,ballId,path,traitId}=ball;
  return {...signatureCombatFields(ball),slotId,instanceId,generation,level,classId,ballId,
    element:combatElement(ball),path,traitId,profileId:classId,locked:true};
}
function sameBall(inv,id,ref){
  const b=inv.slots[id];
  return !!(currentRules(b)&&ref&&b.instanceId&&b.slotId===id&&b.generation===inv.generations[id]&&
    ref.slotId===id&&ref.generation===b.generation&&ref.instanceId===b.instanceId);
}
export function assignedSlot(p){
  const i=p.inventory.battleSlotId;
  return p.battleSelectionMade&&sameBall(p.inventory,i,{slotId:p.battleSelectionSlotId,
    instanceId:p.battleSelectionInstanceId,generation:p.battleSelectionGeneration})?i:null;
}
export function forgetSlot(p,id){
  if(p.completeEntries)p.completeEntries[id]=null;
  if(p.battleSelectionSlotId===id){
    p.battleSelectionMade=false;
    p.battleSelectionInstanceId=p.battleSelectionGeneration=p.battleSelectionSlotId=null;
  }
}

// Called only after an accepted transition. mutateBall installs a new copy,
// so "before" still refers to the exact build used to approve this attempt.
export function rememberEntry(p,before,after){
  p.completeEntries??=[];
  const complete=entryReady(after)?after:entryReady(before)?before:null;
  if(complete)p.completeEntries[after.slotId]=snapshot(complete);
}
export function needsChoice(ball){return Boolean(ball?.pendingChoice||ball?.hiddenOffer);}

function candidate(p,ball,id){
  if(!sameBall(p.inventory,id,ball))return null;
  if(entryReady(ball))return {ball,source:'current'};
  // An unanswered offer is declined at cutoff. Project its consequence
  // without exposing a candidate or resolving it ahead of the deadline.
  if(ball.hiddenOffer&&ball.lastForge){
    const declined=structuredClone(ball);
    expireSignatureOffer(declined,declined.hiddenOffer.expiresAt);
    if(entryReady(declined))return {ball:declined,source:'decline'};
  }
  const prev=p.completeEntries?.[id];
  if(sameBall(p.inventory,id,prev)&&prev.level>0&&entryReady(prev))return {ball:prev,source:'previous'};
  return null;
}

function selectEntry(p){
  const {slots}=p.inventory,direct=assignedSlot(p);
  const options=slots.map((ball,i)=>candidate(p,ball,i));
  const best=options.filter(Boolean).sort((a,b)=>effectiveDisplayLevel(b.ball)-effectiveDisplayLevel(a.ball)||a.ball.slotId-b.ball.slotId)[0];
  const selected=options[direct]??best;
  return selected?{...selected,automatic:selected.ball.slotId!==direct}:
    {ball:initialSignature(),source:'temporary',automatic:true};
}

export function choiceSlots(p,choiceOnly=false){
  const direct=assignedSlot(p);
  const priority=direct??(p.completeEntries?selectEntry(p).ball.slotId:p.inventory.battleSlotId);
  const due=b=>b.hiddenOffer?.expiresAt??Infinity;
  return p.inventory.slots.filter(b=>b&&(needsChoice(b)||(!choiceOnly&&b.lastForge&&!b.lastForge.acknowledged)))
    .sort((a,b)=>Number(b.slotId===priority)-Number(a.slotId===priority)||due(a)-due(b)||
      (a.lastForge?.createdAt??0)-(b.lastForge?.createdAt??0)||a.slotId-b.slotId)
    .map(b=>b.slotId);
}

function describe(p,{ball,source,automatic}){
  const id=ball.slotId??null,slotNumber=id===null?null:id+1;
  const position=slotNumber===null?'기본 공 Lv.1':slotNumber+'번 Lv.'+(effectiveDisplayLevel(ball));
  const choice=p.inventory.slots[choiceSlots(p,true)[0]];
  const type=choice?.pendingChoice;
  const decision=type==='bulk'?'최종 체급 선택':type==='awakening'?'각성 선택':type==='augment'?(choice.level===19?'초월 선택':'증강 선택'):
    type==='hidden-offer'?'히든 결정':'직업 선택';
  const reason=source==='temporary'?'완성된 공 없음':source==='previous'?'직전 완성 공':
    source==='decline'?'현재 직업 유지':automatic?'가장 높은 레벨':'직접 지정';
  const label=choice?decision+' 중 · 미선택 시 '+position:(automatic?'자동 출전':'직접 지정')+' · '+position;
  return {slotId:id,slotNumber,level:ball.level,displayLevel:effectiveDisplayLevel(ball),ballName:signatureName(ball.classId,ball.level),
    automatic,pending:Boolean(choice),reason,label};
}
export function entryPreview(p){
  return p.tournamentSelection?.preview??describe(p,selectEntry(p));
}

export function freezeEntry(p){
  const selected=selectEntry(p),{ball,automatic}=selected;
  const preview=describe(p,selected),{slotId}=preview;
  if(slotId!==null){
    const current=p.inventory.slots[slotId];
    current.locked=true;current.revision++;
  }
  p.build=snapshot(ball);
  p.inventory.battleSlotId=slotId;
  const position=slotId===null?'기본 공 Lv.1':(slotId+1)+'번 Lv.'+preview.displayLevel+(preview.displayLevel===23?' MAX':'');
  preview.label=(automatic?'자동 출전':'직접 지정')+' · '+position;
  preview.pending=false;
  p.tournamentSelection={slotId,automatic,ballId:ball.ballId,level:ball.level,...(ball.prestige?{prestige:ball.prestige}:{}),preview};
  delete p.closingIds;
}
