// Compare both historic draw matrices, including every combat receipt in tick order.
import {isMainThread, Worker,workerData,parentPort} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const dir='docs/evidence-v3.14.0/', before=process.argv[2]==='before'||workerData?.before;
const file=dir+'legacy-events.csv.gz', jobs=10;
if(isMainThread){
  mkdirSync(dir,{recursive:true});
  const rows=(await Promise.all(Array.from({length:jobs},(_,k)=>new Promise((ok,fail)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{before,k}});
    w.on('message',ok);w.on('error',fail);
  })))).flat().sort();
  const csv=['run,row,winner,tick,sha256',...rows].join('\n')+'\n';
  if(before)writeFileSync(file,gzipSync(csv));
  else{
    const old=gunzipSync(readFileSync(file)).toString().trim().split('\n').slice(1);
    const delta=rows.filter((v,i)=>v!==old[i]);
    console.log('event discrepancies',delta.length,delta.slice(0,2));assert.equal(delta.length,0);
  }
  console.log(before?'reference':'verified',rows.length);
}else{
  const path=before?'../artifacts/v314/base/':'../';
  const {signaturePreset}=await import(path+'packages/content/signature-build.js');
  const {SIGNATURE_CLASSES}=await import(path+'packages/content/signature-v3.js');
  const {createArena,stepArena}=await import(path+'packages/sim/arena.js');
  const ids=Object.keys(SIGNATURE_CLASSES),out=[];
  for(const name of ['after','independent']){
    const rows=readFileSync('docs/evidence-v3.13.2/'+name+'.csv','utf8').trim().split('\n').slice(1);
    for(let j=workerData.k;j<rows.length;j+=jobs){
      const [lv,x,y,i,seed,rev,w,t]=rows[j].split(',').map(Number);
      const p=[x,y].map((z,n)=>{
        const k=name==='independent'?(5*i+(n?x+1:2*y+3))%6:(i+(n?x:y))%6;
        return {...signaturePreset(ids[z],lv-1,['abcabc','bcabca','cabcab','aaaaaa','bbbbbb','cccccc'][k]+'abc'[k%3],'ab'[k%2]),id:String(z),name:ids[z]};
      });
      const a=createArena(rev?p.reverse():p,{id:'audit',seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
      const hash=createHash('sha256');
      while(!a.done){stepArena(a);if(a.tickEvents.length)hash.update(JSON.stringify(a.tickEvents))}
      assert.equal(+a.outcome.winnerId,w,rows[j]);assert.equal(a.tick,t,rows[j]);
      out.push([name,j,w,t,hash.digest('hex')].join(','));
    }
  }
  parentPort.postMessage(out);
}
