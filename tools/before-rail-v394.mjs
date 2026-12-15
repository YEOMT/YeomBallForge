// Run on 33c00e6 or supply a directory containing that checkout as argv[2].
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import assert from 'node:assert/strict';

const input='docs/evidence-v3.9.3/balance/final/';
const {roster,patterns,seeds}=JSON.parse(readFileSync(input+'matrix.json'));
const jobs=[['sig_rail',20],['scrap_mech',16]];
if(isMainThread){
  const rows=await Promise.all(jobs.map(([id,lv])=>new Promise((ok,bad)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{id,lv,root:process.argv[2]??'.'}});
    w.once('message',ok).once('error',bad);
  })));
  const [rail,robot]=rows;
  assert.deepEqual([rail.games,rail.wins,rail.launches,rail.rams],[400,153,1178,535]);
  assert.ok(rail.sawBackToBackMiss);
  assert.deepEqual([robot.games,robot.wins],[400,135]);
  const dir='docs/evidence-v3.9.4/';
  mkdirSync(dir,{recursive:true});
  writeFileSync(dir+'before-rail.json',JSON.stringify({sha:'33c00e60507f897d4002596c78df5ec0688c2c93',
    method:'v3.9.3 distinct 25 opponents x 8 fixed seeds x 2 seats, positive HP loss required. Consecutive misses = two launches from the same starting wall without a paid ram.',seeds,rows},null,2)+'\n');
  console.log(rows);
}else{
  const {id,lv,root}=workerData;
  const load=file=>import(pathToFileURL(resolve(root,'packages/'+file+'.js')));
  const {createArena,stepArena}=await load('sim/arena');
  const {signaturePreset}=await load('content/signature-build');
  const build=(k,i,side)=>({...signaturePreset(k,lv-1,patterns[i%patterns.length],i%2?'a':'b'),id:String(side),name:k});
  const r={id,lv,games:0,wins:0};
  const rail=id==='sig_rail';
  let slideTicks=0,slideDistance=0;
  if(rail)Object.assign(r,{slides:0,launches:0,rams:0,sameWall:0,consecutiveMissPairs:0});
  for(const other of roster)if(other!==id)for(const [i,seed] of seeds.entries())for(const side of [0,1]){
    const base=roster.indexOf(other)<roster.indexOf(id)?3:0;
    const pair=[build(id,i+base,side),build(other,i+3-base,1-side)];
    const a=createArena(side?pair.reverse():pair,{seed});
    const b=a.balls[side],rides=[];
    let slide;
    while(!a.done){
      stepArena(a);
      if(!rail)continue;
      for(const e of a.tickEvents){
        if(e.sourceId!==b.id)continue;
        if(e.kind==='rail-slide'){
          r.slides++;
          slide={wall:[e.nx,e.ny].join('/'),start:a.tick,x:b.x,y:b.y};
        }
        if(e.kind==='rail-launch'){
          slide.ticks=a.tick-slide.start;
          slide.distance=+Math.hypot(e.x-slide.x,e.y-slide.y).toFixed(3);
          slideTicks+=slide.ticks;slideDistance+=slide.distance;
          rides.push(slide);r.launches++;
        }
        if(e.kind==='rail-ram'&&e.type==='hit'&&e.damage>0){
          r.rams++;rides.at(-1).paid=true;
        }
      }
    }
    for(let k=1;k<rides.length;k++){
      const prev=rides[k-1],next=rides[k];
      if(next.wall!==prev.wall)continue;
      r.sameWall++;
      if(!prev.paid&&!next.paid){
        r.consecutiveMissPairs++;
        r.sawBackToBackMiss??={seed,other,side,rides};
      }
    }
    r.games++;r.wins+=Number(a.outcome.winnerId===b.id);
  }
  r.winPct=r.wins*100/r.games;
  if(rail)Object.assign(r,{ramPct:100*r.rams/r.launches,meanSlideSeconds:slideTicks/r.launches/60,meanStartToLaunchDistance:slideDistance/r.launches});
  parentPort.postMessage(r);
}
