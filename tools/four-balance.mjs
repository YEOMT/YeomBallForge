// Run with an unpacked v3.12.0 packages/ at artifacts/v313/base/ to regenerate the baseline.
import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SIGNATURE_CLASSES as classes} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
const label=process.argv[2]||'final',n=Number(process.argv[3]||8);
const out='docs/evidence-v3.13.0/balance/';
mkdirSync(out,{recursive:true});
const ids=Object.keys(classes),old=ids.slice(0,32),four=ids.slice(32),levels=[2,10,16,20,23,20,23,20,23,20,23,10];
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fixtures=[];
let base;
if(label==='initial'){
  base={...await import('../artifacts/v313/base/packages/sim/arena.js'),...await import('../artifacts/v313/base/packages/content/signature-build.js')};
}
function run(l,r,level,seed,i,engine){
  const preset=engine?.signaturePreset??signaturePreset;
  const players=[l,r].map((id,j)=>({...preset(id,Math.min(19,level-1),['abcabc','bcabca','cabcab','aaaaaa','bbbbbb','cccccc'][(i+j)%6]+'abc'[i%3],
    'ab'[(i+j+Math.floor(i/6))%2],level===23?3:0,level===23?'abc'[i%3]:null),id:j?'b':'a',name:j?'right':'left'}));
  const a=(engine?.createArena??createArena)(i%2?players.reverse():players,{id:'audit',seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  const owner=a.index.get('a'),state=owner.sig.state;
  const m={guards:0,absorbed:0,fusions:0,cast:0,shot:0,blocked:0,miss:0,release:0,speed:0,heat:[]};
  while(!a.done){
    (engine?.stepArena??stepArena)(a);
    if(state.heat!=null)m.heat[state.heat]=(m.heat[state.heat]||0)+1;
    for(const e of a.tickEvents)if(e.sourceId==='a'){
      if(e.kind==='shadow-guard'){m.guards++;m.absorbed+=e.blocked;}
      if(e.kind==='shadow-fuse')m.fusions++;
      if(e.kind==='scope-preview')m.cast++;
      if(e.kind==='scope-expire')m.miss++;
      if(e.kind==='scope-shot'&&e.type==='skill'){m.shot++;if(e.reason)m.blocked++;}
      if(e.kind==='heat-release'){m.release++;m.speed+=Math.hypot(owner.vx+owner.kx,owner.vy+owner.ky);}
    }
    assert.ok(a.tick<=2400&&a.balls.every(b=>Number.isFinite(b.hp+b.x+b.y+b.vx+b.vy)));
  }
  assert.ok(a.outcome.winnerId&&!a.eventOverflow);
  const result=[a.outcome.winnerId,a.tick,a.reason,...a.balls.map(b=>b.hp),hash(a.events.filter(e=>e.type==='hit').map(e=>[e.tick,e.kind,e.damage,e.sourceId]))];
  return {result,m,count:state.pantry?.count,completion:state.pantry?.completed};
}
for(let i=0;i<32;i++){
  const l=old[i],r=old[(i+13)%32],level=i%2?23:20,seed=31200+i;
  const result=run(l,r,level,seed,i).result;
  if(base)assert.deepEqual(result,run(l,r,level,seed,i,base).result);
  fixtures.push({l,r,level,seed,result});
}
if(base)writeFileSync(out+'original.json',JSON.stringify(fixtures,null,2)+'\n');
else {
  const {readFileSync}=await import('node:fs');
  assert.deepEqual(fixtures,JSON.parse(readFileSync(out+'original.json')));
}
let results=[];
for(const [k,l] of four.entries()){
  const rows=[];
  for(const [j,r] of ids.entries())for(let i=0;i<n;i++){
    const level=levels[i%levels.length],seed=(label==='independent'?819000:313000)+k*10000+j*100+i;
    const {result,m,count,completion}=run(l,r,level,seed,i);
    const win=result[0]==='a';
    if(j<32)rows.push({r,win,m,level,completion,count});
    results.push([l,r,level,seed,win,result[1],count??'',completion??''].join(','));
  }
  const percent=rs=>+(100*rs.filter(x=>x.win).length/rs.length).toFixed(1);
  const vs=hidden=>rows.filter(x=>classes[x.r].hidden===hidden);
  const total=key=>rows.reduce((s,r)=>s+r.m[key],0);
  const stats=k===0?{guards:total('guards'),absorbed:Math.round(total('absorbed')),merges:total('fusions')}:
    k===1?{complete:rows.filter(x=>x.completion).length,meanSeconds:rows.reduce((s,r)=>s+(r.completion||0),0)/60/Math.max(1,rows.filter(x=>x.completion).length),lostBefore:rows.filter(x=>!x.completion&&!x.win).length}:
    k===2?{installed:total('cast'),shots:total('shot'),miss:total('miss'),blocks:total('blocked')}:
    {ticksByHeat:Array.from({length:7},(_,i)=>rows.reduce((s,x)=>s+(x.m.heat[i]||0),0)),spent:total('release'),postSpeed:total('speed')/total('release')};
  const row={id:l,normal:percent(vs(false)),hidden:percent(vs(true)),levels:[2,10,16,20,23].map(lv=>percent(vs(false).filter(x=>x.level===lv))),stats};
  console.log(JSON.stringify(row));
}
writeFileSync(out+label+'.csv','class,enemy,level,seed,won,tick,count,completedAt\n'+results.join('\n')+'\n');
