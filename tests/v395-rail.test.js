import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';

test('first physical interruption refunds only a next-wall opportunity, never a ram or a charge',()=>{
  let recovered=0,unspent=0;
  for(let seed=592200;seed<592300&&(!unspent||!recovered);seed++){
    const a=createArena(['sig_rail','crimson'].map((k,i)=>({...signaturePreset(k,19,'acbcabb','a'),id:String(i),name:k})),{seed});
    const b=a.balls[0],s=b.sig.state;
    let starts=0,retry,blocked;
    while(!a.done){
      stepArena(a);
      for(const e of a.tickEvents){
        if(e.sourceId!=='0')continue;
        if(e.kind==='rail-slide'){
          starts++;
          if(starts===2&&retry){
            assert.ok(a.tick>=retry&&blocked!==e.rootAttackId);
            assert.ok(s.ready>=a.tick+180);
            recovered++;
          }
        }
        if(e.kind==='rail-cancel'&&e.cancelReason==='contact'){
          assert.notEqual(b.sig.spentAt,a.tick);
          assert.ok(a.tickEvents.every(h=>h.kind!=='rail-ram'));
          assert.equal(a.impact.contacts.at(-1).tick,a.tick);
          if(starts===1){unspent++;retry=s.ready;blocked=e.rootAttackId;assert.equal(retry,a.tick+48);}
          else assert.equal(e.retryAt,undefined);
        }
      }
    }
    assert.ok(!b.armor);
  }
  assert.ok(recovered&&unspent);
});
