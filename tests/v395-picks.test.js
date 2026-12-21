import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_META} from '../packages/content/signature-v3.js';

test('v395 keeps paid economy, locks one release per root and replays legal action sequences',()=>{
  assert.equal(SIGNATURE_META.abilityRevision,24);
  assert.equal(SIGNATURE_META.economyVersion,'signature-economy-v3.15.0');
  for(const [id,lane,kind] of [['crystal','b','signature-shard-storm'],['sig_warlord','c','grab-release'],
    ['sig_balloon','b','balloon-contact'],['prism','b','signature-white-star'],['beam','a','signature-star-core'],
    ['blade','b','signature-full-moon'],['mace','a','signature-wall-crush'],
    ['hourglass','b','signature-clock-echo'],['hourglass','c','signature-rewind']]){
    let paid=0;
    function run(seed){
      const players=[id,'seed'].map((job,i)=>({...signaturePreset(job,19,'abcabc'+lane,'b'),id:String(i),name:job}));
      const a=createArena(players,{seed}),events=[],roots=new Map();
      while(!a.done){
        stepArena(a);
        for(const e of a.tickEvents){
          if(e.sourceId!=='0')continue;
          if(e.kind==='grab-start')roots.set(e.rootAttackId,a.tick);
          if(e.type!=='hit'||e.kind!==kind||!e.abilityId?.includes(':20:'))continue;
          assert.ok(e.damage>0&&e.rootAttackId);
          const prev=roots.get(e.rootAttackId);
          if(id==='crystal'&&prev!=null)assert.ok(a.tick-prev>=6);
          if(id==='sig_warlord')assert.ok(prev<a.tick);
          if(id==='sig_balloon')assert.ok(a.tickEvents.some(v=>v.kind===kind&&v.type==='skill'&&v.rootAttackId===e.rootAttackId));
          roots.set(e.rootAttackId,a.tick);
          events.push([a.tick,e.kind,e.damage]);
          paid++;
        }
      }
      return [a.outcome.winnerId,events,a.balls.map(b=>b.hp)];
    }
    for(let k=0;k<6;k++)assert.deepEqual(run(395810+k),run(395810+k),id);
    assert.ok(paid,id+' never landed');
  }
});
