import test from 'node:test';
import assert from 'node:assert/strict';
import {SUCCESS_PERCENT, ECONOMY_RULES, normalCost} from '../packages/content/economy.js';
import {initialBuild, finalizeBuild, enhance, forgeQuote, forgeCandidates, chooseBall, choosePath, chooseClass, chooseTrait, resolveHidden, buildReady, resetBuild} from '../packages/content/forge.js';
import {compatibleTraits} from '../packages/content/traits.js';
import {getBallChoices} from '../packages/content/balls.js';
import {createInventory,fundInventory,inventoryBuild,mutateBall,createBall,resetInventoryBall,deleteBall,setStorageLock,freezeBattleBuild,releaseBattleBuild} from '../packages/content/inventory.js';
import {economicModel,economicAnalyzer} from '../tools/economy-v21.mjs';

function ready(level,extra={}) {
  const b={...initialBuild(),level,best:level,pendingChoice:level>=2,tickets:100,awakeningRolled:true,...extra};
  finalizeBuild(b);return b;
}
test('all nineteen target probabilities are public and below 100 percent',()=>{
  assert.deepEqual(SUCCESS_PERCENT,[0,90,87,84,81,78,75,72,69,66,63,60,56,50,44,38,30,24,18,3]);
  assert.ok(SUCCESS_PERCENT.slice(1).every(p=>p>0&&p<100));
  for(let level=0;level<19;level++)assert.equal(ECONOMY_RULES.successByTargetTier[19-level],SUCCESS_PERCENT[level+1]);
});
test('failure boundaries use the current tier, never the target tier',()=>{
  for(const [level,after] of [[0,0],[1,0],[9,8],[10,0],[18,0]]){
    const b=ready(level),r=enhance(b,()=>.999,()=>.5,{protect:false});
    assert.equal(b.level,after);assert.equal(b.tickets,100-normalCost(level));assert.equal(r.reset,level>=10);
    if(level>=10){assert.equal(b.path,null);assert.equal(b.traitId,null);assert.equal(b.hiddenClass,null);}
  }
  const final=ready(19),before=structuredClone(final);assert.throws(()=>enhance(final,()=>0));assert.deepEqual(final,before);
});
test('final hidden profile precedes one trait choice; compatible traits survive later upgrades',()=>{
  const b=ready(9,{awakeningRolled:false});let draw=0;
  enhance(b,()=>0,()=>[0,.5][draw++]);
  choosePath(b,'fire');chooseBall(b,'fire-10-crimson');
  assert.equal(b.pendingTrait,false);assert.throws(()=>chooseTrait(b,'stability'));
  resolveHidden(b,true);assert.equal(b.pendingTrait,true);assert.equal(buildReady(b),false);
  chooseTrait(b,compatibleTraits(b)[0].id);const trait=b.traitId;
  assert.equal(buildReady(b),true);enhance(b,()=>0,()=>{throw Error('second hidden roll');});
  chooseBall(b,`hidden-9-${b.hiddenClass}`);assert.equal(b.traitId,trait);assert.equal(b.pendingTrait,false);
  resetBuild(b);assert.equal(b.traitId,null);assert.equal(b.traitPreference,trait);assert.equal(b.awakeningRolled,true);
});
test('two slots share one atomic wallet and preserve hidden ledgers across destructive changes',()=>{
  const inv=createInventory('test');fundInventory(inv);fundInventory(inv);assert.equal(inv.tickets,10);
  createBall(inv,1);assert.throws(()=>createBall(inv,2));assert.equal(inv.tickets,10);
  inv.tickets=1;
  mutateBall(inv,0,b=>enhance(b,()=>0,()=>.5));
  const before=structuredClone(inv);assert.throws(()=>mutateBall(inv,1,b=>enhance(b,()=>0,()=>.5)));assert.deepEqual(inv,before);
  assert.equal(inv.tickets,0);assert.equal(inv.slots[0].level,1);assert.equal(inv.slots[1].level,0);
  inv.slots[0].awakeningRolled=true;inv.slots[0].traitPreference='stability';
  resetInventoryBall(inv,0);assert.equal(inv.hiddenLedger[0],true);assert.equal(inv.tickets,0);
  deleteBall(inv,0);createBall(inv,0);assert.equal(inv.slots[0].awakeningRolled,true);assert.equal(inv.tickets,0);
  assert.equal(inv.slots[1].awakeningRolled,false);assert.equal(inventoryBuild(inv,1).tickets,0);
});
test('stored builds may enter battle, but mutation cannot change a frozen snapshot',()=>{
  const inv=createInventory('frozen');fundInventory(inv);createBall(inv,1);
  setStorageLock(inv,0,true);assert.throws(()=>mutateBall(inv,0,b=>enhance(b,()=>0)));
  const battle=freezeBattleBuild(inv,0),original=structuredClone(battle);
  assert.throws(()=>resetInventoryBall(inv,0));assert.throws(()=>deleteBall(inv,0));
  mutateBall(inv,1,b=>enhance(b,()=>0));assert.deepEqual(battle,original);
  releaseBattleBuild(inv,0,battle.instanceId);assert.equal(inv.slots[0].storageLocked,true);
  setStorageLock(inv,0,false);resetInventoryBall(inv,0);assert.equal(inv.slots[1].level,1);
});
test('room packs gate paths, default selection, new slots and reset without opening forbidden paths',()=>{
  const b={...initialBuild(),level:10,best:10,pendingChoice:true,packId:'defense'};
  assert.deepEqual(forgeCandidates(b).paths,['water','earth']);
  const before=structuredClone(b);assert.throws(()=>choosePath(b,'fire'));assert.throws(()=>chooseClass(b,'crimson'));assert.deepEqual(b,before);
  finalizeBuild(b);assert.equal(b.path,'water');assert.equal(buildReady(b),true);
  const inv=createInventory('pack');inv.packId='defense';createBall(inv,1);
  assert.equal(inv.slots[1].packId,'defense');resetInventoryBall(inv,1);assert.equal(inv.slots[1].packId,'defense');
});
test('exact finite-state economy reproduces v2.1 A/B tables and total mass',()=>{
  const model=economicModel(),analyzer=economicAnalyzer(model);
  const expected=[[30,.000878116353824,.006301834364345],[50,.099357356750331,.214217184902464],[70,.794488861051928,1.211612007832424],[90,2.636900100020811,3.443878755456146],[130,9.941637402721522,11.353719908272742]];
  for(const [tickets,a,b] of expected){const r=analyzer.row(tickets);assert.ok(Math.abs(r.policyA.T1-a)<1e-9);assert.ok(Math.abs(r.policyB.T1-b)<1e-9);assert.ok(Math.abs(r.policyA.terminalMass-1)<1e-12);}
  for(let level=0;level<19;level++)for(let wards=0;wards<4;wards++){
    const t=model.transitions[level].wards[wards];assert.equal(t.unprotected.success.cost,1);assert.equal(t.unprotected.failure.cost,1);
  }
});
