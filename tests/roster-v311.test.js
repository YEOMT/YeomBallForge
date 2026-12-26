import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {signaturePick,SIGNATURE_CLASSES,SIGNATURE_ARCHIVE} from '../packages/content/signature-v3.js';
import {signaturePreset,signatureReady,signatureCandidates} from '../packages/content/signature-build.js';
import {signatureProfile} from '../packages/content/signature-stats.js';
import {createArena,arenaSnapshot,stepArena} from '../packages/sim/arena.js';
import {six311} from '../packages/content/signature-new311.js';

test('S1 · 138 approved labels, independent lanes and actual growth references',()=>{
  const labels=readFileSync(new URL('../spec/data/abilities-v311.csv',import.meta.url),'utf8');
  const keys=new Set(),groups={};
  for(const line of labels.trim().split(/\r?\n/).slice(1)){
    const [id,name,level,kind,lane,title,...summary]=line.split(',');
    const p=signaturePick(id,kind==='domain'?'domain':level,lane);
    assert.equal(SIGNATURE_CLASSES[id].n[0],name);
    assert.equal(p.name,title);
    assert.equal(p.summary,summary.join(',').replace(/^"|"$/g,''));
    assert.equal(p.effectType,kind);assert.ok(p.trigger);
    assert.equal(+level,p.level);
    keys.add(p.id);groups[kind]=(groups[kind]||0)+1;
  }
  assert.equal(keys.size,138);
  assert.deepEqual(groups,{augment:108,domain:12,transcend:18});
});

test('S2 · no retired bomb alias or hidden class at Lv.2 and no preselected fourth form',()=>{
  assert.deepEqual(signatureCandidates({pendingChoice:'class'}).classes,[]);
  const normal=Object.keys(SIGNATURE_CLASSES).filter(id=>!SIGNATURE_CLASSES[id].hidden);
  assert.equal(normal.length,38);
  assert.equal(SIGNATURE_ARCHIVE.sig_bomb.visualId,'bomb');
  assert.equal(SIGNATURE_CLASSES.sig_bomb_reborn.visualId,'bomb_reborn');
  assert.throws(()=>signaturePreset('sig_bomb',1));
  for(const {id} of six311){
    assert.equal(normal.includes(id),!SIGNATURE_CLASSES[id].hidden);
    for(const area of 'ab')for(const end of 'abc')for(const choice of 'abc'){
      const b=signaturePreset(id,19,'bacabc'+end,area,3,choice);
      assert.ok(signatureReady(b));
      assert.equal(signatureProfile(id,19,b).element,b.element);
      const a=createArena([{...b,id:'x'},{...signaturePreset('sig_pure_basic',19),id:'y'}],{seed:310});
      stepArena(a);
      const snap=arenaSnapshot(a).balls[0];
      assert.equal(snap.signature.ultimateId,'v3:'+id+':20:'+end);
      assert.equal(snap.signature.awakeningPick,area);
      assert.equal(snap.signature.finalBulkPick,choice);
      assert.ok(JSON.stringify(snap.six??{}).length<4096);
    }
  }
});
