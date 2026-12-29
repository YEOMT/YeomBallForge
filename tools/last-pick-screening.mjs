// Run from the repo root with node tools/last-pick-screening.mjs.
// The same two builds, seat order and seed play a no-card control followed by
// two trials per card, giving the card only to seat 0 and then only to seat 1.
// This is a paired sensitivity check, not an estimate of classroom win rates.
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {LAST_PICKS} from '../packages/content/last-pick.js';
import {COMBAT} from '../packages/content/classes.js';
import {createArena,stepArena} from '../packages/sim/index.js';

const jobs=Object.keys(SIGNATURE_CLASSES);
const opponents=jobs.map((_,i)=>jobs[(5*i+11)%jobs.length]);
assert.equal(new Set(opponents).size,jobs.length);
const firstSeed=325000;
const totals=Object.fromEntries(LAST_PICKS.map(({id,desc})=>[id,{
  desc,wins:0,flippedToWin:0,flippedToLoss:0,ticks:0,
  ...(['last-stand','survive'].includes(id)?{activations:0}:{})
}]));
let controlTicks=0,duels=0;
for(const [i,job] of jobs.entries()){
  assert.notEqual(job,opponents[i]);
  const pair=[job,opponents[i]].map((k,j)=>({...signaturePreset(k,19,'abc','a'),id:'p'+j,name:'player'+j}));
  function run(side=-1,pick){
    const builds=pair.map((b,j)=>j===side?{...b,lastPickId:pick}:{...b});
    const a=createArena(builds,{mode:'duel',seed:firstSeed+i});
    while(!a.done&&a.tick<=a.limitTicks)stepArena(a);
    assert.ok(a.done&&a.balls.every(b=>[b.hp,b.x,b.y,b.kx,b.ky].every(Number.isFinite)));
    const winners=a.results.filter(b=>b.rank===1);
    assert.equal(winners.length,1);
    duels++;
    return {winner:winners[0].id,ticks:a.tick,used:!!a.balls[side]?.lastPickUsed};
  }
  const ref=run();
  controlTicks+=ref.ticks;
  for(const [id,total] of Object.entries(totals)){
    for(const side of [0,1]){
      const trial=run(side,id);
      const won=trial.winner===pair[side].id,baseWon=ref.winner===pair[side].id;
      if(won)total.wins++;
      if(won&&!baseWon)total.flippedToWin++;
      if(!won&&baseWon)total.flippedToLoss++;
      if(trial.used&&'activations' in total)total.activations++;
      total.ticks+=trial.ticks;
    }
  }
}
const controls=jobs.length,trialsPerPick=2*controls;
const seconds=(ticks,n)=>Number((ticks/(COMBAT.hz*n)).toFixed(2));
for(const total of Object.values(totals)){
  assert.equal(total.wins,controls+total.flippedToWin-total.flippedToLoss);
  total.meanSeconds=seconds(total.ticks,trialsPerPick);
  delete total.ticks;
}
console.log(JSON.stringify({
  mode:'duel',level:20,augments:'abc',awakening:'a',firstSeed,
  comparison:'Every class in each seat once. One uncontested card against no card, same seed as control.',
  duels,controls,trialsPerPick,controlWinsAcrossBothSeats:controls,controlMeanSeconds:seconds(controlTicks,controls),totals
},null,2));
