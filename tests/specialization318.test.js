import test from 'node:test';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES,SIGNATURE_META} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {focusText,progress318,castFocus} from '../packages/content/specialization318.js';
import {createPracticeLesson,tickPracticeLesson} from '../packages/content/practice-loop.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {slotOdds317} from '../packages/sim/slot315.js';
import {signatureCooldown} from '../packages/sim/signature-augments.js';

const ids=Object.keys(SIGNATURE_CLASSES);
const seat=(id,key,level=20,idNumber=0)=>({
  ...signaturePreset(id,Math.min(19,level-1),key,'a',Math.max(0,level-20),level===23?'a':null),
  id:'u'+idNumber,name:id
});
function duel(id,key,lv,target='mace',seed=318){
  return createArena([seat(id,key,lv),seat(target,'abc',lv,1)],{seed,id:'t',mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
}
test('318 · 150 focus paths activate on earned picks, including nonconsecutive choices',()=>{
  assert.equal(ids.length,50);
  for(const id of ids)for(const k of 'abc'){
    const next=k==='b'?'c':'b';
    const pattern=k+next+k+next+k+k+next;
    assert.ok(focusText(id,k),id+k);
    const old=duel(id,k,11),first=duel(id,k,12),mixed=duel(id,pattern,23);
    assert.equal(old.balls[0].sig.focus,undefined);
    assert.equal(first.balls[0].sig.focus,k,id+k);
    assert.equal(mixed.balls[0].sig.focus,k,id+k);
    assert.equal(progress318(arenaSnapshot(mixed).balls[0].signature.augmentPicks).focus,k);
    const recipe=castFocus[id]?.['abc'.indexOf(k)];
    if(recipe?.haste)assert.ok([3,6,9,12,15].filter(l=>signatureCooldown(id,l,k)<240).length>=3);
  }
});
test('318 · downgrade, forged flag, awakening, finisher and bulk cannot grant specialization',()=>{
  const picks={3:'a',6:'a',9:'a',12:'b',15:'b',16:'a',18:'a',20:'a',23:'a'};
  assert.equal(progress318(picks,18).focus,'a');
  assert.deepEqual(progress318(picks,17),{count:{a:3,b:2,c:0},focus:undefined});
  const build=seat('sig_pure_basic','abababa',23);
  const other=seat('sig_pure_basic','abababa',23,1);
  const a=createArena([{...build,focus:'a',specialized:true},other],{seed:9});
  assert.equal(a.balls[0].sig.focus,undefined);
  assert.equal(a.balls[0].maxHp,a.balls[1].maxHp);
  assert.equal(a.balls[0].cl.mass,a.balls[1].cl.mass);
});
test('318 · older local practice slots migrate once with earned choices, tickets and investment intact',()=>{
  const lesson=createPracticeLesson([['quiz',['right','wrong'],0]],'prior',{rulesetId:'signature-v3'});
  Object.assign(lesson.inventory.slots[0],signaturePreset('sig_slot',19,'a','b',3,'a'),{
    buildVersion:'3.17.0',combatVersion:'3.17.0',contentVersion:'3.17.0',
    economyVersion:'signature-economy-v3.15.0',abilityRevision:24,investedTickets:238
  });
  lesson.inventory.tickets=47;
  const want=structuredClone(lesson.inventory);Object.assign(want.slots[0],SIGNATURE_META);
  tickPracticeLesson(lesson,1);tickPracticeLesson(lesson,2);
  assert.deepEqual(lesson.inventory,want);
});
test('318 · 44 standard hit radii and the balloon exception across levels',()=>{
  for(const id of ids)for(const level of [2,12,20,23]){
    const {r}=duel(id,'a',level).balls[0];
    if(id==='sig_balloon')assert.ok(r>17);
    else assert.equal(r,17,id);
  }
});
test('318 · Golden can free a swinging pendulum, score at the wall and let the rope catch it again',()=>{
  let shot=false,goal=false,recovered=false;
  for(let seed=318;seed<324&&!recovered;seed++){
    const a=duel('sig_golden','a',16,'sig_pendulum',seed);
    const p=a.balls[1].sig.state.pendulum;
    let live=false,scored=false;
    while(!a.done&&!recovered){
      const before=p.motion;
      stepArena(a);
      for(const e of a.tickEvents)if(e.type==='skill'){
        if(e.kind==='golden-shot'){
          live=before==='swing'&&p.motion==='flight';shot||=live;
          if(live)assert.equal(p.freeTicks,40);
        }
        if(e.kind==='golden-goal'&&live){goal=true;scored=true;}
        if(e.kind==='golden-miss')live=false;
      }
      if(scored&&p.motion==='swing')recovered=true;
    }
  }
  assert.ok(shot&&goal&&recovered);
});
test('318 · first spin timing and initial odds before retries and grade changes',()=>{
  assert.equal(duel('sig_slot','b',12).balls[0].sig.state.v315.next,66);
  assert.deepEqual(slotOdds317(()=> 'a',false),{miss:27,double:47,triple:22,jackpot:4});
  assert.deepEqual(slotOdds317(()=> 'a',true),{miss:26,double:47,triple:22,jackpot:5});
});
