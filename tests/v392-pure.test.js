import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {signatureProfile,signatureStats} from '../packages/content/signature-stats.js';

const id='sig_pure_basic';
// Expected deltas relative to the unmodified profile, in card order.
const cards={3:['4 3','0 0 0 2 0 2','2 0 3'],6:['0 4 2','0 0 2 2','3 0 0 0 -3'],
  9:['4 3','0 0 0 1 0 3','0 0 4'],12:['0 4 3','0 0 0 2 0 3','3 0 0 0 -3'],
  15:['4 3','0 0 3 2','2 0 4'],16:['8 8 0 -3','4 0 5 2'],
  18:['4 0 4','0 0 0 2 0 3','0 3 3'],20:['8 8','0 0 0 5 0 10','5 4 5']};
const fields=['hpScale','mass','bodyPower','speed','kickFactor','kickBounce'];
const limits=[Infinity,Infinity,Infinity,Infinity,1,.78];
for(const [lv,lanes] of Object.entries(cards))lanes.forEach((delta,i)=>{
  const pick='abc'[i],domain=lv==='16';
  test('v3:'+id+':'+(domain?'domain':lv)+':'+pick,()=>{
    const build=domain?{awakeningPick:pick}:{augmentPicks:{[lv]:pick}};
    const ref=signatureProfile(id,lv-1);
    const bonus=delta.split(' ').map(Number);
    const p=signatureProfile(id,lv-1,build);
    assert.deepEqual(signatureProfile(id,lv-2,build),signatureProfile(id,lv-2));
    fields.forEach((k,j)=>{
      const raw=(j<4?ref[k]:1)*((j===5?50:100)+(bonus[j]??0))/100;
      assert.ok(Math.abs(p[k]-Math.min(limits[j],raw))<1e-9,k);
    });
  });
});
test('pure mixed and prestige builds are static and body-only even after READY',()=>{
  for(const pattern of ['a','b','c','cab'])for(const prestige of [0,1,2]){
    const builds=['l','r'].map((name,i)=>({...signaturePreset(id,19,pattern,i?'b':'a',prestige),id:name,name}));
    const a=createArena(builds,{seed:3920+prestige,id:'passive'}),last={l:-36,r:-36};
    const hp=signatureStats(id,19,{},prestige,builds[0]).maxHp;
    assert.equal(a.balls[0].maxHp,hp);
    let hits=0;
    while(!a.done){
      stepArena(a);
      for(const e of a.tickEvents){
        assert.ok(!e.abilityId&&e.type!=='skill'&&!['domain-start','domain-warning','transcend'].includes(e.kind));
        if(e.type==='hit'&&e.damage>0){
          assert.equal(e.kind,'body');
          assert.ok(a.tick-last[e.sourceId]>=36);
          last[e.sourceId]=a.tick;hits++;
        }
      }
      if(a.tick%60===0)for(const b of arenaSnapshot(a).balls){
        assert.equal(b.signature.zone,null);
        assert.ok(b.signature.ultimateId&&b.signature.domainId);
        assert.equal(b.signature.status,'passive');
        assert.ok(!b.signature.castUntil&&!b.signature.readyAt);
        assert.equal(b.r,17);
      }
    }
    assert.ok(hits>0);
    assert.equal(a.balls[0].maxHp,hp);
  }
});
