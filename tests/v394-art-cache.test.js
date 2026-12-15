import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {setImmediate as settle} from 'node:timers/promises';
import {SIGNATURE_META} from '../packages/content/signature-v3.js';
import {matchCountdown,countdownMarkup} from '../public/classroom-playback.js';
import {withArtRevision} from '../public/awakened-visuals.js';
import {assetLoadStats,coreImage,preloadCores,resolveBallVisual} from '../public/visual-assets.js';
import {paintCore,paintCorePlaceholder} from '../public/painted-core.js';

// Match the game server's public/packages mount when exercising ArenaView in Node.
const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {ArenaView}=await import('../public/arena.js');
const {CupBoard,treeMarkup}=await import('../public/cup-bracket.js');
hooks.deregister();

function record(classId,level,revision=SIGNATURE_META.abilityRevision){
  const ball=Object.freeze({classId,level,signature:{},renderMode:'signature',id:'p'});
  return Object.freeze({rulesetId:'signature-v3',abilityRevision:revision,id:'match-'+classId,
    runId:1,tick:0,done:false,balls:Object.freeze([ball]),events:[]});
}
const shown=f=>withArtRevision(f).balls[0];
function install(t,key,value){
  const before=Object.getOwnPropertyDescriptor(globalThis,key);
  globalThis[key]=value;
  t.after(()=>{if(before)Object.defineProperty(globalThis,key,before);else delete globalThis[key];});
}
function decoder(t){
  const pending=[];
  install(t,'Image',class{
    naturalWidth=256;naturalHeight=256;
    set src(url){this.url=url;pending.push(this);}
    async decode(){if(this.bad)throw new Error('synthetic decode failure');}
  });
  return pending;
}
function context(){
  const log=[];
  return new Proxy({log,drawImage(img){log.push(img.url);},createRadialGradient(){return {addColorStop(){}};}},
    {get:(obj,k)=>obj[k]??(()=>{})});
}

test('v394 countdown respects the chosen timeline, KO, pause, and authoritative 3/2/1',()=>{
  const arena=record('sig_pure_basic',1);
  const stage={arenas:[arena],matches:[{id:'other',countdownRemainingMs:1},{id:arena.id,countdownRemainingMs:3000}]};
  assert.equal(matchCountdown(stage),3);
  for(const ms of [3000,2001,2000,1001,1000,1,0]){
    const frame={...stage,countdownRemainingMs:ms};
    const seconds=Math.ceil(ms/1000);
    assert.equal(matchCountdown(frame),seconds);
    if(ms){
      assert.match(countdownMarkup(frame),new RegExp('<strong>'+seconds+'</strong>'));
      assert.match(countdownMarkup(frame,true),/잠시 멈춤/);
    }else assert.equal(countdownMarkup(frame),'');
  }
  assert.equal(countdownMarkup({...stage,arenas:[{...arena,done:true}]}),'');
  assert.equal(arena.tick,0);
});

