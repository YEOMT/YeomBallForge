import {ensure} from '../protocol/index.js';
import {publicLevel,effectiveDisplayLevel,MAX_LEVEL,signatureElement,tierOf} from './economy.js';
import {SIGNATURE_CLASSES,SIGNATURE_META,SIGNATURE_RULESET,AUGMENT_LEVELS,signatureName,signatureFormName} from './signature-v3.js';
import {SIGNATURE_ECONOMY,signatureQuote,unitDraw,drawHiddenOffer,HIDDEN_OFFER_SIZE,sampleClasses,signatureInvestedTickets,signatureResetRefund} from './signature-economy.js';

export const signatureBuild=b=>b?.rulesetId===SIGNATURE_RULESET;
export const signatureRef=b=>({slotId:b.slotId,instanceId:b.instanceId,generation:b.generation,buildRevision:b.revision,
  ...(b.classOffer&&b.lastForge?.acknowledged?{offerId:b.classOffer.offerId}:{})});
export function validateSignatureRef(b,msg){
  ensure(signatureBuild(b)&&Object.keys(SIGNATURE_META).every(k=>b[k]===SIGNATURE_META[k]),'성장 버전이 다릅니다.');
  const ref=signatureRef(b);
  ensure(Object.keys(ref).every(k=>ref[k]===msg[k]),'공이 변경되었습니다. 현재 슬롯을 다시 확인하세요.');
}
const validClass=id=>typeof id==='string'&&Object.hasOwn(SIGNATURE_CLASSES,id);
const normalClass=id=>validClass(id)&&!SIGNATURE_CLASSES[id].hidden;
export const NORMAL_OFFER_SIZE=6;
const fixed='sig_pure_basic';
const classCandidates=Object.values(SIGNATURE_CLASSES).filter(c=>!c.hidden).map(c=>c.id);
const validPick=p=>p==='a'||p==='b'||p==='c';
const validArea=p=>p==='a'||p==='b';

function pending(b) {
  if(b.hiddenOffer)return 'hidden-offer';
  if(b.level>0&&!b.classLocked)return 'class';
  const lv=effectiveDisplayLevel(b);
  if(AUGMENT_LEVELS.includes(lv)&&!b.augmentPicks[lv])return 'augment';
  if(lv===16&&!b.awakeningPick)return 'awakening';
  if(lv===23&&!validPick(b.finalBulkPick))return 'bulk';
  return null;
}
function refresh(b) {
  b.profileId=b.classId;
  b.hidden=Boolean(SIGNATURE_CLASSES[b.classId]?.hidden);
  b.hiddenClass=b.hidden?b.classId:null;
  b.element=signatureElement(b.classId);
  b.ballId=b.formId='v3:'+b.classId+':'+publicLevel(b.level);
  b.ballName=signatureFormName(b.classId,b.level);
  b.pendingChoice=pending(b);
  return b;
}

export function initialSignature(){
  return refresh({...SIGNATURE_META,prestige:0,level:0,best:0,revision:0,classId:'basic',classLocked:false,
    augmentPicks:{},awakeningPick:null,finalBulkPick:null,hiddenOffer:null,lastForge:null,investedTickets:0,lastResetRefund:null,
    path:null,traitId:null,locked:false,storageLocked:false,safeguardUsed:false});
}
export function signatureReady(b){
  if(!signatureBuild(b)||!Number.isInteger(b.level)||b.level<0||b.level>MAX_LEVEL||
    ![0,1,2,3].includes(b.prestige??0)||(b.prestige&&b.level!==MAX_LEVEL)||
    (b.prestige===3?!validPick(b.finalBulkPick):b.finalBulkPick!=null)||
    b.pendingChoice||b.hiddenOffer||b.lastForge&&!b.lastForge.acknowledged)return false;
  if(!b.level)return b.classId==='basic'&&!b.classLocked;
  return b.classLocked&&validClass(b.classId)&&b.hidden===SIGNATURE_CLASSES[b.classId].hidden&&
    AUGMENT_LEVELS.every(lv=>lv>b.level+1||validPick(b.augmentPicks?.[lv]))&&
    (b.level<15||validArea(b.awakeningPick));
}

