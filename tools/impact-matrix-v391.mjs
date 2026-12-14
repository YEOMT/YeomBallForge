// Standard: node tools/impact-matrix-v391.mjs --out artifacts/v391/main --workers 6
// Baseline: add --root artifacts/v391/base --reference docs/evidence-v3.9.0/balance/matchups.csv
// Holdout: --holdout (two independent seeds, novel mixed lanes; 6,000 duels).
// --ring uses 60 fixed pairs with five distinct opponents per participant.
// Subset: --groups new,cross --only sig_rail --against blade,bolt --levels 9,16 --seeds 2
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {createHash} from 'node:crypto';
import {totals,addTo,play} from './impact-metrics-v391.mjs';

const extra=id=>id.startsWith('sig_');
const group=(x,y)=>x===y?'mirror':extra(x)!==extra(y)?'cross':extra(x)?'new':'old';
const round=x=>Number.isFinite(x)?+x.toFixed(4):'';
const pct=(n,d)=>round(100*n/d);
const patterns=['a','b','c','abc','bca','cab','acb','bac'];
const fresh=['baacbcb','accbaac','acbcaba','bbccaba','acbaabc','cbabaab',
  'bacbcca','bbabacc','ccbcaab','cabbbac','caabcba','baccbab'];

function config(){
  const keys=['root','out','groups','only','against','workers','seeds','start','levels','reference','seed-list'];
  const {values:v}=parseArgs({options:{...Object.fromEntries(keys.map(k=>[k,{type:'string'}])),
    ring:{type:'boolean'},holdout:{type:'boolean'},quiet:{type:'boolean'}}});
  const count=Number(v.seeds??(v.holdout?2:8)),start=Number(v.start??(v.holdout?493001:390001));
  const seeds=v['seed-list']?.split(',').map(Number)??Array.from({length:count},(_,i)=>start+i);
  const levels=(v.levels??'3,9,16,20,22').split(',').map(Number);
  const workers=Number(v.workers??4);
  for(const [xs,min,max] of [[levels,2,22],[seeds,1,0xffffffff],[[workers],1,16]]){
    if(xs.length===0||new Set(xs).size!==xs.length||xs.some(n=>!Number.isInteger(n)||n<min||n>max))
      throw Error('invalid levels, seeds or workers');
  }
  const groups=(v.groups??'old,cross,new,mirror').split(',');
  if(groups.some(g=>!['old','new','cross','mirror'].includes(g)))throw Error('unknown group');
  return {out:v.out??'artifacts/v391/matrix',engine:pathToFileURL(resolve(v.root??'.')).href,
    groups,only:v.only?.split(','),against:v.against?.split(','),levels,seeds,workers,
    ring:!!v.ring,holdout:!!v.holdout,reference:v.reference,quiet:v.quiet};
}

