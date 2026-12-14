// node tools/impact-matrix-v39.mjs <output directory> <workers> [path to main for parity]
import {Worker,workerData,isMainThread} from 'node:worker_threads';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {createArena,stepArena} from '../packages/sim/arena.js';

const classes=Object.keys(SIGNATURE_CLASSES),levels=[3,9,16,20,22];
const keys=['games','wins','ko','tick','first','noContact','attempts','skillHits','blocks','reverse','wall','grabTicks','ultimates'];
const fresh=()=>({...Object.fromEntries(keys.map(k=>[k,0])),minImpulse:Infinity,maxImpulse:0,maxProjectiles:0,maxFields:0});
const counts=()=>Object.fromEntries(classes.map(k=>[k,fresh()]));
const patterns=['a','b','c','abc','bca','cab','acb','bac'];
const attempts=new Set(['brawler-start','taichi-release','rail-launch','bomb-spawn','punch-contact','balloon-contact','grab-start']);
const preset=(id,n,side,i,build=signaturePreset)=>({...build(id,Math.min(n-1,19),patterns[i%8],i%2?'a':'b',Math.max(0,n-20)),id:String(side),name:id});
const round=n=>Number.isFinite(n)?+n.toFixed(3):0;
const pct=(n,total)=>round(100*n/total);
function run(x,y,n,i,side,stats,metrics){
  const pair=side?[y,x]:[x,y],seed=390001+i;
  const a=createArena(pair.map((k,j)=>preset(k,n,j,i+3*(side^j))),{seed});
  const players=pair.map(id=>stats[id]);
  let first=0;
  const roots=new Set(),grab=[0,0];
  while(!a.done){
    const t=performance.now();
    stepArena(a);
    const elapsed=performance.now()-t;
    metrics.hist[Math.min(1000,Math.floor(elapsed*1000))]++;
    metrics.ticks++;metrics.ms+=elapsed;
    if(a.impact.last&&!first)first=a.impact.last;
    metrics.maxEvents=Math.max(metrics.maxEvents,a.tickEvents.length);
    if(a.eventOverflow)throw Error('events');
    for(const e of a.tickEvents){
      const j=+e.sourceId,s=players[j];
      if(e.sourceId==null||!s)continue;
      const extra=pair[j].startsWith('sig_');
      if(e.type==='skill'&&attempts.has(e.kind)||!extra&&['signature','skill','shot','field'].includes(e.type)){
        if(!roots.has(e.rootAttackId)){s.attempts++;roots.add(e.rootAttackId);}
      }
      if(e.type==='signature'&&e.kind==='transcend')s.ultimates++;
      if(e.type==='skill'&&e.kind==='grab-start')grab[j]=a.tick;
      if(grab[j]&&['grab-release','grab-cancel'].includes(e.kind)){s.grabTicks+=a.tick-grab[j];grab[j]=0;}
      if(e.type==='block'||e.blocked>0&&e.type==='hit')s.blocks++;
      if(e.kind==='bomb-retake'||e.reflected)s.reverse++;
      if(e.type==='hit'&&e.damage>0){
        if(e.kind!=='body')s.skillHits++;
        if(e.kind==='wallslam')s.wall++;
        if(e.impulse>0){s.minImpulse=Math.min(s.minImpulse,e.impulse);s.maxImpulse=Math.max(s.maxImpulse,e.impulse);}
      }
    }
    for(let j=0;j<2;j++){
      const b=a.balls[j],s=players[j];
      if(!Number.isFinite(b.x+b.y+b.hp+b.vx+b.vy)||b.hp<0||b.x<b.r-.01||b.y<b.r-.01||b.x>a.width-b.r+.01||b.y>a.height-b.r+.01)throw Error(JSON.stringify({pair,seed,n,j,x:b.x,y:b.y,r:b.r,tick:a.tick}));
      let p=(b.sig.state.bombs39?.length??0)+(b.sig.state.punch39?1:0),f=0;
      for(const pool of [a.objects,a.sig.objects])for(const o of pool)if(o.owner===b)o.field?f++:p++;
      s.maxProjectiles=Math.max(s.maxProjectiles,p);s.maxFields=Math.max(s.maxFields,f);
      if(p>6||f>3)throw Error('object budget '+pair);
    }
  }
  if(!a.outcome?.winnerId)throw Error('missing result');
  for(let j=0;j<2;j++){
    const s=players[j];s.games++;s.wins+=Number(a.outcome.winnerId===String(j));s.ko+=Number(a.balls.some(b=>!b.hp));
    s.tick+=a.tick;s.first+=first;s.noContact+=Number(!first);
  }
  return Number(+a.outcome.winnerId===side);
}
function digest(module,x,y,side,i){
  const n=[3,9,16,20][i],seed=38001+i;
  const a=module.createArena((side?[y,x]:[x,y]).map((k,j)=>preset(k,n,j,i+3*(side^j),module.signaturePreset)),{seed});
  const hash=createHash('sha256');
  while(!a.done){
    module.stepArena(a);
    if(a.tickEvents.length)hash.update(JSON.stringify(a.tickEvents));
  }
  return [a.tick,a.outcome.winnerId,...a.balls.map(b=>b.hp),hash.digest('hex')].join('|');
}

