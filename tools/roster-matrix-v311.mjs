// Fixed-seat mirrors. No routing via matchmaking and no randomness outside battle/profile selection.
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isMainThread,workerData,parentPort,Worker} from 'node:worker_threads';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES as C} from '../packages/content/signature-v3.js';
import {six311} from '../packages/content/signature-new311.js';
const ids=Object.keys(C),fresh=six311.map(r=>r.id),pairs=[];
for(const [i,l] of ids.entries())for(const r of ids.slice(i+1))if(fresh.includes(r)||fresh.includes(l))pairs.push([l,r]);
assert.equal(pairs.length,171);
const modes={pilot:[2,2,2,2],main:[4,4,6,18],holdout:[28,28,28,28],control:[3,3,6,6],hidden:[18,18,18,18]};
const prefix=['abcabc','cccccc','bacbca','bbbbbb','acbcab','aaaaaa'];
function duel(pair,n,k,lv,seed,mirror){
  const builds=pair.map((id,i)=>{
    const v=(k+n+i*(2*n+1))%6,aw='ab'[v%2],ult='abc'[v%3];
    const bulk=lv===23?'abc'[(Math.floor(k/6)+n+i*(n+1)+v)%3]:null;
    return {...signaturePreset(id,Math.min(lv-1,19),prefix[(k+3*n+i*2)%6]+ult,aw,Math.max(0,lv-20),bulk),id,name:id};
  });
  if(mirror)builds.reverse();
  const a=createArena(builds,{seed,id:'duel',mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  const logs=new Map(builds.map(b=>[b.id,{hits:0,skill:0,casts:0,tech:0}]));
  let contacts=0;
  while(!a.done){
    stepArena(a);
    if(a.impact?.contacts.at(-1)?.tick===a.tick)contacts++;
    for(const e of a.tickEvents){
      const r=logs.get(e.sourceId);
      if(!r)continue;
      if(e.type==='hit'&&e.damage>0){
        r.hits++;
        if(e.kind!=='body'){r.skill++;r.tech+=e.damage;}
      }
      if(e.type==='signature'&&e.kind==='transcend')r.casts++;
    }
  }
  assert.ok(!a.eventOverflow&&pair.includes(a.outcome.winnerId)&&a.tick<=2400);
  return a.balls.map((b,i)=>{
    assert.ok(Number.isFinite(b.hp+b.x+b.y+b.vx+b.vy)&&b.hp>=0&&b.hp<=b.maxHp);
    const t=a.balls[1-i],p=builds[i],r=logs.get(b.id);
    return [b.id,t.id,lv,seed,i,Object.values(p.augmentPicks).join(''),p.awakeningPick??'-',p.finalBulkPick??'-',
      Number(b.id===a.outcome.winnerId),Number(a.outcome.reason==='ko'),a.tick,contacts,r.hits,r.skill,r.casts,
      b.damage.toFixed(2),r.tech.toFixed(2),b.maxHp.toFixed(2),t.maxHp.toFixed(2),b.hp.toFixed(2),t.hp.toFixed(2)];
  });
}
function revised([left,right]){
  return [left,right].some(id=>id==='sig_bomb_reborn'||id==='sig_mason'||id==='sig_pendulum');
}
if(isMainThread){
  const [mode='main',out='artifacts/v311/main',workers='5',prior]=process.argv.slice(2);
  assert.ok(Object.hasOwn(modes,mode)&&+workers>0&&+workers<=12);
  const began=performance.now(),usage=process.cpuUsage();
  const blocks=await Promise.all(Array.from({length:+workers},(_,slot)=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{slot,count:+workers,mode,prior:!!prior}});
    w.once('error',reject).once('message',resolve);
  })));
  // Optional reuse is specific to the 1bc6ec4 -> 2c42cf7 diff. Keep both
  // seats only if neither contestant has any changed simulation code.
  const combined=blocks.flatMap(x=>x.rows);
  const recomputed=combined.length/2;
  if(prior){
    for(const line of readFileSync(prior,'utf8').trim().split(/\r?\n/).slice(1)){
      const row=line.split(',');
      if(!revised(row))combined.push(row.map((v,i)=>i>=2&&i<=4||i>=8&&i<=14?+v:v));
    }
  }
  const rows=combined.sort((a,b)=>a[3]-b[3]||a[4]-b[4]||ids.indexOf(a[0])-ids.indexOf(b[0]));
  assert.equal(rows.length/2,(mode==='hidden'?pairs.filter(pair=>pair.some(id=>C[id].hidden)).length:pairs.length)*2*modes[mode].reduce((a,b)=>a+b));
  const table={};
  for(const id of fresh){
    const own=rows.filter(r=>r[0]===id&&(mode==='hidden'?C[r[1]].hidden:!C[r[1]].hidden));
    const show=group=>{
      const avg=fn=>group.reduce((s,r)=>s+Number(fn(r)),0)/group.length;
      return [100*avg(r=>r[8]),100*avg(r=>r[19]/r[17]-r[20]/r[18]),avg(r=>r[16]),avg(r=>r[11])].map(x=>+x.toFixed(2));
    };
    table[id]=[show(own),...[10,16,20,23].map(l=>show(own.filter(r=>r[2]===l)))];
  }
  const dt=blocks.flatMap(x=>x.dt).sort((a,b)=>a-b);
  const time=process.cpuUsage(usage);
  const stats={mode,recomputed,duels:rows.length/2,workers:+workers,elapsedMs:performance.now()-began,cpuMs:(time.user+time.system)/1000,rssPeak:Math.max(...blocks.map(x=>x.peak)),pMs:[.5,.95,.99].map(x=>dt[Math.floor(dt.length*x)]),table};
  console.log(JSON.stringify(stats));
  const csv=['class,opponent,level,seed,seat,build,awakening,bulk,win,ko,tick,contacts,hits,nonbodyHits,casts,damage,nonbodyDamage,maxHp,enemyMaxHp,hp,enemyHp',...rows.map(r=>r.join(','))].join('\n')+'\n';
  writeFileSync(out+'.csv',csv);
  writeFileSync(out+'.json',JSON.stringify(stats,null,2)+'\n');
}else{
  const {slot,count,mode,prior}=workerData,rows=[],dt=[];let peak=0;
  for(let n=slot;n<pairs.length;n+=count){
    const pair=pairs[n];
    if(prior&&!revised(pair))continue;
    // Top up only the hidden opponent cohort. The primary vs-normal
    // holdout is untouched, including the seat mirrors it already contains.
    if(mode==='hidden'&&!pair.some(id=>C[id].hidden))continue;
    for(const [j,lv] of [10,16,20,23].entries())for(let k=0;k<modes[mode][j];k++){
      const seed=createHash('sha256').update([mode,...pair,lv,k].join('/')).digest().readUInt32BE(0);
      for(const mirror of [0,1]){
        const start=performance.now();
        rows.push(...duel(pair,n,k,lv,seed,mirror));
        dt.push(performance.now()-start);
      }
    }
    peak=Math.max(peak,process.memoryUsage.rss());
  }
  parentPort.postMessage({rows,dt,peak});
}