test('v394 revision is read from the frame, including a v2.7 skin and an archived bomb',()=>{
  const old=record('crimson',19,2);
  assert.match(resolveBallVisual(shown(old)).coreUrl,/ball-v27\/core\/ball_fire_core\.png$/);
  assert.equal(paintCorePlaceholder(context(),shown(old),0,0,17),false);
  assert.equal(old.balls[0].abilityRevision,undefined);
  assert.equal(resolveBallVisual(shown({...old,abilityRevision:undefined})).stage,'legacy');
  for(const revision of [3,7,SIGNATURE_META.abilityRevision]){
    for(const [level,stage] of [[1,'base'],[14,'base'],[15,'awaken'],[18,'awaken'],[19,'transcend']]){
      const ball=shown(record('crimson',level,revision));
      const visual=resolveBallVisual(ball);
      assert.equal(visual.stage,stage);
      assert.match(visual.coreUrl,/ball-v32\/classes\/fire\//);
    }
  }
  const bomb=resolveBallVisual(shown(record('sig_bomb',19,10)));
  assert.match(bomb.coreUrl,/ball-v32\/classes\/bomb\/ball_bomb_transcend_core\.png$/);
  assert.equal(resolveBallVisual(shown(record('basic',0))).classId,'basic');
});

test('v394 cold preload joins inflight requests and paints warm core PNGs without old art',async t=>{
  const pending=decoder(t),ctx=context();
  const current=[shown(record('sig_vampire',15)),{...shown(record('sig_golden_spin',19)),prestige:2}];
  const a=preloadCores(current),b=preloadCores(current);
  assert.equal(pending.length,2);
  assert.match(pending[0].url,/vampire_awaken_core\.png$/);
  assert.match(pending[1].url,/golden_spin_transcend_core\.png$/);
  for(const ball of current){
    assert.equal(coreImage(ball),null);
    assert.equal(paintCore(ctx,ball,0,0,17),false);
    assert.equal(paintCorePlaceholder(ctx,ball,0,0,17),true);
  }
  assert.deepEqual(ctx.log,[]);
  for(const image of pending)image.onload();
  await Promise.all([a,b]);
  for(const ball of current)assert.equal(paintCore(ctx,ball,0,0,17),true);
  assert.deepEqual(ctx.log,pending.map(p=>p.url));
  await preloadCores(current);
  assert.equal(pending.length,2);
  assert.equal(assetLoadStats().pending,0);
});

test('v394 a failed decode retries same-class same-stage art only after failure',async t=>{
  const pending=decoder(t),ball=shown(record('sig_bomb',15,10));
  const promise=preloadCores([ball]);
  assert.equal(pending.length,1);
  pending[0].bad=true;
  pending[0].onload();
  await settle();
  assert.equal(pending.length,2);
  assert.match(pending[1].url,/bomb_awaken_card\.png$/);
  pending[1].onload();
  await promise;
  assert.equal(coreImage(ball),pending[1]);
  assert.equal(assetLoadStats().pending,0);
});

for(const mode of ['replay','cupPlayback'])test('v394 frozen '+mode+' redraws decoded tick 0 without advancing playback',async t=>{
  install(t,'document',{hidden:false});
  const pending=decoder(t),draws=[];
  const view=Object.assign(Object.create(ArenaView.prototype),{
    options:{[mode]:true,low:true},timeline:{reset(){},push(frame){view.current=frame;}},
    playbackPausedAt:100,lastPaint:{sample:{tick:0},time:100},
    paintSample(...args){draws.push(args);}
  });
  const old=record(mode==='replay'?'mace':'frost',14);
  const next=record(mode==='replay'?'crimson':'sig_rail',19);
  view.update(old);
  const stale=pending.splice(0);
  view.update(next);
  for(const image of stale)image.onload();
  await settle();
  assert.equal(draws.length,0);
  assert.ok(pending.some(image=>image.url.endsWith('_transcend_core.png')));
  for(const image of pending)image.onload();
  await settle();
  assert.deepEqual(draws,[[view.lastPaint.sample,100,true]]);
  assert.equal(view.current.tick,0);
  assert.equal(view.current.id,next.id);
  assert.equal(view.playbackPausedAt,100);
  assert.equal(assetLoadStats().pending,0);
});

test('v394 round intro uses the frozen pair only and never warms a bye or an opt-out skin',async t=>{
  const pending=decoder(t);
  const room={players:[
    {id:'1',name:'A',seed:1,classId:'sig_pure_basic',ballName:'기본볼',level:19,prestige:2},
    {id:'2',name:'B',seed:2,classId:'sig_brawler',ballName:'난투볼',level:15},
    {id:'3',name:'C',seed:3,classId:'sig_warlord',level:16}
  ]};
  const m={id:'round-1',ids:['1','2'],round:1,roundSize:2,pair:0};
  const html=treeMarkup(room,'1',{bracket:[m],cupPresentation:{stage:'round-intro',round:1}});
  assert.match(html,/pure_basic_transcend_icon\.png/);
  assert.match(html,/brawler_awaken_icon\.png/);
  assert.match(html,/Lv\.22/);
  assert.match(html,/Lv\.16/);
  assert.doesNotMatch(html,/ball-v27|\.svg|warlord/);
  const s={room,options:{skin:'orb'}};
  const board=Object.assign(Object.create(CupBoard.prototype),{cast:{s}});
  board.preloadPair(m);
  s.options.skin='painted-core';
  board.preloadPair({...m,bye:true});
  assert.equal(pending.length,0);
  board.preloadPair(m);
  board.preloadPair(m);
  assert.equal(pending.length,2);
  assert.match(pending[0].url,/pure_basic_transcend_core\.png$/);
  assert.match(pending[1].url,/brawler_awaken_core\.png$/);
  for(const image of pending)image.onload();
  await settle();
  assert.equal(assetLoadStats().pending,0);
});
