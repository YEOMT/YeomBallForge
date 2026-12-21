import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {signatureStats,signatureProfile} from '../packages/content/signature-stats.js';

const pure='sig_pure_basic',duration={a:324,b:240,c:270};
const build=(job,lv,lane,id)=>({...signaturePreset(job,Math.min(19,lv-1),lane,'b',Math.max(0,lv-20)),id,name:job});
test('S2 · armor depends on confirmed class, level and choice, never packet fields',()=>{
  for(const lv of [3,9,16,19,20,21,22])for(const pick of 'abc'){
    const me=build(pure,lv,pick,'p'),enemy=build('beam',lv,pick,'e');
    const a=createArena([{...me,armor:null},{...enemy,superArmor:{active:true},armor:{reason:'fake'}}]);
    const [b,t]=arenaSnapshot(a).balls;
    assert.equal(!!b.superArmor,lv>=20);
    assert.equal(t.superArmor,undefined);
    const cl=signatureProfile(pure,me.level,me),stats=signatureStats(pure,me.level,{},me.prestige,me);
    assert.equal(b.maxHp,stats.maxHp);assert.equal(a.balls[0].atk*cl.bodyPower,stats.bodyDamage);
    if(lv>=20){
      assert.deepEqual([b.superArmor.reason,b.superArmor.fromTick,b.superArmor.untilTick],['pure-lv20',0,duration[pick]]);
      delete me.augmentPicks[20];
      assert.equal(createArena([me,enemy]).balls[0].armor,undefined);
    }
  }
});
test('S2 · natural walls change direction, enemies do not. Damage, KO and paid leech survive',()=>{
  let hits=0,denied=0,dead=0,healed=0,walls=0;
  for(const job of ['gravity','frost','sig_golden_spin','muhahan','hourglass','sig_warlord','portal','sig_vampire'])
    for(const [i,p] of [...'abc'].entries()){
      const a=createArena([build(pure,20+i,p,'p'),build(job,20+i,p,'e')],{seed:390002+i});
      const b=a.balls[0];
      a.traceArmor=(o,k,d)=>{
        if(o!==b)return;
        if(k==='incoming')hits++;
        if(k==='wall')walls++;
        if(k==='rejectedEnemyKick')denied++;
        if(k==='motorHeadingDeltaByEnemy')assert.equal(d.delta,0);
        assert.notEqual(k,'acceptedEnemyKick');
      };
      while(!a.done){
        const shielded=a.tick%360<duration[p];
        assert.equal(b.armor?.mode==='window',shielded);
        stepArena(a);
        // An earlier impulse from the opening decays normally when protection returns.
        if(a.tick<duration[p])assert.ok(b.kx===0&&b.ky===0&&!(b.flinchUntil>=a.tick));
        assert.ok(b.x>=b.r-.0001&&b.y>=b.r-.0001&&b.x<=a.width-b.r+.0001&&b.y<=a.height-b.r+.0001);
        for(const e of a.tickEvents){
          if(e.sourceId==='p'&&e.type==='hit')assert.equal(e.kind,'body');
          if(e.type==='heal'&&e.kind==='vampire-heal'&&e.targetId==='p')healed++;
        }
      }
      assert.equal(b.armor,undefined);
      if(b.hp===0)dead++;
    }
  assert.ok(hits&&denied&&dead&&healed&&walls,JSON.stringify({hits,denied,dead,healed,walls}));
});
