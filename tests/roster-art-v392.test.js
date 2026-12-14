import test from 'node:test';
import assert from 'node:assert/strict';
import {preloadVisuals,partImage,resolveBallVisual} from '../public/visual-assets.js';
import {displayHealth} from '../public/impact-track.js';
import {damageNumber} from '../public/combat-feedback.js';
import {signatureSignal,signatureSound} from '../public/signature-feedback.js';
import {drawSpin,drawSteelball,drawSpinEvent,drawFangAim,drawFangHit,drawLeech,recordedAim} from '../public/roster-art-v392.js';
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

const vampire='sig_vampire';
const heal={type:'heal',kind:'vampire-heal',tick:83,phase:'resolve',sourceId:'src',targetId:'victim',
  rootAttackId:'fang',abilityId:'v3:sig_vampire:base:a',actualDamage:30,healAmount:7,healing:7,
  fromX:44,fromY:50,endX:135,endY:97};

test('G4 · one locked 35° half-angle for the exact warning interval, not a homing outline',async t=>{
  const b=await fixture(t,vampire,{});
  const note={type:'skill',kind:'fang-warning',phase:'prepare',sourceId:b.id,angle:.7,range:116,tick:74,until:83};
  for(const tick of [73,74,82,83]){
    const {c,records}=paint();
    const painted=recordedAim(b,tick,[note]);
    drawFangAim(c,painted,tick,{});
    if(tick>=74&&tick<83){
      assert.deepEqual(records('arc')[0],[0,0,116,-35*Math.PI/180,35*Math.PI/180]);
      assert.equal(records('rotate')[0][0],.7);
    }else assert.equal(records('arc').length,0);
  }
  const {c,records}=paint();
  drawFangHit(c,{...note,kind:'fang-miss'},20,{});
  assert.equal(records('quadraticCurveTo').length,0);
  drawFangHit(c,{...heal,type:'hit',kind:'fang-impact',damage:30,x:44,y:50},20,{});
  assert.equal(records('quadraticCurveTo').length,2);
  assert.ok(SOUND_RECIPES[soundCategory({...note,sourceClassId:vampire})]);
});

test('G4 · only a paid heal returns one two-pose bat to the recorded endpoint',async t=>{
  const b=await fixture(t,vampire,{}),{c,records}=paint();
  for(const patch of [{healAmount:0,healing:0},{actualDamage:0},{kind:'fang-impact'},{phase:'prepare'},{type:'block'}])
    drawLeech(c,{...heal,...patch},b,60,{});
  assert.equal(records('drawImage').length,0);
  assert.equal(damageNumber({...heal,healing:0},{abilityRevision:11}),null);
  assert.equal(damageNumber(heal,{abilityRevision:11}).text,'+7');
  assert.equal(signatureSound({...heal,signal:signatureSignal(heal,11)}),'return');
  for(const age of [0,70,210,419,420])drawLeech(c,heal,{...b,x:b.x+age,y:b.y-age},age,{});
  const sprites=records('drawImage');
  assert.equal(sprites.length,4);
  assert.equal(sprites[0][0],partImage(b,'bat_open'));
  assert.equal(sprites[1][0],partImage(b,'bat_closed'));
  assert.deepEqual(sprites[0].slice(1),sprites[1].slice(1));
  assert.deepEqual(records('translate')[0],[44,50]);
  assert.notEqual(records('translate')[2][1],73.5);
  const [x,y]=records('translate')[3];
  assert.ok(Math.hypot(x-135,y-97)<1);
  for(const opts of [{low:true},{reduced:true}]){
    const {c,records}=paint();
    for(const age of [0,70])drawLeech(c,heal,b,age,opts);
    assert.deepEqual(records('translate'),[[135,97],[135,97]]);
    assert.ok(records('drawImage').every(([image])=>image===partImage(b,'bat_open')));
  }
});

test('G4 · subframe HP credits the caster, never its bitten target',()=>{
  const balls=[{id:'src',hp:51,maxHp:100},{id:'victim',hp:98,maxHp:100}];
  const a={tick:80,abilityRevision:11,balls};
  const b={tick:90,balls:[{...balls[0],hp:53},{...balls[1],hp:62}],events:[
    {type:'hit',tick:83,damage:30,targetId:'victim'},heal,
    {type:'hit',tick:89,damage:5,targetId:'src'},{type:'hit',tick:89,damage:6,targetId:'victim'}
  ]};
  const hp=tick=>displayHealth(a,b,tick).balls.map(r=>r.hp);
  assert.deepEqual(hp(82),[51,98]);
  assert.deepEqual(hp(83),[58,68]);
  assert.deepEqual(hp(89),[53,62]);
});
