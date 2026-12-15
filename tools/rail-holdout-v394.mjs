// Reuse the full v393 matrix's one-based pairIndex (including mirrors).
// Shift only the RNG seed across cohorts. Assignment of builds/domains repeats every two seeds.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';

const dir='docs/evidence-v3.9.4/';
const {roster,patterns}=JSON.parse(readFileSync(dir+'balance/holdout/matrix.json'));
const seeds=[592201,592202,694601,694602,814401,814402],id='sig_rail';
const openingOnly=process.argv.includes('--opening');
const columns=['engine','level','seed','seat','other','build','domain','opponentBuild','opponentDomain','won','slides','launches','rams','contact','duration','hpDamage','firstLaunch','cornerTurns','missPairs'];
if(isMainThread){
  const raw=await Promise.all(['old','final'].map(engine=>new Promise((ok,bad)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{engine,openingOnly,root:engine==='old'?process.argv[2]??'artifacts/v394/base':'.'}});
    worker.once('message',ok).once('error',bad);
  })));
  const rows=raw.flat();
  if(openingOnly){
    const path=dir+'rail-opening.csv';
    const keys=['engine','seed','seat','other','firstSlide','firstEnd','firstReason','firstContact','firstLaunch','won'];
    writeFileSync(path,[keys.join(','),...rows.map(r=>keys.map(k=>k==='firstContact'?r.contact:r[k]).join(','))].join('\n')+'\n');
    for(const engine of ['old','final'])for(const seed of seeds.slice(0,2))for(const seat of [0,1]){
      const sample=rows.filter(r=>r.engine===engine&&r.seed===seed&&r.seat===seat);
      console.log(engine,seed,seat,Object.fromEntries(Object.entries(Object.groupBy(sample,r=>r.firstReason)).map(([k,v])=>[k,v.length])));
    }
  }else{
    const summary=[];
    const stats=(label,sample)=>{
      const count=k=>sample.reduce((n,row)=>n+row[k],0);
      const avg=(k,cond=()=>true)=>+(sample.filter(cond).reduce((n,row)=>n+row[k],0)/sample.filter(cond).length).toFixed(3);
      const games=sample.length;
      return {label,games,wins:count('won'),winPct:+(count('won')*100/games).toFixed(1),slides:count('slides'),
        launches:count('launches'),paidRams:count('rams'),paidPct:+(100*count('rams')/count('launches')).toFixed(2),
        meanFirstContactS:avg('contact',r=>r.contact>=0),noContact:sample.filter(r=>r.contact<0).length,
        meanFirstLaunchS:avg('firstLaunch',r=>r.firstLaunch>=0),withoutLaunch:sample.filter(r=>!r.launches).length,
        withoutRam:sample.filter(r=>!r.rams).length,meanDurationS:avg('duration'),meanRamDamage:avg('hpDamage'),missPairs:count('missPairs')};
    };
    for(const engine of ['old','final'])for(const level of [20,22]){
      const subset=rows.filter(r=>r.engine===engine&&r.level===level);
      const holdout=stats('holdout',subset.filter(r=>r.seed<600000)),fresh=stats('fresh',subset.filter(r=>r.seed>=600000));
      summary.push({engine,level,holdout,fresh,bySeed:seeds.map(seed=>{
        const batch=subset.filter(r=>r.seed===seed);
        return {overall:stats(seed,batch),seats:[0,1].map(side=>stats(side,batch.filter(r=>r.seat===side)))};
      })});
      console.log(engine,level,[holdout,fresh].map(x=>[x.winPct,x.paidPct,x.meanFirstContactS,x.withoutRam]));
    }
    writeFileSync(dir+'rail-holdout.csv',[columns.join(','),...rows.map(r=>columns.map(k=>r[k]).join(','))].join('\n')+'\n');
    writeFileSync(dir+'rail-holdout.json',JSON.stringify({seeds,patterns,summary},null,2)+'\n');
    assert.deepEqual(summary.map(r=>r.holdout.wins),[36,38,19,21]);
  }
}else{
  const {engine,root}=workerData;
  const load=file=>import(pathToFileURL(resolve(root,'packages/'+file+'.js')));
  const {signaturePreset}=await load('content/signature-build');
  const {createArena,stepArena}=await load('sim/arena');
  let pairIndex=0;
  const out=[];
  for(const [i,x] of roster.entries())for(const y of roster.slice(i)){
    pairIndex++;
    if(x===y||x!==id&&y!==id)continue;
    for(const level of [20,22])for(const [index,seed] of seeds.entries())for(const seat of [0,1]){
      if(workerData.openingOnly&&(level!==20||index>=2))continue;
      const side=x===id?seat:1-seat;
      const builds=(side?[y,x]:[x,y]).map((k,j)=>{
        const p=index%2+3*(side^j)+pairIndex;
        const build=patterns[p%patterns.length],domain=p%2?'b':'a';
        return {build,domain,params:{...signaturePreset(k,19,build,domain,level-20),id:String(j),name:k}};
      });
      const {build,domain}=builds[seat],opp=builds[1-seat];
      const a=createArena(builds.map(k=>k.params),{seed}),b=a.balls[seat];
      const r={engine,level,seed,seat,other:opp.params.classId,build,domain,opponentBuild:opp.build,opponentDomain:opp.domain,
        slides:0,launches:0,rams:0,contact:-1,hpDamage:0,firstLaunch:-1,cornerTurns:0,missPairs:0};
      let wall;
      const rides=[];
      while(!a.done){
        const sliding=b.sig.state.rail39?.sliding;
        stepArena(a);
        const contact=a.tickEvents.some(e=>e.bodyContact)||a.impact?.contacts.at(-1)?.tick===a.tick;
        if(!r.firstEnd&&sliding&&!b.sig.state.rail39?.sliding){
          r.firstEnd=a.tick;
          r.firstReason=a.tickEvents.some(e=>e.kind==='rail-launch'&&e.sourceId===b.id)?'launch':contact?'interrupted-by-contact':'other';
        }
        if(r.contact<0&&(a.tickEvents.some(e=>e.bodyContact)||a.impact?.contacts.at(-1)?.tick===a.tick))r.contact=+(a.tick/60).toFixed(4);
        for(const e of a.tickEvents){
          if(e.sourceId!==b.id)continue;
          if(e.kind==='rail-slide'){r.firstSlide??=a.tick;r.slides++;wall=[e.nx,e.ny].join('/');}
          if(e.kind==='rail-turn')r.cornerTurns++;
          if(e.kind==='rail-launch'){
            r.launches++;
            if(r.firstLaunch<0)r.firstLaunch=+(a.tick/60).toFixed(4);
            rides.push({wall,paid:false});
          }
          if(e.kind==='rail-ram'&&e.type==='hit'&&e.damage>0){
            r.rams++;r.hpDamage+=e.damage;rides.at(-1).paid=true;
          }
        }
      }
      for(let j=1;j<rides.length;j++){
        const prev=rides[j-1],next=rides[j];
        if(prev.wall===next.wall&&!prev.paid&&!next.paid)r.missPairs++;
      }
      r.firstReason??=r.firstSlide?'unfinished':'no-slide';
      r.won=Number(b.id===a.outcome.winnerId);
      r.duration=+(a.tick/60).toFixed(4);
      out.push(r);
    }
  }
  parentPort.postMessage(out);
}
