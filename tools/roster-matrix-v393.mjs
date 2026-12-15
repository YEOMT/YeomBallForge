// See docs/evidence-v3.9.3/balance/README.md for the experiment design.
import assert from 'node:assert/strict';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {createHash} from 'node:crypto';
import {totals,addTo,play} from './roster-metrics-v393.mjs';

const armor=['sig_brawler','sig_one_punch','sig_taichi','sig_rail'];
const contact=[...armor,'sig_warlord','sig_balloon'];
const group=x=>contact.includes(x)?'contact6':x.startsWith('sig_')?'new3':'legacy17';
const reference=JSON.parse(readFileSync(new URL('../docs/evidence-v3.9.2/balance/final/matrix.json',import.meta.url)));
const {roster,patterns}=reference;
const {patterns:fresh}=JSON.parse(readFileSync(new URL('../docs/evidence-v3.9.2/balance/holdout/matrix.json',import.meta.url)));
const balanced=['aaaaaaa','cccccca','bbbbbbb','aaaaaab','ccccccc','bbbbbbc'];
const round=x=>Number.isFinite(x)?+x.toFixed(4):'';
const pct=(n,d)=>round(100*n/d);
function config(){
  const keys=['out','only','against','workers','seeds','start','levels'];
  const flags=['new-builds','balanced','audit','quiet','prefix','priority'];
  const {values:v}=parseArgs({options:Object.fromEntries([...keys,...flags].map(k=>[k,
    {type:flags.includes(k)?'boolean':'string'}]))});
  const count=Number(v.seeds??(v.balanced?6:8)),start=Number(v.start??390001);
  assert.ok(Number.isInteger(count)&&count>0&&count<=64&&Number.isSafeInteger(start)&&start>0);
  const levels=(v.levels??'3,9,16,20,22').split(',').map(Number),workers=Number(v.workers??4);
  assert.ok(levels.length&&new Set(levels).size===levels.length&&levels.every(n=>Number.isInteger(n)&&n>=2&&n<=22));
  assert.ok(Number.isInteger(workers)&&workers>0&&workers<=16&&v.out);
  assert.ok(!v.balanced||!v['new-builds']&&count===6);
  assert.ok(!v.prefix||!v.balanced&&!v['new-builds']&&count===8&&start===390001);
  return {out:v.out,engine:pathToFileURL(resolve('.')).href,
    only:v.only?.split(','),against:v.against?.split(','),levels,workers,
    seeds:Array.from({length:count},(_,i)=>start+i),fresh:v['new-builds'],balanced:v.balanced,
    prefix:v.prefix,quiet:v.quiet,audit:v.audit,priority:v.priority};
}
const cfg=isMainThread?config():workerData.cfg;
const {SIGNATURE_CLASSES,SIGNATURE_META,SIGNATURE_HIDDEN_CLASSES}=await import(cfg.engine+'/packages/content/signature-v3.js');
assert.deepEqual([...roster].sort(),Object.keys(SIGNATURE_CLASSES).sort());
assert.equal(roster.length,26);
assert.deepEqual(SIGNATURE_HIDDEN_CLASSES,reference.hidden);
const approved={
  '3.9.3':[12,reference.version.economyVersion],
  '3.9.4':[13,'signature-economy-v3.9.4']
};
assert.deepEqual([SIGNATURE_META.abilityRevision,SIGNATURE_META.economyVersion],approved[SIGNATURE_META.combatVersion]);
const hidden=id=>SIGNATURE_HIDDEN_CLASSES.includes(id);
const {signaturePreset}=await import(cfg.engine+'/packages/content/signature-build.js');
const {createArena,stepArena}=await import(cfg.engine+'/packages/sim/arena.js');
const {seeds,levels}=cfg;
const profiles=cfg.fresh?fresh:cfg.balanced?balanced:patterns;
function build(k,n,index,seat,pairIndex){
  // Keep the v3.9.2 +3 opponent offset tied to the character, not to the seat.
  const p=cfg.fresh||cfg.balanced?index+pairIndex:index;
  const choices=profiles[p%profiles.length];
  const area=(p%2===1)!==!!cfg.fresh?'a':'b';
  return {...signaturePreset(k,Math.min(n-1,19),choices,area,Math.max(0,n-20)),id:String(seat),name:k};
}
function sum(dict,key,s){
  if(!dict.has(key))dict.set(key,totals());
  addTo(dict.get(key),s);
}
function measure(task,timing){
  const {x,y,n,pairIndex}=task;
  const sides=[totals(),totals()],kinds=new Map(),games=[],wins=[0,0];
  const slices=new Map(),hash=cfg.audit?createHash('sha256'):null;
  for(let side=0;side<2;side++){
    const pair=side?[y,x]:[x,y];
    for(const [i,seed] of seeds.entries()){
      const builds=pair.map((k,j)=>build(k,n,i+3*(side^j),j,pairIndex));
      const a=createArena(builds,{seed}),stats=[totals(),totals()];
      try{play(a,stepArena,stats,timing,kinds,hash);}
      catch(e){throw Error([x,y,n,seed,side,a.tick,e.message].join(', '),{cause:e});}
      for(const [j,s] of stats.entries()){
        addTo(sides[side^j],s);
        if(x===y)continue;
        const b=builds[j],key=[b.classId,n].join(',');
        if(cfg.prefix&&i<2)sum(slices,'prefix,'+key+',all',s);
        if(n>=16)sum(slices,'zone,'+key+','+b.awakeningPick,s);
        if(n>=20)sum(slices,'ultimate,'+key+','+b.augmentPicks[20],s);
        if(cfg.balanced)sum(slices,'combo,'+key+','+b.awakeningPick+b.augmentPicks[20],s);
      }
      wins[side]+=Number(+a.outcome.winnerId===side);
      games.push(a.tick);
    }
  }
  return {...task,sides,kinds,games,wins,slices,events:hash?.digest('hex')};
}
function wilson(w,g){
  const z=1.95996398454,q=z*z,p=w/g,c=1+q/g;
  const m=(p+q/(2*g))/c,d=z*Math.sqrt(p*(1-p)/g+q/(4*g*g))/c;
  return {lo95:round(100*(m-d)),hi95:round(100*(m+d))};
}

