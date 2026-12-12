import { BASE_TICKETS, TICKETS_PER_CORRECT, MAX_LEVEL, PATH_UNLOCK_LEVEL, CHOICE_LEVEL, nextChance, HIDDEN_CHANCE, HIDDEN_CLASSES, DEFAULT_PATH, tierOf, ECONOMY_VERSION, failedLevel, normalCost, protectedCost, publicLevel } from './economy.js';
import { PATHS, getBall, getBallChoices, classPath } from './balls.js';
import { compatibleTraits, traitCompatible } from './traits.js';
import {packPaths} from './packs.js';
import {signatureBuild,signatureReady,resetSignature,signatureCandidates} from './signature-build.js';
import {signatureQuote} from './signature-economy.js';
import { ensure } from '../protocol/index.js';

// Production supplies crypto draws. Practice uses these same transitions.
// Command IDs, de-duplication and success acknowledgement belong to the room.
export function initialBuild() {
  return { level: 0, best: 0, tickets: 0, revision:0,element: 'neutral',
    classId: 'basic', profileId: 'basic', ballId: 'core-20', formId: 'core-20', path: null,
    pendingChoice: false, choiceHistory: {}, classChosen: false, awakeningRolled: false,
    hiddenOffer: null, hiddenClass: null, hiddenDecision: null, funded: false, locked: false,
    storageLocked: false, traitId: null, traitPreference: null, pendingTrait: false,
    economyVersion: ECONOMY_VERSION, buildVersion: '2.5.0', packId:'all' };
}
export function fundBuild(build, correct) {
  ensure(Number.isInteger(correct) && correct >= 0 && correct <= 20, '정답 수를 확인하세요.');
  if (!build.funded) {
    build.tickets = BASE_TICKETS + correct * TICKETS_PER_CORRECT;
    build.funded = true;
  }
  return build.tickets;
}
const hiddenPending = build => Boolean(build.hiddenOffer && build.hiddenDecision === null);
export const choicePending = build => Boolean(build.pendingChoice || hiddenPending(build) || build.pendingTrait);
function editable(build) {
  ensure(!build.locked, '대기열 또는 경기 중인 공은 변경할 수 없습니다.');
  ensure(!build.storageLocked, '보관 잠금을 먼저 해제하세요.');
}
function syncTrait(build) {
  if (build.level < PATH_UNLOCK_LEVEL || build.traitsEnabled === false) {
    build.traitId = null; build.pendingTrait = false; return;
  }
  // Resolve the final (possibly hidden) profile before asking for a trait once.
  if (build.pendingChoice || hiddenPending(build)) { build.pendingTrait = false; return; }
  if (!traitCompatible(build, build.traitId)) build.traitId = null;
  build.pendingTrait = !build.traitId;
}
function applyBall(build, ball) {
  ensure(ball && ball.tier === tierOf(build.level), '현재 레벨의 공을 확인하세요.');
  build.ballId = ball.id; build.formId = ball.id;
  build.classId = ball.classId; build.profileId = ball.classId;
  build.element = ball.hidden ? PATHS[build.path]?.element ?? 'neutral' : ball.element;
  build.pendingChoice = false;
  build.classChosen = build.level >= PATH_UNLOCK_LEVEL && Boolean(build.path);
  build.choiceHistory ??= {};
  build.choiceHistory[ball.tier] = ball.id;
  syncTrait(build);
}
function restoreCurrentTier(build) {
  const tier = tierOf(build.level);
  if (tier >= 19) return applyBall(build, getBall('core-' + tier));
  const candidates = getBallChoices({ ...build, pendingChoice: true });
  const available = candidates.find(b => b.id === build.choiceHistory?.[tier]);
  // A migrated build missing history gets the first legal versioned candidate.
  ensure(available || candidates.length, '현재 레벨의 공을 복원할 수 없습니다.');
  applyBall(build, available || candidates[0]);
}
export function resetBuild(build) {
  editable(build);
  if(signatureBuild(build))return resetSignature(build);
  const keep = {};
  for (const key of ['instanceId','ownerId','slotId','generation','revision','tickets','funded','best','awakeningRolled','traitsEnabled','packId','discovered']) {
    if (Object.hasOwn(build, key)) keep[key] = build[key];
  }
  keep.traitPreference = build.traitId || build.traitPreference || null;
  // The first-T10 ledger and discoveries survive; hidden power does not.
  for (const key of Object.keys(build)) delete build[key];
  Object.assign(build, initialBuild(), keep);
  return build;
}
export function forgeQuote(build, protect = false) {
  if(signatureBuild(build))return signatureQuote(build,protect);
  const sourceLevel=build.level,targetLevel=Math.min(MAX_LEVEL,sourceLevel+1);
  const available=sourceLevel<MAX_LEVEL&&(!protect||protectedCost(sourceLevel)!==null);
  const failureLevel=protect?sourceLevel:failedLevel(sourceLevel);
  return {version:ECONOMY_VERSION,economyVersion:ECONOMY_VERSION,
    sourceLevel,targetLevel,sourceDisplayLevel:publicLevel(sourceLevel),targetDisplayLevel:publicLevel(targetLevel),
    slotId:build.slotId??null,instanceId:build.instanceId??null,buildRevision:build.revision??0,
    chance:nextChance(sourceLevel),protect:Boolean(protect),available,
    attemptCost:normalCost(sourceLevel),totalCost:available?(protect?protectedCost(sourceLevel):normalCost(sourceLevel)):null,
    failureLevel,failureDisplayLevel:publicLevel(failureLevel)};
}
export function validateForgeQuote(build, quote, protect) {
  ensure(quote&&typeof quote==='object'&&!Array.isArray(quote),'최신 강화 비용을 확인한 뒤 다시 눌러 주세요.');
  const current=forgeQuote(build,protect);
  for(const key of Object.keys(current))ensure(quote[key]===current[key],'공의 상태나 강화 비용이 바뀌었습니다. 확인한 뒤 다시 눌러 주세요.');
  return current;
}
export const forgeResultDelay=result=>result.success&&[10,15,17,19].includes(result.level)?750:400;
function drawUnit(fn) {
  const value = fn();
  ensure(Number.isFinite(value) && value >= 0 && value < 1, '강화 난수 범위를 확인하세요.');
  return value;
}
export function forgeCandidates(build) {
  if(signatureBuild(build))return signatureCandidates(build);
  const paths = build.pendingChoice && build.level >= PATH_UNLOCK_LEVEL && !build.path ? packPaths(build.packId) : [];
  return { paths, balls: build.pendingChoice ? getBallChoices(build).map(b => b.id) : [],
    byPath: Object.fromEntries(paths.map(path => [path, getBallChoices({...build, path}).map(b => b.id)])),
    hidden: hiddenPending(build) ? build.hiddenOffer : null,
    traits: build.pendingTrait ? compatibleTraits(build).map(t => t.id) : [] };
}
export function enhance(build, forgeDraw, awakeningDraw = forgeDraw, options = {}) {
  editable(build);
  ensure(!choicePending(build), '경로·공·히든·특성 선택을 먼저 완료하세요.');
  ensure(Number.isInteger(build.level) && build.level >= 0 && build.level < MAX_LEVEL, 'Lv.20 완성 상태입니다.');
  ensure(typeof forgeDraw === 'function' && typeof awakeningDraw === 'function', '강화 판정 함수를 확인하세요.');
  ensure(options.protect === undefined || typeof options.protect === 'boolean', '보호 여부를 확인하세요.');
  ensure(options.buyMissing === undefined,'보호권 구매는 지원하지 않습니다. 보호 강화를 선택하세요.');
  ensure(build.economyVersion===ECONOMY_VERSION,'이전 성장 규칙입니다. 새 수업을 시작해 주세요.');
  const protect = options.protect ?? false;
  const quote = forgeQuote(build, protect);
  ensure(quote.available,'Lv.1에서는 보호 강화가 필요하지 않습니다.');
  if(options.quote!==undefined)validateForgeQuote(build,options.quote,protect);
  const cost=quote.totalCost;
  ensure(Number.isInteger(build.tickets) && build.tickets >= cost, '강화권이 부족합니다. 문제를 풀어 모아 주세요.');
  // Validate and stage all RNG and state changes before the single commit.
  const previous = build.level, roll = drawUnit(forgeDraw);
  const success = roll < nextChance(previous) / 100;
  const next = structuredClone(build);
  next.tickets -= cost;
  delete next.shields;delete next.useShield;
  let protectedLevel = false, reset = false;
  if (success) {
    next.level++; next.best = Math.max(next.best, next.level);
    next.pendingChoice = next.level >= CHOICE_LEVEL;
    if (next.level === PATH_UNLOCK_LEVEL && !next.awakeningRolled) {
      next.awakeningRolled = true;
      if (drawUnit(awakeningDraw) < HIDDEN_CHANCE) {
        next.hiddenOffer = HIDDEN_CLASSES[Math.floor(drawUnit(awakeningDraw) * HIDDEN_CLASSES.length)];
        next.hiddenDecision = null;
      }
    }
    if (!next.pendingChoice) applyBall(next, getBall('core-' + tierOf(next.level)));
    else next.pendingTrait = false;
  } else if (previous > 0) {
    if (protect) {
      protectedLevel = true;
    } else if (previous >= PATH_UNLOCK_LEVEL) {
      resetBuild(next); reset = true;
    } else {
      next.level = failedLevel(previous); restoreCurrentTier(next);
    }
  }
  for (const key of Object.keys(build)) if (!Object.hasOwn(next, key)) delete build[key];
  Object.assign(build, next);
  return { version: ECONOMY_VERSION, previous, level: build.level, previousTier: tierOf(previous), tier: tierOf(build.level),
    chanceApplied: quote.chance, success, protect:Boolean(protect), protected: protectedLevel, reset,quote,
    sourceDisplayLevel:publicLevel(previous),displayLevel:publicLevel(build.level),
    ticketCost: cost, walletAfter: {tickets:build.tickets},
    pendingChoice: build.pendingChoice, pendingTrait: build.pendingTrait, immutableCandidates: forgeCandidates(build) };
}
export function buyShield(build, count = 1) {
  ensure(false,'보호권 구매는 지원하지 않습니다. 보호 강화를 선택하세요.');
}
export function toggleShield(build, enabled) {
  ensure(false,'보호권 재고는 사용하지 않습니다. 보호 강화를 선택하세요.');
}
export function choosePath(build, pathId) {
  editable(build);
  ensure(build.level >= PATH_UNLOCK_LEVEL && build.pendingChoice && !build.path, '지금은 성장 경로를 선택할 수 없습니다.');
  ensure(Object.hasOwn(PATHS, pathId) && packPaths(build.packId).includes(pathId) && getBallChoices({...build, path:pathId}).length, '성장 경로를 선택하세요.');
  build.path = pathId;
}
export function chooseBall(build, ballId) {
  editable(build);
  ensure(build.pendingChoice, '지금은 볼을 선택할 수 없습니다.');
  ensure(build.level < PATH_UNLOCK_LEVEL || PATHS[build.path], 'Lv.11부터 성장 경로를 먼저 선택하세요.');
  const chosen = getBallChoices(build).find(b => b.id === ballId);
  ensure(chosen, '현재 레벨과 성장 경로에 맞는 공을 선택하세요.');
  applyBall(build, chosen);
}
export function chooseClass(build, classId) {
  editable(build);
  ensure(build.level >= PATH_UNLOCK_LEVEL && !build.classChosen, '지금은 전직을 선택할 수 없습니다.');
  ensure(classPath(classId), '일반 전직을 선택하세요.');
  const next=structuredClone(build);next.pendingChoice = true;
  if (!next.path) choosePath(next, classPath(classId) || DEFAULT_PATH);
  const chosen = getBallChoices(next).find(b => b.classId === classId && !b.hidden);
  ensure(chosen, '선택한 경로에 없는 클래스입니다.');
  chooseBall(next, chosen.id);Object.assign(build,next);
}
export function resolveHidden(build, accept) {
  editable(build);
  ensure(typeof accept === 'boolean' && build.classChosen && !build.pendingChoice && hiddenPending(build), '응답할 히든 제안이 없습니다.');
  ensure(HIDDEN_CLASSES.includes(build.hiddenOffer), '유효한 히든 제안이 아닙니다.');
  build.hiddenDecision = accept;
  if (accept) {
    build.hiddenClass = build.hiddenOffer;
    applyBall(build, getBall(`hidden-${tierOf(build.level)}-${build.hiddenClass}`));
  }
  syncTrait(build);
}
export function chooseTrait(build, traitId) {
  editable(build);
  ensure(build.level >= PATH_UNLOCK_LEVEL && build.traitsEnabled !== false && !build.pendingChoice && !hiddenPending(build), '최종 공을 정한 다음 특성을 선택하세요.');
  ensure(traitCompatible(build, traitId), '이 공에서 사용할 수 없는 전술 특성입니다.');
  build.traitId = traitId; build.traitPreference = traitId; build.pendingTrait = false;
}
export function buildReady(build) {
  if(signatureBuild(build))return signatureReady(build);
  const ball = getBall(build.ballId);
  return Boolean(ball && ball.tier === tierOf(build.level) && !choicePending(build) &&
    (build.level < PATH_UNLOCK_LEVEL || (PATHS[build.path] && (build.traitsEnabled === false || traitCompatible(build, build.traitId)))));
}
export function finalizeBuild(build) {
  if(signatureBuild(build))return build;
  // Only deadline/draining resolution chooses defaults. Queue admission uses
  // buildReady, so incomplete forms never silently enter a live match.
  if (build.locked) return build;
  const selected = getBall(build.ballId);
  const stored = build.storageLocked; build.storageLocked = false;
  try {
    if (build.level >= CHOICE_LEVEL && (build.pendingChoice || !selected || selected.tier !== tierOf(build.level))) {
      build.pendingChoice = true;
      if (build.level >= PATH_UNLOCK_LEVEL && !build.path) choosePath(build, packPaths(build.packId).includes(DEFAULT_PATH) ? DEFAULT_PATH : packPaths(build.packId)[0]);
      const candidates=getBallChoices(build);
      const choice = candidates.find(ball=>ball.classId===(selected?.classId??build.classId))??candidates[0];
      ensure(choice, '출전할 볼을 찾을 수 없습니다.'); chooseBall(build, choice.id);
    } else if (build.level < CHOICE_LEVEL) applyBall(build, getBall('core-' + tierOf(build.level)));
    if (hiddenPending(build)) resolveHidden(build, false);
    syncTrait(build);
    if (build.pendingTrait) chooseTrait(build, compatibleTraits(build)[0]?.id);
  } finally { build.storageLocked = stored; }
  return build;
}
export function lockBuild(build) {
  if (build.locked) return;
  finalizeBuild(build);
  ensure(buildReady(build), '출전 준비를 완료하세요.');
  build.locked = true;
}
