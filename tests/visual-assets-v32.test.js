import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {roster,visualArchive,displayLevels} from '../public/visual-map-v32.js';
import {roster as legacy} from '../public/visual-map.js';
import {getCoreVariant,resolveBallVisual,preloadVisuals,coreImage,effectImage,partImage,assetLoadStats,refreshEmblem} from '../public/visual-assets.js';
import {publicLevel} from '../packages/content/economy.js';
import {SIGNATURE_CLASSES,SIGNATURE_ARCHIVE,ABILITY_REVISION} from '../packages/content/signature-v3.js';

const root=new URL('../public/assets/ball-v32/',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('manifest.json',root),'utf8'));
const extra=JSON.parse(readFileSync(new URL('manifest-v392.json',root),'utf8'));
const all=[...roster,...visualArchive];
const checksum=data=>createHash('sha256').update(data).digest('hex');

const newParts={pure_basic:[],golden_spin:['steelball','steelball_transcend','golden_ratio'],vampire:['bat_open','bat_closed'],brawler:['fist'],taichi:['guard'],rail:['shoe'],bomb:['charge'],one_punch:['fist'],balloon:[],warlord:['grip_open','grip_closed']};

test('v3.2–3.9.2 source identities, 234 + 70 + 32 PNGs and the active / archived allowlists agree',()=>{
  assert.equal(manifest.sourceManifestSha256,'ad46784be34898351c56668cef023c4e548a294a06c7747cc16b8af167b29556');
  assert.equal(manifest.collection,'v3.2');
  assert.equal(extra.sourceManifestSha256,'433dcd39f9bd0488a450425f6321892fe2618d6debabe21b0ba41c753cbf9f21');
  const previous=all.filter(r=>!['sig_bomb_reborn','sig_current','sig_dice','sig_mason','sig_pendulum','sig_sporearmor','sig_twin_shadow','sig_daldong','sig_shooter','sig_rebound','sig_fencing','sig_eclosion','sig_polarity','sig_paint','sig_potential','sig_meteor','sig_daesong','sig_slot','sig_golden','sig_iai','sig_siege','sig_angler','sig_bido','sig_judge','sig_stormcloud','sig_blackfang','sig_tagbomb','sig_baseball'].includes(r.classId))
    .map(r=>['brawler','taichi','rail','one_punch','balloon','warlord','golden_spin','vampire'].includes(r.visualId)?{...r,effects:{}}:r);
  assert.deepEqual(Object.fromEntries([...manifest.roster,...extra.roster].map(r=>[r.classId,r])),
    Object.fromEntries(previous.map(r=>[r.classId,r])));
  assert.equal(roster.length,54);
  assert.deepEqual(visualArchive.map(r=>r.classId),['sig_bomb']);
  assert.equal(manifest.expansion.sourceManifestSha256,'2468d585773e33f68c63bd0c9ed5fae4e75e8732357d8ef3ec69c560969a985b');
  assert.deepEqual(new Set(roster.map(r=>r.classId)),new Set(Object.keys(SIGNATURE_CLASSES)));
  const paths=new Map();
  for(const {classId,visualId,images,effects,parts} of previous){
    assert.equal(visualId,(SIGNATURE_CLASSES[classId]??SIGNATURE_ARCHIVE[classId]).visualId);
    assert.deepEqual(Object.keys(effects).sort(),newParts[visualId]?[]:['aura','domain_symbol','ultimate_overlay']);
    const old=legacy.find(c=>c.classId===classId);
    const keys=newParts[visualId]??(old?Object.keys(old.parts):classId==='gomu_pirate'?['fist','coil','burst']:['pull','push','barrier']);
    assert.deepEqual(new Set(Object.keys(parts)),new Set(keys));
    for(const prefix of ['','awaken_','transcend_']){
      for(const [key,size] of Object.entries({core:256,card:512,icon:128})){
        const path=images[prefix+key];
        assert.equal(path,'classes/'+visualId+'/ball_'+visualId+'_'+prefix+key+'.png');
        paths.set(path,size);
      }
    }
    for(const path of [...Object.values(effects),...Object.values(parts)]){
      assert.ok(path.startsWith('classes/'+visualId+'/'));
      paths.set(path,256);
    }
  }
  assert.equal(paths.size,336);
  assert.equal(manifest.files.length,304);
  assert.equal(extra.files.length,32);
  const files=[...manifest.files,...extra.files];
  assert.equal(new Set(files.map(f=>f.sourceSha256)).size,paths.size);
  for(const f of files){
    assert.match(f.path,/^classes\/[a-z_]+\/(parts\/)?ball_[a-z_]+\.png$/);
    const size=paths.get(f.path);
    assert.ok(paths.delete(f.path),f.path);
    const png=readFileSync(new URL(f.path,root));
    assert.equal(f.bytes,png.length);
    assert.equal(checksum(png),f.sha256);
    assert.equal(f.sourceSha256===f.sha256,!!newParts[f.path.split('/')[1]]||!f.path.endsWith('_core.png'));
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(png[25],6);
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20),f.width,f.height],[size,size,size,size]);
  }
});

