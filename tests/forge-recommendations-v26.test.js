import test from 'node:test';
import assert from 'node:assert/strict';
import {getBallChoices, PATHS} from '../packages/content/balls.js';
import {HERO_IDS} from '../packages/content/heroes.js';
import {recommendChoices} from '../public/classroom-flow.js';
import {DEFAULTS, PREPARATION} from '../packages/protocol/index.js';

test('v2.6 rotating offers cover all 28 heroes without mutating the legal pool',()=>{
  const seen=new Set();
  for(const path of Object.keys(PATHS)){
    const pool=Object.freeze(getBallChoices({level:14,path,pendingChoice:true}));
    const keep=pool.find(b=>!b.common).classId;
    for(let i=0;i<256;i++){
      const key='receipt/'+i;
      const next=recommendChoices(pool,keep,key);
      assert.deepEqual(next,recommendChoices(pool,keep,key));
      assert.equal(next[0].classId,keep);
      assert.equal(new Set(next.map(b=>b.id)).size,3);
      assert.ok(next.some(b=>b.common));
      next.forEach(b=>{assert.ok(pool.includes(b)&&!b.hidden);seen.add(b.classId);});
    }
  }
  assert.deepEqual(HERO_IDS.filter(id=>!seen.has(id)),[]);
});
test('v2.6 hidden form is retained when owned and never randomly recommended',()=>{
  const pool=getBallChoices({level:15,path:'fire',pendingChoice:true,hiddenClass:'prism'});
  const hidden=pool.find(x=>x.hidden);
  assert.equal(hidden.classId,'prism');
  for(let j=0;j<32;j++){
    assert.equal(recommendChoices(pool,'prism','receipt/'+j)[0],hidden);
    assert.ok(!recommendChoices(pool,'crimson','receipt/'+j).some(x=>x.hidden));
  }
});
test('v2.6 classroom preparation lasts two minutes',()=>{
  assert.deepEqual(PREPARATION,{quizMs:60000,forgeMs:60000});
  assert.equal(DEFAULTS.quizSeconds,60);assert.equal(DEFAULTS.forgeSeconds,60);
});