// Only a local practice slot may be upgraded. Recorded frames, event IDs,
// immutable receipts and server commands never enter this path.
export function migrateRetiredBomb(b,now){
  if(!signatureBuild(b)||b.classId!=='sig_bomb'||!Number.isFinite(now)||
      b.level<1||!Number.isInteger(b.level)||b.level>MAX_LEVEL||!b.augmentPicks||
      !b.classLocked||b.locked||b.lastForge&&!b.lastForge.acknowledged)return '';
  if(b.hiddenOffer){
    if(!b.lastForge||!Number.isFinite(b.hiddenOffer.expiresAt)||!expireSignatureOffer(b,now))return '';
  }
  const from=b.contentVersion;
  Object.assign(b,SIGNATURE_META,{classId:'sig_pure_basic',
    retiredClass:{id:'sig_bomb',from,at:now}});
  refresh(b);
  return '폭탄볼이 기본볼로 교체되었습니다';
}

// Local opponents and tests only. No server command accepts a preset or build.
export function signaturePreset(classId,level,pattern='abc',awakeningPick='a',prestige=0,finalBulkPick=null){
  ensure(prestige===3?validPick(finalBulkPick):finalBulkPick==null,'최종 체급 선택을 확인하세요.');
  ensure(Number.isInteger(level)&&level>=0&&level<=MAX_LEVEL&&[0,1,2,3].includes(prestige)&&(!prestige||level===MAX_LEVEL),'레벨을 확인하세요.');
  const b=initialSignature();
  if(!level)return b;
  ensure(validClass(classId)&&pattern.length&&validArea(awakeningPick),'직업과 방향을 확인하세요.');
  b.prestige=prestige;b.finalBulkPick=finalBulkPick;b.level=b.best=level;b.classId=classId;b.classLocked=true;
  AUGMENT_LEVELS.forEach((lv,i)=>{
    if(lv<=level+1){
      const pick=pattern[i%pattern.length];
      ensure(validPick(pick),'증강 방향을 확인하세요.');b.augmentPicks[lv]=pick;
    }
  });
  if(level>=15)b.awakeningPick=awakeningPick;
  return refresh(b);
}

// Resolve only live builds here. Replay readers use the recorded element as-is.
export const combatElement=b=>signatureBuild(b)?signatureElement(b.classId):b.element;

// Explicit allow-list shared by queue snapshots and tournament competitors.
// Dormant choices and forge receipts never enter a public duel or its replay.
export function signatureCombatFields(b){
  if(!signatureBuild(b))return {};
  ensure(validClass(b.classId)||b.classId==='basic'&&!b.classLocked&&(b.level===0||b.pendingChoice==='class'),'출전할 수 없는 직업입니다.');
  const augmentPicks={};
  for(const lv of AUGMENT_LEVELS)if(lv<=b.level+1)augmentPicks[lv]=b.augmentPicks[lv];
  return {...SIGNATURE_META,...(b.prestige?{prestige:b.prestige}:{}),
    ...(b.prestige===3&&validPick(b.finalBulkPick)?{finalBulkPick:b.finalBulkPick}:{}),augmentPicks,awakeningPick:b.level>=15?b.awakeningPick:null,
    hidden:b.hidden,classLocked:b.classLocked,ballName:signatureName(b.classId,b.level)};
}

export function resetSignature(b) {
  ensure(b.level>=1&&signatureReady(b)&&!b.locked&&!b.storageLocked,'공 선택과 결과 확인을 마친 뒤 초기화하세요.');
  const resultId=receiptId();
  const investedTickets=signatureInvestedTickets(b),refundedTickets=signatureResetRefund(b);
  ensure(!refundedTickets||Number.isSafeInteger(b.tickets)&&b.tickets>=0,'지갑 잔액을 확인하세요.');
  if(Object.hasOwn(b,'tickets'))ensure(Number.isSafeInteger(b.tickets+refundedTickets),'지갑 잔액을 확인하세요.');
  const keep={};
  for(const key of ['instanceId','slotId','generation','revision','tickets','funded','best','packId','safeguardUsed']){
    if(Object.hasOwn(b,key))keep[key]=b[key];
  }
  if(Object.hasOwn(keep,'tickets'))keep.tickets+=refundedTickets;
  for(const key of Object.keys(b))delete b[key];
  return refresh(Object.assign(b,initialSignature(),keep,{
    lastResetRefund:{resultId,reason:'manual',investedTickets,refundedTickets}}));
}

function chooseClass(b,classId){
  ensure(validClass(classId)&&classId!==b.classId,'다른 공을 선택하세요.');
  b.classLocked=true;b.classId=classId;
  delete b.classOffer;
  delete b.localOffer;
  refresh(b);
}

