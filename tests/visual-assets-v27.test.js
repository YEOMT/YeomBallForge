import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {roster,legacyKeys} from '../public/visual-map.js';
import {resolveBallVisual,getCoreVariant,assetLoadStats,preloadVisuals,legacyImage,partImage,coreImage} from '../public/visual-assets.js';
import {paintCore} from '../public/painted-core.js';
import {startFinish,advanceFinish,drawFinishWorld,VICTORY_HOLD} from '../public/final-impact.js';
import {CLASSES} from '../packages/content/classes.js';
import {BALL_CATALOG} from '../packages/content/balls.js';

const mapping={crimson:'fire',frost:'ice',bolt:'lightning',mace:'mace',seed:'seed',blade:'moon',
  portal:'dimension',summoner:'summon',crystal:'crystal',beam:'wave',cue_master:'billiard',
  scrap_mech:'robot',prism:'prism',gravity:'gravity',hourglass:'hourglass'};
const root=new URL('../public/assets/ball-v27/',import.meta.url);
const json=path=>JSON.parse(readFileSync(new URL(path,root),'utf8'));

test('the shipped PNG inventory matches the import audit and URL allowlist',()=>{
  const {files,roster:record}=json('../../../docs/evidence-v2.7/asset-source-map.json');
  assert.deepEqual(record,roster);
  assert.deepEqual(json('manifest.json').roster,roster);
  const paths=new Set(roster.flatMap(row=>[row.core,row.icon,row.card,...Object.values(row.parts)]));
  assert.equal(paths.size,54);
  assert.equal(files.length,paths.size);
  for(const file of files){
    assert.match(file.path,/^(core|icon|parts)\/ball_[a-z0-9_]+\.png$/);
    assert.ok(paths.delete(file.path));
    const png=readFileSync(new URL(file.path,root));
    assert.equal(createHash('sha256').update(png).digest('hex'),file.sha256);
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),file.path.startsWith('icon/')?128:256);
    assert.equal(png.readUInt32BE(20),png.readUInt32BE(16));
    assert.equal(png[25],6,'RGBA');
  }
});

test('15 explicit mappings, 63 unchanged fallbacks and safe future forms for all builds',()=>{
  assert.equal(roster.length,15);
  assert.equal(roster.filter(r=>r.hidden).length,3);
  assert.equal(legacyKeys.length,78);
  assert.deepEqual(new Set(legacyKeys),new Set(Object.keys(CLASSES)));
  assert.equal(new Set(BALL_CATALOG.map(b=>b.id)).size,788);
  for(const b of [...BALL_CATALOG,...legacyKeys.map(classId=>({classId}))]){
    const v=resolveBallVisual(b);
    assert.equal(v.classId,b.classId);
    assert.equal(v.visualId,mapping[b.classId]??null);
    assert.ok(v.fallbackPortraitUrl.endsWith('/balls/'+b.classId+'.svg'));
    assert.ok(readFileSync(new URL(v.fallbackPortraitUrl)).length>0);
    for(const form of ['base','awakening','transcend']){
      assert.equal(getCoreVariant(v.visualId,{form,awakeningPath:'unavailable'}),v.coreUrl);
    }
  }
  assert.equal(resolveBallVisual({classId:'../../evil',portraitKey:'mace'}).classId,'basic');
  assert.equal(partImage({classId:'mace'},'constructor'),null);
});

test('404 and decode failure settle once, fall back, and never leak an image listener',async t=>{
  const old=globalThis.Image;
  t.after(()=>{if(old)globalThis.Image=old;else delete globalThis.Image;});
  const requests=[];
  globalThis.Image=class{
    naturalWidth=256; naturalHeight=256;
    set src(value){this.url=value;requests.push(this);queueMicrotask(()=>value.includes('ice_core')?this.onerror():this.onload());}
    async decode(){if(this.url.includes('fire_core'))throw Error('damaged PNG');}
  };
  const balls=['crimson','frost','seed','mace'].map(classId=>({classId}));
  await Promise.all([preloadVisuals(balls),preloadVisuals(balls)]);
  for(const b of balls.slice(0,2)){
    assert.equal(coreImage(b),null);
    legacyImage(b);
  }
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(requests.length,6);
  assert.ok(requests.every(img=>img.onload===null&&img.onerror===null));
  assert.equal(assetLoadStats().failed,2);
  assert.equal(assetLoadStats().pending,0);
  assert.match(legacyImage(balls[0]).url,/crimson\.svg$/);

  const calls=[];
  let depth=0;
  const c=new Proxy({},{get:(_,key)=>(...args)=>{
    if(key==='save')depth++;
    if(key==='restore')assert.ok(--depth>=0);
    calls.push([key,...args]);
  }});
  const seed=Object.freeze({classId:'seed',id:'a',x:40,y:80,r:20,hp:0});
  assert.equal(paintCore(c,seed,40,80,20),true);
  assert.deepEqual(calls.slice(0,5).map(row=>row[0]),['save','translate','beginPath','arc','clip']);
  assert.deepEqual(calls[3].slice(1,4),[0,0,20]);
  assert.ok(calls.some(row=>row[0]==='stroke'));
  assert.equal(paintCore({save(){depth++;},restore(){depth--;}},seed,0,0,20),false);
  assert.equal(depth,0);

  for(const [reason,options,split] of [['ko',{},true],['ko',{low:true},true],['ko',{reduced:true},false],['decision_time',{},false]]){
    const f={id:'test',tick:913,width:320,height:320,mode:'duel',done:true,outcome:{reason,winnerId:'b'},
      balls:[seed,{classId:'mace',id:'b',x:190,y:230,r:21,hp:9}],objects:[],events:[]};
    const finish=startFinish(f,f,500);
    const time=advanceFinish(finish,980,options);
    calls.length=0;
    drawFinishWorld(c,f,finish,time,options,{ball(){},part(){},orb:b=>paintCore(c,b,0,0,b.r)});
    const images=calls.filter(row=>row[0]==='drawImage');
    assert.equal(images.length>1,split);
    assert.ok(images.every(row=>row[1]===coreImage(seed)));
    assert.equal(depth,0);
  }
  assert.equal(VICTORY_HOLD,3000);
});
