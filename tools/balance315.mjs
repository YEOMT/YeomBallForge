// Enumerate 8 x 44 opponents at four levels. Matched starts share seed and builds.
import {Worker,workerData,isMainThread} from 'node:worker_threads';
import {gzipSync} from 'node:zlib';
import {writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';

const focus=isMainThread?process.argv[6]:workerData.focus;
const stage=Number(isMainThread?process.argv[7]:workerData.stage);
const jobs=focus?[focus]:['potential','meteor','daesong','slot','golden','polarity','daldong','eclosion'].map(n=>'sig_'+n);
const all=Object.keys(SIGNATURE_CLASSES),levels=stage?[stage]:[10,16,20,23];
assert.ok(jobs.every(j=>all.includes(j))&&levels.every(v=>[10,16,20,23].includes(v)));
const paths=['aaaaaa','bbbbbb','cccccc','abcabc','cbabac','bccbaa'];
const headers='job level other seed reverse win ticks timeout procs goals goalWin attackTicks'.split(' ');
const grades=['miss','double','triple','jackpot'];
for(const prefix of ['base','final'])for(const grade of grades)headers.push(prefix+grade);
if(isMainThread){
  const [tag='final',n='10',start='0',count='8']=process.argv.slice(2);
  const dir='docs/evidence-v3.15.0';
  mkdirSync(dir,{recursive:true});
  const workers=+count;
  const rows=(await Promise.all(Array.from({length:workers},(_,k)=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{k,workers,n:+n,start:+start,focus,stage}});
    w.once('message',resolve);w.once('error',reject);w.on('exit',code=>{if(code)reject(new Error('worker '+code))});
  })))).flat().sort((a,b)=>a.job.localeCompare(b.job)||a.level-b.level||a.seed-b.seed||a.reverse-b.reverse);
  assert.equal(rows.length,jobs.length*(all.length-1)*levels.length*2*n);
  writeFileSync(dir+'/'+tag+'.csv.gz',gzipSync([headers.join(','),...rows.map(r=>headers.map(h=>r[h]).join(','))].join('\n')+'\n'));
  const stats=[];
  for(const job of jobs){
    const out=[];
    for(const level of [...levels,0]){
      const sample=rows.filter(r=>r.job===job&&(!level||r.level===level));
      const sum=k=>sample.reduce((s,r)=>s+r[k],0),n=sample.length,pct=v=>+(v*100/n).toFixed(2);
      const ratio=pct(sum('win'));out.push(ratio);
      stats.push({job,level,n,winPct:ratio,seconds:+(sum('ticks')/60/n).toFixed(2),timeoutPct:pct(sum('timeout')),
        activePct:pct(sample.filter(r=>r.procs>0).length),procs:sum('procs'),
        ...(job==='sig_polarity'&&{formPct:+(sum('attackTicks')*100/sum('ticks')).toFixed(2)}),
        ...(job==='sig_slot'&&Object.fromEntries(headers.slice(12).map(h=>[h,sum(h)]))),
        ...(job==='sig_golden'&&{goals:sum('goals'),goldenWins:sum('goalWin'),goldenPct:pct(sum('goalWin'))})});
    }
    console.log(job,...out);
  }
  writeFileSync(dir+'/'+tag+'.json',JSON.stringify(stats,null,2)+'\n');
}else{
  const {workers,k,n,start}=workerData,rows=[];
  function player(id,i,level){
    const build=signaturePreset(id,Math.min(level-1,19),paths[i%6]+'abc'[i%3],'ab'[i%2],level===23?3:0,level===23?'abc'[i%3]:null);
    return {...build,id,name:id};
  }
  let serial=0;
  for(const job of jobs)for(const level of levels)for(const [j,other] of all.entries())if(other!==job){
    for(let i=start;i<start+n;i++){
      if(serial++%workers!==k)continue;
      const seed=31500000+level*100000+j*1000+i;
      const players=[player(job,j+i,level),player(other,i+2*j+1,level)];
      for(const reverse of [0,1]){
        const a=createArena(reverse?players.slice().reverse():players,{seed,id:'matrix',mode:'duel',limitTicks:2400,outcomePolicy:'ranking'});
        const b=a.balls[reverse],s=b.sig.state;
        let procs=0,attackTicks=0;
        while(!a.done){
          stepArena(a);
          if(s.v314?.form==='attack')attackTicks++;
          for(const e of a.tickEvents)if(e.sourceId===job&&e.type==='skill'&&(
            e.kind==='golden-shot'||e.kind==='polarity-switch'&&e.paired||e.kind==='pantry-complete'||e.kind==='eclosion-open'))procs++;
        }
        const {winnerId,reason}=a.outcome;
        assert.ok([job,other].includes(winnerId)&&!a.eventOverflow&&a.balls.every(b=>Number.isFinite(b.hp+b.x+b.y)));
        const f=s.v315??{};
        const r={job,level,other,seed,reverse,win:+(winnerId===job),ticks:a.tick,timeout:+(a.tick>=2400&&reason!=='golden_goal'),
          procs:f.procs??procs,goals:f.goals??0,goalWin:+(winnerId===job&&reason==='golden_goal'),attackTicks};
        for(const g of grades){r['base'+g]=f.baseCounts?.[g]??0;r['final'+g]=f.finalCounts?.[g]??0}
        rows.push(r);
      }
    }
  }
  const {parentPort}=await import('node:worker_threads');
  parentPort.postMessage(rows);
}
