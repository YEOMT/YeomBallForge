import fs from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';

import {aiBuild,aiPolicy} from '../apps/server/duo-roster.js';

const jobs=Object.keys(SIGNATURE_CLASSES);
const risk=[
 ['sig_brawler','sig_taichi'],['sig_balloon','sig_meteor'],['sig_golden_spin','sig_rebound'],
 ['sig_warlord','sig_golden'],['sig_daldong','sig_eclosion'],['portal','sig_mason'],
 ['sig_potential','muhahan'],['sig_slot','summoner']
];
const limit=2400;
const make=(c,i)=>{
  const pos=c.kind==='swap'?[1,0,2,3][i]:c.kind==='reverse'?[2,3,0,1][i]:i;
  const lane=(c.pattern+pos)%6;
  if(c.kind==='ai'&&i===1)return {...aiBuild(c.ai,c.level),id:'p'+i,name:'AI'};
  const level=c.level;
  return {...signaturePreset(c.roster[i],Math.min(19,level-1),['abc','bca','cab'][lane%3],
    'ab'[Math.floor(lane/3)],Math.max(0,level-20),level===23?'abc'[lane%3]:null),id:'p'+i,name:'Seat '+i};
};
const arena=c=>createArena(c.roster.map((_,i)=>make(c,i)),{mode:'duo',id:'d'+c.seed,seed:c.seed,combatTuning:{duoSide:c.side}});
function schedule(){
  const list=[];
  let index=0;
  function add(kind,roster,seed,level=23,pattern=0,side=260){list.push({kind,roster,seed,level,pattern,side});}
  for(const [i,x] of jobs.entries())for(const y of jobs.slice(i)){
    const n=index++;
    add('pairs',[x,y,jobs[(n*13+7)%45],jobs[(n*19+i+21)%45]],317000+n,[10,16,20,23][n%4],n%6);
  }
  for(const [i,x] of jobs.entries())for(let k=0;k<7;k++)
    add('mirror',[x,x,x,x],319000+i*7+k,k?23:2,Math.max(0,k-1));
  for(let i=0;i<8;i++)for(let k=0;k<8;k++){
    const opp=risk[(i+k%7+1)%8],team=risk[i],seed=316100+i*10+k;
    add('risk',[...team,...opp],seed,23,k);
    add('swap',[...team.slice().reverse(),...opp],seed,23,k);
    add('reverse',[...opp,...team],seed,23,k);
  }
  for(let i=0;i<60;i++){
    const roster=i<32?[...risk[i%8],...risk[(i+1+i%7)%8]]:
      [0,1,2,3].map(j=>jobs[(i*17+j*7)%45]);
    const seed=316001+i,level=[10,16,20,23][i%4],ai=aiPolicy(seed);
    for(const side of [252,260,268]){
      add('size',roster,seed,level,i%6,side);
      list.push({kind:'ai',roster:roster.with(1,ai.classId),seed,level,pattern:i%6,side,ai});
    }
  }
  return list;
}
function run(c){
  const a=arena(c),skills=[{}, {}, {}, {}];
  let firstContact=null,firstOut=null,events=0,maximum=0,secondaryDamage=0,damage=0,allyContacts=0;
  const amounts=new Map(),areas=new Set();
  const check=(x,text)=>{if(!x)throw Error(JSON.stringify({c,tick:a.tick,text}));};
  while(!a.done){
    stepArena(a);
    check(!a.eventOverflow&&a.tick<=limit,'overflow/time');
    for(const b of a.balls){
      check(Number.isFinite(b.x+b.y+b.vx+b.vy+b.kx+b.ky+b.hp)&&b.hp>=0,'numeric');
      check(!b.alive||(b.x>=b.r-.001&&b.x<=a.width-b.r+.001&&b.y>=b.r-.001&&b.y<=a.height-b.r+.001),'bounds '+b.id);
      check(!b.sig.enemy||b.sig.enemy.teamId!==b.teamId,'target');
      if(!b.alive)firstOut??=a.tick;
      for(const d of b.dots.values())check(d.owner.teamId!==b.teamId,'ally dot');
    }
    for(const r of a.duo.pairs)if(r.raw===a.tick){
      if(r.b.teamId===r.t.teamId)allyContacts++;else firstContact??=a.tick;
    }
    events+=a.tickEvents.length;
    maximum=Math.max(maximum,a.tickEvents.length);
    for(const e of a.tickEvents){
      const b=a.index.get(e.sourceId),t=a.index.get(e.targetId);
      if(['hit','elimination'].includes(e.type)){
        check(!t||!b||b===t||t.teamId!==b.teamId,'friendly fire '+e.kind);
        if(e.type==='hit'){
          damage+=e.damage;
          const k=e.sourceId+':'+e.attackId+':'+e.kind;
          amounts.set(k,(amounts.get(k)??0)+e.damage);
          if(e.secondary){secondaryDamage+=e.damage;areas.add(k);}
        }
      }
      if(!b||!['hit','skill','signature','block','heal','signature-spawn','shot','field'].includes(e.type)||e.kind==='body')continue;
      const map=skills[b.seat];
      map[e.kind]=(map[e.kind]??0)+1;
    }
    if(a.tick%120===0||a.done){
      const view=arenaSnapshot(a);
      check(view.balls.length===4&&JSON.stringify(view).length>100,'snapshot');
    }
  }
  check(a.outcome?.winnerTeamId&&a.results.length===4&&a.results.filter(x=>x.rank===1).length===2,'outcome');
  return {...c,tick:a.tick,reason:a.outcome.reason,winner:a.outcome.winnerTeamId,
    comeback:a.outcome.comeback,firstContact,firstOut,allyContacts,events,maximum,
    damage:Math.round(damage),areaDamage:Math.round([...areas].reduce((n,k)=>n+amounts.get(k),0)),secondaryDamage:Math.round(secondaryDamage),
    goals:a.balls.reduce((n,b)=>n+b.totalGoals,0),outs:a.balls.reduce((n,b)=>n+b.goalEliminations,0),skills};
}
const round=n=>Math.round(n*100)/100;
const mean=xs=>xs.length?round(xs.reduce((x,y)=>x+y,0)/xs.length):null;
const stats=rows=>({n:rows.length,winsA:rows.filter(x=>x.winner==='A').length,
  meanSeconds:mean(rows.map(x=>x.tick/60)),under10s:rows.filter(x=>x.tick<600).length,
  meanFirstContactSeconds:mean(rows.filter(x=>x.firstContact).map(x=>x.firstContact/60)),
  noBodyContact:rows.filter(x=>!x.firstContact).length,
  meanFirstOutSeconds:mean(rows.filter(x=>x.firstOut).map(x=>x.firstOut/60)),
  noElimination:rows.filter(x=>!x.firstOut).length,time:rows.filter(x=>x.reason==='decision_time').length,
  comeback:rows.filter(x=>x.comeback).length,double:rows.filter(x=>x.reason==='decision_double_ko').length,
  goals:rows.reduce((n,x)=>n+x.goals,0),outs:rows.reduce((n,x)=>n+x.outs,0),
  multiTargetDamagePct:round(100*rows.reduce((n,x)=>n+x.areaDamage,0)/rows.reduce((n,x)=>n+x.damage,0)),
  secondaryDamagePct:round(100*rows.reduce((n,x)=>n+x.secondaryDamage,0)/rows.reduce((n,x)=>n+x.damage,0)),
  maxTickEvents:Math.max(...rows.map(x=>x.maximum)),maxEvents:Math.max(...rows.map(x=>x.events))});
