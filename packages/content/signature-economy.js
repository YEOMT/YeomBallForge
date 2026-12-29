import {BASE_TICKETS, TICKETS_PER_CORRECT, MAX_LEVEL, publicLevel, effectiveDisplayLevel} from './economy.js';
import {SIGNATURE_HIDDEN_CLASSES, SIGNATURE_META} from './signature-v3.js';
import {ensure} from '../protocol/index.js';

// Keys refer to the public TARGET level. Protected total includes the normal
// fee. The legacy (pre-Signature) schedule in economy.js is deliberately separate.
export const SIGNATURE_LEVELS=Object.freeze([
  // target, percent, normal, protected total
  [ 2, 90, 1, null],
  [ 3, 87, 1, null],
  [ 4, 84, 1, 2],
  [ 5, 81, 1, 2],
  [ 6, 78, 1, 2],
  [ 7, 75, 2, 4],
  [ 8, 72, 2, 4],
  [ 9, 69, 2, 4],
  [10, 65, 2, 4],
  [11, 60, 2, 4],
  [12, 55, 2, 5],
  [13, 50, 2, 5],
  [14, 45, 2, 5],
  [15, 40, 2, 5],
  [16, 35, 2, 5],
  [17, 25, 2, 6],
  [18, 20, 2, 6],
  [19, 15, 2, 7],
  [20, 10, 3, 8],
  [21,  8, 3, 8],
  [22,  6, 3, 8],
  [23,  4, 3, 8]
].map(([to,chancePct,normal,protectedTotal])=>Object.freeze({to,chancePct,normal,protectedTotal})));
const byTarget=Object.freeze(Object.fromEntries(SIGNATURE_LEVELS.map(row=>[row.to,row])));

// Room modifiers are independent of the forge quote and paid-ticket ledger.
const standardQuiz=Object.freeze({start:BASE_TICKETS,perCorrect:TICKETS_PER_CORRECT,multiplier:1});
const overdriveQuiz=Object.freeze({start:50,perCorrect:TICKETS_PER_CORRECT*2,multiplier:2});
export const quizTicketRules=overdrive=>overdrive===true?overdriveQuiz:standardQuiz;

export const STREAK_MILESTONES=Object.freeze([3,5,7,10]);
export const streakReward=s=>Number.isSafeInteger(s)?STREAK_MILESTONES.filter(n=>n<=s).length:0;
export const nextStreakReward=s=>STREAK_MILESTONES.find(n=>n>s)??null;
export const SIGNATURE_ECONOMY = Object.freeze({
  version:SIGNATURE_META.economyVersion,
  targetChance:Object.freeze(Object.fromEntries(SIGNATURE_LEVELS.map(row=>[row.to,row.chancePct]))),
  failurePolicy:Object.freeze({holdThrough:2,dropOneThrough:8,dropTwoThrough:10,returnTenThrough:16,maxLoss:10}),
  firstForgeSafeguard:Object.freeze({enabled:true,floor:9}),
  hiddenFromDisplayLevel:5,hiddenChance:0.04,hiddenOfferMs:30000,
  resetRefundRate:0.6
});

// This is money actually spent on this ball since its last refunded reset,
// not the student's wallet, starting grant, historical best level or other slot.
// Missing ledgers (old local practice saves) never infer a past investment.
export function signatureInvestedTickets(build) {
  const spent=build.investedTickets??0;
  ensure(Number.isSafeInteger(spent)&&spent>=0,'공의 강화권 사용 기록을 확인하세요.');
  return spent;
}
export function signatureResetRefund(build) {
  return Math.floor(signatureInvestedTickets(build)*SIGNATURE_ECONOMY.resetRefundRate);
}
export function signatureResetQuote(build){
  return {economyVersion:SIGNATURE_ECONOMY.version,slotId:build.slotId,instanceId:build.instanceId,
    generation:build.generation,buildRevision:build.revision,sourceDisplayLevel:effectiveDisplayLevel(build),
    classId:build.classId,investedTickets:signatureInvestedTickets(build),refundedTickets:signatureResetRefund(build),
    resultId:build.lastForge?.resultId??null};
}

