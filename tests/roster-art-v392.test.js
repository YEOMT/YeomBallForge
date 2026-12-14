import test from 'node:test';
import assert from 'node:assert/strict';
import {preloadVisuals,partImage,resolveBallVisual} from '../public/visual-assets.js';
import {drawSpin,drawSteelball,drawSpinEvent} from '../public/roster-art-v392.js';
import {soundCategory,SOUND_RECIPES} from '../public/game-audio.js';

const golden='sig_golden_spin';
function paint(){
  const calls=[];
  const c=new Proxy({globalAlpha:1},{get:(t,k)=>t[k]??((...args)=>calls.push([k,...args]))});
  return {c,records:key=>calls.filter(([cmd])=>key===cmd).map(([, ...args])=>args)};
}
async function fixture(t,classId,signature){
  const previous=globalThis.Image;
  t.after(()=>{if(previous)globalThis.Image=previous;else delete globalThis.Image;});
  globalThis.Image=class {
    naturalWidth=256;naturalHeight=256;
    set src(url){this.url=url;queueMicrotask(()=>this.onload());}
  };
  const b={id:'src',classId,signature,level:19,abilityRevision:11,x:35,y:80,r:18,alive:true};
  await preloadVisuals([b]);
  return b;
}

test('G3 · the phi overlay follows only recorded charge/aim, no animation on low or reduced',async t=>{
  const b=await fixture(t,golden,{spinCharge:.1,spinAim:{angle:1.2,until:64}});
  for(const options of [{},{low:true},{reduced:true}]){
    const {c,records}=paint();
    const tilt=drawSpin(c,b,62,options);
    assert.equal(!tilt,!!(options.reduced||options.low));
    assert.deepEqual(records('rotate'),[[1.2]]);
    assert.equal(records('drawImage')[0][0],partImage(b,'golden_ratio'));
    drawSpin(c,b,64,options);
    assert.equal(records('drawImage').length,1);
    assert.ok(Math.abs(tilt)<.17);
  }
  for(const kind of ['spin-charge','steelball-release','steelball-wall']){
    assert.ok(SOUND_RECIPES[soundCategory({sourceClassId:golden,type:'skill',kind})]);
  }
});

test('G3 · steelball poses use the packet radius, interpolate across a wall and retire at impact',async t=>{
  const b=await fixture(t,golden,{});
  const o={id:'one',ownerId:b.id,x:20,y:50,r:8,angle:3,rootAttackId:'spin-1',kind:'steelball'};
  const next={...o,x:18,y:64,angle:7.5};
  const wall={type:'skill',kind:'steelball-wall',x:8,y:55,tick:102,rootAttackId:o.rootAttackId,sourceId:b.id,objectId:o.id};
  const hit={...wall,type:'hit',kind:'steelball-impact',damage:42,x:15,y:60,tick:104};
  const {c,records}=paint();
  drawSteelball(c,b,o,next,100,106,102,[wall],{});
  drawSteelball(c,b,{...o,upgraded:true},next,100,106,104,[wall],{reduced:true});
  drawSteelball(c,b,o,null,100,106,104,[wall,hit],{});
  assert.deepEqual(records('translate'),[[8,55],[13,59.5]]);
  assert.equal(records('rotate').length,1);
  assert.equal(records('rotate')[0][0],4.5);
  for(const [i,key] of ['steelball','steelball_transcend'].entries()){
    const [img,x,y,w,h]=records('drawImage')[i];
    assert.equal(img,partImage(b,key));
    assert.equal(w,h);
    assert.deepEqual([x,y],[-w/2,-h/2]);
    assert.ok(Math.abs(w*resolveBallVisual(b).anchors[key].bodyDiameterNormalized-2*o.r)<.001);
  }
  drawSpinEvent(c,{...hit,damage:0},50,{});
  assert.equal(records('lineTo').length,0);
  drawSpinEvent(c,hit,50,{});
  assert.equal(records('lineTo').length,30);
});
