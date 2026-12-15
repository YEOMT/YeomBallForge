// Node 24. Supply a checkout of 33c00e6. The hook is scoped to each
// worker's archived engine. Neither checkout is edited by the experiment.
import {readFileSync,writeFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const samples=['final','holdout'].map(name=>JSON.parse(readFileSync('docs/evidence-v3.9.3/balance/'+name+'/matrix.json')));
const {roster}=samples[0];
const punch=process.argv.includes('--punch');
const jobs=punch?[['sig_one_punch',20]]:[['scrap_mech',16],['gravity',9]];
const windows={
  sig_one_punch:['punch-contact'],
  scrap_mech:['scrap_mech','signature-plate','signature-booster','signature-magnet','signature-pincer','signature-reverse',
    'signature-magnet-dive','signature-hunter','signature-assemble','signature-punch','signature-recall-armor','signature-magnet-rail'],
  gravity:['collapse','signature-collapse','signature-corequake']
};
if(isMainThread){
  assert.ok(process.argv[2],'Pass the v3.9.3 archive root');
  const root=pathToFileURL(resolve(process.argv[2])).href;
  const rows=(await Promise.all((punch?[0,4,8]:[0,5,10,15]).map(boost=>new Promise((ok,fail)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{root,boost},argv:process.argv.slice(2)});
    w.on('message',ok);w.on('error',fail);
  })))).flat();
  if(punch)assert.deepEqual(rows.slice(0,2).map(r=>r.winPct),[37.25,43]);
  else assert.deepEqual(rows.slice(0,4).map(r=>r.winPct),[33.75,42,34.25,39]);
  const keys=Object.keys(rows[0]);
  writeFileSync('docs/evidence-v3.9.4/'+(punch?'punch':'middle')+'.csv',[keys,...rows.map(row=>keys.map(k=>row[k]))].map(r=>r.join(',')).join('\n')+'\n');
  console.log(rows.map(r=>[r.job,r.sample,r.boost,r.winPct,r.hits,r.damage].join(' ')).join('\n'));
}else{
  const {root,boost}=workerData;
  const file=root+'/packages/sim/'+(punch?'signature-hidden39':'arena')+'.js';
  const hook=registerHooks({load(url,ctx,next){
    if(url!==file||!boost)return next(url,ctx);
    const key=punch?'const base = 1.10 * D;':'return base*skillWindow(h)*',source=readFileSync(new URL(url),'utf8');
    assert.ok(source.includes(key));
    const candidate='('+JSON.stringify(windows)+'[job]?.includes(h.kind)?'+(1+boost/100)+':1)*';
    return {format:'module',shortCircuit:true,source:source.replace(key,punch?'const base = 1.10 * D * (u?'+(1+boost/100)+':1);':key+candidate)};
  }});
  const {createArena,stepArena}=await import(root+'/packages/sim/arena.js');
  const {signaturePreset}=await import(root+'/packages/content/signature-build.js');
  hook.deregister();
  const rows=[];
  for(const [job,lv] of jobs)for(const [fresh,{seeds,patterns}] of samples.entries()){
    const build=(k,i,j)=>({...signaturePreset(k,lv-1,patterns[i%patterns.length],(i%2===1)!==!!fresh?'a':'b'),id:String(j),name:k});
    let games=0,wins=0,hits=0,damage=0,pair=0,ticks=0,ko=0,reached=0;
    for(const [i,x] of roster.entries())for(const y of roster.slice(i)){
      pair++;
      if(x===y||x!==job&&y!==job)continue;
      for(const side of [0,1])for(const [index,seed] of seeds.entries()){
        const ids=side?[y,x]:[x,y],sourceId=String(ids.indexOf(job));
        const a=createArena(ids.map((k,j)=>build(k,index+3*(j^side)+fresh*pair,j)),{seed});
        const before=hits;
        while(!a.done){
          stepArena(a);
          for(const e of a.tickEvents)if(e.sourceId===sourceId&&e.damage>0&&windows[job].includes(e.kind)){
            hits++;damage+=e.damage;
          }
        }
        ticks+=a.tick;games++;ko+=+(a.outcome.reason==='ko');reached+=+(hits!==before);wins+=+(a.outcome.winnerId===sourceId);
      }
    }
    rows.push({job,lv,sample:fresh?'holdout':'primary',boost,games,wins,winPct:wins/games*100,
      hits,damage:+damage.toFixed(1),reached,ko,seconds:+(ticks/games/60).toFixed(3)});
  }
  parentPort.postMessage(rows);
}
