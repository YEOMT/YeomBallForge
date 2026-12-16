import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES as classes} from '../packages/content/signature-v3.js';
const ids=Object.keys(classes),dir='docs/evidence-v3.13.2/';
const base=await import('../artifacts/v3132/base/packages/sim/arena.js');
const old=await import('../artifacts/v3132/base/packages/content/signature-build.js');
const audit={};
for(const [name,sim,kit] of [['before',base,old],['after',{createArena,stepArena},{signaturePreset}]]){
  const shots=[];
  for(const lv of [16,20])for(const target of ['frost','sig_brawler','mace'])for(const speed of [75,120,160])
    for(const start of [50,85,125,155])for(const y of [0,35,75]){
      const pair=['sig_one_punch',target].map((job,i)=>({...kit.signaturePreset(job,lv-1,'bcabcab','a'),id:String(i),name:job}));
      const a=sim.createArena(pair,{id:'controlled',seed:1415926,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
      a.tick=69;
      const [b,t]=a.balls;
      for(const [i,p] of a.balls.entries())Object.assign(p,{x:start+i*(b.r+t.r-.1),y:96,vx:i?-speed:speed,vy:y,kx:0,ky:0,next:200});
      sim.stepArena(a);
      assert.ok(a.tickEvents.some(e=>e.kind==='punch-contact'&&e.damage>0));
      const v=Math.hypot(t.vx+t.kx,t.vy+t.ky),x0=t.x,y0=t.y;
      let wall=false,dist=0;
      for(let i=1;i<=51&&!a.done;i++){
        sim.stepArena(a);
        if(i===12)dist=Math.hypot(t.x-x0,t.y-y0);
        wall||=a.tickEvents.some(e=>e.type==='wall'&&e.sourceId==='1');
      }
      shots.push({v,dist,wall});
    }
  audit[name]={n:shots.length};
  for(const k of ['v','dist','wall'])audit[name][k]=shots.reduce((sum,s)=>sum+Number(s[k]),0)/shots.length;
}
assert.ok(audit.after.v>audit.before.v);
for(const name of ['after','independent']){
  const rows=readFileSync(dir+name+'.csv','utf8').trim().split('\n').slice(1);
  const buckets=Array.from({length:4},()=>({hits:0,damage:0}));
  const detail={banks:0,cueGames:0,cueHits:0,cueWins:0,checked:0,rectangles:0};
  for(const row of rows){
    const [level,x,y,i,seed,reverse,w,ticks]=row.split(',').map(Number);
    const alt=name==='independent',cue=level===16&&(x===10||y===10),gold=x===24||y===24;
    if(!cue&&!gold)continue;
    const p=[x,y].map((z,j)=>{
      const t=alt?(5*i+(j?x+1:2*y+3))%6:(i+(j?x:y))%6;
      return {...signaturePreset(ids[z],level-1,['abcabc','bcabca','cabcab','aaaaaa','bbbbbb','cccccc'][t]+'abc'[t%3],'ab'[t%2]),id:String(z),name:ids[z]};
    });
    const a=createArena(reverse?p.reverse():p,{id:'audit',seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
    if(cue){detail.cueGames++;detail.cueWins+=Number(w===10)}
    while(!a.done){
      stepArena(a);
      for(const e of a.tickEvents){
        if(e.kind==='phi-complete')detail.rectangles++;
        if(!cue||e.sourceId!=='10')continue;
        if(e.kind==='cue-bank')detail.banks++;
        if(e.type==='hit'&&e.kind==='hero-cue'&&e.damage>0){
          const b=buckets[Math.min(3,e.cushions??0)];
          b.hits++;b.damage+=e.damage;detail.cueHits++;
        }
      }
    }
    assert.equal(+a.outcome.winnerId,w,row);
    assert.equal(a.tick,ticks,row);
    detail.checked++;
  }
  audit[name]={...audit[name],...detail,buckets};
}
writeFileSync(dir+'focus.json',JSON.stringify(audit,null,2)+'\n');
console.log(JSON.stringify(audit));