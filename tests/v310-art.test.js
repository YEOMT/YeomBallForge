import test from 'node:test';
import assert from 'node:assert/strict';
import {roster,domainArtPaths,approvedDomainArt} from '../public/visual-map-v32.js';
import {effectImage,resolveBallVisual} from '../public/visual-assets.js';
import {withArtRevision} from '../public/awakened-visuals.js';
import {SIGNATURE_META} from '../packages/content/signature-v3.js';

test('three visual stages and replay picks include the eight approved effect sets',()=>{
  assert.equal(roster.length,40);
  assert.equal(new Set(Object.values(domainArtPaths).flatMap(Object.values)).size,24);
  assert.ok(!domainArtPaths.sig_pure_basic);
  assert.deepEqual(new Set(approvedDomainArt),new Set(Object.keys(domainArtPaths)));
  for(const row of roster){
    for(const [level,stage] of [[1,'base'],[15,'awaken'],[19,'transcend']]){
      const entry={classId:row.classId,level,prestige:level===19?3:0,signature:{awakeningPick:'b'}};
      const frame=withArtRevision({...SIGNATURE_META,balls:[entry]});
      const live=resolveBallVisual({...entry,...SIGNATURE_META});
      assert.equal(live.stage,stage);
      assert.equal(resolveBallVisual(frame.balls[0]),live);
      if(domainArtPaths[row.classId]&&!approvedDomainArt.includes(row.classId)){
        for(const key of Object.keys(domainArtPaths[row.classId])){
          assert.equal(live.effects[key],undefined);
          assert.equal(effectImage(frame.balls[0],key),null);
        }
      }
    }
  }
});