function report(rows){
  const groups=Object.fromEntries(['pairs','mirror','risk','swap','reverse'].map(k=>[k,stats(rows.filter(x=>x.kind===k))]));
  const sides=Object.fromEntries([252,260,268].map(k=>[k,stats(rows.filter(x=>x.kind==='size'&&x.side===k))]));
  const classes=jobs.map(job=>{
    let plays=0,wins=0,noSpecialEvent=0;
    const counts={};
    for(const x of rows.filter(x=>x.kind==='pairs'||x.kind==='mirror')){
      for(const [i,k] of x.roster.entries())if(k===job){
        plays++;wins+=Number((i<2)===(x.winner==='A'));
        if(!Object.keys(x.skills[i]).length)noSpecialEvent++;
        for(const [id,n] of Object.entries(x.skills[i]))counts[id]=(counts[id]??0)+n;
      }
    }
    return {job,plays,wins,noSpecialEvent,signals:Object.fromEntries(Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,7))};
  });
  const aiSides=Object.fromEntries([252,260,268].map(k=>[k,stats(rows.filter(x=>x.kind==='ai'&&x.side===k))]));
  return {groups,sides,aiSides,classes,completed:rows.length};
}
function perf(){
  const runs=[];
  for(const copies of [1,2,4]){
    const values=[],hashes=[];
    let peak=0,largest=0,lag=0,debt=0;
    for(let i=0;i<20;i+=copies){
      const input=Array.from({length:Math.min(copies,20-i)},(_,j)=>({roster:[...risk[(i+j)%8],...risk[(i+j+3)%8]],seed:316001+i+j,side:260,level:23,pattern:(i+j)%6}));
      const batch=input.map(arena),streams=batch.map(()=>createHash('sha256'));
      while(batch.some(a=>!a.done)){
        const start=performance.now();
        for(const a of batch)if(!a.done)stepArena(a);
        const elapsed=performance.now()-start;
        lag=Math.max(0,lag+elapsed-1000/60);
        debt=Math.max(debt,lag);
        values.push(elapsed);
        for(const [j,a] of batch.entries())if(!a.hashed){
          streams[j].update(JSON.stringify(a.tickEvents));
          if(a.done||a.tick%12===0){
            const json=JSON.stringify(arenaSnapshot(a));
            peak=Math.max(peak,process.memoryUsage.rss());
            largest=Math.max(largest,Buffer.byteLength(json));
            streams[j].update(json);
          }
          if(a.done){streams[j].update(JSON.stringify(a.outcome));a.hashed=true;}
        }
      }
      for(const stream of streams)hashes.push(stream.digest('hex'));
    }
    values.sort((a,b)=>a-b);
    if(copies>1&&JSON.stringify(runs[0].hashes)!==JSON.stringify(hashes))throw Error('determinism');
    const quant=q=>round(values[Math.floor((values.length-1)*q)]);
    runs.push({copies,batches:values.length,p50:quant(.50),p95:quant(.95),p99:quant(.99),
      overBudget:values.filter(n=>n>1000/60).length,maxDebtMs:round(debt),lastDebtMs:round(lag),
      peakRssMiB:round(peak/1048576),peakJSONBytes:largest,hashes});
  }
  return runs;
}
if(!isMainThread){
  parentPort.postMessage(workerData.map(run));
}else{
  const dir=process.argv[2]??'artifacts/v316';
  fs.mkdirSync(dir,{recursive:true});
  const count=Number(process.argv[3]??2);
  if(!count){
    fs.writeFileSync(dir+'/sim-performance.json',JSON.stringify(perf(),null,2)+'\n');
    process.exit(0);
  }
  const cases=schedule();
  const rows=(await Promise.all(Array.from({length:count},(_,i)=>new Promise((ok,fail)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:cases.filter((_,j)=>j%count===i)});
    worker.once('message',ok);worker.once('error',fail);
  })))).flat().sort((a,b)=>a.seed-b.seed||a.side-b.side||a.kind.localeCompare(b.kind));
  const save=(n,obj)=>fs.writeFileSync(dir+'/sim-'+n+'.json',JSON.stringify(obj,null,2)+'\n');
  const summary=report(rows);
  save('results',summary);
  fs.writeFileSync(dir+'/sim-matches.json.gz',gzipSync(JSON.stringify(rows)));
  console.log(summary.groups,summary.sides);
  console.log(summary.aiSides);
}
