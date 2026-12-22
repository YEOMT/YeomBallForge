// Reproducible coverage smoke test. No player data or production traffic.
// Run once or shard with: node tools/specialization318.mjs <zero-based index> <shard count>
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';

const ids=Object.keys(SIGNATURE_CLASSES),shard=Number(process.argv[2]??0),total=Number(process.argv[3]??1);
assert.ok(Number.isInteger(total)&&Number.isInteger(shard)&&shard>=0&&shard<total);
let games=0,frames=0;
function build(id,level,pattern,seat){
  const b=signaturePreset(id,Math.min(19,level-1),pattern,seat%2?'a':'b',Math.max(0,level-20),level===23?'a':null);
  return {...b,id:'u'+seat,name:id};
}
for(let i=shard;i<ids.length;i+=total)for(const key of 'abc')for(const level of [12,16,18,20,23])for(const duo of [false,true]){
  const seed=3180000+i*1000+level*10+'abc'.indexOf(key)*2+Number(duo);
  const members=[build(ids[i],level,key,0),build(ids[(i+level)%ids.length],level,'abc',1)];
  if(duo)members.push(build(ids[(i+29)%ids.length],level,'b',2),build(ids[(i+31)%ids.length],level,'c',3));
  try{
    const a=createArena(members,{id:'audit',mode:duo?'duo':'duel',duoParty:duo,outcomePolicy:'ranking',limitTicks:2400,seed});
    assert.equal(a.balls[0].sig.focus,key);
    assert.equal(a.balls[1].sig.focus,undefined);
    assert.equal(!!a.duo,duo);
    while(!a.done){
      stepArena(a);
      frames++;
      assert.ok(a.tick<=2460);
      for(const b of a.balls)assert.ok(Number.isFinite(b.x+b.y+b.vx+b.vy+b.hp+b.r));
    }
    assert.ok(a.outcome);
    games++;
  }catch(error){
    console.error({id:ids[i],level,key,duo,seed});
    throw error;
  }
}
console.log(JSON.stringify({shard,total,games,frames}));
