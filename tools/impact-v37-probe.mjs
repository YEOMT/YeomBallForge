// Paired classroom follow-up probe. Offline hooks change launch direction only;
// no experiment switches are forwarded by a room or a client.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {registerHooks} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
const output='artifacts/v370';
if(isMainThread){
  mkdirSync(output,{recursive:true});
  const source=readFileSync(new URL('../packages/sim/arena.js',import.meta.url),'utf8');
  const modes=process.argv.slice(2);
  const group=process.env.IMPACT_PROBE_GROUP||'first';
  const results=await Promise.all((modes.length?modes:['base','cone60','cone45']).map(mode=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{mode,source,group}});
    worker.on('message',resolve);worker.on('error',reject);worker.on('exit',code=>{if(code)reject(Error('probe '+code));});
  })));
  const summary=results.map(({mode,rows})=>{
    writeFileSync(`${output}/contact-${group}-${mode}.json`,JSON.stringify(rows));
    const avg=fn=>rows.reduce((s,r)=>s+fn(r),0)/rows.length;
    return {mode,matches:rows.length,noBody:rows.filter(r=>r.contacts===0).length,
      contacts:avg(r=>r.contacts),firstSeconds:avg(r=>(r.first??r.ticks)/60),seconds:avg(r=>r.ticks/60),
      fast:avg(r=>r.fast),gap8:rows.filter(r=>r.gap>=480).length,
      classWins:Object.fromEntries(Object.keys(SIGNATURE_CLASSES).map(id=>[id,
        rows.filter(r=>r.winner===id).length/rows.filter(r=>r.a===id||r.b===id).length]))};
  });
  writeFileSync(`${output}/contact-${group}-summary.json`,JSON.stringify(summary,null,2));
  console.log(JSON.stringify(summary,null,2));
}else{
  const {mode,source,group}=workerData;
  registerHooks({load(url,context,next){
    const result=next(url,context);
    if(!url.endsWith('/packages/sim/arena.js'))return result;
    let base=source.replace(/const theta = random\(\) \* TAU;/,
      !mode.startsWith('cone')?'const theta = random() * TAU;':
      `const initial = random(); const theta = impact ? Math.atan2(height/2-y,width/2-x)+(initial-.5)*${mode.startsWith('cone45')?'Math.PI/2':'Math.PI*2/3'} : initial*TAU;`);
    if(mode.endsWith('wall90'))base=base.replace('a.tick - soft.adjusted < 300','a.tick - soft.adjusted < 90');
    return {...result,source:base};
  }});
  const {signaturePreset}=await import('../packages/content/signature-build.js');
  const {createArena,stepArena}=await import('../packages/sim/arena.js');
  const ids=Object.keys(SIGNATURE_CLASSES),rows=[];
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)for(const level of [9,15,20])for(const swap of [false,true]){
    const a=ids[i],b=ids[j],seed=`v37-${group}-${i}-${j}-${level}`;
    const builds=[{id:'p',...signaturePreset(a,level-1,'abc'[(i+j)%3],'ab'[i%2])},
      {id:'q',...signaturePreset(b,level-1,'abc'[(i+j+1)%3],'ab'[j%2])}];
    if(swap)builds.reverse();
    const arena=createArena(builds,{id:'probe',seed,outcomePolicy:'ranking'});
    let contacts=0,fast=0,first=null,last=0,gap=0;
    while(!arena.done){
      stepArena(arena);
      const contact=arena.impact?.contacts.at(-1);
      if(contact?.tick===arena.tick){contacts++;if(contact.speed>=230)fast++;first??=arena.tick;gap=Math.max(gap,arena.tick-last);last=arena.tick;}
    }
    gap=Math.max(gap,arena.tick-last);
    rows.push({a,b,level,swap,seed,contacts,fast,first,gap,ticks:arena.tick,winner:arena.outcome.winnerId==='p'?a:b});
  }
  parentPort.postMessage({mode,rows});
}