function stats(s){
  const n=s.games;
  return {games:n,wins:s.wins,winPct:pct(s.wins,n),...wilson(s.wins,n),koPct:pct(s.ko,n),
    meanSec:round(s.ticks/n/60),firstSec:round(s.firstTick/(n-s.noContact)/60),
    gap8Pct:pct(s.gap8,n),contactsPerGame:round(s.contacts/n),hpLeftPct:pct(s.hpShare,n),
    totalPerGame:round((s.body+s.skill)/n),bodyPerGame:round(s.body/n),skillPerGame:round(s.skill/n),
    ultsPerGame:round(s.ultimates/n),throwsPerGame:round(s.throws/n),steelPct:pct(s.steelHits,s.throws),
    steelImpulsePerHit:round(s.steelImpulse/s.steelHits),fangPct:pct(s.fangHits,s.warnings),
    fangsPerGame:round(s.warnings/n),healedPerGame:round(s.healing/n),unhealedHits:s.fangHits-s.heals,
    armorSec:round(s.armorTicks/n/60),armorPct:pct(s.armorTicks,s.ticks),
    meanKOSec:round(s.koTicks/s.ko/60),preContactKOPct:pct(s.preContactKO,n),
    castHitPct:pct(s.ultimateHitCasts,s.ultimates),actionHitPct:pct(s.pays,s.attempts),...s};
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
  const folded=new Map(),pooled=new Map(),matchups=[],kinds=new Map(),choices=new Map(),lengths=[];
  const digest=createHash('sha256');
  for(const {x,y,n,wins,games,sides,kinds:actions,slices,events} of rows){
    const first=sides[0],mirror=x===y;
    assert.equal(first.wins+sides[1].wins,games.length);
    assert.equal(wins[0]+wins[1],first.wins);
    digest.update(JSON.stringify([x,y,n,wins,games,sides,events]));
    matchups.push({classA:x,classB:y,level:n,A_wins_left:wins[0],A_wins_right:wins[1],
      A_winPct:pct(first.wins,first.games),...wilson(first.wins,first.games),games:first.games,
      ko:first.ko,meanSec:round(first.ticks/first.games/60),medianSec:median(games),
      firstSec:round(first.firstTick/(first.games-first.noContact)/60),noContact:first.noContact,
      damageA:round(first.skill+first.body),damageB:round(sides[1].skill+sides[1].body),
      ...Object.fromEntries(['incomingHitCount','armorDamage','rejectedEnemyKick','armorDual',
        'deniedControl','deniedGrab','deniedSlow','deniedFreeze','deniedSpace','deniedGravity','deniedOther']
        .flatMap(k=>[[k+'A',first[k]],[k+'B',sides[1][k]]])),
      ...(events?{timelineHash:events}:{})});
    lengths.push(...games);
    for(const [i,id] of [x,y].entries()){
      const focal=sides[i],other=i?x:y;
      for(const level of ['all',n]){
        const add=key=>sum(pooled,[key,level].join(','),focal);
        add('all');
        sum(folded,[mirror?'mirror':'distinct',id,level].join(','),focal);
        if(mirror){add('mirror');continue;}
        add('distinct');add(group(id));add(hidden(id)?'hidden':'normal');
        if(hidden(x)!==hidden(y))add(hidden(id)?'hidden-normal':'normal-hidden');
        if(group(other)==='legacy17'&&group(id)==='contact6')add('contact6-legacy17');
        if(group(other)==='legacy17'&&armor.includes(id))add('armor4-legacy17');
        if(!id.startsWith('sig_')&&!other.startsWith('sig_'))add('legacy17-internal');
      }
    }
    for(const [key,value] of slices)sum(choices,key,value);
    for(const [key,v] of actions){
      const id=[n,key].join(',');
      if(!kinds.has(id))kinds.set(id,{hits:0,damage:0});
      const k=kinds.get(id);k.hits+=v.hits;k.damage+=v.damage;
    }
  }
  const summarize=(data,names)=>[...data.keys()].sort().map(k=>({
    ...Object.fromEntries(k.split(',').map((v,i)=>[names[i],v])),...stats(data.get(k))}));
  const classes=summarize(folded,['group','id','level']),groups=summarize(pooled,['group','level']);
  save('summary.csv',table(classes));
  save('groups.csv',table(groups));
  save('matchups.csv',table(matchups));
  if(choices.size)save('builds.csv',table(summarize(choices,['group','id','level','pick'])));
  if(kinds.size)save('damage.csv',table([...kinds.keys()].sort().map(k=>{
    const [n,id,kind]=k.split(','),{hits,damage}=kinds.get(k);
    return {level:n,id,kind,hits,damage,perHit:damage/hits};
  })));
  const all=pooled.get('all,all');
  assert.equal(all.games,2*lengths.length);
  assert.equal(all.ticks,2*timing.ticks);
  assert.equal(all.wins,lengths.length);
  assert.equal(all.armorDual%2,0);
  assert.ok(!all.acceptedEnemyKick&&!all.motorHeadingDeltaByEnemy&&!all.bodyOnlyFailures);
  const m={...timing,version:SIGNATURE_META,node:process.version,fresh:!!cfg.fresh,balanced:!!cfg.balanced,
    levels,seeds,roster,hidden:SIGNATURE_HIDDEN_CLASSES,patterns:profiles,only:cfg.only,against:cfg.against,
    audit:!!cfg.audit,games:lengths.length,ko:all.ko/2,earlyKO:all.earlyKO/2,preContactKO:all.preContactKO/2,
    koPct:pct(all.ko,all.games),meanSec:round(timing.ticks/lengths.length/60),medianSec:median(lengths),
    matrixSHA256:digest.digest('hex')};
  save('matrix.json',JSON.stringify(m,null,2)+'\n');
  console.log(m.games+' games, KO '+m.koPct+'%, '+m.meanSec+'s mean, '+m.elapsedSeconds+'s elapsed');
  for(const id of [...armor,'sig_pure_basic','sig_golden_spin','sig_vampire']){
    const rates=classes.filter(v=>v.group==='distinct'&&v.id===id);
    if(rates.length)console.log(id,rates.map(v=>v.level+'='+v.winPct).join(' '));
  }
  console.log('contact6 vs legacy17',groups.filter(v=>v.group==='contact6-legacy17').map(v=>v.level+'='+v.winPct).join(' '));
}
// Collect complete 25-opponent estimates for the S4 review queue early.
const firstReview=['muhahan:16','prism:16','crimson:20','crystal:20','crystal:3','crimson:22',
  'sig_rail:3','sig_rail:9','sig_rail:16','sig_rail:20','sig_rail:22',
  'scrap_mech:3','scrap_mech:9','scrap_mech:16','scrap_mech:20','scrap_mech:22',
  'gravity:3','gravity:9','gravity:16','gravity:20','gravity:22',
  'mace:9','mace:16','portal:3','sig_pure_basic:20','sig_pure_basic:22'];
