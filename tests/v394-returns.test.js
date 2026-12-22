import assert from 'node:assert/strict';
import test from 'node:test';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {dispatch} from '../packages/sim/signature-expansion.js';

function duel(job,lv,area){
  const build=(id,job,pick)=>({...signaturePreset(job,Math.min(19,lv-1),'abcabca',pick,Math.max(0,lv-20)),id,name:job});
  return createArena([build('s',job,area),build('v','sig_pure_basic','b')],{seed:394394});
}

test('Taichi changes only the measured second contact at Lv.20 and above',()=>{
  for(const lv of [16,19,20,21,22]){
    const arena=duel('sig_taichi',lv,'a');
    const b=arena.index.get('s'),adapter=b.sig.adapter;
    b.sig.charged=false;
    b.sig.public.augmentPicks={};
    adapter.skillUnit=adapter.D;
    const contact=(episode,amount)=>dispatch(b,'contact',{nx:1,ny:0,x:110,y:100,J_actual:amount*adapter.J,
      J_ref:adapter.J,contactEpisodeId:'e'+episode,rootAttackId:'r'+episode});
    arena.tick=200;
    contact(1,0);
    assert.ok(!b.sig.state.stored);
    contact(2,.5);
    assert.equal(b.sig.state.stored.q,.5);
    assert.equal(arena.pending.length,0);
    arena.tick++;
    contact(3,1);
    assert.equal(arena.pending.length,1);
    assert.equal(arena.pending[0].kind,'taichi-counter');
    assert.ok(Math.abs(arena.pending[0].power-(lv<20?.30:.33))<1e-8);
    assert.equal(b.sig.state.stored,null);
  }
});

test('Muhahan retains two distinct domain patterns and original transcendence timing',()=>{
  for(const lv of [16,19,20,22])for(const area of ['a','b']){
    const arena=duel('muhahan',lv,area),cues=[];
    while(!arena.done&&arena.tick<650){
      stepArena(arena);
      for(const e of arena.tickEvents)
        if(e.type==='signature-spawn'&&e.sourceId==='s')cues.push(e);
    }
    if(area==='a'){
      const entries=cues.filter(e=>e.kind==='seam-entry');
      assert.equal(entries.length,lv<20?5:6);
      assert.equal(entries[1].tick-entries[0].tick,lv<20?92:86);
      assert.equal(entries[0].from-entries[0].tick,8);
      assert.equal(cues.filter(e=>e.kind==='seam-exit').length,entries.length);
    }else{
      const [first,second]=cues.filter(e=>e.kind==='absolute-gap');
      assert.equal(first.from,second.from);
      assert.equal(first.expires-first.from,lv<20?68:92);
      assert.equal(first.from-first.tick,7);
    }
    assert.ok(cues.some(e=>e.kind==='gap-ward'&&e.expires-e.from===26));
  }
});
