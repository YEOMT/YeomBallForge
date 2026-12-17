import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
const ids=Object.keys(SIGNATURE_CLASSES);
const pairs=[];
for(let x=36;x<40;x++)for(let y=0;y<=x;y++)pairs.push([x,y]);
const verify=process.env.VERIFY_CLASS;
if(verify)assert.ok(ids.slice(36).includes(verify));
const selected=([x,y])=>!verify||ids[x]===verify||ids[y]===verify;
const out='docs/evidence-v3.14.0/';
if(isMainThread){
  const jobs=+(process.env.JOBS||10);
  const levels=process.argv.slice(2).map(Number);
  for(const level of levels.length?levels:[2,10,23,16,20]){
    const rows=await Promise.all(Array.from({length:jobs},(_,k)=>new Promise((resolve,reject)=>{
      const w=new Worker(new URL(import.meta.url),{workerData:{jobs,k,level}});
      w.on('message',resolve);w.on('error',reject);w.on('exit',s=>{if(s)reject(Error('exit '+s))});
    })));
    const data=rows.flat();
    assert.equal(data.length,pairs.filter(selected).length*(level===2?32:128)*2);
    if(verify){
      const stored=gunzipSync(readFileSync(out+'target-'+level+'.csv.gz')).toString().trim().split('\n').slice(1);
      const ref=new Set(stored);
      for(const row of data)assert.ok(ref.has(row),row);
      console.log('verified',verify,level,data.length);continue;
    }
    writeFileSync(out+'target-'+level+'.csv.gz',gzipSync('level,x,y,i,seed,reverse,winnerIndex,ticks,buildX,buildY,bulkX,bulkY,blankX,blankY\n'+data.join('\n')+'\n'));
    console.log(new Date(),level,data.length,[36,37,38,39].map(x=>{
      const all=data.map(r=>r.split(',').map(Number)).filter(r=>r[1]===x&&r[2]!==x||r[2]===x&&r[1]!==x);
      return (100*all.filter(r=>r[r[6]+1]===x).length/all.length).toFixed(2);
    }));
  }
}else{
  const {jobs,k,level}=workerData;
  const rows=[],patterns=['abcabc','bcabca','cabcab','aaaaaa','bbbbbb','cccccc'];
  for(let j=0;j<pairs.length;j++){
    if(!selected(pairs[j]))continue;
    const [x,y]=pairs[j];
    for(let i=k;i<(level===2?32:128);i+=jobs){
      const seed=31400000+100000*level+j*256+i;
      const codes=[(i+y)%6,(5*i+Math.floor(i/6)+x)%6];
      const bulk=level===23?[Math.floor(i/6)%3,(Math.floor(i/6)+j+1)%3]:[-1,-1];
      const p=[x,y].map((z,n)=>{
        const v=codes[n];
        return {...signaturePreset(ids[z],Math.min(19,level-1),patterns[v]+'abc'[v%3],'ab'[v%2],
          level===23?3:0,'abc'[bulk[n]]??null),id:String(n),name:ids[z]};
      });
      for(let side=0;side<2;side++){
        const a=createArena(side?p.slice().reverse():p,{id:'target',seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
        const blanks=[1,1];
        while(!a.done){
          stepArena(a);
          if(x===39)for(const e of a.tickEvents)if(e.kind==='paint-pop')blanks[e.sourceId]=0;
        }
        assert.ok(!a.eventOverflow&&['0','1'].includes(a.outcome.winnerId));
        for(const b of a.balls)assert.ok(b.hp>=0&&Number.isFinite(b.hp+b.x+b.y+b.vx+b.vy+b.kx+b.ky));
        rows.push([level,x,y,i,seed,side,a.outcome.winnerId,a.tick,...codes,...bulk,...blanks].join(','));
      }
    }
  }
  parentPort.postMessage(rows);
}