if(!isMainThread){
  const {jobs,base}=workerData;
  const stats=counts(),metrics={ticks:0,ms:0,maxEvents:0,hist:Array(1001).fill(0)};
  const now={createArena,stepArena,signaturePreset};
  const old=base?Object.assign({},await import(base+'/packages/sim/arena.js'),await import(base+'/packages/content/signature-build.js')):null;
  const rows=[];let compared=0;
  for(const [x,y] of jobs){
    if(old&&!x.startsWith('sig_')&&!y.startsWith('sig_')){
      for(let side=0;side<2;side++)for(let i=0;i<4;i++){
        if(digest(now,x,y,side,i)!==digest(old,x,y,side,i))throw Error('parity '+[x,y,i,side]);
        compared++;
      }
    }
    for(const n of levels){
      const wins=[0,0];
      for(let side=0;side<2;side++)for(let i=0;i<8;i++)wins[side]+=run(x,y,n,i,side,stats,metrics);
      rows.push([x,y,n,...wins,pct(wins[0]+wins[1],16)]);
    }
  }
  const {parentPort}=await import('node:worker_threads');
  parentPort.postMessage({rows,stats,metrics,compared});
}else{
  const [, ,dir='artifacts/v390/matrix',num='6',path]=process.argv;
  const start=performance.now(),cpu=process.cpuUsage(),base=path?pathToFileURL(resolve(path)).href:null;
  const jobs=classes.flatMap((x,i)=>classes.slice(i).map(y=>[x,y]));
  const stats=counts(),rows=[],hist=Array(1001).fill(0);
  let peakRss=0,compared=0,ticks=0,ms=0,maxEvents=0;
  const timer=setInterval(()=>{peakRss=Math.max(peakRss,process.memoryUsage().rss);},500).unref();
  await Promise.all(Array.from({length:+num},(_,i)=>new Promise((yes,no)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{jobs:jobs.filter((_,j)=>j%num===i),base}});
    w.once('error',no);w.once('message',r=>{
      rows.push(...r.rows);compared+=r.compared;ms+=r.metrics.ms;ticks+=r.metrics.ticks;
      maxEvents=Math.max(maxEvents,r.metrics.maxEvents);
      r.metrics.hist.forEach((v,j)=>hist[j]+=v);
      for(const cl of classes)for(const k in stats[cl]){
        const s=stats[cl],v=r.stats[cl][k];
        s[k]=k==='minImpulse'?Math.min(s[k],v):k.startsWith('max')?Math.max(s[k],v):s[k]+v;
      }
      console.log('verified',rows.length*16);yes();
    });
  })));
  clearInterval(timer);mkdirSync(dir,{recursive:true});
  let sum=0;
  const m={node:process.version,workers:+num,games:rows.length*16,compared,differences:compared?0:null,ticks,
    maxEvents,meanTickUs:round(ms*1000/ticks),p95TickUsUpper:1+hist.findIndex(v=>(sum+=v)>=ticks*.95),
    peakRssMiB:round(peakRss/1048576),cpu:process.cpuUsage(cpu),elapsedSeconds:round((performance.now()-start)/1000)};
  const save=(f,data)=>writeFileSync(join(dir,f),data+'\n');
  save('matrix.json',JSON.stringify(m,null,2));
  save('matchups.csv',['classA,classB,level,A_wins_left_8,A_wins_right_8,A_winPct',...rows.sort().map(r=>r.join(','))].join('\n'));
  const report=classes.map(id=>{const s=stats[id];return {id,...s,winPct:pct(s.wins,s.games),koPct:pct(s.ko,s.games),firstSeconds:round(s.first/(s.games-s.noContact)/60),meanSeconds:round(s.tick/s.games/60)};});
  save('classes.csv',[Object.keys(report[0]).join(','),...report.map(r=>Object.values(r).map(v=>typeof v==='number'?round(v):v).join(','))].join('\n'));
  console.log(m,report.map(r=>r.id+'='+r.winPct));
}
