import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
const ids=Object.keys(SIGNATURE_CLASSES);
const results=['id,opponent,level,lane,ultimate,bulk,seed,reverse,winner,tick,sha256'];
let empowered=0,wall=0;
function simulate(players,seed,track=false){
  const a=createArena(players,{id:'boundary',mode:'duel',seed,limitTicks:2400,outcomePolicy:'ranking'});
  const hash=createHash('sha256');
  while(!a.done){
    stepArena(a);
    if(a.eventOverflow||a.tick>2400||a.balls.some(b=>b.hp<0||!Number.isFinite(b.x+b.y+b.hp+b.vx+b.vy+b.kx+b.ky)))throw Error('invalid '+seed);
    if(track)for(const e of a.tickEvents){
      if(e.type==='hit'&&e.wallFullyCharged&&e.damage>0){
        if(e.kind==='mace')empowered++;
        if(e.kind==='wallslam')wall++;
      }
    }
    if(a.tickEvents.length)hash.update(JSON.stringify(a.tickEvents));
    if(a.tick%60===0||a.done)hash.update(JSON.stringify(arenaSnapshot(a)));
  }
  assert.ok(players.some(b=>b.id===a.outcome.winnerId));
  return [a.outcome.winnerId,a.tick,hash.digest('hex')];
}
for(const [i,id] of ids.entries())for(const level of [2,10,15,16,19,20,21,22,23,...(id==='mace'?[3,4,5,6,7,8,9]:[])]){
  const other=ids[(i+11)%36];
  for(const k of level===23||level===20?[0,1,2,3,4,5]:[0]){
    const lane='ab'[k%2],ult='abc'[k%3],seed=2800000+level*1000+i*7+k;
    for(const bulk of level===23?'abc':[undefined]){
      const players=[id,other].map((job,j)=>({
        ...signaturePreset(job,Math.min(19,level-1),(j?'bcabca':'abcabc')+ult,lane,
          Math.max(0,level-20),j&&bulk?'c':bulk),
        id:String(j),name:job
      }));
      if(level===23)assert.equal(players[0].finalBulkPick,bulk);
      for(const reverse of [0,1]){
        const pair=reverse?players.slice().reverse():players;
        const r=simulate(structuredClone(pair),seed,true);
        assert.deepEqual(r,simulate(structuredClone(pair),seed));
        results.push([id,other,level,level>=16?lane:'',level>=20?ult:'',bulk??'',seed,reverse,...r].join(','));
      }
    }
  }
}
assert.ok(empowered>0&&wall>0);
writeFileSync('docs/evidence-v3.13.2/boundaries.csv',results.join('\n')+'\n');
console.log('repeated scenarios',results.length-1,{empowered,wall});
