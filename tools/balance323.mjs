// Usage: node tools/balance323.mjs <output directory> [full|pilot|old|hold|duo|hard] [workers]
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {gzipSync} from 'node:zlib';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';

const ids=Object.keys(SIGNATURE_CLASSES);
const patterns=['aaaaaaa','bbbbbbb','ccccccc','abcabca','cbabacb','bcaabcc'];
const fresh=['sig_stormcloud','sig_blackfang','sig_tagbomb','sig_baseball'];
function schedule(mode){
  const tasks=[];
  let seed=mode==='hold'?73231000:mode==='pilot'?43231000:mode==='old'?23231000:3231000;
  const add=(kind,lv,roster,pattern)=>tasks.push({kind,lv,seed:seed++,roster,pattern});
  if(mode==='old'){
    for(let x=0;x<50;x++)for(let y=x+1;y<50;y++)add('old',20,[x,y],(50*x+y)%6);
    return tasks;
  }
  if(fresh.some((id,i)=>ids[50+i]!==id))throw Error('Unexpected roster');
  for(const lv of [20,10,16,23]){
    for(let k=0;k<6;k++)for(let i=50;i<54;i++){
      for(let j=0;j<i;j++){
        if(mode==='pilot'&&(lv===23||k!==j%6))continue;
        add('duel',lv,[i,j],k);
      }
      if(mode!=='pilot')add('mirror',lv,[i,i],k);
    }
  }
  for(let k=0;k<6;k++)for(let x=50;x<54;x++)for(let y=0;y<54;y++){
    if(mode==='pilot'&&k!==y%6)continue;
    add('duo',20,[x,y,(y*5+11*k+x)%54,(y*7+13*k+x+17)%54],k);
  }
  if(mode!=='pilot'){
    for(const lv of [2,5,23])for(let k=0;k<6;k++)for(let i=50;i<54;i++){
      add('bw',lv,[i,50+(i+3)%4,(i+k*7)%54,(i+k*5+12)%54],k);
      add('low',lv,[i,(i+k*7)%54],k);
      add('same',lv,[i,i,i,i],k);
    }
  }
  if(mode==='tagduo')return tasks.filter(x=>x.kind==='duo'&&x.roster[0]===52);
  if(mode==='duo')return tasks.filter(x=>x.kind==='duo');
  if(mode==='hard')return tasks.filter(x=>['bw','low','same','mirror'].includes(x.kind));
  return tasks;
}

