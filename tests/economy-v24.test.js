import test from 'node:test';
import assert from 'node:assert/strict';
import {ECONOMY_VERSION,ENHANCEMENT_RULES,publicLevel,internalLevelFromPublic,PATH_UNLOCK_LEVEL,DOMAIN_UNLOCK_LEVEL} from '../packages/content/economy.js';
import {initialBuild,finalizeBuild,enhance,forgeQuote,validateForgeQuote,buyShield,toggleShield} from '../packages/content/forge.js';
import {createInventory,fundInventory,createBall,mutateBall,selectBall,selectBattleBall,resetInventoryBall,deleteBall} from '../packages/content/inventory.js';
import {Room} from '../tools/connected-room.js';
import {analyzer,monteCarlo} from '../tools/economy-v24.mjs';
const ready=level=>{const b={...initialBuild(),level,best:level,pendingChoice:level>=2,tickets:1000,awakeningRolled:true};finalizeBuild(b);return b;};
const fixture=()=>{const room=new Room('240024',0),p=room.add('학생');room.startQuiz(0);room.advance(0);room.advance(0);let seq=0;return {room,p,op:(type,fields={},at=0)=>room.dispatch(p,{runId:room.runId,commandId:'v24-'+(++seq),type,...fields},at)};};

test('v2.4 nineteen probabilities and two-fold totals charge on either branch',()=>{
  assert.equal(PATH_UNLOCK_LEVEL,10);assert.equal(DOMAIN_UNLOCK_LEVEL,17);
  assert.deepEqual(ENHANCEMENT_RULES.map(r=>r.chance),[90,87,84,81,78,75,72,69,66,63,60,56,50,44,38,30,24,18,3]);
  for(let level=0;level<19;level++){
    const rule=ENHANCEMENT_RULES[level],normal=level<5?1:level===18?3:2;
    assert.equal(rule.normalCost,normal);assert.equal(rule.protectedCost,level?normal*2:null);
    for(const success of [true,false])for(const protect of [false,...(level?[true]:[])]){
      const b=ready(level),before=structuredClone(b),q=forgeQuote(b,protect);
      const r=enhance(b,()=>success?0:.9999,()=>.5,{protect,quote:q});
      assert.equal(r.success,success);assert.equal(r.ticketCost,normal*(protect?2:1));assert.equal(b.tickets,1000-r.ticketCost);
      assert.equal(r.protect,protect);assert.ok(!('shields'in b));
      if(protect&&!success)for(const key of ['level','ballId','path','traitId','element','hiddenClass'])assert.deepEqual(b[key],before[key]);
    }
    assert.equal(internalLevelFromPublic(publicLevel(level)),level);
  }
});
test('quote identity, revision, mode, costs and economy reject before RNG and before spend',()=>{
  const b={...ready(18),slotId:1,instanceId:'current',revision:9},quote=forgeQuote(b,true),before=structuredClone(b);let draws=0;
  for(const key of ['economyVersion','sourceLevel','targetLevel','sourceDisplayLevel','targetDisplayLevel','slotId','instanceId','buildRevision','chance','protect','totalCost','failureLevel']){
    const stale={...quote,[key]:typeof quote[key]==='number'?quote[key]+1:'stale'};
    assert.throws(()=>enhance(b,()=>{draws++;return 0;},()=>.5,{protect:true,quote:stale}));assert.deepEqual(b,before);
  }
  assert.equal(draws,0);assert.throws(()=>validateForgeQuote(b,null,true));
  b.tickets=5;assert.throws(()=>enhance(b,()=>{draws++;return 0;},()=>.5,{protect:true,quote}));assert.equal(draws,0);assert.equal(b.tickets,5);
  const floor=ready(0);assert.throws(()=>enhance(floor,()=>{draws++;return 0;},()=>.5,{protect:true}));assert.equal(draws,0);
  for(const fn of [()=>buyShield(b),()=>toggleShield(b,true)])assert.throws(fn);
});
test('network missing/stale quote never mutates; exact command replay returns original receipt',()=>{
  const {room,p,op}=fixture(),b=p.inventory.slots[0],before=structuredClone(p.inventory);
  assert.throws(()=>op('enhance',{slotId:0,protect:false}));assert.deepEqual(p.inventory,before);
  const quote=forgeQuote(b,false);op('storageLock',{slotId:0,enabled:true});op('storageLock',{slotId:0,enabled:false});
  const lockedBefore=structuredClone(p.inventory);assert.throws(()=>op('enhance',{slotId:0,protect:false,quote}));assert.deepEqual(p.inventory,lockedBefore);
  const msg={runId:room.runId,commandId:'once',type:'enhance',slotId:0,protect:false,quote:forgeQuote(p.inventory.slots[0],false)};
  const receipt=room.dispatch(p,msg,0);assert.equal(receipt.readyAt,400);assert.equal(p.inventory.tickets,9);
  assert.deepEqual(room.dispatch(p,msg,200),receipt);assert.equal(p.inventory.tickets,9);
  assert.throws(()=>op('ackForge',{slotId:0,resultId:receipt.resultId},399));
  assert.throws(()=>op('resetBall',{slotId:0}));assert.throws(()=>op('deleteBall',{slotId:0}));
  room.ranking.clockMs=600;op('ackForge',{slotId:0,resultId:receipt.resultId},600);
  assert.equal(p.inventory.slots[0].lastForge.acknowledged,true);
});
test('growth selection never replaces battle preference and queue identity freezes only selected battle slot',()=>{
  const {room,p,op}=fixture();op('createBall',{slotId:1});
  assert.equal(p.inventory.growSlotId,1);assert.equal(p.inventory.battleSlotId,0);
  const ball=p.inventory.slots[0],fields={slotId:0,instanceId:ball.instanceId,buildRevision:ball.revision};
  assert.throws(()=>op('queue',{slotId:0}));op('queue',fields);assert.equal(p.inventory.slots[0].locked,true);assert.equal(p.inventory.growSlotId,1);
  op('enhance',{slotId:1,protect:false,quote:forgeQuote(p.inventory.slots[1],false)});assert.equal(p.inventory.tickets,9);
  op('cancelQueue');assert.throws(()=>op('queue',fields));
  op('resetBall',{slotId:0});assert.equal(p.inventory.battleSlotId,null);
  const updated=p.inventory.slots[0];assert.throws(()=>op('queue',{slotId:0,instanceId:updated.instanceId,buildRevision:updated.revision}));
  op('selectBattleSlot',{slotId:0,instanceId:updated.instanceId,buildRevision:updated.revision});
  assert.equal(p.inventory.battleSlotId,0);assert.equal(p.inventory.growSlotId,1);assert.equal(room.ranking.active.size,0);
});
test('normal source Lv.10 falls to Lv.9; source Lv.11 resets only own slot and preserves highest/hidden ledger',()=>{
  const inv=createInventory('ledger');fundInventory(inv);createBall(inv,1);inv.tickets=100;
  mutateBall(inv,0,b=>Object.assign(b,ready(10),{tickets:100}));const highest=structuredClone(inv.highestBuild);
  selectBall(inv,1);selectBattleBall(inv,0,inv.slots[0].instanceId,inv.slots[0].revision);
  const other=structuredClone(inv.slots[1]);mutateBall(inv,0,b=>enhance(b,()=>.99,()=>.5));
  assert.equal(inv.slots[0].level,0);assert.equal(inv.battleSlotId,null);assert.deepEqual(inv.slots[1],other);assert.equal(inv.hiddenLedger[0],true);assert.deepEqual(inv.highestBuild,highest);
  deleteBall(inv,0);createBall(inv,0);assert.equal(inv.slots[0].awakeningRolled,true);assert.equal(inv.tickets,98);
  const lower=ready(9);enhance(lower,()=>.99,()=>.5);assert.equal(lower.level,8);
});
test('first-hit DP reproduces every approved probability and independent seeded samples',()=>{
  const dp=analyzer(),expected=[[50,90.80125914546437,9.724590476238498,.16238775057153784,0,.0038208222008238755],[70,97.9710907813831,51.682219954796395,8.681530688636997,.023291979934208926,.08685067770810392],[90,99.55213396160752,83.40291274249032,36.236908454833646,.4984140514807582,.7979762950145624],[130,99.97812222021263,98.90401926757647,85.50491073715364,6.80579416493944,7.812917951229763]];
  for(const [budget,...values] of expected){for(const [i,t] of [10,15,17,19].entries())assert.ok(Math.abs(dp.hit(budget,t)*100-values[i])<1e-10);assert.ok(Math.abs(dp.hit(budget,19,true)*100-values[4])<1e-10);}
  assert.ok(Math.abs(dp.hit(10,2)*100-99.9828141324543)<1e-10);assert.ok(dp.hit(26,10)<.5);assert.ok(dp.hit(27,10)>=.5);
  const mc=monteCarlo(90,100000,0x24024);for(const t of [10,15,17,19])assert.ok(Math.abs(mc.probability[t]-dp.hit(90,t))<.006);
});
