import test from 'node:test';
import assert from 'node:assert/strict';
import {signatureSkillMultiplier} from '../packages/sim/arena.js';
import {stageReward} from '../packages/sim/tuning-v393.js';
import {contactGain} from '../packages/sim/signature-growth391.js';

const windows=[
  ['crimson','blaze',16,19,1.10],
  ['crimson','signature-corona',20,20,.90],
  ['muhahan','signature-fold',16,19,.90],
  ['prism','signature-intersect',16,19,.90],
  ['crystal','shard',3,5,1.10],
  ['crystal','signature-shard-storm',20,20,.90],
  ['portal','portalstrike',3,5,.95],
  ['mace','mace',9,16,1.10],
  ['mace','wallslam',9,16,1.10],
  ['scrap_mech','scrap_mech',3,16,1.10],
  ['gravity','collapse',3,11,1.10],
  ['blade','signature-split',9,15,.95],
  ['blade','signature-lunar-dance',16,19,1.05],
  ['beam','signature-lens',9,15,.90]
];
for(const [id,kind,first,last,factor] of windows){
  test('3.9.3 stage reward '+id+' / '+kind,()=>{
    for(let level=1;level<=20;level++){
      assert.equal(stageReward(id,level,kind),level>=first&&level<=last?factor:1);
      for(const k of ['body','burn','poison','unrelated'])
        assert.equal(stageReward(id,level,k),1);
      const h={source:{classId:id,level:level-1,sig:{}},target:{},kind};
      for(const flags of [{normalized:true},{reflected:true},{damageCopy:true},{projectile:{reflected:true}}])
        assert.equal(signatureSkillMultiplier({sig:true},{...h,...flags}),1);
    }
  });
}
test('3.9.3 keeps primary finishers and the Lv.20 rail timing separate',()=>{
  for(const [id,kind] of [['crimson','blaze'],['crimson','signature-sunburst'],
    ['gravity','signature-implosion'],['scrap_mech','signature-colossus'],
    ['muhahan','signature-fold'],['prism','signature-core'],['portal','portalstrike']])
    assert.equal(stageReward(id,20,kind),1);
  assert.equal(contactGain('sig_rail',2),4.5);
  assert.equal(contactGain('sig_rail',8),6.93);
  assert.equal(contactGain('sig_rail',15),9.79);
  assert.equal(contactGain('sig_rail',19),11.23);
  assert.equal(contactGain('sig_balloon',2),3.57);
  assert.equal(contactGain('sig_balloon',5),4.5);
});
