// Count the simulator's native receipts by kind as well as the aggregate damage ledger.
// Choose opponents by an index offset fixed before reading winners, never by win or loss.
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {readFileSync,writeFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const dir='docs/evidence-v3.13.2/';
if(isMainThread){
  const blocks=await Promise.all(['before','after','independent'].flatMap(run=>[0,1].map(k=>
    new Promise((resolve,reject)=>{
      const w=new Worker(new URL(import.meta.url),{workerData:{run,k}});
      w.on('message',resolve);w.on('error',reject);w.on('exit',n=>{if(n)reject(new Error(String(n)))});
    }))));
  const rows=blocks.flat().sort();
  writeFileSync(dir+'skill-events.csv','run,classId,level,event,kind,count,paid,damage\n'+rows.join('\n')+'\n');
  console.log(rows.length,'event groups, 864 duels per dataset');
}else{
  const {run,k}=workerData;
  const home=run==='before'?'../artifacts/v3132/base/':'../';
  registerHooks({load(url,ctx,next){
    const data=next(url,ctx);
    if(!url.endsWith('/packages/sim/arena.js'))return data;
    const source=data.source.toString().replace('const heavy=HEAVY_HITS.has(h.kind);',
      'a.observe(h,amount);const heavy=HEAVY_HITS.has(h.kind);');
    assert.ok(source.includes('a.observe(h,amount)'));
    return {...data,source};
  }});
  const {createArena,stepArena}=await import(home+'packages/sim/arena.js');
  const {signaturePreset}=await import(home+'packages/content/signature-build.js');
  const {SIGNATURE_CLASSES}=await import(home+'packages/content/signature-v3.js');
  const ids=Object.keys(SIGNATURE_CLASSES);
  const totals=new Map();
  let n=0;
  for(const line of readFileSync(dir+run+'.csv','utf8').trim().split('\n').slice(1)){
    const [lv,x,y,i,seed,reverse,winner,ticks]=line.split(',').map(Number);
    if(lv!==[16,20][k]||![11,25].includes(y-x))continue;
    n++;
    const add=(id,event,kind,damage=0)=>{
      const key=[run,ids[id],lv,event,kind].join(',');
      const entry=totals.get(key)??[0,0,0];
      entry[0]++;if(damage>0){entry[1]++;entry[2]+=damage}
      totals.set(key,entry);
    };
    const p=[x,y].map((z,j)=>{
      const b=run==='independent'?(5*i+(j?x+1:2*y+3))%6:(i+(j?x:y))%6;
      return {...signaturePreset(ids[z],lv-1,['abcabc','bcabca','cabcab','aaaaaa','bbbbbb','cccccc'][b]+'abc'[b%3],'ab'[b%2]),id:String(z),name:ids[z]};
    });
    const a=createArena(reverse?p.reverse():p,{id:'audit',seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
    a.observe=(h,amount)=>{if(h.source)add(h.source.id,'attempt',h.kind,amount)};
    while(!a.done){
      stepArena(a);
      for(const e of a.tickEvents){
        if(e.sourceId==null||e.type==='hit')continue;
        if(e.type==='wall'&&ids[e.sourceId]==='crimson')add(e.sourceId,'charge','blaze');
        if(['shot','field','skill','signature-spawn','signature','signature-cue','block','hero-object'].includes(e.type))
          add(e.sourceId,e.type,e.kind+(e.phase?'/'+e.phase:''));
      }
    }
    assert.equal(+a.outcome.winnerId,winner,line);assert.equal(a.tick,ticks,line);
  }
  assert.equal(n,432);
  parentPort.postMessage([...totals].map(([key,[n,hp,d]])=>[key,n,hp,+d.toFixed(3)].join(',')));
}
