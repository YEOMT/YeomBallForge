import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {createCompetition,stepCompetition} from '../packages/sim/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_META,SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
const list=Object.keys(SIGNATURE_CLASSES),trials=[];
for(const n of [2,3,5,8,15,16,29,30]){
  const roster=Array.from({length:n},(_,i)=>({...signaturePreset(list[i%26],19,'abc','b',2),id:'p'+i,name:'학생'+i}));
  const seedOrder=roster.map(p=>p.id);
  const run=()=>{
    const cup=createCompetition([...roster].reverse(),'tournament',310023,'final',{seedOrder});
    const first=cup.bracket.filter(m=>m.round===1),size=cup.roundSize;
    const slots=seedOrder.map(id=>first.findIndex(m=>m.ids.includes(id)));
    assert.deepEqual(first.filter(m=>m.bye).map(m=>m.ids[0]).sort(),seedOrder.slice(0,size-n).sort());
    assert.equal(new Set(first.flatMap(m=>m.ids)).size,n);
    if(size>=4)assert.deepEqual(slots.slice(0,2).map(p=>Math.floor(4*p/size)),[0,1]);
    if(size>=8)assert.equal(new Set(slots.slice(0,4).map(p=>Math.floor(8*p/size))).size,4);
    while(!cup.done){stepCompetition(cup);assert.ok(cup.tick<200000);}
    assert.equal(cup.bracket.filter(m=>m.done&&!m.bye).length,n-1);
    assert.equal(cup.results.tournament.filter(r=>r.rank===3).length,Math.min(2,n-2));
    return {n,slots,rank:cup.results.tournament.map(r=>[r.id,r.rank]),winners:cup.bracket.map(m=>m.winnerId)};
  };
  const trial=run();assert.deepEqual(run(),trial);trials.push(trial);
  assert.throws(()=>createCompetition(roster,'tournament',1,'bad',{seedOrder:seedOrder.map(()=>'p0')}));
  if(n>2)assert.throws(()=>createCompetition(roster,'rumble'));
}
writeFileSync(process.argv[2],JSON.stringify({SIGNATURE_META,trials},null,2)+'\n');
console.log('seed & repeat OK',trials.map(t=>t.n));
