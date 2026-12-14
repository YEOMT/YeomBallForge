// Independent Lv.20 probe. Sample actual spacing, not a list of presumed ranged jobs.
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const out=process.argv[2]??'artifacts/v390/matrix';
const jobs=Object.keys(SIGNATURE_CLASSES),stats=Object.fromEntries(jobs.map(id=>[id,{
  id,games:0,ticks:0,near:0,far:0,wall:0,grabTicks:0,swings:0,missedSwings:0,
  blasts:0,missedBlasts:0,launches:0,noContactLaunches:0,unfinished:0
}]));
for(const [i,id] of jobs.entries())for(const other of jobs.slice(i))for(let side=0;side<2;side++){
  const pair=side?[other,id]:[id,other];
  const a=createArena(pair.map((k,j)=>({id:String(j),name:k,
    ...signaturePreset(k,19,(side^j)?'bac':'cab',(side^j)?'b':'a')})),{seed:399031+i});
  const ss=pair.map(k=>stats[k]),grabs=[0,0],rails=new Map();
  while(!a.done){
    const hands=a.balls.map(b=>b.sig.state.punch39),index=hands.map(f=>f?.index??0);
    stepArena(a);
    const data=a.tickEvents;
    for(const e of data){
      const j=+e.sourceId,s=ss[j];
      if(!s||e.sourceId==null)continue;
      if(e.kind==='grab-start')grabs[j]=a.tick;
      if(grabs[j]&&['grab-release','grab-cancel'].includes(e.kind)){
        s.grabTicks+=a.tick-grabs[j];grabs[j]=0;
      }
      if(e.kind==='rail-launch'){s.launches++;rails.set(e.rootAttackId,j);}
      if(e.kind==='rail-ram'&&e.type==='hit')rails.delete(e.rootAttackId);
      if(e.kind==='bomb-explode'){
        s.blasts++;
        // Twins can share one root and one tick. Match each resolved hit once.
        const blasts=data.filter(f=>f.kind===e.kind&&f.rootAttackId===e.rootAttackId);
        const hits=data.filter(f=>f.type==='hit'&&f.kind==='bomb-blast'&&f.rootAttackId===e.rootAttackId);
        if(blasts.indexOf(e)>=hits.length)s.missedBlasts++;
      }
      if(e.type==='hit'&&e.damage>0){
        const [x,y]=a.balls;
        const gap=Math.hypot(x.x-y.x,x.y-y.y)-x.r-y.r;
        s[e.kind==='wallslam'?'wall':gap<=17?'near':'far']+=e.damage;
      }
    }
    for(let j=0;j<2;j++){
      const hand=hands[j]??a.balls[j].sig.state.punch39;
      if(hand&&hand.index>index[j]){
        ss[j].swings++;
        if(!data.some(e=>e.type==='hit'&&e.kind==='brawler-fist'&&+e.sourceId===j))ss[j].missedSwings++;
      }
    }
    for(const [root,j] of rails)if(!a.balls[j].sig.state.rail39){
      if(a.done)ss[j].unfinished++;
      else ss[j].noContactLaunches++;
      rails.delete(root);
    }
  }
  for(const s of ss){s.games++;s.ticks+=a.tick;}
}
const rows=Object.values(stats).map(s=>{
  const total=s.near+s.far+s.wall,pct=x=>(x*100/total).toFixed(3);
  return {...s,near:s.near.toFixed(2),far:s.far.toFixed(2),wall:s.wall.toFixed(2),
    nearPct:pct(s.near),farPct:pct(s.far),wallPct:pct(s.wall),grabPct:(100*s.grabTicks/s.ticks).toFixed(3)};
});
mkdirSync(out,{recursive:true});
writeFileSync(join(out,'range.csv'),[Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).join(','))].join('\n')+'\n');
console.log(rows.reduce((n,r)=>n+r.games,0)/2,'duels');
