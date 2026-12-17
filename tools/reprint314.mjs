// Incremental retest of the only changed lane after the two full matrices.
// Match on the full input, require a one-to-one replacement, retain the old ledger.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import assert from 'node:assert/strict';
const dir='docs/evidence-v3.14.0/',ids=Object.keys(SIGNATURE_CLASSES);
const lines=path=>(path.endsWith('.gz')?gunzipSync(readFileSync(dir+path)).toString():readFileSync(dir+path,'utf8')).trim().split(/\r?\n/);
const save=(path,rows)=>{
  const s=rows.join('\n')+'\n';
  writeFileSync(dir+path,path.endsWith('.gz')?gzipSync(s):s);
};
const key=row=>row.split(',').slice(0,6).join(',');
if(isMainThread){
  const report=[];
  for(const [run,trial] of [['same','trialInk'],['independent','trialInkAlt']]){
    const [head,...base]=lines(run+'.csv'),[fields,...meta]=lines(run+'.metrics.csv.gz');
    const [head2,...redo]=lines(trial+'.csv'),[fields2,...stats]=lines(trial+'.metrics.csv.gz');
    assert.equal(fields,fields2);assert.equal(head,head2);
    const idx=fields.split(',').indexOf('y_repeat');
    const refreshed=new Map(redo.map((row,i)=>[key(row),[row,stats[i]]]));
    assert.equal(refreshed.size,936);
    let count=0,before=0,after=0,different=0;
    for(let i=0;i<base.length;i++){
      if(+base[i].split(',')[2]!==39)continue;
      const [row,m]=refreshed.get(key(base[i]));
      before+=+meta[i].split(',')[idx];after+=+m.split(',')[idx];
      if(base[i]!==row)different++;
      count++;base[i]=row;meta[i]=m;
    }
    assert.equal(count,936);
    report.push({run,count,before,after,different});
    save(run+'.csv',[head,...base]);save(run+'.metrics.csv.gz',[fields,...meta]);
  }
  for(const level of [20,23]){
    const path='target-'+level+'.csv.gz',[head,...base]=lines(path);
    const selected=base.filter(row=>{
      const [l,x,y,,,,,,j,k]=row.split(',').map(Number);
      return l===level&&(x===39&&j%3===2||y===39&&k%3===2);
    });
    const jobs=+(process.env.JOBS||4);
    const all=(await Promise.all(Array.from({length:jobs},(_,k)=>new Promise((resolve,reject)=>{
      const w=new Worker(new URL(import.meta.url),{workerData:selected.filter((_,i)=>i%jobs===k)});
      w.on('error',reject);w.on('message',resolve);
    })))).flat();
    const revised=new Map(all.map(([r])=>[key(r),r]));
    assert.equal(revised.size,selected.length);
    const different=selected.filter(r=>r!==revised.get(key(r))).length;
    const counts=all.reduce(([a,b],[,c,d])=>[a+c,b+d],[0,0]);
    report.push({level,count:all.length,different,armed:counts[0],repeatHits:counts[1]});
    save(path,[head,...base.map(row=>revised.get(key(row))??row)]);
    console.log(report.at(-1));
  }
  const dest=dir+'reprint.json';
  if(!existsSync(dest))writeFileSync(dest,JSON.stringify(report,null,2)+'\n');
  console.table(report);
}else{
  const result=[];
  for(const row of workerData){
    const r=row.split(',').map(Number);
    const [level,x,y,,seed,side,,,i,j,u,v]=r;
    const p=[x,y].map((id,n)=>{
      const build=n?j:i,pattern=['abcabc','bcabca','cabcab','aaaaaa','bbbbbb','cccccc'][build];
      return {...signaturePreset(ids[id],19,pattern+'abc'[build%3],'ab'[build%2],
        level===23?3:0,'abc'[n?v:u]??null),id:String(n),name:ids[id]};
    });
    const a=createArena(side?p.slice().reverse():p,{id:'target',seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
    let armed=0,hits=0;
    r[12]=r[13]=1;
    while(!a.done){
      stepArena(a);
      for(const e of a.tickEvents)if(e.kind==='paint-pop'){
        r[12+Number(e.sourceId)]=0;
        if(e.replica==='repeat')hits++;
      }
      for(const b of a.balls)if(b.sig.state.v314?.copy?.kind==='repeat'&&b.sig.state.v314.copy.arm===a.tick+12)armed++;
    }
    assert.ok(!a.eventOverflow&&['0','1'].includes(a.outcome.winnerId));
    r[6]=a.outcome.winnerId;r[7]=a.tick;
    for(const b of a.balls)assert.ok(b.hp>=0&&Number.isFinite(b.hp+b.x+b.y+b.vx+b.vy+b.kx+b.ky));
    result.push([r.join(','),armed,hits]);
  }
  parentPort.postMessage(result);
}