// Level is zero-based. Use display units until after the loss and safety
// floor are resolved, including the shared 19 + 1/2/3 prestige representation.
export function signatureFailure(level,used,protect,rules=SIGNATURE_ECONOMY,prestige=0) {
  const current=effectiveDisplayLevel({level,prestige}), policy=rules.failurePolicy, safety=rules.firstForgeSafeguard;
  const drop=protect||current<=policy.holdThrough?current
    :current<=policy.dropOneThrough?current-1
    :current<=policy.dropTwoThrough?current-2
    :current<=policy.returnTenThrough?10
    :current===17?9:current-policy.maxLoss;
  const safeguard=Boolean(safety.enabled&&!used&&current>=safety.floor&&drop<safety.floor);
  return {failureLevel:Math.min(MAX_LEVEL,(safeguard?safety.floor:drop)-1),safeguard};
}

export const signatureChance=(level,prestige=0)=>SIGNATURE_ECONOMY.targetChance[effectiveDisplayLevel({level,prestige})+1]??0;

export function signatureQuote(build,protect=false) {
  const sourceLevel=build.level,targetLevel=Math.min(MAX_LEVEL,sourceLevel+1);
  const sourceDisplayLevel=effectiveDisplayLevel(build);
  const row=byTarget[sourceDisplayLevel+1];
  const totalCost=(protect?row?.protectedTotal:row?.normal)??null;
  const available=totalCost!==null;
  const {failureLevel,safeguard}=signatureFailure(sourceLevel,build.safeguardUsed,protect,SIGNATURE_ECONOMY,build.prestige);
  const investedTickets=signatureInvestedTickets(build);
  ensure(Number.isSafeInteger(investedTickets+(available?totalCost:0)),'공의 강화권 사용 기록을 확인하세요.');
  const failureRefundTickets=0;
  return {
    version:SIGNATURE_ECONOMY.version,economyVersion:SIGNATURE_ECONOMY.version,
    sourceLevel,targetLevel,sourceDisplayLevel,targetDisplayLevel:row?.to??sourceDisplayLevel,
    slotId:build.slotId??null,instanceId:build.instanceId??null,generation:build.generation,buildRevision:build.revision,
    chance:row?.chancePct??0,protect:Boolean(protect),available,attemptCost:row?.normal??0,totalCost,
    failureLevel,failureDisplayLevel:protect?sourceDisplayLevel:publicLevel(failureLevel),safeguard,safeguardUsed:Boolean(build.safeguardUsed),
    investedTickets,failureRefundTickets
  };
}

export function unitDraw(draw) {
  const value=draw();
  ensure(Number.isFinite(value)&&value>=0&&value<1,'강화 난수 범위를 확인하세요.');
  return value;
}

export function sampleClasses(pool,count,draw){
  const left=[...pool],out=[];
  ensure(left.length>=count,'선택 가능한 공이 부족합니다.');
  while(out.length<count)out.push(left.splice(Math.floor(unitDraw(draw)*left.length),1)[0]);
  return out;
}
export const HIDDEN_OFFER_SIZE=4;
export function drawHiddenOffer(draw,sample=draw){
  const first=drawHiddenClass(draw);
  return first?[first,...sampleClasses(SIGNATURE_HIDDEN_CLASSES.filter(id=>id!==first),HIDDEN_OFFER_SIZE-1,sample)]:null;
}

// A second independent draw chooses the offered identity. The first draw
// is consumed only after success on an eligible paid upgrade.
export function drawHiddenClass(draw) {
  if(unitDraw(draw)>=SIGNATURE_ECONOMY.hiddenChance)return null;
  return SIGNATURE_HIDDEN_CLASSES[Math.floor(unitDraw(draw)*SIGNATURE_HIDDEN_CLASSES.length)];
}