const cfg=isMainThread?config():workerData.cfg;
const {SIGNATURE_CLASSES,SIGNATURE_META}=await import(cfg.engine+'/packages/content/signature-v3.js');
const roster=Object.keys(SIGNATURE_CLASSES);
const {signaturePreset}=await import(cfg.engine+'/packages/content/signature-build.js');
const {createArena,stepArena}=await import(cfg.engine+'/packages/sim/arena.js');
const {seeds,levels,holdout}=cfg;
function build(k,n,index,seat,pairIndex){
  // The standard suite matches v3.9.0, including the opponent's +3 offset,
  // independent of left/right orientation. Holdout changes both pick lanes.
  const p=holdout?index+pairIndex:index;
  const choices=holdout?fresh[p%fresh.length]:patterns[p%8];
  const area=(p%2===1)!==holdout?'a':'b';
  return {...signaturePreset(k,Math.min(n-1,19),choices,area,Math.max(0,n-20)),id:String(seat),name:k};
}
function measure(task,timing){
  const {x,y,n,pairIndex}=task;
  const sides=[totals(),totals()],kinds=new Map(),games=[],wins=[0,0];
  for(let side=0;side<2;side++){
    const pair=side?[y,x]:[x,y],counts=side?[sides[1],sides[0]]:sides;
    for(const [i,seed] of seeds.entries()){
      const a=createArena(pair.map((k,j)=>build(k,n,i+3*(side^j),j,pairIndex)),{seed});
      try{
        play(a,stepArena,counts,timing,kinds);
      }catch(e){throw Error([x,y,n,seed,side,a.tick,e.message].join(', '),{cause:e});}
      wins[side]+=Number(+a.outcome.winnerId===side);
      games.push(a.tick);
    }
  }
  return {...task,sides,kinds,games,wins};
}
function wilson(w,g){
  const z=1.95996398454,q=z*z,p=w/g,c=1+q/g;
  const m=(p+q/(2*g))/c,d=z*Math.sqrt(p*(1-p)/g+q/(4*g*g))/c;
  return {lo95:round(100*(m-d)),hi95:round(100*(m+d))};
}
function stats(s){
  const d=s.body+s.skill;
  return {games:s.games,wins:s.wins,winPct:pct(s.wins,s.games),...wilson(s.wins,s.games),
    koPct:pct(s.ko,s.games),meanSec:round(s.ticks/s.games/60),firstSec:round(s.firstTick/(s.games-s.noContact)/60),
    gap8Pct:pct(s.gap8,s.games),contactsPerGame:round(s.contacts/s.games),
    damagePerGame:round(d/s.games),skillPerGame:round(s.skill/s.games),
    paidSkillPerRoot:round(s.actualSkillLoss/s.auditedRoots),netSkillPerGame:round(s.dealtSkill/s.games),
    perPaidRoot:round(s.skill/s.skillRoots),nearPct:pct(s.near,d),farPct:pct(s.far,d),wallPct:pct(s.wall,d),
    castsPerGame:round(s.casts/s.games),castPct:pct(s.casts,s.ready),connectPct:pct(s.connected,s.casts),
    usePct:pct(s.ultimates,s.ultimateReady),railPct:pct(s.railHit,s.railLaunch),
    railSec:round(s.railWaitTicks/s.railHit/60),blastPct:pct(s.blastHit,s.blasts),
    returnPct:pct(s.returnedQi,s.stores),expirePct:pct(s.expired,s.stores),
    returnSec:round(s.qiTicks/s.returnedQi/60),...s};
}
function median(xs){
  xs.sort((a,b)=>a-b);
  return round((xs[(xs.length-1)>>1]+xs[xs.length>>1])/120);
}
function table(rows){
  const fields=Object.keys(rows[0]);
  return [fields.join(','),...rows.map(r=>fields.map(k=>typeof r[k]==='number'?round(r[k]):r[k]).join(','))].join('\n')+'\n';
}
function report(rows,timing){
  const save=(f,body)=>writeFileSync(join(cfg.out,f),body);
  const base=cfg.reference?new Map(readFileSync(cfg.reference,'utf8').trim().split(/\r?\n/).slice(1).map(r=>{
    const [x,y,n,l,rgt]=r.split(',');return [[x,y,n].join(','),[+l,+rgt]];
  })):null;
  const folded=new Map(),perGroup=new Map(),matchups=[],kinds=new Map(),lengths=[];
  const collect=(map,k,s,durations)=>{
    if(!map.has(k))map.set(k,{s:totals(),ticks:[]});
    const row=map.get(k);addTo(row.s,s);row.ticks.push(...durations);
  };
  const digest=createHash('sha256');
  for(const {x,y,n,wins,games,sides,kinds:events} of rows){
    const g=group(x,y),s=sides[0],c=[x,y,n].join(',');
    if(base&&wins.some((v,i)=>v!==base.get(c)?.[i]))throw Error('baseline mismatch '+c);
    digest.update(JSON.stringify([x,y,n,wins,games,sides]));
    matchups.push({classA:x,classB:y,level:n,A_wins_left:wins[0],A_wins_right:wins[1],
      A_winPct:pct(s.wins,s.games),...wilson(s.wins,s.games),games:s.games,group:g,
      ko:s.ko,meanSec:round(s.ticks/s.games/60),medianSec:median(games),
      firstSec:round(s.firstTick/(s.games-s.noContact)/60),noContact:s.noContact,gap8:s.gap8,
      damageA:s.skill+s.body,damageB:sides[1].skill+sides[1].body,castsA:s.casts,castsB:sides[1].casts,
      paidCastsA:s.connected,paidCastsB:sides[1].connected});
    lengths.push(...games);
    for(const [i,id] of [x,y].entries()){
      const focal=sides[i];
      for(const level of ['all',n]){
        collect(folded,[g,id,level].join(','),focal,games);
        collect(folded,['all',id,level].join(','),focal,games);
        // Cross is always viewed from the new player's side. Homogeneous
        // groups count each entrant, so their pooled wins are 50% by design.
        if(g!=='cross'||extra(id))collect(perGroup,[g,level].join(','),focal,games);
      }
    }
    for(const [key,v] of events){
      const id=[g,n,key].join(',');
      if(!kinds.has(id))kinds.set(id,{hits:0,damage:0});
      const k=kinds.get(id);k.hits+=v.hits;k.damage+=v.damage;
    }
  }
  function summarize(data,fields){
    return [...data.keys()].sort().map(k=>{
      const {s,ticks}=data.get(k);
      return {...Object.fromEntries(k.split(',').map((v,i)=>[fields[i],v])),...stats(s),medianSec:median(ticks)};
    });
  }
  const classes=summarize(folded,['group','id','level']),groups=summarize(perGroup,['group','level']);
  save('summary.csv',table(classes));
  save('groups.csv',table(groups));
  save('matchups.csv',table(matchups));
  save('damage.csv',table([...kinds.keys()].sort().map(k=>{
    const [g,n,id,kind]=k.split(','),{hits,damage}=kinds.get(k);
    return {group:g,level:n,id,kind,hits,damage,perHit:damage/hits};
  })));
  const totalsAll=matchups.reduce((a,v)=>({ko:a.ko+v.ko,noContact:a.noContact+v.noContact,gap8:a.gap8+v.gap8}),
    {ko:0,noContact:0,gap8:0});
  const m={...timing,version:SIGNATURE_META,node:process.version,holdout,levels,seeds,
    groups:cfg.groups,ring:cfg.ring,only:cfg.only,against:cfg.against,matchedReference:base?rows.length:null,
    games:lengths.length,...totalsAll,koPct:pct(totalsAll.ko,lengths.length),
    meanSec:round(timing.ticks/lengths.length/60),medianSec:median(lengths),
    matrixSHA256:digest.digest('hex')};
  save('matrix.json',JSON.stringify(m,null,2)+'\n');
  console.log(m.games+' games, KO '+m.koPct+'%, '+m.meanSec+'s mean; '+m.elapsedSeconds+'s elapsed');
  for(const g of cfg.groups){
    const rates=classes.filter(v=>v.group===g&&v.level==='all'&&(g!=='cross'||extra(v.id)));
    if(!rates.length)continue;
    const head=groups.filter(v=>v.group===g);
    console.log(g,head.map(v=>v.level+'='+v.winPct).join(' '),rates.map(v=>v.id+'='+v.winPct).join(' '));
  }
}

