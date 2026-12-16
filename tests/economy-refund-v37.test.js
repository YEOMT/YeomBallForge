import test from 'node:test';
import assert from 'node:assert/strict';
import {initialSignature,signaturePreset,signatureAction,signatureRef,signatureCombatFields} from '../packages/content/signature-build.js';
import {signatureQuote,signatureResetQuote,signatureResetRefund,SIGNATURE_ECONOMY} from '../packages/content/signature-economy.js';
import {createInventory,fundInventory,createBall,deleteBall,inventoryBuild,mutateBall,resetInventoryBall,setStorageLock} from '../packages/content/inventory.js';
import {createPracticeLesson,practiceForge,practiceForgeView,acknowledgePracticeForge} from '../packages/content/practice-loop.js';
import {Room} from '../tools/connected-room.js';
import {SIGNATURE_RULESET} from '../packages/content/signature-v3.js';

function setup(level=10) {
  const inv=createInventory('refund',SIGNATURE_RULESET);fundInventory(inv);inv.tickets=100;
  Object.assign(inv.slots[0],signaturePreset('mace',level));
  let now=0,serial=0;
  const action=(type,extra={},id=0,draw=()=>.99)=>mutateBall(inv,id,b=>signatureAction(b,
    {...signatureRef(b),resultId:b.lastForge?.resultId,type,commandId:'r'+(++serial),...extra},now,
    {draw,hiddenDraw:()=>.99,unique:()=>`receipt-${++serial}`}));
  const forge=(protect=false,id=0,draw)=>{
    const quote=signatureQuote(inventoryBuild(inv,id),protect);
    const result=action('enhance',{protect,quote},id,draw);
    now=result.readyAt;action('ackForge',{},id);
    return result;
  };
  return {inv,action,forge};
}

test('v3.9.4 reset refunds only paid per-ball investment, never the wallet grant or a preset level',()=>{
  const inv=createInventory('grant',SIGNATURE_RULESET);fundInventory(inv);
  assert.equal(signatureResetRefund(inv.slots[0]),0);
  assert.throws(()=>resetInventoryBall(inv,0));
  assert.equal(inv.tickets,10);
  const {inv:paid,forge}=setup(10);paid.safeguardUsed=true;
  const r=forge();
  assert.equal(r.reset,false);
  assert.equal(r.refundedTickets,0);
  assert.equal(paid.tickets,98);
  assert.equal(paid.slots[0].investedTickets,2);
  resetInventoryBall(paid,0);
  assert.equal(paid.tickets,99);
});

test('v3.9.4 ordinary failure retains investment and preserves class choices',()=>{
  const {inv,forge}=setup();inv.safeguardUsed=true;
  const first=forge(true),second=forge(true);
  assert.equal(first.refundedTickets,0);assert.equal(second.refundedTickets,0);
  assert.equal(inv.slots[0].investedTickets,10);
  const picks=structuredClone(inv.slots[0].augmentPicks);
  const quote=signatureQuote(inventoryBuild(inv,0));
  assert.equal(quote.failureRefundTickets,0);
  const r=forge();
  assert.equal(r.displayLevel,10);
  assert.equal(r.refundedTickets,0);assert.equal(r.refundBaseTickets,0);
  assert.equal(r.refundReason,null);assert.equal(r.walletAfter.tickets,88);
  assert.equal(inv.slots[0].investedTickets,12);
  assert.equal(inv.slots[0].classId,'mace');assert.deepEqual(inv.slots[0].augmentPicks,picks);
  resetInventoryBall(inv,0);assert.throws(()=>resetInventoryBall(inv,0));
  assert.equal(inv.tickets,95,'manual resets cannot claim the same investment again');
  assert.equal(inv.slots[0].level,0);assert.equal(inv.slots[0].classId,'basic');
  assert.deepEqual(inv.slots[0].augmentPicks,{});
});

test('v3.9.4 ordinary drops, protection and first safety floor retain investment without cashing it out',()=>{
  for(const [level,protect,used] of [[5,false,true],[8,false,true],[14,false,false],[14,true,true]]){
    const {inv,forge}=setup(level);inv.safeguardUsed=used;
    const r=forge(protect);
    assert.equal(r.reset,false);assert.equal(r.refundedTickets,0);
    assert.equal(r.quote.failureRefundTickets,0);
    assert.equal(inv.tickets,100-r.ticketCost);
    assert.equal(inv.slots[0].investedTickets,r.ticketCost);
  }
});