test('54 active + 1 archived class × 11 levels × A/B × A/B/C always use the current stage, including demotion and restoration',()=>{
  assert.deepEqual(displayLevels,Array.from({length:20},(_,i)=>publicLevel(i)));
  for(const row of all){
    const {classId,visualId}=row;
    assert.equal(resolveBallVisual({classId,level:0}).classId,'basic');
    for(const lv of [2,5,10,15,16,18,19,20,21,22,23]){
      const stage=lv>=20?'transcend':lv>=16?'awaken':'base';
      const prefix=stage==='base'?'':stage+'_';
      for(const awakeningPick of ['a','b'])for(const pick of ['a','b','c']){
        const b={classId,level:Math.min(19,lv-1),prestige:Math.max(0,lv-20),bestLevel:19,abilityRevision:ABILITY_REVISION,
          signature:{awakeningPick,augmentPicks:{20:pick}}};
        const v=resolveBallVisual(b);
        assert.equal(v.stage,stage);
        assert.equal(v.visualId,visualId);
        assert.equal(getCoreVariant(visualId,b),v.coreUrl);
        assert.equal(resolveBallVisual({classId,level:19,targetDisplayLevel:lv}),v);
        for(const kind of ['icon','card','core'])
          assert.equal(v[kind+'Url'],new URL(row.images[prefix+kind],root).href);
      }
    }
    assert.deepEqual([15,14,15].map(level=>resolveBallVisual({classId,level,awakeningPick:'a'}).stage),['awaken','base','awaken']);
    if(legacy.some(r=>r.classId===classId)){
      for(const abilityRevision of [undefined,1,2]){
        const v=resolveBallVisual({classId,level:19,signature:{},abilityRevision});
        assert.match(v.coreUrl,/\/ball-v27\//);
        assert.deepEqual(v.effects,{});
      }
    }
  }
  assert.equal(resolveBallVisual({classId:'../gomu_pirate',portraitKey:'seed',level:19}).classId,'basic');
  assert.equal(getCoreVariant('../../fire',{level:19}),null);
});

function install(t,key,value){
  const own=Object.hasOwn(globalThis,key),previous=globalThis[key];
  t.after(()=>{if(own)globalThis[key]=previous;else delete globalThis[key];});
  globalThis[key]=value;
}
const nextTask=()=>new Promise(resolve=>setImmediate(resolve));
test('active pair decodes only its current stage and relevant effects, once per asset',async t=>{
  const requests=[];
  install(t,'Image',class {
    naturalWidth=256;naturalHeight=256;
    set src(url){this.url=url;requests.push(this);queueMicrotask(()=>this.onload());}
  });
  const pair=[{classId:'gomu_pirate',level:14},{classId:'muhahan',level:19}];
  await Promise.all([preloadVisuals(pair),preloadVisuals(pair)]);
  assert.equal(requests.length,11); // two cores, six parts and three transcendent FX
  assert.equal(assetLoadStats().decodedBytes,11*256*256*4);
  assert.equal(assetLoadStats().listeners,0);
  assert.match(coreImage(pair[0]).url,/pirate_core.png$/);
  assert.match(coreImage(pair[1]).url,/muhahan_transcend_core.png$/);
  assert.match(partImage(pair[0],'coil').url,/pirate_part_coil.png$/);
  assert.equal(partImage(pair[1],'coil'),null);
  assert.equal(partImage(pair[1],'constructor'),null);
  assert.equal(effectImage(pair[0],'aura'),null);
  assert.equal(effectImage({...pair[1],level:15},'ultimate_overlay'),null);
  for(const key of ['domain_symbol','aura','ultimate_overlay'])assert.ok(effectImage(pair[1],key).url.endsWith(key+'.png'));
  assert.equal(requests.length,11);
});

test('decode errors try the same stage first, then the basic stage and same-class legacy assets',async t=>{
  const {preloadVisuals,coreImage,assetLoadStats}=await import('../public/visual-assets.js?missing');
  const requested=[];
  install(t,'Image',class {
    naturalWidth=128;naturalHeight=128;
    set src(url){
      this.url=url;requested.push(url);
      queueMicrotask(()=>/\/(?:ball-v27\/core|ball-v32\/classes\/ice\/ball_ice_core)|fire_awaken_(card|icon)/.test(url)?this.onload():this.onerror());
    }
    async decode(){if(this.url.endsWith('fire_awaken_card.png'))throw Error('corrupt');}
  });
  const balls=['crimson','frost','mace','gomu_pirate'].map(classId=>({classId,level:15}));
  await preloadVisuals(balls);
  assert.match(coreImage(balls[0]).url,/fire_awaken_icon.png$/);
  assert.match(coreImage(balls[1]).url,/ice_core.png$/);
  assert.match(coreImage(balls[2]).url,/ball-v27\/core\/ball_mace_core.png$/);
  assert.equal(coreImage(balls[3]),null);
  assert.equal(assetLoadStats().pending,0);
  assert.equal(new Set(requested).size,requested.length);
  assert.ok(!requested.some(url=>url.includes('basic.svg')));
});

test('late asynchronous work cannot repaint an older level, even if the canvas is reused twice',async t=>{
  const pending=[],drawn=[];
  install(t,'Image',class {
    naturalWidth=256;naturalHeight=256;
    set src(url){this.url=url;pending.push(this);}
  });
  const canvas={isConnected:true};
  for(const [n,level] of [15,14,15,16].entries()){
    refreshEmblem(canvas,{classId:'bolt',level,n},(_,ball)=>drawn.push(ball.n));
  }
  assert.equal(pending.length,2);
  pending[1].onload();await nextTask();
  assert.deepEqual(drawn,[]);
  pending[0].onload();await nextTask();
  assert.deepEqual(drawn,[3]);
  refreshEmblem(canvas,{classId:'seed',level:19},()=>drawn.push('disconnected'));
  canvas.isConnected=false;
  pending[2].onload();await nextTask();
  assert.deepEqual(drawn,[3]);
});

test('lazy HTML cards and icons advance through a bounded allowlist, without changing class',async t=>{
  let onError;
  install(t,'document',{addEventListener(type,handler){if(type==='error')onError=handler;}});
  await import('../public/visual-assets.js?html-fallback');
  const v=resolveBallVisual({classId:'muhahan',level:19});
  for(const kind of ['card','icon']){
    const img={tagName:'IMG',dataset:{ballStage:v.stage,ballKind:kind,ballFallback:v.classId},
      src:v[kind+'Url'],hasAttribute(){return true;},removeAttribute(){this.removed=true;}};
    for(const url of v[kind+'Sources']){
      assert.equal(img.src,url);
      assert.ok(url.includes('/classes/muhahan/'));
      onError({target:img});
    }
    assert.ok(img.removed&&img.hidden);
  }
});
