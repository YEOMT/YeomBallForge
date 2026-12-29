// Exact ticket-budget reachability for one ball. No reset, hidden conversion,
// teammate transfer or time constraint. Protect attempts targeting Lv.10+.
import {quizTicketRules,signatureQuote,streakReward} from '../packages/content/signature-economy.js';
import {SIGNATURE_META} from '../packages/content/signature-v3.js';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

function reach(target){
  const memo=new Map();
  function probability(tickets,level=1,used=false){
    if(level>=target)return 1;
    const key=tickets*100+level*2+Number(used);
    if(memo.has(key))return memo.get(key);
    const q=signatureQuote({level:Math.min(level-1,19),prestige:Math.max(0,level-20),safeguardUsed:used},level>=9);
    assert.ok(q.available&&q.totalCost>0);
    const left=tickets-q.totalCost,p=q.chance/100;
    const chance=left<0?0:p*probability(left,level+1,used)+(1-p)*probability(left,q.failureDisplayLevel,used||q.safeguard);
    memo.set(key,chance);
    return chance;
  }
  return probability;
}
const targets=[16,20,23].map(level=>[level,reach(level)]);
const rows=[];
for(const correct of [0,10,20,30,50]){
  for(const overdrive of [false,true]){
    const rules=quizTicketRules(overdrive);
    let tickets=rules.start;
    for(let s=1;s<=correct;s++)tickets+=rules.perCorrect+streakReward(s)*rules.multiplier;
    const reachPct=Object.fromEntries(targets.map(([lv,pr])=>[lv,Number((pr(tickets)*100).toFixed(5))]));
    rows.push({correct,overdrive,tickets,reachPct});
  }
}
assert.deepEqual(rows.map(r=>r.tickets),[10,50,49,128,109,248,169,368,289,608]);
const data={version:SIGNATURE_META.buildVersion,method:'Exact DP for one ball, consecutive correct answers. Protect targets >= 10, no resets, transfers, hidden changes or time limits.',rows};
const json=JSON.stringify(data,null,2)+'\n';
if(process.argv[2])await writeFile(process.argv[2],json);
else process.stdout.write(json);
