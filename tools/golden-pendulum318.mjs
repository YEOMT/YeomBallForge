// Compare with the same script copied to tools/ in a v3.17.0 checkout.
// Keep original party IDs, levels, seats and seeds stable for a paired comparison.
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';

const gold='sig_golden',pendulum='sig_pendulum';
const lanes=['aaaaaaa','bbbbbbb','ccccccc','abcabca','cbabacb','bcaabcc'];
const result={games:0,shots:0,goals:0,wins:0,threeGoalWins:0,byLevel:{}};
for(const level of [10,16,20,23]){
  let wins=0;
  for(let i=0;i<lanes.length;i++)for(let j=0;j<12;j++)for(const reverse of [false,true]){
    const jobs=reverse?[pendulum,gold]:[gold,pendulum];
    const builds=jobs.map((id,seat)=>({
      ...signaturePreset(id,Math.min(level-1,19),lanes[(i+seat)%6],'ab'[(i+seat)%2],
        Math.max(0,level-20),level===23?'abc'[i%3]:null),
      id,name:id
    }));
    const seed=9271000+level*1000+i*100+j;
    const a=createArena(builds,{id:'test',seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
    while(!a.done){
      stepArena(a);
      for(const e of a.tickEvents){
        if(e.type!=='skill')continue;
        if(e.kind==='golden-shot')result.shots++;
        if(e.kind==='golden-goal')result.goals++;
      }
    }
    result.games++;
    if(a.outcome.winnerId===gold){
      wins++;
      if(a.outcome.reason==='golden_goal')result.threeGoalWins++;
    }
  }
  result.byLevel[level]=wins;
  result.wins+=wins;
}
console.log(JSON.stringify(result));
