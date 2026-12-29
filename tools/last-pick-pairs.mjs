// Two-card follow-up. Same class matchup and seed, then exchange the cards.
// Each class gets each perk on each side. Each opposing perk is faced equally often.
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {LAST_PICK_IDS as ids} from '../packages/content/last-pick.js';
import {createArena,stepArena} from '../packages/sim/index.js';
const jobs=Object.keys(SIGNATURE_CLASSES);
const totals=Object.fromEntries(ids.map(id=>[id,{wins:0,losses:0}]));
const firstSeed=325500;
let duels=0;
for(const [i,job] of jobs.entries()){
  const enemy=jobs[(5*i+11)%jobs.length];
  assert.notEqual(job,enemy);
  const pair=[job,enemy].map((k,j)=>({...signaturePreset(k,19,'abc','a'),id:'p'+j,name:'player'+j}));
  for(const [index,left] of ids.entries()){
    const right=ids[(index+1+i%(ids.length-1))%ids.length];
    for(const order of [[left,right],[right,left]]){
      const builds=pair.map((b,j)=>({...b,lastPickId:order[j]}));
      const a=createArena(builds,{mode:'duel',seed:firstSeed+i});
      while(!a.done&&a.tick<=a.limitTicks)stepArena(a);
      assert.ok(a.done&&a.balls.every(b=>[b.hp,b.x,b.y,b.kx,b.ky].every(Number.isFinite)));
      const winners=a.results.filter(b=>b.rank===1);
      assert.equal(winners.length,1);
      const winner=builds.findIndex(b=>b.id===winners[0].id);
      totals[order[winner]].wins++;
      totals[order[1-winner]].losses++;
      duels++;
    }
  }
}
for(const result of Object.values(totals))assert.equal(result.wins+result.losses,4*jobs.length);
console.log(JSON.stringify({mode:'duel',level:20,augments:'abc',awakening:'a',firstSeed,
  comparison:'Both sides hold different perks. Alternate the perks using the same seed for each pair.',
  duels,trialsPerPick:jobs.length*4,totals},null,2));
