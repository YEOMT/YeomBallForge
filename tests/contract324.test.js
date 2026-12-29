import test from 'node:test';
import assert from 'node:assert/strict';
import spec from './fixtures/all-stars324.json' with {type:'json'};
import {SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
import {MOMENTS324} from '../packages/content/moments324.js';
import {scenes,widths} from '../public/assets/ui/opening324/manifest.js';
import {rules} from '../apps/server/moment-rules324.js';
import {CUP_TIME} from '../apps/server/cup-presentation.js';
import {MAX_CLIP,MAX_TOTAL,showSettings} from '../apps/server/showreel324.js';

// Expected labels, weights and defaults are projected directly from the four
// supplied v3.24 tables. No build step derives them from the implementation.
test('Opening_Lineups and Ball_Moments_54 · exact rosters, copy, labels and units',()=>{
  assert.deepEqual(scenes,spec.opening);
  assert.deepEqual(widths,spec.sizes);
  const normal=scenes.flatMap(s=>s.cast);
  for(const [id,name,group,element,preview,one,two] of spec.metrics){
    assert.equal(normal.includes(id),group==='일반',id);
    const m=MOMENTS324[id];
    assert.deepEqual([m.name,m.element,m.preview,...m.metrics.map(k=>k.label)],[name,element,preview,one,two],id);
  }
});
test('Highlight_Rules and Release_Contract · points, titles, timing, payload and version defaults',()=>{
  assert.deepEqual([...rules].map(([id,r])=>[id,r.base,r.title]),spec.rules);
  const {show,readOnlyBattle}=spec.contract;
  assert.equal(SIGNATURE_HANDSHAKE.combatVersion,'3.25.0');
  for(const key of ['abilityRevision','economyVersion','rulesetId'])
    assert.equal(SIGNATURE_HANDSHAKE[key],readOnlyBattle[key],key);
  assert.equal(CUP_TIME.intro,show.soloIntroMs);
  assert.equal(CUP_TIME.countdown,show.countdownMs);
  assert.equal(MAX_CLIP,show.clipMaxBytes);
  assert.equal(MAX_TOTAL,show.globalClipMaxBytes);
  assert.equal(MAX_CLIP*show.clipsPerRoom,show.roomClipMaxBytes);
  assert.deepEqual(showSettings,{showreel:show.defaultMode,showScope:show.defaultScope});
});
