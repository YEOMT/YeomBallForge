import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES,SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {createArena,stepArena} from '../packages/sim/arena.js';

const ids=Object.keys(SIGNATURE_CLASSES),patterns=['a','b','c','abc','bca','cab'];
const out='docs/evidence-v3.1/';
const report={scope:'Mirrored pairings with both sides tracked. Match wins when equipped are descriptive, not causal.',levels:{},matches:[]};
const cards=new Map([...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS].map(p=>[p.id,p]));
const signals={},contributions={},early={},shapes={};
const init=()=>({wins:0,played:0});
const record=(d,id,win)=>{
  const r=d[id]??=init();r.played++;r.wins+=Number(win);
};
function select(b){
  const entries=b.sig.picks.concat([b.sig.domain,b.sig.ultimate].filter(Boolean));
  const rows=new Map();
  for(const {id} of entries){
    const signal=signals[id]??={selected:0,eligibleOpportunity:0,cooldown:0,conditionMiss:0,capacityMiss:0,
      activationCount:0,matchesActivated:0,firstTick:null,lastTick:null,firstSeed:null};
    const metric=contributions[id]??={damage:0,blocked:0,healed:0,knockback:0,hits:0,finishers:0,
      returnedParts:0,retargets:0,effectiveDistance:0,velocityChange:0,slowTicks:0,spawns:0,activeFields:0,
      wallslams:0,contacts:0,liveTicks:0,winImpact:init()};
    signal.selected++;rows.set(id,{signal,metric,seen:false,effective:false});
  }
  return rows;
}
const bodyChanges=new Set(['damage','healed','blocked','knockback','velocityChange','effectiveDistance',
  'slowTicks','retargets','returnedParts','cooldownSaved','control','haste','recoveredArmor','armorRestored']);