function closeOffer(b,now,decision,classId) {
  const offer=b.hiddenOffer,local=localMatches(b);
  b.lastForge.resolvedOffer={...offer,decision,resolvedAt:now};
  b.hiddenOffer=null;
  delete b.localOffer;
  if(decision!=='accepted'){
    refresh(b);
    // A final paid upgrade can first show a hidden offer, then a bulk choice.
    if(local&&b.pendingChoice==='bulk')b.localOffer=localReceipt(b,b.lastForge.version);
    return;
  }
  // Keep the original upgrade receipt immutable. The separate transition
  // closes that result id once, inside the same inventory transaction.
  b.lastForge.resolvedOffer.previousInvestment=signatureInvestedTickets(b);
  b.lastForge.resolvedOffer.refundedTickets=0;
  Object.assign(b,{level:1,prestige:0,augmentPicks:{},awakeningPick:null,finalBulkPick:null,
    investedTickets:0,lastResetRefund:null,path:null,traitId:null});
  b.lastForge.resolvedOffer.classId=classId;
  chooseClass(b,classId);
  b.lastForge.resolvedOffer.after=snapshot(b);
}
export function expireSignatureOffer(b,now) {
  if(!signatureBuild(b)||!b.hiddenOffer||now<b.hiddenOffer.expiresAt)return false;
  closeOffer(b,now,'expired');
  return true;
}

function snapshot(b){
  const {level,classId,ballId,element,ballName}=b;
  return {level,prestige:b.prestige??0,tier:tierOf(level),classId,ballId,element,ballName};
}
function receiptId(){
  // Browser practice can run from an insecure LAN origin without randomUUID.
  return Array.from(crypto.getRandomValues(new Uint32Array(4)),v=>v.toString(16).padStart(8,'0')).join('');
}
export const signatureHiddenEligible=(b,q,success)=>Boolean(success&&q.totalCost>0&&
  q.targetDisplayLevel>=SIGNATURE_ECONOMY.hiddenFromDisplayLevel&&b.classLocked&&normalClass(b.classId));
const randomCandidate=()=>crypto.getRandomValues(new Uint32Array(1))[0]/2**32;
function issueClasses(b,originResultId,now,draw,unique,prior){
  delete b.localOffer;
  const pool=classCandidates.filter(id=>id!==fixed&&!prior?.candidates.includes(id));
  b.classOffer={offerId:unique(),originResultId,createdAt:now,slotId:b.slotId,instanceId:b.instanceId,
    generation:b.generation,rerollsRemaining:prior?0:1,candidates:[fixed,...sampleClasses(pool,NORMAL_OFFER_SIZE-1,draw)]};
}
// Read the original pool before updating the local slot. A paid decision can
// outlive a roster change. Reuse its exact IDs, never an old client flag.
// Active intervals are append-only in signature-v3. The historical draw
// tables predate v3.14 and v3.15 demotions and v3.21's five additions.
const commonHidden=['gravity','gomu_pirate','muhahan','sig_one_punch','sig_warlord','sig_golden_spin'];
const legacyHidden=new Set([...commonHidden,'sig_daldong','sig_eclosion','sig_slot','sig_golden','sig_bido','sig_judge']);
const hidden314=new Set([...commonHidden,'sig_balloon','sig_vampire','sig_daldong','sig_eclosion','sig_polarity','sig_paint']);
const hidden313=new Set([...commonHidden,'sig_balloon','sig_vampire','sig_daldong','prism','hourglass',
  'sig_pendulum','sig_sporearmor','sig_twin_shadow']);
const classOrder=Object.keys(SIGNATURE_CLASSES);
function issuedGrade(id,revision){
  const end=revision>=26?50:revision>=21?45:revision===20?40:revision>=18?36:revision>=16?32:26;
  const idx=classOrder.indexOf(id);
  if(idx<0||idx>=end)return null;
  return (revision>=21?legacyHidden:revision===20?hidden314:hidden313).has(id);
}
const sameIds=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((id,i)=>id===b[i]);
const offerIds=o=>o?.candidates??(o?.classId?[o.classId]:[]);
const bound=(b,o)=>o.originResultId===b.lastForge?.resultId&&['slotId','generation','instanceId'].every(k=>o[k]===b[k]);

