// Matched seeds. The same arena, base augments and endpoints play Lv.20,
// Lv.22 and all three Lv.23 variants in both orders. No synthetic hit injection.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {SIGNATURE_CLASSES,SIGNATURE_META} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
const ids=Object.keys(SIGNATURE_CLASSES), combos=['aa','ab','ac','ba','bb','bc'];
const prefixes=['abcabc','cccccc','bacbca','bbbbbb','acbcab','aaaaaa'];
const levels=[[16,null],[20,null],[22,null],[23,'a'],[23,'b'],[23,'c']];
const pairs=[];
for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)pairs.push([i,j]);
if(isMainThread){
  const workers=Number(process.argv[2]??6),out=process.argv[3]??'docs/evidence-v3.10.0';
  const blocks=await Promise.all(Array.from({length:workers},(_,slot)=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{slot,workers}});
    w.once('error',reject).once('message',resolve);
  })));
  const rows=blocks.flat().sort((a,b)=>a.index-b.index);
  const groups=new Map();
  for(const row of rows)for(const seat of [0,1]){
    const p=row.players[seat];
    for(const key of [p.id+'-'+row.level,p.id+'-'+row.level+'-'+p.pick]){
      if(!groups.has(key))groups.set(key,{matches:0,wins:0,kos:0,seconds:0,casts:0,contacts:0});
      const g=groups.get(key);
      g.matches++;g.wins+=Number(row.winner===p.id);g.kos+=Number(row.ko);g.seconds+=row.tick/60;
      g.casts+=p.casts;g.contacts+=row.contacts;
    }
  }
  assert.equal(rows.length,20800);
  const lines=['class,level,awaken_ultimate_bulk,matches,wins,winPct,koPct,seconds,casts,contacts'];
  const table={};
  for(const [k,g] of [...groups].sort()){
    const [id,level,pick]=k.split('-'),n=g.matches;
    if(pick)assert.equal(n,50);
    const pct=+(100*g.wins/n).toFixed(2);
    lines.push([id,level,pick??'all',n,g.wins,pct,(100*g.kos/n).toFixed(2),(g.seconds/n).toFixed(2),g.casts,g.contacts].join(','));
    if(!pick)(table[id]??={})[level]=pct;
  }
  assert.equal(lines.length,1+26*(4+32));
  const summary={version:SIGNATURE_META,duels:rows.length,pairs:pairs.length,workers,
    ko:rows.filter(r=>r.ko).length,noContacts:rows.filter(r=>!r.contacts).length,winPct:table};
  writeFileSync(out+'/matrix.csv',lines.join('\n')+'\n');
  writeFileSync(out+'/matrix.json',JSON.stringify(summary,null,2)+'\n');
  console.log(summary);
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
        const players=side.map(b=>({id:b.id,pick:b.awakeningPick+(b.augmentPicks[20]??'')+(b.finalBulkPick??''),casts:0}));
        const a=createArena(side,{seed,id:'matrix',mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
        let contacts=0;
        while(!a.done){
          stepArena(a);
          if(a.impact?.contacts.at(-1)?.tick===a.tick)contacts++;
          for(const e of a.tickEvents)if(e.type==='signature'&&e.kind==='transcend')players.find(p=>p.id===e.sourceId).casts++;
        }
        assert.ok(a.tick<=2400&&players.some(p=>p.id===a.outcome.winnerId));
        for(const b of a.balls)assert.ok(Number.isFinite(b.hp+b.maxHp+b.x+b.y+b.vx+b.vy)&&b.hp>=0&&b.hp<=b.maxHp);
        rows.push({index:((n*6+v)*6+k)*2+mirror,level:lv,players,winner:a.outcome.winnerId,ko:a.outcome.reason==='ko',tick:a.tick,contacts});
      }
    }
  }
  parentPort.postMessage(rows);
}
