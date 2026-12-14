// Re-test the Lv.20/22 deficit using the v3.9.1 seat order. Never change a
// production build or inject an attack. Mutations live in isolated workers.
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {readFileSync,writeFileSync} from 'node:fs';
import {SIGNATURE_PROFILES} from '../packages/content/classes.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
const dir='docs/evidence-v3.9.2/balance/';
const {roster,seeds,patterns}=JSON.parse(readFileSync(dir+'final/matrix.json'));
const id='sig_pure_basic';
const variants=[[1.38,185],[1.08,185],[1.45,185],[1.45,165],[1.08,165],[1.26,175]];
if(isMainThread){
  const rows=await Promise.all(variants.map(workerData=>new Promise((resolve,reject)=>{
    const job=new Worker(new URL(import.meta.url),{workerData});
    job.once('message',resolve);job.once('error',reject);
    job.once('exit',code=>{if(code)reject(Error('worker '+code));});
  })));
  const result={id,seeds,patterns,opponents:roster.slice(0,23),hpScale:1.62,bodyPower:1.90,rows};
  writeFileSync(dir+'pure-envelope.json',JSON.stringify(result,null,2)+'\n');
  for(const r of rows)console.log(r.mass,r.speed,r.series.map(x=>x.winPct));
}else{
  const [mass,speed]=workerData;
  Object.assign(SIGNATURE_PROFILES[id],{mass,speed});
  const series=[20,22].map(lv=>{
    let wins=0,games=0,hits=0,damage=0,ticks=0;
    for(const opponent of roster.slice(0,23))for(const [i,seed] of seeds.entries())for(const side of [0,1]){
      const team=[opponent,id].map((k,j)=>{
        const p=i+3*j;
        return {...signaturePreset(k,19,patterns[p%8],p%2?'a':'b',lv-20),id:String(side^j),name:k};
      });
      const a=createArena(side?team.reverse():team,{seed});
      while(!a.done){
        stepArena(a);
        for(const e of a.tickEvents)if(e.sourceId===String(side^1)&&e.type==='hit'&&e.damage>0){
          if(e.kind!=='body'||e.abilityId)throw Error('non-body damage');
          hits++;damage+=e.damage;
        }
      }
      ticks+=a.tick;games++;wins+=Number(+a.outcome.winnerId===(side^1));
    }
    return {lv,wins,games,winPct:+(100*wins/games).toFixed(2),hits,damage:+damage.toFixed(1),ticks};
  });
  parentPort.postMessage({mass,speed,series});
}