test('v3.9.4 manual refund rounds down, is per slot and deletion/creation never pays or restores its ledger',()=>{
  const {inv,forge}=setup(2);createBall(inv,1);
  Object.assign(inv.slots[1],signaturePreset('frost',2));
  forge(true);forge(false);
  assert.equal(inv.slots[0].investedTickets,3);
  forge(true,1);
  assert.equal(inv.slots[1].investedTickets,2);
  const wallet=inv.tickets;
  resetInventoryBall(inv,0);
  assert.equal(inv.tickets,wallet+1);
  assert.deepEqual(inv.slots[0].lastResetRefund,{resultId:inv.slots[0].lastResetRefund.resultId,reason:'manual',investedTickets:3,refundedTickets:1});
  assert.equal(inv.slots[1].investedTickets,2);
  deleteBall(inv,1);createBall(inv,1);
  assert.equal(inv.tickets,wallet+1);
  assert.equal(inv.slots[1].investedTickets,0);
  assert.throws(()=>resetInventoryBall(inv,1));assert.equal(inv.tickets,wallet+1);
});

test('v3.9.4 stale quotes, forged refund fields and failed RNG leave the complete ledger transaction unchanged',()=>{
  const {inv,action,forge}=setup();inv.safeguardUsed=true;
  const stale=signatureQuote(inventoryBuild(inv,0));forge(true);
  const before=structuredClone(inv),quote=signatureQuote(inventoryBuild(inv,0));
  assert.throws(()=>action('enhance',{protect:false,quote:stale}));
  for(const key of ['investedTickets','refundedTickets','lastResetRefund','failureRefundTickets','refundBaseTickets']){
    assert.throws(()=>action('enhance',{protect:false,quote,[key]:999}));
  }
  assert.throws(()=>action('enhance',{protect:false,quote:{...quote,failureRefundTickets:999}}));
  assert.throws(()=>action('enhance',{protect:false,quote},0,()=>1));
  assert.deepEqual(inv,before);
  setStorageLock(inv,0,true);
  assert.throws(()=>resetInventoryBall(inv,0));
  assert.equal(inv.slots[0].investedTickets,5);
  const fields=signatureCombatFields(inv.slots[0]);
  assert.ok(!Object.hasOwn(fields,'investedTickets')&&!Object.hasOwn(fields,'lastResetRefund'));
});

test('v3.9.4 duplicate server reset and enhance commands return their original receipts without a second credit',()=>{
  const room=new Room('370007',0,SIGNATURE_RULESET);room.settings.mode='ranking';
  const p=room.add('환급 검사');room.add('대결 상대');room.startQuiz(0);room.advance(0);
  Object.assign(p.inventory.slots[0],signaturePreset('mace',10));p.inventory.tickets=100;p.inventory.safeguardUsed=true;
  room.signatureDraw=()=>.99;
  const cmd=(type,commandId,extra={})=>({runId:room.runId,type,commandId,...signatureRef(p.inventory.slots[0]),...extra});
  const enhance=cmd('enhance','fail-once',{protect:false,quote:signatureQuote(inventoryBuild(p.inventory,0))});
  const receipt=room.dispatch(p,enhance,0);
  assert.equal(receipt.refundedTickets,0);
  assert.deepEqual(room.dispatch(p,enhance,0),receipt);assert.equal(p.inventory.tickets,98);
  room.dispatch(p,cmd('ackForge','ack-once',{resultId:receipt.resultId}),receipt.readyAt);
  const reset=cmd('resetBall','reset-once',{confirm:true,quote:signatureResetQuote(p.inventory.slots[0])});
  const result=room.dispatch(p,reset,receipt.readyAt+1);
  assert.deepEqual(room.dispatch(p,reset,receipt.readyAt+2),result);
  assert.equal(p.inventory.tickets,99);assert.equal(p.inventory.slots[0].investedTickets,0);
});

test('v3.9.4 practice uses the same paid ledger and refund rules as the authoritative signature transaction',()=>{
  const l=createPracticeLesson([['One',['하나','둘'],0]],'practice-refund',{rulesetId:SIGNATURE_RULESET});
  l.phase='FORGE';l.deadline=60000;l.inventory.tickets=100;l.inventory.safeguardUsed=true;
  Object.assign(l.inventory.slots[0],signaturePreset('mace',10));
  let now=1;
  for(const protect of [true,true,false]){
    const quote=signatureQuote(practiceForgeView(l,0),protect);
    const r=practiceForge(l,0,protect?'protectedEnhance':'enhance',{quote},now,()=>.99);
    acknowledgePracticeForge(l,0,r.resultId,r.readyAt);now=r.readyAt+1;
    if(!protect){assert.equal(r.refundedTickets,0);assert.equal(r.walletAfter.tickets,88);}
  }
  assert.equal(l.inventory.slots[0].investedTickets,12);
  resetInventoryBall(l.inventory,0);assert.equal(l.inventory.tickets,95);
  assert.equal(SIGNATURE_ECONOMY.resetRefundRate,.6);
});
