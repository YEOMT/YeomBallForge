import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {effectTier,eventEffectTier,sanitizeTier} from '../public/effect-tiers.js';
import {damageNumber,feedbackFor,FEEDBACK_LIMITS} from '../public/combat-feedback.js';

test('each milestone changes at the displayed fifth level and follows recorded source ownership',()=>{
  assert.deepEqual(Array.from({length:20},(_,index)=>effectTier(index)),[
    0,0,0,0,1,1,1,1,1,2,2,2,2,2,3,3,3,3,3,4,
  ]);
  const levels=new Map([['rookie',3],['master',19]]);
  const reflected=Object.freeze({sourceId:'rookie',creatorId:'master',targetId:'master',reflected:true});
  assert.equal(eventEffectTier(reflected,levels),0);
  assert.equal(eventEffectTier({sourceId:'master',targetId:'rookie'},levels),4);
  assert.equal(eventEffectTier({sourceId:null,targetId:'master'},levels),0);
  assert.equal(eventEffectTier({type:'block',sourceId:'master',targetId:'rookie'},levels),4);
  for(const invalid of [undefined,5,-1,2.5,'4'])assert.equal(sanitizeTier(invalid),0);
  assert.ok(!('presentationTier' in reflected));
});

test('strong impulses graduate within the stop cap without making chip damage or DOT a heavy hit',()=>{
  const hit={type:'hit',kind:'mace',impactGrade:3,impactStrength:.73,damage:25,initialMaxHp:250};
  const strong=Array.from({length:5},(_,presentationTier)=>feedbackFor({...hit,presentationTier}));
  for(let i=1;i<strong.length;i++){
    assert.ok(strong[i].stopMs>=strong[i-1].stopMs);
    assert.ok(strong[i].slowMs>strong[i-1].slowMs);
    assert.ok(strong[i].shake>strong[i-1].shake);
    assert.ok(strong[i].stopMs<=FEEDBACK_LIMITS.maxStopMs);
  }
  const dot=feedbackFor({...hit,kind:'poison',presentationTier:4});
  assert.equal(dot.slowMs,0);assert.equal(dot.stopMs,0);assert.equal(dot.shake,0);
  const chip=feedbackFor({...hit,kind:'body',impactGrade:1,impactStrength:.05,damage:1,presentationTier:4});
  assert.equal(chip.heavy,false);assert.equal(chip.slowMs,0);
  assert.equal(damageNumber({...hit,presentationTier:4}).text,damageNumber(hit).text);
  assert.equal(damageNumber({...hit,presentationTier:4}).critical,false);
});

test('local particle pack carries six pinned original PNGs and the CC0 notice',async()=>{
  const root=new URL('../public/assets/vfx/kenney/',import.meta.url);
  const manifest=JSON.parse(await readFile(new URL('manifest.json',root),'utf8'));
  assert.equal(manifest.license,'CC0-1.0');
  assert.match(await readFile(new URL('LICENSE.txt',root),'utf8'),/Kenney.*[\s\S]*Creative Commons Zero/);
  assert.equal(manifest.files.length,6);
  for(const entry of manifest.files){
    const data=await readFile(new URL(entry.file,root));
    assert.equal(data.length,entry.bytes);
    assert.equal(data.subarray(1,4).toString(),'PNG');
    assert.equal(createHash('sha256').update(data).digest('hex'),entry.sha256);
  }
});
