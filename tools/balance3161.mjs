// Same jobs, seats, seeds and level mix on the baseline and on this release.
import {createArena,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import assert from 'node:assert/strict';

function line(ids,i,k){
  const level=[10,16,20,23][Math.floor(k/2)%4];
  const builds=ids.map((id,j)=>{
    const lane=(i+k+j)%6;
    return {...signaturePreset(id,Math.min(19,level-1),['abc','bca','cab'][lane%3],
      'ab'[Math.floor(lane/3)],Math.max(0,level-20),level===23?'abc'[lane%3]:null),id:'p'+j,name:'p'+j};
  });
  if(k%2)builds.push(...builds.splice(0,builds.length/2));
  return builds;
}
function match(mode,builds,seed,id){
  const a=createArena(builds,{id,seed,mode,limitTicks:2400,outcomePolicy:'ranking'});
  const b=a.index.get('p0');
  let attacks=0,alive=0,forms=0,prev=false;
  while(!a.done){
    const live=b.alive;
    stepArena(a);
    if(live){
      alive++;
      const now=b.sig.state.v314.form==='attack';
      if(now){attacks++;if(!prev)forms++;}
      prev=now;
    }
    assert.ok(a.tick<=2400);
  }
  return {win:Number(b.rank===1),alive,attacks,forms};
}
const ids=Object.keys(SIGNATURE_CLASSES);
const jobs=ids.filter(id=>id!=='sig_polarity');
for(const mode of ['duel','duo']){
  const rows=[];
  for(const [i,opp] of jobs.entries())for(let k=0;k<24;k++){
    const seed=557000+i*24+k;
    const players=mode==='duo'?['sig_polarity',jobs[(i+7*k+1)%jobs.length],opp,jobs[(i+5*k+3)%jobs.length]]:['sig_polarity',opp];
    rows.push(match(mode,line(players,i,k),seed,'p'+seed));
  }
  const sum=key=>rows.reduce((n,r)=>n+r[key],0);
  console.log({mode,n:rows.length,noAttack:rows.filter(x=>!x.forms).length,forms:sum('forms')/rows.length,
    attackFraction:sum('attacks')/sum('alive'),wins:sum('win')});
}
const comparison={earth:{n:0,neutral:0,nature:0},fire:{n:0,neutral:0,nature:0}};
for(const [i,opp] of ids.filter(id=>id!=='sig_eclosion').entries())for(let k=0;k<48;k++){
  const seed=817000+i*48+k,builds=line(['sig_eclosion',opp],i,k);
  const group=comparison[builds.find(b=>b.id==='p1').element];
  if(!group)continue;
  group.n++;
  for(const element of ['neutral','nature']){
    const pair=builds.map(b=>b.id==='p0'?{...b,element}:b);
    group[element]+=match('duel',pair,seed,'e'+seed).win;
  }
}
console.log(comparison);