if(!isMainThread){
  const {queue,tasks}=workerData;
  const timer={hist:new Uint32Array(10001),ticks:0,us:0,maxEvents:0,heap:0};
  while(true){
    const index=Atomics.add(queue,0,1);
    if(index>=tasks.length)break;
    const data=measure(tasks[index],timer);
    timer.heap=Math.max(timer.heap,process.memoryUsage().heapUsed);
    parentPort.postMessage({index,data});
  }
  parentPort.postMessage({timer});
}else{
  const start=performance.now(),cpu=process.cpuUsage();
  const tasks=[];
  let pairIndex=0;
  const include=(x,y)=>(!cfg.only||cfg.only.includes(x))&&(!cfg.against||cfg.against.includes(y));
  for(const id of [...(cfg.only??[]),...(cfg.against??[])])if(!roster.includes(id))throw Error('unknown ID '+id);
  for(const [i,x] of roster.entries())for(const y of roster.slice(i)){
    pairIndex++;
    if(cfg.ring&&![1,7,12,17,23].includes(roster.indexOf(y)-i))continue;
    if(!cfg.groups.includes(group(x,y))||!(include(x,y)||include(y,x)))continue;
    for(const n of levels)tasks.push({x,y,n,pairIndex});
  }
  if(!tasks.length)throw Error('empty selection');
  mkdirSync(cfg.out,{recursive:true});
  const queue=new Int32Array(new SharedArrayBuffer(4)),rows=[],hist=new Uint32Array(10001);
  const workers=Math.min(cfg.workers,tasks.length);
  let us=0,ticks=0,maxEvents=0,heap=0,rss=0,done=0;
  const poll=setInterval(()=>{rss=Math.max(rss,process.memoryUsage.rss());},250).unref();
  await Promise.all(Array.from({length:workers},()=>new Promise((yes,no)=>{
    const thread=new Worker(new URL(import.meta.url),{workerData:{tasks,cfg,queue}});
    thread.once('error',no);
    thread.once('exit',code=>{if(code!==0)no(Error('worker exit '+code));});
    thread.on('message',({index,data,timer})=>{
      if(timer){
        us+=timer.us;ticks+=timer.ticks;maxEvents=Math.max(maxEvents,timer.maxEvents);
        heap=Math.max(heap,timer.heap);
        timer.hist.forEach((v,j)=>hist[j]+=v);yes();return;
      }
      rows[index]=data;done++;
      if(!cfg.quiet&&done%Math.max(25,Math.floor(tasks.length/20))===0)
        console.log('completed',done*2*seeds.length,'/',tasks.length*2*seeds.length);
    });
  })));
  clearInterval(poll);
  if(done!==tasks.length)throw Error('incomplete matrix');
  let cumulative=0;
  report(rows,{workers,ticks,maxEvents,meanTickUs:round(us/ticks),
    p95TickUsUpper:1+hist.findIndex(v=>(cumulative+=v)>=ticks*.95),
    peakRssMiB:round(rss/1048576),maxWorkerHeapMiB:round(heap/1048576),
    cpuUs:process.cpuUsage(cpu),elapsedSeconds:round((performance.now()-start)/1000)});
}
