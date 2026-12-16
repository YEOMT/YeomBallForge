import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {PNG} from 'pngjs';
import {six,previousEffects} from '../public/visual-map-v311.js';
import {resolveBallVisual,preloadVisuals,assetLoadStats} from '../public/visual-assets.js';
import {paintCore} from '../public/painted-core.js';
import {drawSixParts,drawDiceFace} from '../public/new311-parts.js';

const manifest=JSON.parse(readFileSync('public/assets/ball-v32/manifest-v311.json','utf8'));
const paths=manifest.assets.map(a=>a.outputPath);
const body=(classId,targetDisplayLevel=23)=>({classId,targetDisplayLevel,abilityRevision:16,alive:true,x:145,y:90,r:12});
test('v3.11 | every approved PNG resolves, decodes and matches its manifest digest',()=>{
  assert.equal(manifest.verified,104);
  assert.equal(new Set(manifest.assets.map(a=>a.sourcePath)).size,91);
  assert.equal(new Set(paths).size,127);
  assert.equal(manifest.assets.length,127);
  assert.equal(manifest.assets.filter(a=>a.role==='object').length,31);
  assert.equal(manifest.assets.filter(a=>['icon','core','card'].includes(a.role)).length,54);
  const routed=new Set();
  for(const id of [...six.map(r=>r.classId),...Object.keys(previousEffects)]){
    for(const level of [2,15,16,19,20,22,23]){
      const v=resolveBallVisual(body(id,level));
      assert.equal(v.stage,level<16?'base':level<20?'awaken':'transcend');
      const files=Object.values(v.effects);
      assert.equal(files.length,3);
      if(!Object.hasOwn(previousEffects,id))files.push(v.cardUrl,v.iconUrl,v.coreUrl,...Object.values(v.parts));
      for(const url of files)routed.add('public/'+url.split('/public/').at(-1));
    }
  }
  assert.deepEqual(routed,new Set(paths));
  for(const row of manifest.assets){
    const bytes=readFileSync(row.outputPath);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sha256,row.outputPath);
    assert.equal(bytes.length,row.bytes);
    const png=PNG.sync.read(bytes);
    const size={card:512,icon:128}[row.role]??256;
    assert.equal(png.width,size);assert.equal(png.height,size);assert.equal(png.colorType,6);
    assert.equal(row.width,size);assert.equal(row.height,size);
    assert.ok(row.margin>0,row.outputPath);
    if(row.role==='card')assert.equal(row.sourceSHA256,row.sha256);
  }
  assert.match(resolveBallVisual(body('sig_bomb')).coreUrl,/classes\/bomb\//);
  assert.match(resolveBallVisual(body('sig_bomb_reborn')).coreUrl,/classes\/bomb_reborn\//);
  assert.ok(!paths.some(p=>p.includes('/classes/bomb/')));
});

function context(){
  return new Proxy({globalAlpha:1,images:[],shapes:0,
    drawImage(img,...coords){
      assert.ok(coords.every(Number.isFinite),img.src);this.images.push([img.src.split('/').pop(),...coords]);
    },
    translate(...v){assert.ok(v.every(Number.isFinite));},
    rotate(v){assert.ok(Number.isFinite(v));},
    stroke(){this.shapes++;},strokeRect(){this.shapes++;},fillText(){this.shapes++;}},
    {get:(obj,key)=>obj[key]??(()=>{})});
}
function project(c,options={}){
  const m={x:50,y:50,r:20,at:18,until:28},wall={...m,angle:.5};
  const render=(classId,six,tick=20)=>{
    const b={...body(classId),six},frame={width:300,height:300};
    drawSixParts(c,b,null,tick,options,frame);
    if(classId==='sig_dice')drawDiceFace(c,b,tick,frame);
  };
  render('sig_bomb_reborn',{blast:m,attached:m});
  render('sig_current',{vortex:m,waves:[{...m,angle:0},{...m,angle:Math.PI,returning:true}]});
  render('sig_pendulum',{ax:150,ay:1,length:100,active:true});
  render('sig_sporearmor',{marks:[m],clouds:[m],nodes:1,scatter:m,burst:m});
  render('sig_mason',{walls:[{...wall,length:40},{...wall,length:38,active:true},{...wall,length:64,active:true}],break:m});
  for(let i=1;i<=6;i+=2){
    const roll={face:i,second:i+1,origin:m,range:125,secondRange:130,r:14,secondR:12,angle:1,rollAt:15,releaseAt:21};
    render('sig_dice',roll,20);render('sig_dice',roll,21);
  }
}
test('v3.11 | all 31 attached objects are reachable, missing PNGs keep collision cues and pivots centre each body',async t=>{
  const missing=context();project(missing);
  assert.equal(missing.images.length,0);assert.ok(missing.shapes>=15);
  const old=globalThis.Image;
  t.after(()=>{if(old)globalThis.Image=old;else delete globalThis.Image;});
  globalThis.Image=class{
    naturalWidth=256;naturalHeight=256;
    set src(url){this._src=url;queueMicrotask(()=>this.onload());}
    get src(){return this._src;}
  };
  const balls=six.flatMap(row=>[15,16,20].map(level=>body(row.classId,level)));
  await preloadVisuals(balls);
  const c=context();project(c);
  assert.deepEqual(new Set(c.images.map(a=>a[0])),new Set(six.flatMap(r=>Object.keys(r.parts).map(k=>k+'.png'))));
  for(const b of balls){
    assert.ok(paintCore(c,b,b.x,b.y,b.r));
    const [file,x,y,width,height]=c.images.at(-1);
    const art=manifest.assets.find(a=>a.outputPath.endsWith('/'+file));
    assert.equal(width,height);
    assert.ok(Math.abs(width*art.bodyDiameter-b.r*1.9)<1e-6);
    assert.ok(Math.abs(x+width*art.pivot[0])<1e-6);
    assert.ok(Math.abs(y+height*art.pivot[1])<1e-6);
  }
  const n=assetLoadStats().requests;
  const lean=context();project(lean,{effects:false,low:true,reduced:true});
  const files=new Set(lean.images.map(a=>a[0]));
  for(const key of ['bomb_attach','bomb_blast_ring','current_wave','pendulum_chain','spore_cloud','dice_pips_4','mason_wall_short'])
    assert.ok(files.has(key+'.png'),key);
  for(const key of ['pendulum_arc_fx','spore_scatter','dice_halo','mason_break'])
    assert.ok(!files.has(key+'.png'),key);
  assert.equal(assetLoadStats().requests,n);
});