function localReceipt(b,version){
  return {kind:b.pendingChoice,originResultId:b.lastForge.resultId,version,slotId:b.slotId,
    generation:b.generation,instanceId:b.instanceId,classId:b.classId};
}
export function rememberPracticeOffer(b){
  const kind=b.pendingChoice,r=b.lastForge;
  delete b.localOffer;
  if(!r?.success||!r.resultId||r.level!==b.level||(r.version!=null&&r.version!==b.economyVersion)||
    (b.abilityRevision>=18&&r.version!==b.economyVersion)||(r.after&&r.after.classId!==b.classId)||
    b.locked||b.storageLocked)return;
  if(r.pendingChoice&&r.pendingChoice!==kind&&!(kind==='bulk'&&r.pendingChoice==='hidden-offer'&&
    ['declined','expired'].includes(r.resolvedOffer?.decision)))return;
  const local=localReceipt(b,b.economyVersion);
  if(kind==='bulk'&&b.abilityRevision>=15&&r.version===b.economyVersion&&r.displayLevel===23){
    b.localOffer=local;return;
  }
  const rare=kind==='hidden-offer',o=rare?b.hiddenOffer:b.classOffer,ids=offerIds(o);
  if(!o?.offerId||!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>!validClass(id)))return;
  if(!rare&&o.rerollsRemaining===1&&r.immutableCandidates?.classes&&!sameIds(r.immutableCandidates.classes,ids))return;
  const oldSingle=rare&&ids.length===1&&o.originResultId==null&&o.classId===ids[0];
  if(!oldSingle&&!bound(b,o))return;
  if(rare){
    if(!b.classLocked||!validClass(b.classId)||![1,3].includes(ids.length)||!Number.isFinite(o.expiresAt)||
      issuedGrade(b.classId,b.abilityRevision)!==false||!ids.every(id=>issuedGrade(id,b.abilityRevision)===true))return;
  }else if(kind!=='class'||b.level!==1||b.classLocked||b.classId!=='basic'||![5,6].includes(ids.length)||
    ids[0]!==fixed||![0,1].includes(o.rerollsRemaining)||ids.some(id=>issuedGrade(id,b.abilityRevision)!==false))return;
  b.localOffer={...local,offerId:o.offerId,candidates:[...ids]};
}
function localMatches(b){
  const m=b.localOffer,r=b.lastForge;
  if(!m||!r||!bound(b,m)||m.classId!==b.classId||m.kind!==b.pendingChoice||
    (r.version!=null&&m.version!==r.version))return false;
  if(m.kind==='bulk')return r.version===m.version;
  const o=m.kind==='class'?b.classOffer:b.hiddenOffer;
  return !!o&&m.offerId===o.offerId&&sameIds(m.candidates,offerIds(o));
}
// The server always passes local=false. Only the local practice path and
// display code may read an already validated historical decision.
export function offeredClasses(b,local=false){
  const rare=b.pendingChoice==='hidden-offer',o=rare?b.hiddenOffer:b.classOffer,ids=offerIds(o);
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!validClass(id)))return [];
  if(local&&localMatches(b))return ids;
  if(local&&b.classId==='sig_bomb'&&rare&&ids.length===1&&hidden313.has(ids[0]))return ids;
  return ids.every(id=>SIGNATURE_CLASSES[id].hidden===rare)?ids:[];
}

