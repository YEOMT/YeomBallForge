// Matched seeds. The same arena, base augments and endpoints play Lv.20,
// Lv.22 and all three Lv.23 variants in both orders. No synthetic hit injection.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {SIGNATURE_CLASSES,SIGNATURE_META} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
const ids=Object.keys(SIGNATURE_CLASSES).slice(0,26), combos=['aa','ab','ac','ba','bb','bc'];
const prefixes=['abcabc','cccccc','bacbca','bbbbbb','acbcab','aaaaaa'];
const levels=[[16,null],[20,null],[22,null],[23,'a'],[23,'b'],[23,'c']];
const pairs=[];
for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)pairs.push([i,j]);
if(isMainThread){
  const workers=Number(process.argv[2]??6),out=process.argv[3]??'artifacts/old-ledger.json';
  const blocks=await Promise.all(Array.from({length:workers},(_,slot)=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{slot,workers}});
    w.once('error',reject).once('message',resolve);
  })));
  const rows=blocks.flat().sort((a,b)=>a.index-b.index);
  assert.equal(rows.length,20800);
  const hash=createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  const result={version:SIGNATURE_META,duels:rows.length,hash,ko:rows.filter(r=>r.reason==='ko').length};
  console.log(result);
  writeFileSync(out,JSON.stringify(result,null,2)+'\n');
}else{
  const rows=[];
  for(let n=workerData.slot;n<pairs.length;n+=workerData.workers){
    const pair=pairs[n];
    for(const [v,[lv,bulk]] of levels.entries())for(let k=0;k<(lv===16?2:6);k++){
      const seed=31000000+n*6+k;
      const builds=pair.map((index,i)=>{
        const variant=i?(k+n+1)%6:k,choice=lv===16?'ab'[(k+i+n)%2]:combos[variant];
        const pick=bulk&&'abc'[('abc'.indexOf(bulk)+i*(n+1))%3];
        const pattern=prefixes[(n+3*i)%prefixes.length]+(choice[1]??'a');
        return {...signaturePreset(ids[index],Math.min(lv-1,19),pattern,choice[0],Math.max(0,lv-20),pick),id:ids[index],name:ids[index]};
      });
      for(const mirror of [0,1]){
        const side=mirror?[...builds].reverse():builds;
        const a=createArena(side,{seed,id:'matrix',mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
        const events=createHash('sha256');
        while(!a.done){
          stepArena(a);
          if(a.tickEvents.length)events.update(JSON.stringify(a.tickEvents));
        }
        assert.ok(a.done&&!a.eventOverflow);
        for(const b of a.balls)assert.ok(Number.isFinite(b.hp+b.maxHp+b.x+b.y+b.vx+b.vy)&&b.hp>=0&&b.hp<=b.maxHp);
        rows.push({index:((n*6+v)*6+k)*2+mirror,level:lv,seed,events:events.digest('hex'),winner:a.outcome.winnerId,reason:a.outcome.reason,tick:a.tick,totals:a.balls.map(b=>[b.id,b.hp,b.damage,b.x,b.y])});
      }
    }
  }
  parentPort.postMessage(rows);
}
