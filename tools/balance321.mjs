// node tools/balance321.mjs output-dir pilot|all|hold|duoProbe [workers]
import {Worker, isMainThread, parentPort} from 'node:worker_threads';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';

const ids=Object.keys(SIGNATURE_CLASSES);
const patterns=['aaaaaaa','bbbbbbb','ccccccc','abcabca','cbabacb','bcaabcc'];
function *schedule(mode){
  if(mode==='duoProbe'){
    // Re-sample both outliers with each partner, six new enemies and reversed sides.
    for(const x of [45,47])for(let y=0;y<50;y++)for(let k=0;k<6;k++){
      const n=x*50+y;
      yield ['duo',20,8310000+n*10+k,[x,y,(n+13*k+21)%50,(n+7*k+33)%50],(k+n)%6];
    }
    return;
  }
  const offset=mode==='hold'?170000000:0;
  for(let x=0;x<50;x++)for(let y=x+1;y<50;y++){
    const n=x*50+y;
    if(y<45){
      if(mode==='all')yield ['coverage',20,321000+n,[x,y],n%6];
      continue;
    }
    for(const L of mode==='all'?[20,10,16,23]:[20])
      for(let k=0;k<(mode==='pilot'?2:6);k++)yield ['duel',L,offset+32100000+L*100000+n*10+k,[x,y],(k+n)%6];
  }
  if(mode!=='all')return;
  for(let x=45;x<50;x++)for(let k=0;k<6;k++)yield ['mirror',20,5010000+x*10+k,[x,x],k];
  for(let x=0;x<50;x++)for(let y=Math.max(x,45);y<50;y++){
    const n=x*50+y;
    for(let k=0;k<6;k++)yield ['duo',20,3210000+n*10+k,[x,y,(n+7*k+13)%50,(n+11*k+28)%50],(k+n)%6];
  }
  for(const mode of ['low','prestige','bw'])for(let k=0;k<30;k++)
    yield [mode,mode==='low'?5:23,690000+1000*mode.length+k,[0,1,2,3].map(j=>45+(k+j)%5),k%6];
}
function game([mode,L,seed,p,k],flip){
  const duo=p.length===4;
  const roster=p.map((i,j)=>{
    const lane=(k+j)%6;
    return {...signaturePreset(ids[i],Math.min(19,L-1),patterns[lane],'ab'[lane%2],Math.max(0,L-20),L===23?'abc'[lane%3]:null),id:'b'+j,name:'공'};
  });
  if(flip)roster.push(...roster.splice(0,p.length/2));
  const a=createArena(roster,{id:'audit',mode:duo?'duo':'duel',duoParty:duo&&mode!=='bw',seed,outcomePolicy:'ranking',limitTicks:2400});
  const dmg=Object.fromEntries(roster.map(b=>[b.id,[0,0]]));
  a.traceHit317=(h,amount)=>{
    const b=h.source,t=h.target;
    if(!b||b===t||amount<=0)return;
    if(duo&&b.teamId===t.teamId)throw Error('friendly hit '+seed);
    const ratio=h.signatureBody?Math.min(1,(h.signatureDirect??0)/(b.atk*h.power||1)):h.channel==='body'||h.kind==='body'?0:1;
    dmg[b.id][0]+=amount;dmg[b.id][1]+=ratio*amount;
  };
  while(!a.done){
    stepArena(a);
    if(a.tick>2400||a.eventOverflow)throw Error('overflow '+seed);
  }
  if(!a.outcome?.winnerId||!a.balls.every(b=>[b.x,b.y,b.hp,b.vx,b.vy].every(Number.isFinite)))throw Error('invalid '+seed);
  return {mode,L,seed,flip,t:a.tick,first:Math.min(...a.balls.map(b=>b.elimTick||a.tick)),reason:a.outcome.reason,
    players:a.balls.map(b=>({id:b.classId,win:+(b.rank===1),lane:(k+Number(b.id[1]))%6,damage:dmg[b.id][0],skill:dmg[b.id][1],stats:b.sig.state.v321?.stats}))};
}
if(!isMainThread){
  parentPort.on('message',tasks=>parentPort.postMessage(tasks.flatMap(task=>task[0]==='coverage'?[game(task,false)]:[game(task,false),game(task,true)])));
}else{
  const [out,mode='all',threads=7]=process.argv.slice(2);
  mkdirSync(out,{recursive:true});
  // Refresh affected matchups after local tuning. Retain all seeds, teams,
  // opponents and builds, and fail closed on a mismatched input schedule.
  const previous=process.argv[5], filter=process.argv[6];
  const jobs=[...schedule(mode)];
  const changed=(p,L)=>filter==='early'?L<20:filter?.split(',').some(combo=>combo.split('+').every(id=>p.includes(id)));
  const work=previous?jobs.filter(job=>changed(job[3].map(i=>ids[i]),job[1])):jobs;
  const rows=previous?JSON.parse(gunzipSync(readFileSync(previous+'/battles.json.gz'))).filter(m=>!changed(m.players.map(p=>p.id),m.L)):[];
  const count=s=>s.reduce((a,b)=>a+(b[0]==='coverage'?1:2),0);
  if(previous&&(!filter||!work.length||rows.length+count(work)!==count(jobs)))throw Error('incompatible subset');
  console.log('Recomputing',count(work),'of',count(jobs));
  work.sort((a,b)=>Number(b[0]==='duel'&&b[1]===20)-Number(a[0]==='duel'&&a[1]===20));
  let i=0,reported=!!previous;
  await Promise.all(Array.from({length:+threads},()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url));
    function take(){
      const tasks=work.slice(i,i+12);i+=12;
      if(tasks.length)w.postMessage(tasks);else w.terminate().then(resolve);
    }
    w.on('error',reject);w.on('message',r=>{rows.push(...r);
      if(!reported&&rows.filter(m=>m.mode==='duel'&&m.L===20).length===2820){
        reported=true;
        for(const id of ids.slice(-5)){
          const p=rows.filter(m=>m.mode==='duel'&&m.L===20).flatMap(m=>m.players.filter(q=>q.id===id));
          console.log(id,p.length,p.filter(q=>q.win).length/p.length);
        }
      }
      if(rows.length%1200<24)console.log(rows.length);
      take()});take();
  })));
  rows.sort((a,b)=>a.seed-b.seed||a.flip-b.flip);
  writeFileSync(out+'/battles.json.gz',gzipSync(JSON.stringify(rows)));
  console.log(rows.length);
  if(mode==='duoProbe'){
    const result=[['job','games','wins','pct']];
    for(const id of [ids[45],ids[47]]){
      const r=rows.map(m=>m.players[m.flip?2:0]).filter(p=>p.id===id);
      const wins=r.filter(p=>p.win).length;
      if(r.length!==600)throw Error('incomplete '+id);
      result.push([id,r.length,wins,(100*wins/r.length).toFixed(2)]);
    }
    writeFileSync('docs/evidence-v3.21.0/duo-probe.csv',result.map(r=>r.join(',')).join('\n')+'\n');
    console.log(result);
  }else for(const id of ids.slice(-5)){
    const r=rows.filter(m=>m.mode==='duel'&&m.L===20).flatMap(m=>m.players.filter(p=>p.id===id));
    const sum=f=>+(r.reduce((n,p)=>n+f(p),0)/r.length).toFixed(3);
    console.log(id,r.length,sum(p=>p.win),sum(p=>p.damage),sum(p=>p.skill),JSON.stringify(Object.fromEntries(Object.keys(r[0].stats).filter(k=>typeof r[0].stats[k]==='number').map(k=>[k,sum(p=>p.stats[k]||0)]))));
  }
}
