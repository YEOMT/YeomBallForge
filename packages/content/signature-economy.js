import {MAX_LEVEL, publicLevel, normalCost, protectedCost, nextChance} from './economy.js';
import {SIGNATURE_HIDDEN_CLASSES, SIGNATURE_META} from './signature-v3.js';
import {ensure} from '../protocol/index.js';

// Clear Play policies apply to signature-v3 only. Do not infer them from the
// presence of a class or from a client-supplied percentage.
export const SIGNATURE_ECONOMY = Object.freeze({
  version:SIGNATURE_META.economyVersion,
  targetChance:Object.freeze({17:25,18:20,19:10,20:4}),
  failurePolicy:Object.freeze({holdThrough:2,dropOneThrough:8,dropTwoThrough:10,returnTo:2}),
  firstForgeSafeguard:Object.freeze({enabled:true,floor:9}),
  hiddenFromDisplayLevel:5,hiddenChance:0.04,hiddenOfferMs:30000,changePasses:1
});

export function signatureFailure(level,used,protect,rules=SIGNATURE_ECONOMY) {
  const current=publicLevel(level), policy=rules.failurePolicy, safety=rules.firstForgeSafeguard;
  const drop=protect||current<=policy.holdThrough?current
    :current<=policy.dropOneThrough?current-1
    :current<=policy.dropTwoThrough?current-2:policy.returnTo;
  const safeguard=Boolean(safety.enabled&&!used&&current>=safety.floor&&drop<safety.floor);
  return {failureLevel:(safeguard?safety.floor:drop)-1,safeguard};
}

export const signatureChance=level=>SIGNATURE_ECONOMY.targetChance[publicLevel(level)+1]??nextChance(level);

export function signatureQuote(build,protect=false) {
  const sourceLevel=build.level,targetLevel=Math.min(MAX_LEVEL,sourceLevel+1);
  const available=sourceLevel<MAX_LEVEL&&(!protect||sourceLevel>=2&&protectedCost(sourceLevel)!==null);
  const {failureLevel,safeguard}=signatureFailure(sourceLevel,build.safeguardUsed,protect);
  return {
    version:SIGNATURE_ECONOMY.version,economyVersion:SIGNATURE_ECONOMY.version,
    sourceLevel,targetLevel,sourceDisplayLevel:publicLevel(sourceLevel),targetDisplayLevel:publicLevel(targetLevel),
    slotId:build.slotId??null,instanceId:build.instanceId??null,generation:build.generation,buildRevision:build.revision,
    chance:signatureChance(sourceLevel),protect:Boolean(protect),available,attemptCost:normalCost(sourceLevel),
    totalCost:available?(protect?protectedCost(sourceLevel):normalCost(sourceLevel)):null,
    failureLevel,failureDisplayLevel:publicLevel(failureLevel),safeguard,safeguardUsed:Boolean(build.safeguardUsed)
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