function battle(level,i,j,round,reverse,stats){
  const seed=510000+level*10000+round*500+i*10+j;
  const left=ids[i],right=ids[(i+1+(j*2+round*5)%14)%15];
  const variant=patterns[j],other=patterns[(i+round+j+1)%6];
  const build=(id,c,p,d)=>({...signaturePreset(c,level-1,p,d),id,name:id});
  const x=build('p',left,variant,(i+j+round)%2?'a':'b'),y=build('q',right,other,(i+j+round)%2?'b':'a');
  const a=createArena(reverse?[y,x]:[x,y],{id:'refinement',seed,outcomePolicy:'ranking'});
  const tracks=Object.fromEntries(a.balls.map(b=>[b.id,select(b)]));
  const sample={level,seed,reverse,left,right,variant,other,zone:x.awakeningPick,firstPayoff:null};
  const cause=(id,tick,row,key,n)=>{
    row.metric[key]=(row.metric[key]||0)+n;
    if(n>0&&bodyChanges.has(key)){
      if(level===9&&cards.get(id).level===9&&tick<=900)row.effective=true;
      if(!sample.firstPayoff)sample.firstPayoff={id,tick,key};
    }
  };
  a.sig.monitor=(owner,id,key,n,tick)=>{
    const row=tracks[owner].get(id);
    assert.ok(row&&Number.isFinite(n),owner+' '+id+' '+key);
    if(Object.hasOwn(row.signal,key))row.signal[key]+=n;
    else cause(id,tick,row,key,n);
  };
  let previous=null;
  while(!a.done){
    stepArena(a);
    assert.ok(!a.eventOverflow&&a.tick<=2400);
    for(const b of a.balls)assert.ok(Number.isFinite(b.hp+b.vx+b.vy+b.x+b.y));
    for(const o of a.sig.objects){
      assert.ok(Number.isFinite(o.x+o.y+o.r+o.vx+o.vy+o.expires));
      if(a.tick>=o.from)tracks[o.ownerId].get(o.abilityId).metric.liveTicks++;
    }
    for(const e of a.tickEvents){
      const id=e.abilityId,row=tracks[e.sourceId]?.get(id);
      if(!row)continue;
      const {metric:m,signal:s}=row;
      if(e.type==='signature'||e.type==='domain-start'){
        if(cards.get(id).level===20||cards.get(id).level===16)s.eligibleOpportunity++;
        if(!row.seen){s.matchesActivated++;row.seen=true;}
        if(s.firstTick==null||e.tick<s.firstTick){s.firstTick=e.tick;s.firstSeed=seed;}
        s.lastTick=Math.max(e.tick,s.lastTick||0);s.activationCount++;
        if(e.kind==='transcend')m.finishers++;
        if(e.trigger==='slam')m.wallslams++;
      }
      if(e.type==='signature-spawn'){
        const shape=shapes[id]??={};shape[e.kind]=(shape[e.kind]||0)+1;
      }
      if(e.type==='hit'&&e.damage>0){
        m.hits++;
        cause(id,e.tick,row,'damage',e.damage);
        cause(id,e.tick,row,'knockback',e.impulse||0);
        previous={id,tick:e.tick};
      }
    }
  }
  const win=a.outcome.winnerId;
  assert.ok(win);
  for(const b of a.balls){
    const p=b.id==='p'?variant:other;
    record(stats.classes,b.classId,b.id===win);
    record(stats.patterns,p,b.id===win);
    for(const [id,row] of tracks[b.id]){
      row.metric.winImpact.played++;row.metric.winImpact.wins+=Number(b.id===win);
      if(level===9&&cards.get(id).level===9)record(early,id,row.effective);
    }
  }
  stats.n++;stats.endings[a.outcome.reason]=(stats.endings[a.outcome.reason]||0)+1;
  stats.burning+=Number(a.tick>=1800);
  stats.ticks+=a.tick;
  report.matches.push({...sample,win,ticks:a.tick,reason:a.outcome.reason,lastHit:previous});
}
for(const level of [3,6,9,12,15,16,18,19,20]){
  const stats=report.levels[level]={n:0,endings:{},burning:0,ticks:0,classes:{},patterns:{}};
  const rounds=[9,12,15].includes(level)?2:1;
  for(let r=0;r<rounds;r++)for(let i=0;i<15;i++)for(let j=0;j<6;j++){
    for(const reverse of [false,true])battle(level,i,j,r,reverse,stats);
  }
  console.log(level,stats.n,stats.endings);
}
for(const [id,s] of Object.entries(signals)){
  s.activationPerOpportunity=s.eligibleOpportunity?+(s.activationCount/s.eligibleOpportunity).toFixed(5):null;
  for(const [key,value] of Object.entries(contributions[id]))if(typeof value==='number')contributions[id][key]=+value.toFixed(3);
}
assert.equal(Object.keys(signals).length,345);
const focus=Object.entries(early).filter(([id])=>!SIGNATURE_CLASSES[cards.get(id).classId].hidden);
report.early={definition:'Per-equipped Lv9 card, within 900 ticks. Count a measured change to movement, shields consumed, HP, control, pickup or cooldown. Placement alone is excluded. wins means observed change.',
  normal:focus.length,normalAt80:focus.filter(([,v])=>v.wins/v.played>=.8).length,byCard:early};
report.missing=Object.keys(signals).filter(id=>!signals[id].activationCount);
console.log(report.matches.length,report.early.normalAt80,report.missing);
await mkdir(out,{recursive:true});
for(const [name,obj] of Object.entries({balance:report,opportunities:signals,contributions,shapes}))
  await writeFile(out+name+'.json',JSON.stringify(obj)+'\n');
const read=file=>readFile(file,'utf8').then(JSON.parse);
const [before,after]=await Promise.all([read('docs/evidence-v3/matrix.json'),read(out+'matrix.json')]);
assert.equal(before.matches.length,1080);assert.equal(after.matches.length,1080);
const diffs=before.matches.map((p,i)=>{
  const q=after.matches[i];
  for(const k of ['key','seed','left','right','pattern','other'])assert.equal(q[k],p[k]);
  return {group:q.key,seed:q.seed,swapped:p.win!==q.win,ticks:q.tick-p.tick,activationDelta:q.activations-p.activations,
    damageDelta:q.signatureDamage-p.signatureDamage};
});
await writeFile(out+'paired.json',JSON.stringify({before:before.groups,after:after.groups,
  changedWinners:diffs.filter(x=>x.swapped).length,diffs})+'\n');