export function resumeOffers(b,now,draw){
  if(!signatureBuild(b)||b.classId==='sig_bomb'||b.locked||b.storageLocked)return;
  if(b.classLocked&&validClass(b.classId)){
    b.hidden=SIGNATURE_CLASSES[b.classId].hidden;
    b.hiddenClass=b.hidden?b.classId:null;
  }
  const compatible=localMatches(b);
  if(b.hiddenOffer&&!compatible&&(b.hidden||offeredClasses(b).length!==HIDDEN_OFFER_SIZE)){
    if(b.lastForge)closeOffer(b,now,'expired');
    else {b.hiddenOffer=null;refresh(b);}
  }
  const pool=b.classOffer?.candidates;
  if(b.classOffer&&!compatible&&(!Array.isArray(pool)||![NORMAL_OFFER_SIZE,5].includes(pool.length)||
    pool[0]!==fixed||!offeredClasses(b).length))delete b.classOffer;
  if(b.resetChoiceId&&b.pendingChoice==='class'){
    delete b.resetChoiceId;
    b.level=0;refresh(b);
  }else if(b.pendingChoice==='class'&&!b.classOffer&&b.lastForge?.success){
    issueClasses(b,b.lastForge.resultId,now,draw,receiptId);
    b.lastForge.immutableCandidates=signatureCandidates(b);
  }
  if(b.hiddenOffer?.classId&&!b.hiddenOffer.candidates)b.hiddenOffer.candidates=[b.hiddenOffer.classId];
}
function forge(b,msg,now,{draw,hiddenDraw=draw,candidateDraw=randomCandidate,unique=receiptId}){
  ensure(signatureReady(b),'먼저 결과 확인과 공 선택을 마치세요.');
  ensure(typeof msg.protect==='boolean'&&msg.buyMissing===undefined,'강화 방식을 확인하세요.');
  const q=signatureQuote(b,msg.protect);
  ensure(q.available,'현재 레벨에서 사용할 수 없는 강화입니다.');
  ensure(q.version===b.economyVersion&&msg.quote&&Object.keys(q).every(k=>msg.quote[k]===q[k]),'최신 강화 견적을 확인하세요. 새로고침 후 다시 선택해 주세요.');
  ensure(Number.isSafeInteger(b.tickets)&&b.tickets>=q.totalCost,'강화권이 부족합니다.');
  const success=unitDraw(draw)<q.chance/100;
  const eligible=signatureHiddenEligible(b,q,success);
  const offered=eligible?drawHiddenOffer(hiddenDraw,candidateDraw):null;
  const before=snapshot(b),resultId=unique();
  const level=success?q.targetLevel:q.failureLevel;
  const investedTickets=signatureInvestedTickets(b)+q.totalCost;
  const readyAt=now+(success&&[16,20].includes(q.targetDisplayLevel)?750:400);
  const offer=offered?{offerId:unique(),originResultId:resultId,slotId:b.slotId,generation:b.generation,
    instanceId:b.instanceId,candidates:offered,createdAt:now,expiresAt:readyAt+SIGNATURE_ECONOMY.hiddenOfferMs}:null;
  b.tickets-=q.totalCost;b.level=level;b.best=Math.max(b.best,level);
  b.prestige=Math.max(0,(success?q.targetDisplayLevel:q.failureDisplayLevel)-20);
  b.investedTickets=investedTickets;
  b.lastResetRefund=null;
  b.safeguardUsed ||= !success&&q.safeguard;
  b.hiddenOffer=offer;
  if(success&&before.level===0&&!b.classLocked)issueClasses(b,resultId,now,candidateDraw,unique);
  refresh(b);
  const record={version:q.version,commandId:msg.commandId,resultId,before,after:snapshot(b),
    previous:q.sourceLevel,level,previousTier:tierOf(q.sourceLevel),tier:tierOf(level),
    success,protect:q.protect,protected:!success&&q.protect,reset:false,safeguard:!success&&q.safeguard,
    chanceApplied:q.chance,sourceDisplayLevel:q.sourceDisplayLevel,prestige:b.prestige,displayLevel:effectiveDisplayLevel(b),
    quote:q,ticketCost:q.totalCost,refundedTickets:0,refundBaseTickets:0,refundReason:null,
    walletAfter:{tickets:b.tickets},createdAt:now,readyAt,acknowledged:false,
    pendingChoice:b.pendingChoice,immutableCandidates:signatureCandidates(b)};
  b.lastForge=structuredClone(record);
  return record;
}

export function signatureCandidates(b){
  if(b.pendingChoice==='class')return {classes:[...(b.classOffer?.candidates??[])]};
  if(b.pendingChoice==='augment'||b.pendingChoice==='bulk')return {picks:['a','b','c']};
  if(b.pendingChoice==='awakening')return {picks:['a','b']};
  // The hidden identity belongs only to this student's acknowledged offer.
  return {};
}

// The private offer is revealed to its owner only after the receipt is seen.
// Keep the server-side decision record out of both live and practice views.
export function signatureOwnerView(build){
  const visible=structuredClone(build);
  delete visible.changePasses;
  if(!visible.lastForge?.acknowledged){visible.hiddenOffer=null;delete visible.localOffer;}
  if(visible.lastForge)delete visible.lastForge.resolvedOffer;
  return visible;
}