function play(job,flip){
  const {kind,lv,roster,seed,pattern}=job,duo=roster.length===4;
  const builds=roster.map((x,j)=>{
    const n=(pattern+j)%6;
    const b=signaturePreset(ids[x],Math.min(19,lv-1),patterns[n],'ab'[n%2],Math.max(0,lv-20),lv===23?'abc'[n%3]:null);
    return {...b,id:'s'+j,name:'선수'+j};
  });
  if(flip)builds.push(...builds.splice(0,builds.length/2));
  const a=createArena(builds,{id:'probe',mode:duo?'duo':'duel',duoParty:duo&&kind!=='bw',seed,outcomePolicy:'ranking',limitTicks:2400});
  const damage=new Map(a.balls.map(b=>[b,[0,0,0]]));
  a.traceHit317=(h,n)=>{
    if(!h.source||h.source===h.target||n<=0)return;
    const totals=damage.get(h.source);
    const ratio=h.signatureBody?Math.min(1,(h.signatureDirect??0)/(h.source.atk*h.power||1)):h.channel==='body'||h.kind==='body'?0:1;
    totals[0]+=n*(1-ratio);
    totals[/-(wire|wall|after|extra|return|net)$/.test(h.kind)?2:1]+=ratio*n;
    if(duo&&n>0&&h.source&&h.target&&h.source!==h.target&&h.source.teamId===h.target.teamId)throw Error('friendly attack '+seed);
  };
  while(!a.done){
    stepArena(a);
    if(a.tick>2400||a.eventOverflow)throw Error('overflow '+seed);
  }
  if(!a.outcome?.winnerId||!a.balls.every(b=>[b.x,b.y,b.hp,b.vx,b.vy,b.damage??0].every(Number.isFinite)))throw Error('invalid '+JSON.stringify([seed,flip,a.outcome,a.balls.map(b=>[b.classId,b.x,b.y,b.hp,b.vx,b.vy,b.damage])]));
  return {kind,lv,seed,flip,ticks:a.tick,reason:a.outcome.reason,players:a.balls.map(b=>({
    classId:b.classId,slot:b.id,pattern:(pattern+Number(b.id[1]))%6,
    won:+(duo?b.teamId===a.outcome.winnerTeamId:b.id===a.outcome.winnerId),
    damage:Math.round(b.damage||0),hp:Math.round(b.hp),lost:Math.round(b.riskDamage||0),
    ...(kind==='old'?{}:{split:damage.get(b).map(Math.round),elim:b.elimTick??null}),cause:b.cause??null,stats:b.sig?.state.v323?.stats
  }))};
}
function summarize(rows){
  const summary=['kind,level,classId,games,wins,winPct,pairedSEpp,seconds,damage,risk,triggerPct,counters'];
  for(const kind of ['duel','duo'])for(const lv of [0,10,16,20,23])for(const id of fresh){
    const sel=rows.filter(r=>r.kind===kind&&(!lv||r.lv===lv)).flatMap(r=>r.players.filter(p=>p.classId===id&&(kind!=='duo'||p.slot==='s0')).map(p=>({...p,seed:r.seed,sec:r.ticks/60})));
    const n=sel.length;
    if(!n)continue;
    const stats={},pairs=new Map();
    let triggered=0;
    for(const p of sel){
      for(const [k,v] of Object.entries(p.stats??{}))if(typeof v==='number')stats[k]=(stats[k]||0)+v;
      pairs.set(p.seed,(pairs.get(p.seed)||0)+p.won/2);
      const key=['hits','devours','enemy','homer'][fresh.indexOf(id)];
      if(p.stats?.[key]>0)triggered++;
    }
    const sum=k=>sel.reduce((s,r)=>s+r[k],0),pct=sum('won')/n;
    const se=Math.sqrt([...pairs.values()].reduce((s,v)=>s+(v-pct)**2,0)/(pairs.size*Math.max(pairs.size-1,1)));
    summary.push([kind,lv||'all',id,n,sum('won'),(100*pct).toFixed(2),(100*se).toFixed(2),(sum('sec')/n).toFixed(2),
      (sum('damage')/n).toFixed(1),(sum('lost')/n).toFixed(1),(triggered*100/n).toFixed(1),Object.entries(stats).map(([k,v])=>k+'='+v).join(' ')].join(','));
  }
  return summary.join('\n')+'\n';
}
if(!isMainThread){
  parentPort.on('message',jobs=>{
    parentPort.postMessage(jobs.flatMap(j=>j.kind==='old'?[play(j,0)]:[play(j,0),play(j,1)]));
  });
}else{
  const [out='artifacts/v323',mode='full',threads='7']=process.argv.slice(2);
  mkdirSync(out,{recursive:true});
  const jobs=schedule(mode),rows=[];
  let next=0,count=0;
  console.log(new Date(),mode,jobs.length);
  await Promise.all(Array.from({length:+threads},()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url));
    function run(){
      const batch=jobs.slice(next,next+5);next+=5;
      if(batch.length)w.postMessage(batch);else w.terminate().then(resolve);
    }
    w.on('error',reject);
    w.on('message',r=>{
      rows.push(...r);
      if(rows.length>=count+300){
        count=rows.length;
        console.log(new Date(),rows.length);
        writeFileSync(out+'/progress.csv',summarize(rows));
      }
      run();
    });
    run();
  })));
  rows.sort((a,b)=>a.seed-b.seed||a.flip-b.flip);
  writeFileSync(out+'/battles.json.gz',gzipSync(JSON.stringify(rows),{level:9}));
  const text=summarize(rows);
  writeFileSync(out+'/results.csv',text);
  console.log(new Date(),rows.length,text.split('\n').filter(l=>l.includes(',all,')).join('\n'));
}
