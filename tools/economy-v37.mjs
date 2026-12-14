// Deterministic offline sensitivity analysis. This is not classroom telemetry.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {SIGNATURE_LEVELS,SIGNATURE_ECONOMY,signatureFailure} from '../packages/content/signature-economy.js';
import {SIGNATURE_META} from '../packages/content/signature-v3.js';
const sampleCount=20000,seed=370121;
const rng=seed=>{let x=seed>>>0;return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};};
const round=n=>Number(n.toFixed(6));
function scenario(tickets,protectAtDisplay,refundRate){
  let peaks=0,finals=0,cap20=0,cap16=0,attempts=0,gross=0,refunds=0,offers=0,rolls=0;
  for(let i=0;i<sampleCount;i++){
    const draw=rng(seed+i*7919),state={level:0,best:0,used:false,wallet:tickets,invested:0,spent:0,refund:0,eligible:0};
    while(state.level<19){
      const protect=state.level+1>=protectAtDisplay,row=SIGNATURE_LEVELS[state.level];
      const cost=protect?row.protectedTotal:row.normal;
      assert.ok(Number.isInteger(cost)&&cost>0);
      if(state.wallet<cost)break;
      const failed=signatureFailure(state.level,state.used,protect);
      state.wallet-=cost;state.spent+=cost;state.invested+=cost;attempts++;
      if(draw()<row.chancePct/100){
        state.level++;state.best=Math.max(state.best,state.level);
        if(state.level+1>=SIGNATURE_ECONOMY.hiddenFromDisplayLevel)state.eligible++;
      }else{
        const destructive=!protect&&!failed.safeguard&&state.level+1>=11&&failed.failureLevel===1;
        if(destructive){const paid=Math.floor(state.invested*refundRate);state.wallet+=paid;state.refund+=paid;state.invested=0;}
        state.used ||= failed.safeguard;state.level=failed.failureLevel;
      }
      assert.ok(state.spent-state.refund<=tickets);
      assert.ok(state.refund<=state.spent*refundRate);
      assert.ok(state.spent<=2*tickets,'refunded credit cannot create an infinite paid-attempt loop');
    }
    peaks+=state.best+1;finals+=state.level+1;cap20+=state.best===19;cap16+=state.best>=15;
    gross+=state.spent;refunds+=state.refund;rolls+=state.eligible;
    offers+=1-(1-SIGNATURE_ECONOMY.hiddenChance)**state.eligible;
  }
  const avg=n=>round(n/sampleCount);
  return {tickets,policy:protectAtDisplay===Infinity?'all-normal':'protect-from-Lv9',refundRate,sampleCount,
    meanBestLevel:avg(peaks),meanFinalLevel:avg(finals),reached16Pct:avg(cap16*100),reached20Pct:avg(cap20*100),
    hiddenOfferChancePct:avg(offers*100),meanEligibleSuccesses:avg(rolls),meanAttempts:avg(attempts),
    meanGrossSpent:avg(gross),meanRefund:avg(refunds)};
}
const scenarios=[];
for(const tickets of [50,110,210,410,610])for(const protection of [Infinity,9])for(const refund of [0,.5])scenarios.push(scenario(tickets,protection,refund));
for(let i=2;i<scenarios.length;i+=4){
  const before={...scenarios[i]},after={...scenarios[i+1]};delete before.refundRate;delete after.refundRate;
  assert.deepEqual(after,before,'fully protected high-level strategy is unchanged by reset refund');
}
const report={...SIGNATURE_META,seed,sampleCount,observation:'The user clarified that at least one individual student answered more than 300 questions. Correctness and other students\' counts were not provided. 610 tickets is the 300-correct comparison, not observed income.',scope:'Offline model only. One ball, all tickets immediately available, exact current success/cost table, no time limit, no manual resets. 300 answers is not assumed to mean 300 correct answers. Hidden estimate is analytic probability of at least one offer after eligible paid successes; acceptance is not modeled.',
  quizInterpretations:[{description:'300 correct answers shared equally across 15 students',ticketsPerStudent:50},{description:'300 correct answers by each student',ticketsPerStudent:610}],
  hiddenChancePerEligibleSuccess:SIGNATURE_ECONOMY.hiddenChance,
  repeatedOpportunity:[1,5,10,13,16,20,30,50].map(successes=>({successes,atLeastOneOfferPct:round((1-.97**successes)*100)})),
  scenarios};
await mkdir('docs/evidence-v3.7.0',{recursive:true});
await writeFile('docs/evidence-v3.7.0/economy.json',JSON.stringify(report,null,2)+'\n');
console.table(scenarios.map(({tickets,policy,refundRate,reached20Pct,hiddenOfferChancePct,meanRefund})=>({tickets,policy,refundRate,reached20Pct,hiddenOfferChancePct,meanRefund})));
