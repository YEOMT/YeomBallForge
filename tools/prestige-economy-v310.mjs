// Compare identical answer sequences and RNG streams against the checked-out economy.
import {writeFileSync} from 'node:fs';
import {SIGNATURE_LEVELS as table,SIGNATURE_ECONOMY as rules,signatureQuote,drawHiddenClass} from '../packages/content/signature-economy.js';
import * as economy from '../packages/content/signature-economy.js';
import {SIGNATURE_HIDDEN_CLASSES} from '../packages/content/signature-v3.js';
import {BASE_TICKETS,TICKETS_PER_CORRECT} from '../packages/content/economy.js';
const rng=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const price=new Map();
function quote(lv,used,protect){
  const key=lv*4+2*Number(used)+Number(protect);
  if(!price.has(key))price.set(key,signatureQuote({level:Math.min(19,lv-1),prestige:Math.max(0,lv-20),safeguardUsed:used},protect));
  return price.get(key);
}
const max=table.at(-1).to, rows=[];
const seeds=[310001,310111,310211,310311,310411];
for(const answers of [10,40,150])for(const strategy of ['normal','safe9','safe20']){
  let bonus=0;
  for(let i=1;i<=answers;i++)bonus+=economy.streakReward?.(i)??Number(economy.STREAK_MILESTONES.includes(i));
  const budget=BASE_TICKETS+answers*TICKETS_PER_CORRECT+bonus;
  const r={answers,strategy,budget,bonus,runs:0,reached16:0,reached20:0,reached22:0,reached23:0,
    spent:0,lostLevels:0,failed:0,unaffordable:0,success:0,eligible:0,offers:0,accepted:0};
  for(const seed of seeds){
    const draw=rng(seed),hidden=rng(seed^0xaf6596);
    for(let i=0;i<2000;i++){
      let lv=1,peak=1,left=budget,used=false;
      while(lv<max){
        const q=quote(lv,used,strategy==='safe9'?lv>=9:strategy==='safe20'&&lv>=20);
        if(!q.available||left<q.totalCost){r.unaffordable++;break;}
        left-=q.totalCost;
        if(draw()<q.chance/100){
          lv=q.targetDisplayLevel;peak=Math.max(peak,lv);r.success++;
          if(lv>=rules.hiddenFromDisplayLevel){r.eligible++;if(drawHiddenClass(hidden))r.offers++;}
        }else{
          r.failed++;r.lostLevels+=lv-q.failureDisplayLevel;lv=q.failureDisplayLevel;used||=q.safeguard;
        }
      }
      r.runs++;r.spent+=budget-left;
      for(const n of [16,20,22,23])r['reached'+n]+=Number(peak>=n);
    }
  }
  rows.push({...r,avgSpent:r.spent/r.runs,avgLoss:r.lostLevels/r.runs});
}
const buckets=Object.fromEntries(SIGNATURE_HIDDEN_CLASSES.map(k=>[k,0]));
const next=rng(310008);for(let i=0;i<1000000;i++){const id=drawHiddenClass(next);if(id)buckets[id]++;}
const result={version:rules.version,max,hiddenChance:rules.hiddenChance,seeds,table,rows,buckets,
  exposure:[10,20,30].map(n=>({eligible:n,old:1-.97**n,current:1-(1-rules.hiddenChance)**n})),
  safe20Cost:table.filter(r=>r.to>20).reduce((v,r)=>v+r.protectedTotal*100/r.chancePct,0)};
writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
console.log(result.version,result.safe20Cost,rows.map(r=>r.reached20),buckets);