function priority({x,y,n}){
  const rank=id=>firstReview.indexOf(id+':'+n);
  return Math.min(...[rank(x),rank(y)].filter(i=>i>=0));
}
if(!isMainThread){
  const {queue,tasks,order}=workerData;
  const timer={hist:new Uint32Array(10001),ticks:0,us:0,maxEvents:0,heap:0};
  while(true){
    const next=Atomics.add(queue,0,1);
    if(next>=tasks.length)break;
    const index=order[next];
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
    if(!(include(x,y)||include(y,x)))continue;
    for(const n of levels)tasks.push({x,y,n,pairIndex});
  }
  if(!tasks.length)throw Error('empty selection');
  mkdirSync(cfg.out,{recursive:true});
  const queue=new Int32Array(new SharedArrayBuffer(4)),rows=[],hist=new Uint32Array(10001);
  const workers=Math.min(cfg.workers,tasks.length);
  const order=tasks.map((_,i)=>i),running=new Map();
  if(cfg.priority)order.sort((i,j)=>priority(tasks[i])-priority(tasks[j]));
  let us=0,ticks=0,maxEvents=0,heap=0,rss=0,done=0;
  const poll=setInterval(()=>{rss=Math.max(rss,process.memoryUsage.rss());},250).unref();
  await Promise.all(Array.from({length:workers},()=>new Promise((yes,no)=>{
    const thread=new Worker(new URL(import.meta.url),{workerData:{tasks,cfg,queue,order}});
    thread.once('error',no);
    thread.once('exit',code=>{if(code!==0)no(Error('worker exit '+code));});
    thread.on('message',({index,data,timer})=>{
      if(timer){
        us+=timer.us;ticks+=timer.ticks;maxEvents=Math.max(maxEvents,timer.maxEvents);
        heap=Math.max(heap,timer.heap);
        timer.hist.forEach((v,j)=>hist[j]+=v);yes();return;
      }
      rows[index]=data;done++;
      if(cfg.priority&&data.x!==data.y){
        for(const [j,id] of [data.x,data.y].entries()){
          const key=id+':'+data.n;
          sum(running,key,data.sides[j]);
          const complete=running.get(key);
          if(complete.games===25*2*seeds.length)console.log('complete',key,pct(complete.wins,complete.games),complete.games);
        }
      }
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
