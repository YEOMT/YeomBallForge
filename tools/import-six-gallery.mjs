// Exercise the real production loaders, guide, hidden preview and visual layers locally.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createGameServer} from '../apps/server/index.js';

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.11.0/ui';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID(),game=createGameServer({production:false,origins:[],password});

await mkdir(out,{recursive:true});
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/';
const report={engine,version:browser.version(),errors:[]};
try{
  const p=await browser.newPage({viewport:{width:1024,height:840},reducedMotion:'reduce'});
  p.on('pageerror',e=>report.errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(new URL(r.url()).pathname);});
  await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await p.goto(base);
  report.intake=await p.evaluate(async()=>{
    const {SIGNATURE_HIDDEN_CLASSES:hidden,SIGNATURE_RULESET}=await import('./packages/content/signature-v3.js');
    const {signatureForge}=await import('./signature-forge.js');
    const {guideMarkup}=await import('./signature-guide.js');
    const {six,previousEffects}=await import('./visual-map-v311.js');
    const {preloadVisuals,resolveBallVisual,assetLoadStats}=await import('./visual-assets.js');
    const {paintCore}=await import('./painted-core.js');
    const {zoneArt,auraArt}=await import('./awakened-visuals.js');
    const root=document.createElement('main');document.body.replaceChildren(root);
    const check=(ok,tag)=>{if(!ok)throw Error('gallery '+tag);};
    const offers=[];
    for(const id of hidden){
      const me={rulesetId:SIGNATURE_RULESET,classId:'crimson',level:8,tickets:30,pendingChoice:'hidden-offer',
        hiddenOffer:{classId:id,offerId:id,expiresAt:Date.now()+30000}};
      root.innerHTML=signatureForge({room:{phase:'FORGE'},me});
      const img=root.querySelector('.sig-rare img');
      img.loading='eager';await img.decode();
      check(img.src===resolveBallVisual({classId:id,level:1}).cardUrl,'offer '+id);offers.push(id);
    }
    root.innerHTML=guideMarkup([]);
    const secrets=root.querySelectorAll('.sg-mystery').length;
    root.innerHTML=guideMarkup(hidden);
    const discovered=root.querySelectorAll('[data-guide-job]').length;
    check(secrets===12&&discovered===32,'roster');
    root.replaceChildren();
    const canvas=document.createElement('canvas');root.append(canvas);
    canvas.width=980;canvas.height=482;
    const c=canvas.getContext('2d');c.fillStyle='#0d192a';c.fillRect(0,0,980,482);
    const labels=['32px','48px','64px'];
    let bodies=0;
    for(const [i,row] of six.entries()){
      const balls=[1,15,19].map(level=>({classId:row.classId,level,abilityRevision:16}));
      await preloadVisuals(balls);
      const y=71+i*73;
      c.textAlign='left';c.font='bold 16px sans-serif';c.fillStyle='#fbfbff';c.fillText(row.name,12,y+4);
      for(const [j,b] of balls.entries())for(const [k,d] of [32,48,64].entries()){
        const x=133+j*286+k*85;
        if(!i){c.font='bold 13px sans-serif';c.fillStyle='#a3c3d9';c.textAlign='center';
          c.fillText(['기본','각성','초월'][j]+' '+labels[k],x,19);}
        check(paintCore(c,b,x,y,d/2),'paint '+row.classId);bodies++;
      }
    }
    const effects=[...six.map(v=>v.classId),...Object.keys(previousEffects)];
    const scope=document.createElement('canvas').getContext('2d'),calls=[];
    const orig=scope.drawImage.bind(scope);
    scope.drawImage=(image,...args)=>{calls.push(image.src.split('/').pop());orig(image,...args);};
    let checks=0;
    for(const classId of effects){
      const b={classId,level:19,abilityRevision:16,r:16,signature:{zone:{},ultimateId:'preview',releasedAt:100}};
      await preloadVisuals([b]);
      for(const opts of [{},{low:true},{reduced:true}])for(const pick of ['a','b'])for(const ult of ['a','b','c']){
        b.signature.awakeningPick=pick;b.signature.augmentPicks={20:ult};
        for(const age of [-1,0,6,13,24,25]){
          calls.length=0;
          zoneArt(scope,b,122,244,100+age,opts,age===0);auraArt(scope,b,100+age,opts);
          check(calls.some(k=>k.endsWith('_aura.png'))&&calls.some(k=>k.endsWith('_domain_symbol.png')),classId);
          check(calls.some(k=>k.endsWith('_ultimate_overlay.png'))===(age>=0&&age<25),classId+' age '+age);
          checks++;
        }
      }
    }
    const before=assetLoadStats();
    for(let n=0;n<3;n++)await preloadVisuals(effects.map(classId=>({classId,level:19,abilityRevision:16})));
    const after=assetLoadStats();
    check(before.requests===after.requests&&!after.pending&&!after.failed,'cache');
    const manifest=await (await fetch('./assets/ball-v32/manifest-v311.json')).json();
    let decoded=0;const times=[];
    for(const a of manifest.assets){
      const image=new Image(),start=performance.now();image.src='./'+a.outputPath.slice(7);
      await image.decode();
      check(image.naturalWidth===a.width&&image.naturalHeight===a.height,a.outputPath);
      decoded++;times.push(performance.now()-start);
    }
    times.sort((a,b)=>a-b);
    return {offers,secrets,discovered,bodies,effects,checks,before,after,decoded,
      decodeMedianMs:times[Math.floor(times.length/2)],decodeP95Ms:times[Math.floor(.95*times.length)]};
  });
  await p.locator('main canvas').screenshot({path:out+'/'+engine+'-cores.png'});
  assert.equal(report.intake.decoded,127);assert.deepEqual(report.errors,[]);
  // A broken primary PNG must fall through to the same class and stage.
  // Use a new document for the actual failure so it cannot hit the warm cache.
  await p.route('**/ball_bomb_reborn_transcend_core.png',r=>r.fulfill({
    status:200,contentType:'image/png',body:'invalid image (intentional test fixture)'}));
  await p.reload();
  report.fallback=await p.evaluate(async()=>{
    const {assetLoadStats,preloadCores,coreImage}=await import('./visual-assets.js');
    const b={classId:'sig_bomb_reborn',level:19,abilityRevision:16};
    await preloadCores([b]);
    const src=coreImage(b)?.src;
    return {file:src?.split('/').pop(),failed:assetLoadStats().failed};
  });
  assert.equal(report.fallback.file,'ball_bomb_reborn_transcend_card.png');
  assert.equal(report.fallback.failed,1);
  assert.deepEqual(report.errors,[]);
  // Headless engines may keep all pages visible. Exercise visibility handling
  // explicitly and separately from the native browser/tab tests.
  const actors=['sig_pendulum','sig_mason'].map((id,i)=>({
    ...signaturePreset(id,19,'acbcacc',i?'a':'b',3,'a'),id:String(i),name:['해솔','하늘'][i]}));
  const a=createArena(actors,{id:'resume',seed:3111001,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  const frames=[arenaSnapshot(a)];
  for(let n=1;n<=240;n++){stepArena(a);if(n===120||n===240)frames.push(arenaSnapshot(a));}
  report.visibility=await p.evaluate(async frames=>{
    const {ArenaView}=await import('./arena.js');
    const canvas=document.createElement('canvas');document.body.replaceChildren(canvas);
    canvas.width=600;canvas.height=720;canvas.style.cssText='display:block;width:600px;height:720px';
    const view=new ArenaView(canvas,{replay:true,sound:false,low:true});
    const tick=()=>{cancelAnimationFrame(view.frameId);view.frame(performance.now());cancelAnimationFrame(view.frameId);};
    const visibility=hidden=>{
      Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
    };
    try{
      view.update(frames[0]);tick();
      const start=view.current?.tick;
      visibility(true);view.update(frames[1]);tick();view.update(frames[2]);tick();
      const hidden=view.wasHidden,stopped=view.current?.tick;
      visibility(false);tick();
      const resumed=view.current?.tick;
      view.update(frames[1]);tick();
      return {simulated:true,start,hidden,stopped,resumed,rewound:view.current?.tick};
    }finally{delete document.hidden;view.destroy();}
  },frames);
  assert.deepEqual(report.visibility,{simulated:true,start:0,hidden:true,stopped:0,resumed:240,rewound:120});
  assert.deepEqual(report.errors,[]);
  report.done=true;console.log(report.intake,report.fallback,report.visibility);
}finally{
  await browser.close();game.server.closeAllConnections();await game.close();
  await writeFile(out+'/'+engine+'-gallery.json',JSON.stringify(report,null,2)+'\n');
}
