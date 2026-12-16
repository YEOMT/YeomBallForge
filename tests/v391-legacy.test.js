import test from 'node:test';
import assert from 'node:assert/strict';
import {signatureSkillMultiplier as skill, SKILL_MULTIPLIERS} from '../packages/sim/arena.js';

const ratio=(classId,level,kind,options={})=>skill({sig:true},{
  source:{classId,level:level-1,sig:{},x:0,y:0,aim:0},target:{x:60,y:0},kind,...options
})/(SKILL_MULTIPLIERS[classId]??1);

for(const [id,kind,first,last,factor] of [
  ['crimson','burn',1,5,.78],['crimson','signature-heat',1,5,.78],
  ['gomu_pirate','signature-piston-burst',1,8,.83],
  ['gomu_pirate','signature-knuckle',9,19,.86],
  ['prism','signature-core',9,19,.75],['prism','signature-concave',9,19,.75],
  ['prism','signature-refract',9,19,.75],['prism','signature-bend',16,19,.85],['prism','signature-intersect',16,19,.85],
  ['scrap_mech','scrap_mech',1,17,1.10],['gravity','collapse',1,8,1.16],
  ['frost','icewave',1,5,1.10],['frost','signature-shatter',9,19,1.15],
  ['summoner','signature-flank',9,19,1.12],['summoner','signature-mirror-shadow',9,19,1.12],
]){
  test(id+' '+kind+' changes only its earned window',()=>{
    for(let lv=1;lv<=20;lv++){
      const original=lv>=first&&lv<=last?factor:1;
      const stacked=(id==='prism'&&lv>=16&&lv<20)||
        (id==='crimson'&&kind==='signature-heat'&&lv===20);
      const landed=(id==='scrap_mech'&&lv>=3&&lv<=16)||
        (id==='gravity'&&lv>=3&&lv<12);
      const middle=(id==='scrap_mech'&&lv>=16&&lv<20)||(id==='gravity'&&lv>=9&&lv<12);
      const expected=original*(stacked?.90:landed?1.10:1)*(middle?1.15:1)*(id==='gravity'&&lv>=16&&lv<20?1.12:1);
      assert.ok(Math.abs(ratio(id,lv,kind)-expected)<1e-10);
      assert.equal(ratio(id,lv,'unrelated'),1);
    }
    for(const flag of ['damageCopy','reflected','normalized']){
      assert.equal(ratio(id,first,kind,{[flag]:true}),1/(SKILL_MULTIPLIERS[id]??1));
    }
  });
}

test('beam center and progressive cue rebounds use the correct level band',()=>{
  for(const lv of [3,9,16,20]){
    assert.equal(ratio('beam',lv,'beam',{target:{x:120,y:12}}),lv===9?1:1.16);
    assert.equal(ratio('beam',lv,'beam',{target:{x:120,y:-12.01}}),1);
    for(const bounces of [0,1,2,3]){
      assert.equal(ratio('cue_master',lv,'hero-cue',{heroEntity:{bounces}}),lv>=16?[1,1.08,1.18,1.35][bounces]:1);
    }
  }
});