// Called inside mutateBall, which validates and commits one isolated copy.
// RNG, time and identifiers are injected by the authority, never by packets.
export function signatureAction(b,msg,now,options={}){
  validateSignatureRef(b,msg);
  ensure((msg.type==='chooseClass'||msg.type==='hidden'||msg.classId===undefined)&&
    ['localOffer','practice','retiredPractice','candidates','classOffer','hiddenOffer','rerollsRemaining','level','prestige','displayLevel','success','hiddenClass','hiddenChance','rng','chance','augmentPicks','awakeningPick','finalBulkPick',
      'investedTickets','refundedTickets','lastResetRefund','resetChoiceId','changePasses','failureRefundTickets','refundBaseTickets']
      .every(k=>msg[k]===undefined),'강화 결과와 공 정보는 서버에서 결정합니다.');
  ensure(!b.locked&&!b.storageLocked,'출전·보관 잠금을 먼저 해제하세요.');
  const receipt=b.lastForge;
  if(msg.type==='enhance'){
    ensure(options.allowNew!==false,'정리 시간에는 새 강화가 불가능합니다.');
    return forge(b,msg,now,options);
  }
  ensure(receipt&&receipt.resultId===msg.resultId&&receipt.level===b.level&&(receipt.prestige??0)===(b.prestige??0),'해당 강화 결과가 없습니다.');
  if(msg.type==='ackForge'){
    ensure(!receipt.acknowledged&&now>=receipt.readyAt,'강화 결과를 확인하세요.');
    receipt.acknowledged=true;
    return {resultId:receipt.resultId,acknowledged:true};
  }
  ensure(receipt.acknowledged&&receipt.success&&pending(b)===b.pendingChoice,'강화 결과부터 확인하세요.');
  const local=options.practice===true&&localMatches(b);
  switch(b.pendingChoice){
    case 'class': {
      const offer=b.classOffer;
      ensure(offer&&offer.offerId===msg.offerId&&offer.originResultId===receipt.resultId&&b.level===1&&
        ['slotId','generation','instanceId'].every(k=>offer[k]===b[k]),'현재 공의 제안을 다시 확인하세요.');
      if(msg.type==='rerollClass'){
        ensure(offer.rerollsRemaining===1,'다시 뽑기는 한 번만 가능합니다.');
        issueClasses(b,receipt.resultId,now,options.candidateDraw??randomCandidate,options.unique??receiptId,offer);
        break;
      }
      ensure(msg.type==='chooseClass'&&offeredClasses(b,local).includes(msg.classId),'현재 후보 중 일반 공을 선택하세요.');
      chooseClass(b,msg.classId);break;
    }
    case 'hidden-offer': {
      const offer=b.hiddenOffer;
      const retired=options.retiredPractice===true&&b.classId==='sig_bomb';
      const ids=offeredClasses(b,local||retired);
      ensure(offer&&(bound(b,offer)||(local||retired)&&offer.originResultId==null&&ids.length===1)&&
        msg.type==='hidden'&&msg.offerId===offer.offerId&&typeof msg.accept==='boolean'&&now<offer.expiresAt&&
        ids.length&&(local||retired||ids.length===HIDDEN_OFFER_SIZE&&!b.hidden&&normalClass(b.classId))&&
        (msg.accept?ids.includes(msg.classId):msg.classId===undefined),'유효한 히든 제안이 없습니다.');
      closeOffer(b,now,msg.accept?'accepted':'declined',msg.classId);break;
    }
    case 'augment':
      ensure(msg.type==='chooseAugment'&&validPick(msg.pick),'증강 방향 하나를 선택하세요.');
      b.augmentPicks[publicLevel(b.level)]=msg.pick;refresh(b);break;
    case 'bulk':
      ensure(msg.type==='chooseBulk'&&validPick(msg.pick)&&b.prestige===3&&b.finalBulkPick==null&&
        (local||receipt.version===SIGNATURE_ECONOMY.version)&&receipt.displayLevel===23,'최종 체급 하나를 선택하세요.');
      delete b.localOffer;b.finalBulkPick=msg.pick;refresh(b);break;
    case 'awakening':
      ensure(msg.type==='chooseAwakening'&&validArea(msg.pick),'영역 하나를 선택하세요.');
      b.awakeningPick=msg.pick;refresh(b);break;
    default:ensure(false,'결정할 항목이 없습니다.');
  }
  return {resultId:receipt.resultId,ready:signatureReady(b),walletAfter:{tickets:b.tickets}};
}
