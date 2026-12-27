import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {choosePoster,scenes,stepPoster,backdrop,widths} from '../public/assets/ui/opening324/manifest.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {MOMENTS324} from '../packages/content/moments324.js';
import {signatureElement,SIGNATURE_ELEMENT_NAMES} from '../packages/content/signature-elements.js';

const publicClasses=Object.values(SIGNATURE_CLASSES).filter(c=>!c.hidden);
test('ART01 · all ten independent poster intervals include the left edge only',()=>{
  const expected=[15,15,15,15,15,15,3,3,2,2];
  assert.deepEqual(scenes.map(s=>s.weight),expected);
  let lower=0;
  for(const [i,width] of expected.entries()){
    const upper=lower+width;
    assert.equal(choosePoster(lower),scenes[i]);
    assert.equal(choosePoster(lower+.0001),scenes[i]);
    assert.equal(choosePoster(upper-.0001),scenes[i]);
    lower=upper;
  }
  for(const invalid of [NaN,100,-1,Infinity])assert.equal(choosePoster(invalid),scenes[0]);
  const casts=scenes.flatMap(s=>s.cast);
  assert.deepEqual(scenes.map(s=>s.cast.length),[8,6,6,6,6,6,0,0,0,0]);
  assert.deepEqual(casts.sort(),publicClasses.map(c=>c.id).sort());
  for(const c of Object.values(SIGNATURE_CLASSES)){
    assert.equal(MOMENTS324[c.id].element,SIGNATURE_ELEMENT_NAMES[signatureElement(c.id)],c.id);
    assert.equal(MOMENTS324[c.id].name,c.n[0],c.id);
    assert.ok(MOMENTS324[c.id].preview,c.id);
  }
});
test('ART02/03 · navigation stays in P01–P06, including either exit from every secret',()=>{
  for(const [i,s] of scenes.entries()){
    assert.equal(stepPoster(s,1),scenes[i<6?(i+1)%6:0]);
    assert.equal(stepPoster(s,-1),scenes[i<6?(i+5)%6:5]);
  }
  const manifest=JSON.stringify(scenes);
  for(const c of Object.values(SIGNATURE_CLASSES).filter(c=>c.hidden)){
    assert.ok(!manifest.includes(c.id)&&!manifest.includes(c.n[0]));
  }
});
test('ART06 · one 4:3 WebP per density, all 30 files shipped',()=>{
  assert.deepEqual(widths,[640,960,1440]);
  for(const scene of scenes){
    for(const width of widths){
      const file=readFileSync(new URL(backdrop(scene,width)));
      assert.equal(file.toString('ascii',8,12),'WEBP');
      const codec=file.toString('ascii',12,16);
      const dimensions=codec==='VP8 '?[file.readUInt16LE(26)&16383,file.readUInt16LE(28)&16383]:
        codec==='VP8X'?[file.readUIntLE(24,3)+1,file.readUIntLE(27,3)+1]:[];
      assert.deepEqual(dimensions,[width,width*3/4]);
    }
    assert.equal(backdrop(scene,380,3),backdrop(scene,640));
  }
});
test('GIT01 · both entry points use the main source link and suppress referral data',()=>{
  const read=path=>readFileSync(new URL('../public/'+path,import.meta.url),'utf8');
  const link=read('index.html').match(/<a id="source".+?<\/a>/)[0];
  assert.match(link,/href="https:\/\/github\.com\/YEOMT\/YeomBallForge\/tree\/main"/);
  assert.match(link,/target="_blank" rel="noopener noreferrer" aria-label="GitHub 최신 소스 새 탭"/);
  assert.match(read('home.js'),/querySelector\('#source'\)\.cloneNode\(true\)/);
});
