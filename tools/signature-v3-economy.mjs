// Offline reproducible experiment. No classroom telemetry, wall clock or network.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {signaturePreset,signatureAction,signatureRef} from '../packages/content/signature-build.js';
import {signatureQuote,signatureFailure,SIGNATURE_ECONOMY} from '../packages/content/signature-economy.js';
import {HIDDEN_CLASSES,normalCost,protectedCost,nextChance,failedLevel,ENHANCEMENT_RULES} from '../packages/content/economy.js';

const seed=300121;
function random(seed){
  let x=seed>>>0;
  return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
}
function offers(stratified){
  const count=100000,draw=random(seed),jobs=Object.fromEntries(HIDDEN_CLASSES.map(id=>[id,0]));
  const base={...signaturePreset('mace',1),instanceId:'test-0-1',slotId:0,generation:1,tickets:10};
  const types={normal:0,protected:0};
  for(let i=0;i<count;i++){
    const b={...base},protect=i%2===0;
    let serial=0;
    const quote=signatureQuote(b,protect);
    const input=stratified?[0,i/count,(i%3+.5)/3]:[0,draw(),draw()];
    const response=signatureAction(b,{...signatureRef(b),type:'enhance',commandId:'e'+i,quote,protect},0,
      {draw:()=>input.shift(),unique:()=>String(i)+'-'+(++serial)});
    assert.equal(response.success,true);
    assert.equal(b.tickets,10-(protect?2:1));
    if(b.hiddenOffer){jobs[b.hiddenOffer.classId]++;types[protect?'protected':'normal']++;}
  }
  const offered=Object.values(jobs).reduce((a,b)=>a+b,0);
  if(stratified)assert.deepEqual(Object.values(jobs),[50,50,50]);
  return {count,offered,percent:offered*100/count,byClass:jobs,byMethod:types};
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
      const cost=protect?protectedCost(level):normalCost(level);
      if(balance<cost)break;
      attempts++;balance-=cost;
      if(draw()<nextChance(level)/100){
        level++;best=Math.max(best,level);
        if(level>=2){rolls++;if(seen.has(level))repeated++;seen.add(level);}
      }else if(!protect){
        if(policy==='legacy'){level=failedLevel(level);continue;}
        const {failureLevel,safeguard}=signatureFailure(level,used||policy==='no-safety',false);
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
const scenarios=[];
for(const tickets of [10,30,50,90,180])for(const protectAt of [Infinity,11]){
  for(const policy of ['legacy','no-safety','signature'])scenarios.push(experiment(policy,tickets,protectAt));
}
const report={seed,scope:'Simulation only. One slot, all tickets available, no time limit, fixed policy, no transfer, no hidden acceptance. Not measured student growth. Legacy rows omit hidden estimates.',
  proposals:SIGNATURE_ECONOMY,terms:ENHANCEMENT_RULES.map(r=>({...r,
    failureDisplayed:signatureFailure(r.sourceLevel,true,false).failureLevel+1,
    unusedSafetyDisplayed:signatureFailure(r.sourceLevel,false,false).failureLevel+1})),
  stratifiedPaidSuccesses:offers(true),seededPaidSuccesses:offers(false),scenarios};
await mkdir('docs/evidence-v3.1',{recursive:true});
await writeFile('docs/evidence-v3.1/economy.json',JSON.stringify(report,null,2)+'\n');
console.log(report.stratifiedPaidSuccesses,report.seededPaidSuccesses,scenarios.filter(x=>x.tickets===90&&x.policy==='signature'));
