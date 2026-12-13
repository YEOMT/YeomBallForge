// Offline reproducible experiment. No classroom telemetry, wall clock or network.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {signaturePreset,signatureAction,signatureRef} from '../packages/content/signature-build.js';
import {signatureQuote,signatureFailure,SIGNATURE_ECONOMY} from '../packages/content/signature-economy.js';
import {normalCost,protectedCost,nextChance,failedLevel,ENHANCEMENT_RULES} from '../packages/content/economy.js';
import {SIGNATURE_HIDDEN_CLASSES as jobs,SIGNATURE_META} from '../packages/content/signature-v3.js';

const seed=300121;
function random(seed){
  let x=seed>>>0;
  return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
}
function offers(stratified){
  const count=100000,draw=random(seed),byClass=Object.fromEntries(jobs.map(id=>[id,0]));
  const base={...signaturePreset('mace',3),instanceId:'test-0-1',slotId:0,generation:1,tickets:10};
  const types={normal:0,protected:0};
  let chanceDraws=0,candidateDraws=0;
  for(let i=0;i<count;i++){
    const b={...base},protect=i%2===0;
    let serial=0;
    const quote=signatureQuote(b,protect);
    let calls=0;
    const hiddenDraw=()=>{
      if(++calls===1){chanceDraws++;return stratified?i/count:draw();}
      assert.equal(calls,2);
      candidateDraws++;return stratified?(i%jobs.length+.5)/jobs.length:draw();
    };
    const response=signatureAction(b,{...signatureRef(b),type:'enhance',commandId:'e'+i,quote,protect},0,
      {draw:()=>0,hiddenDraw,unique:()=>String(i)+'-'+(++serial)});
    assert.equal(response.success,true);
    assert.equal(response.displayLevel,5);
    assert.equal(b.tickets,10-(protect?2:1));
    if(b.hiddenOffer){byClass[b.hiddenOffer.classId]++;types[protect?'protected':'normal']++;}
  }
  const offered=Object.values(byClass).reduce((a,b)=>a+b,0);
  assert.equal(chanceDraws,count);
  assert.equal(candidateDraws,offered);
  if(stratified){
    assert.deepEqual(Object.values(byClass),[800,800,800,800,800]);
    assert.deepEqual(types,{normal:2000,protected:2000});
  }
  return {count,offered,percent:offered*100/count,chanceDraws,candidateDraws,byClass,byMethod:types};
}
function experiment(policy,tickets,protectAt){
  const sampleCount=10000,draw=random(seed);
  let peak=0,final=0,spent=0,attempts=0,saves=0,lv16=0,lv20=0;
  let eligible=0,repeated=0,chancePaid=0,chanceUnique=0;
  for(let i=0;i<sampleCount;i++){
    let balance=tickets,level=0,best=0,used=false,rolls=0;
    const seen=new Set();
    while(level<19){
      const protect=level+1>=protectAt;
      const quote=policy==='legacy'?null:quotes[Number(protect)][Number(used||policy==='no-safety')][level];
      const cost=quote?.totalCost??(protect?protectedCost(level):normalCost(level));
      if(balance<cost)break;
      attempts++;balance-=cost;
      if(draw()<(quote?.chance??nextChance(level))/100){
        level++;best=Math.max(best,level);
        if(level+1>=SIGNATURE_ECONOMY.hiddenFromDisplayLevel){rolls++;if(seen.has(level))repeated++;seen.add(level);}
      }else if(!protect){
        if(policy==='legacy'){level=failedLevel(level);continue;}
        const {failureLevel,safeguard}=quote;
        if(safeguard){saves++;used=true;}
        level=failureLevel;
      }
    }
    peak+=best+1;final+=level+1;spent+=tickets-balance;
    if(best>=15)lv16++;
    if(best===19)lv20++;
    eligible+=rolls;
    // Probability of at least one offer, assuming every offer would be
    // declined. This isolates the opportunity difference from class power.
    chancePaid+=1-(1-SIGNATURE_ECONOMY.hiddenChance)**rolls;
    chanceUnique+=1-(1-SIGNATURE_ECONOMY.hiddenChance)**seen.size;
  }
  const mean=x=>Math.round(x/sampleCount*1e5)/1e5;
  return {policy,tickets,protectAt:protectAt===Infinity?null:protectAt,sampleCount,
    meanBest:mean(peak),meanFinal:mean(final),meanSpent:mean(spent),meanAttempts:mean(attempts),
    fractionUsingSafety:mean(saves),reached16:lv16,reached20:lv20,
    ...(policy==='legacy'?{}:{meanEligible:mean(eligible),meanRepeatedEligible:mean(repeated),
      chanceAtLeastOneOffer:mean(chancePaid),firstReachOnlyCounterfactual:mean(chanceUnique)})};
}
const quotes=[false,true].map(protect=>[false,true].map(safeguardUsed=>
  ENHANCEMENT_RULES.map(({sourceLevel:level})=>signatureQuote({level,safeguardUsed},protect))));
const scenarios=[];
for(const tickets of [10,30,50,90,180])for(const protectAt of [Infinity,11]){
  for(const policy of ['legacy','no-safety','signature'])scenarios.push(experiment(policy,tickets,protectAt));
}
const report={seed,...SIGNATURE_META,scope:'Simulation only. One slot, all tickets available, no time limit, fixed policy, no transfer, no hidden acceptance. Legacy rows omit hidden estimates. Offer samples force Lv.4 to Lv.5 success, alternating protected and normal.',
  proposals:SIGNATURE_ECONOMY,terms:ENHANCEMENT_RULES.map(r=>({...r,
    chance:quotes[0][0][r.sourceLevel].chance,protectedCost:quotes[1][0][r.sourceLevel].totalCost,
    failureDisplayed:signatureFailure(r.sourceLevel,true,false).failureLevel+1,
    unusedSafetyDisplayed:signatureFailure(r.sourceLevel,false,false).failureLevel+1})),
  stratifiedPaidSuccesses:offers(true),seededPaidSuccesses:offers(false),scenarios};
// Historical runs are immutable. Compare only the intentionally preserved subset.
const baseline=JSON.parse(await readFile('docs/evidence-v3.2/economy.json','utf8'));
assert.equal(baseline.seed,seed);
assert.deepEqual(scenarios.filter(x=>x.policy==='legacy'),baseline.scenarios.filter(x=>x.policy==='legacy'));
assert.deepEqual(report.terms.map(r=>r.chance),[90,87,84,81,78,75,72,69,66,63,60,56,50,44,38,25,20,10,4]);
assert.deepEqual(report.terms.map(r=>r.protectedCost),[null,null,2,2,2,...Array(13).fill(4),6]);
await mkdir('docs/evidence-v3.3.1',{recursive:true});
await writeFile('docs/evidence-v3.3.1/economy.json',JSON.stringify(report,null,2)+'\n');
console.log(report.stratifiedPaidSuccesses,report.seededPaidSuccesses);
