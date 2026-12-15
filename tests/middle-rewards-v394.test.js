import test from 'node:test';
import assert from 'node:assert/strict';
import {signatureSkillMultiplier,SKILL_MULTIPLIERS} from '../packages/sim/arena.js';
import {middleReward} from '../packages/sim/middle-rewards394.js';

for(const [id,from,to,kind,other] of [
  ['scrap_mech',16,19,'scrap_mech','signature-pincer'],
  ['gravity',9,11,'collapse','signature-corequake']
])test('conditional landed hits only · '+id,()=>{
  for(let level=1;level<=22;level++){
    const factor=level>=from&&level<=to?1.15:1;
    for(const k of [kind,other])assert.equal(middleReward(id,level,k),factor);
    for(const k of ['body','wallslam','poison','burn','signature-transcend'])
      assert.equal(middleReward(id,level,k),1);
    for(const job of ['sig_pure_basic','sig_rail','prism'])assert.equal(middleReward(job,level,kind),1);
    const source={classId:id,level:Math.min(level-1,19),sig:{}},h={source,kind,target:{}};
    for(const fields of [{target:source},{damageCopy:true},{reflected:true},{normalized:true}]){
      assert.equal(signatureSkillMultiplier({sig:true},{...h,...fields}),1);
    }
    if(level===from){
      const old=(SKILL_MULTIPLIERS[id]??1)*(id==='scrap_mech'?1.10:1)*1.10;
      assert.ok(Math.abs(signatureSkillMultiplier({sig:true},h)/old-factor)<1e-10);
    }
  }
});
