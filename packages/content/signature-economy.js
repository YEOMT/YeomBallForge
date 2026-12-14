import {MAX_LEVEL, publicLevel, effectiveDisplayLevel} from './economy.js';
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
  [10, 60, 2, 4],
  [11, 55, 2, 4],
  [12, 50, 2, 5],
  [13, 45, 2, 5],
  [14, 40, 2, 5],
  [15, 35, 2, 5],
  [16, 30, 2, 5],
  [17, 20, 2, 6],
  [18, 15, 2, 6],
  [19, 10, 2, 7],
  [20,  5, 3, 8],
  [21,  3, 3, 8],
  [22,  2, 3, 8]
].map(([to,chancePct,normal,protectedTotal])=>Object.freeze({to,chancePct,normal,protectedTotal})));
const byTarget=Object.freeze(Object.fromEntries(SIGNATURE_LEVELS.map(row=>[row.to,row])));

export const SIGNATURE_ECONOMY = Object.freeze({
  version:SIGNATURE_META.economyVersion,
  targetChance:Object.freeze(Object.fromEntries(SIGNATURE_LEVELS.map(row=>[row.to,row.chancePct]))),
  failurePolicy:Object.freeze({holdThrough:2,dropOneThrough:8,dropTwoThrough:10,returnTo:2}),
  firstForgeSafeguard:Object.freeze({enabled:true,floor:9}),
  hiddenFromDisplayLevel:5,hiddenChance:0.03,hiddenOfferMs:30000,changePasses:1,
  resetRefundRate:0.5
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
export const signatureDestructiveFailure=quote=>Boolean(!quote.protect&&!quote.safeguard&&
  quote.sourceDisplayLevel>=11&&quote.failureDisplayLevel===2);

export function signatureFailure(level,used,protect,rules=SIGNATURE_ECONOMY) {
  const current=publicLevel(level), policy=rules.failurePolicy, safety=rules.firstForgeSafeguard;
  const drop=protect||current<=policy.holdThrough?current
    :current<=policy.dropOneThrough?current-1
    :current<=policy.dropTwoThrough?current-2:policy.returnTo;
  const safeguard=Boolean(safety.enabled&&!used&&current>=safety.floor&&drop<safety.floor);
  return {failureLevel:(safeguard?safety.floor:drop)-1,safeguard};
}

export const signatureChance=(level,prestige=0)=>SIGNATURE_ECONOMY.targetChance[effectiveDisplayLevel({level,prestige})+1]??0;

export function signatureQuote(build,protect=false) {
  const sourceLevel=build.level,targetLevel=Math.min(MAX_LEVEL,sourceLevel+1);
  const sourceDisplayLevel=effectiveDisplayLevel(build);
  const row=byTarget[sourceDisplayLevel+1];
  const totalCost=(protect?row?.protectedTotal:row?.normal)??null;
  const available=totalCost!==null;
  const {failureLevel,safeguard}=signatureFailure(sourceLevel,build.safeguardUsed,protect);
  const investedTickets=signatureInvestedTickets(build)+(available?totalCost:0);
  ensure(Number.isSafeInteger(investedTickets),'공의 강화권 사용 기록을 확인하세요.');
  const failureRefundTickets=available&&!protect&&!safeguard&&publicLevel(sourceLevel)>=11&&publicLevel(failureLevel)===2
    ?Math.floor(investedTickets*SIGNATURE_ECONOMY.resetRefundRate):0;
  return {
    version:SIGNATURE_ECONOMY.version,economyVersion:SIGNATURE_ECONOMY.version,
    sourceLevel,targetLevel,sourceDisplayLevel,targetDisplayLevel:row?.to??sourceDisplayLevel,
    slotId:build.slotId??null,instanceId:build.instanceId??null,generation:build.generation,buildRevision:build.revision,
    chance:row?.chancePct??0,protect:Boolean(protect),available,attemptCost:row?.normal??0,totalCost,
    failureLevel,failureDisplayLevel:protect?sourceDisplayLevel:publicLevel(failureLevel),safeguard,safeguardUsed:Boolean(build.safeguardUsed),
    failureRefundTickets
  };
}

export function unitDraw(draw) {
  const value=draw();
  ensure(Number.isFinite(value)&&value>=0&&value<1,'강화 난수 범위를 확인하세요.');
  return value;
}

// A second independent draw chooses the offered identity. The first draw
// is consumed only after success on an eligible paid upgrade.
export function drawHiddenClass(draw) {
  if(unitDraw(draw)>=SIGNATURE_ECONOMY.hiddenChance)return null;
  return SIGNATURE_HIDDEN_CLASSES[Math.floor(unitDraw(draw)*SIGNATURE_HIDDEN_CLASSES.length)];
}
