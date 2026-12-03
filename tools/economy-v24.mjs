import {pathToFileURL} from 'node:url';
import {writeFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {ECONOMY_RULES,ENHANCEMENT_RULES,failedLevel} from '../packages/content/economy.js';
import {initialBuild,finalizeBuild,enhance} from '../packages/content/forge.js';
import {sourceFingerprint} from './source-fingerprint.mjs';

// Extract both branches from the executable shared forge; DP never supplies a
// claimed success that the real transition would reject.
export function economicModel(){
  return ENHANCEMENT_RULES.map(rule=>{
    const actions=[false,...(rule.protectedCost===null?[]:[true])].map(protect=>{
      const branches=[true,false].map(success=>{
        const b={...initialBuild(),level:rule.sourceLevel,best:rule.sourceLevel,pendingChoice:rule.sourceLevel>=2,
          tickets:1000,awakeningRolled:true};finalizeBuild(b);
        const r=enhance(b,()=>success?0:.999999,()=>.5,{protect});
        if(r.success!==success)throw Error('Branch mismatch');
        return {level:b.level,cost:1000-b.tickets};
      });
      return {protect,cost:branches[0].cost,success:branches[0].level,failure:branches[1].level};
    });return {level:rule.sourceLevel,chance:rule.chance/100,actions};
  });
}
export function analyzer(model=economicModel()){
  const memo=new Map();
  function hit(budget,target,optimal=false,level=0){
    if(level>=target)return 1;
    const key=[budget,target,optimal,level].join(':');if(memo.has(key))return memo.get(key);
    const entry=model[level];let best=0;
    for(const action of entry.actions){
      if(!optimal&&action.protect!==(level>=10))continue;
      if(budget<action.cost)continue;
      const remaining=budget-action.cost;
      best=Math.max(best,entry.chance*hit(remaining,target,optimal,action.success)+(1-entry.chance)*hit(remaining,target,optimal,action.failure));
    }
    memo.set(key,best);return best;
  }
  return {hit};
}
function random(seed){let state=seed>>>0;return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};}
// Separate forward Monte Carlo implementation with per-run peak level. It does
// not call the recursive DP or reuse its transitions/results.
export function monteCarlo(budget,samples=100000,seed=0x24000){
  const draw=random(seed),hits=Array(20).fill(0);
  for(let i=0;i<samples;i++){
    let level=0,left=budget,peak=0;
    while(level<19){const rule=ENHANCEMENT_RULES[level],protect=level>=10,cost=protect?rule.protectedCost:rule.normalCost;
      if(left<cost)break;left-=cost;
      level=draw()<rule.chance/100?level+1:protect?level:failedLevel(level);peak=Math.max(peak,level);
    }
    for(let target=1;target<=peak;target++)hits[target]++;
  }
  return {samples,seed,hits,probability:hits.map(n=>n/samples)};
}
export function report(samples=100000){
  const model=economicModel(),dp=analyzer(model),budgets=[50,70,90,130],targets=[10,15,17,19];
  const rows=budgets.map((budget,i)=>{const mc=monteCarlo(budget,samples,0x24000+i);
    return {tickets:budget,correct:(budget-10)/2,policy:Object.fromEntries(targets.map(t=>['Lv'+(t+1),dp.hit(budget,t)*100])),
      optimalLv20:dp.hit(budget,19,true)*100,monteCarlo:mc,
      monteCarloWithinSixSigma:targets.every(t=>Math.abs(mc.probability[t]-dp.hit(budget,t))<=6*Math.sqrt(dp.hit(budget,t)*(1-dp.hit(budget,t))/samples)+6/samples)};});
  let median=0;while(dp.hit(median,10)<.5)median++;
  return {version:ECONOMY_RULES.version,method:'Complete finite-state first-hit DP (IEEE-754); independent seeded forward Monte Carlo',
    assumptions:['One ball, unlimited time, immediate choices, no new rewards','Policy normal below Lv.11, protected from Lv.11; stop when unaffordable','Optimal is a target-specific mathematical upper bound, not classroom play'],
    rules:ECONOMY_RULES,model,firstLv3With10:dp.hit(10,2)*100,medianLv11Tickets:median,minimumPolicyLv20Tickets:53,rows};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const before=await sourceFingerprint('.',{directories:['packages/content']});
  const data=report(Number(process.env.ECONOMY_SAMPLES)||100000);
  data.source=before;data.sourceAfter=await sourceFingerprint('.',{directories:['packages/content']});
  data.sourceStable=before.sha256===data.sourceAfter.sha256;if(!data.sourceStable)throw Error('Content changed during economy analysis');
  const json=JSON.stringify(data,null,2)+'\n',out=process.argv.indexOf('--out');
  if(out>=0){await mkdir(dirname(process.argv[out+1]),{recursive:true});await writeFile(process.argv[out+1],json);console.log(JSON.stringify({out:process.argv[out+1],firstLv3:data.firstLv3With10,medianLv11:data.medianLv11Tickets,rows:data.rows.map(({monteCarlo,...r})=>r)}));}
  else process.stdout.write(json);
}
