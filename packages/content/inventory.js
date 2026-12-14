import {BASE_TICKETS,PATH_UNLOCK_LEVEL,effectiveDisplayLevel} from './economy.js';
import {initialBuild, resetBuild, buildReady} from './forge.js';
import {signatureBuild,initialSignature} from './signature-build.js';
import {SIGNATURE_RULESET} from './signature-v3.js';
import {ensure} from '../protocol/index.js';

export const INVENTORY_SLOTS = 2;
const slotIndex = value => Number.isInteger(value) && value >= 0 && value < INVENTORY_SLOTS;
function currentInventory(inv) {
  ensure(Array.isArray(inv?.slots)&&inv.slots.length===INVENTORY_SLOTS&&
    inv.generations?.length===INVENTORY_SLOTS&&inv.hiddenLedger?.length===INVENTORY_SLOTS,
  '이전 버전의 공 보관함입니다. 기존 기록을 보존하고 새 수업을 시작하세요.');
}
function slot(inv, slotId) {
  currentInventory(inv);
  ensure(slotIndex(slotId), '공 슬롯을 선택하세요.');
  ensure(inv.slots[slotId], '비어 있는 슬롯입니다.');
  return inv.slots[slotId];
}
function freshBall(inv, slotId) {
  const ball = {...(signatureBuild(inv)?initialSignature():initialBuild()), instanceId:`${inv.prefix}-${slotId}-${inv.generations[slotId]}`,
    slotId, generation:inv.generations[slotId], revision:0,
    awakeningRolled:inv.hiddenLedger[slotId] === true, packId:inv.packId || 'all', traitsEnabled:inv.traitsEnabled !== false};
  // Only the inventory owns spendable currency. Copies borrow the wallet when
  // entering the shared forge and return it atomically in mutateBall.
  delete ball.tickets; delete ball.shields; delete ball.funded;
  if(signatureBuild(inv)) {
    delete ball.awakeningRolled;delete ball.traitsEnabled;
    ball.safeguardUsed=inv.safeguardUsed;
  }
  return ball;
}
export function createInventory(prefix = 'ball',rulesetId='legacy-v2') {
  const inv = {prefix:String(prefix), slots:Array(INVENTORY_SLOTS).fill(null), selectedSlotId:0,growSlotId:0,battleSlotId:0,
    tickets:0, funded:false, hiddenLedger:Array(INVENTORY_SLOTS).fill(false), generations:Array(INVENTORY_SLOTS).fill(0),highestBuild:null};
  if(rulesetId===SIGNATURE_RULESET)Object.assign(inv,{rulesetId,safeguardUsed:false,changePasses:0});
  inv.slots[0] = freshBall(inv, 0);
  return inv;
}
export const initialInventory = createInventory;
export function fundInventory(inv) {
  currentInventory(inv);
  if (!inv.funded) {inv.tickets = BASE_TICKETS; inv.funded = true;}
  return inv.tickets;
}
export function inventoryBuild(inv, slotId = inv.selectedSlotId) {
  const ball = slot(inv, slotId);
  return {...structuredClone(ball), tickets:inv.tickets, funded:inv.funded,
    ...(signatureBuild(inv)?{safeguardUsed:inv.safeguardUsed,changePasses:inv.changePasses}:
      {awakeningRolled:Boolean(ball.awakeningRolled || inv.hiddenLedger[slotId])})};
}
export function mutateBall(inv, slotId, transition) {
  const current = slot(inv, slotId);
  ensure(typeof transition === 'function', '공 변경 함수를 확인하세요.');
  const next = inventoryBuild(inv, slotId);
  const result = transition(next);
  ensure(!result || typeof result.then !== 'function', '공 변경은 동기적으로 처리해야 합니다.');
  ensure(Number.isSafeInteger(next.tickets) && next.tickets >= 0, '지갑 잔액을 확인하세요.');
  ensure(next.instanceId === current.instanceId && next.slotId === slotId, '공 식별자가 일치하지 않습니다.');
  const tickets = next.tickets;
  delete next.tickets; delete next.shields; delete next.funded;
  next.revision = current.revision + 1;
  if(signatureBuild(inv)){
    ensure(signatureBuild(next)&&next.generation===current.generation,'다른 규칙 또는 슬롯의 공입니다.');
    ensure(next.changePasses===inv.changePasses||next.changePasses===0,'변경권 수를 확인하세요.');
    inv.changePasses=next.changePasses;delete next.changePasses;
    // The first safety floor is consumed across both slots. Any old quote
    // on the other slot now carries a stale safeguardUsed bit and is rejected.
    inv.safeguardUsed ||= next.safeguardUsed;
    for(const b of inv.slots)if(b)b.safeguardUsed=inv.safeguardUsed;
    next.safeguardUsed=inv.safeguardUsed;
  }else{
    inv.hiddenLedger[slotId] ||= Boolean(next.awakeningRolled);
    next.awakeningRolled ||= inv.hiddenLedger[slotId];
  }
  inv.tickets = tickets;delete inv.shields;
  inv.slots[slotId] = next;
  if(current.level>=PATH_UNLOCK_LEVEL&&next.level===0&&inv.battleSlotId===slotId)inv.battleSlotId=null;
  if(buildReady(next)&&(!inv.highestBuild||effectiveDisplayLevel(next)>effectiveDisplayLevel(inv.highestBuild))){
    const {lastForge,...record}=next;inv.highestBuild=structuredClone(record);
  }
  return result;
}
export function createBall(inv, slotId) {
  currentInventory(inv);
  ensure(slotIndex(slotId) && inv.slots[slotId] === null, '비어 있는 공 슬롯을 선택하세요.');
  inv.generations[slotId]++;
  inv.slots[slotId] = freshBall(inv, slotId);
  return inv.slots[slotId];
}
// Deadline recovery creates an ordinary core without funding the wallet again.
// Legacy three-slot runs are rejected, never silently truncated or migrated.
export function ensureInventoryCore(inv) {
  currentInventory(inv);
  if(inv.slots.some(Boolean))return false;
  createBall(inv,0);inv.growSlotId=inv.selectedSlotId=inv.battleSlotId=0;
  return true;
}
export function resetInventoryBall(inv, slotId) {
  ensure(!slot(inv,slotId).lastForge||slot(inv,slotId).lastForge.acknowledged,'강화 결과부터 확인하세요.');
  mutateBall(inv, slotId, resetBuild);
  if(inv.battleSlotId===slotId)inv.battleSlotId=null;
  return inv.slots[slotId];
}
export function deleteBall(inv, slotId) {
  const ball = slot(inv, slotId);
  ensure(!ball.locked && !ball.storageLocked, '출전 또는 보관 잠금을 먼저 해제하세요.');
  ensure(!ball.lastForge||ball.lastForge.acknowledged,'강화 결과부터 확인하세요.');
  inv.hiddenLedger[slotId] ||= Boolean(ball.awakeningRolled);
  inv.slots[slotId] = null;
  if (inv.selectedSlotId === slotId) inv.growSlotId=inv.selectedSlotId = inv.slots.findIndex(Boolean);
  if(inv.battleSlotId===slotId)inv.battleSlotId=null;
}
export function setStorageLock(inv, slotId, enabled) {
  const ball = slot(inv, slotId);
  ensure(typeof enabled === 'boolean' && !ball.locked, '대기열 또는 경기 중인 공의 잠금을 바꿀 수 없습니다.');
  ensure(!enabled || buildReady(ball), '경로·공·특성 선택을 마친 뒤 보관하세요.');
  ball.storageLocked = enabled; ball.revision++;
}
export function selectBall(inv, slotId) {
  slot(inv, slotId); inv.growSlotId=inv.selectedSlotId = slotId;
}
export function selectBattleBall(inv,slotId,instanceId,buildRevision) {
  const ball=slot(inv,slotId);
  ensure(ball.instanceId===instanceId&&ball.revision===buildRevision,'출전 공이 바뀌었습니다. 현재 공을 확인하고 다시 선택하세요.');
  ensure(!ball.locked&&buildReady(ball)&&(!ball.lastForge||ball.lastForge.acknowledged),'공 선택과 강화 결과 확인을 마친 뒤 출전하세요.');
  inv.battleSlotId=slotId;
  return ball;
}
export function freezeBattleBuild(inv, slotId = inv.battleSlotId) {
  const ball = slot(inv, slotId);
  ensure(!ball.locked && buildReady(ball)&&(!ball.lastForge||ball.lastForge.acknowledged), '출전 공의 선택과 강화 결과 확인을 완료하세요.');
  ball.locked = true; ball.revision++;
  // The caller keeps this independent snapshot until settlement/cancel. Stored
  // balls may enter battle; storage lock still prevents future forge changes.
  return structuredClone(ball);
}
export function releaseBattleBuild(inv, slotId, instanceId) {
  const ball = slot(inv, slotId);
  ensure(ball.instanceId === instanceId, '출전 공이 변경됐습니다.');
  ball.locked = false; ball.revision++;
}
