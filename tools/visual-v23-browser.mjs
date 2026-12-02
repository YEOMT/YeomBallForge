import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {sourceFingerprint} from './source-fingerprint.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href:'playwright');
const out='docs/evidence-v2.3/visual';await fs.mkdir(out,{recursive:true});
const assetsOnly=process.argv.includes('--assets');
const app=createGameServer({password:'local-visual-only',production:false});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+app.server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||undefined});
const report={scope:'Local actual Canvas renderer and legal demo builds. Emulated viewports; human listening, physical-device FPS and classroom usability NOT RUN.',generatedAt:new Date().toISOString(),sourceBefore:await sourceFingerprint('.'),node:process.version,browser:browser.version(),portraits:[],coverage:[],viewports:[],errors:[]};
async function pageFor(width=1440,height=1000){const page=await browser.newPage({viewport:{width,height}});page.on('pageerror',e=>report.errors.push(String(e.stack)));await page.goto(origin);await page.evaluate(()=>document.fonts.ready);return page;}
try{
  const gallery=await pageFor(1440,1000);
  report.portraits=await gallery.evaluate(async()=>{
    const [{HERO_PROFILES},{fillIcons}]=await Promise.all([import('/packages/content/heroes.js'),import('/icons.js')]);
    document.body.innerHTML='<main style="padding:28px;background:#101c28;color:#e8eff1;font:16px Segoe UI,sans-serif"><h1>HERO UNIVERSE · 28 original portraits</h1><p>Mechanic-specific original SVG compositions · existing 50 preserved</p><section id="art" style="display:grid;grid-template-columns:repeat(7,1fr);gap:15px"></section><p id="icons" style="display:flex;gap:22px"></p></main>';
    for(const p of HERO_PROFILES){const card=document.createElement('article');card.style='text-align:center;background:#1c2b36;border:1px solid #354b58;padding:12px;border-radius:12px';card.innerHTML=`<img src="/assets/balls/${p.id}.svg" style="width:140px;height:140px"><div>${p.name}</div><small style="font-size:11px;color:#bbced7">${p.summary}</small>`;document.querySelector('#art').append(card);}
    for(const key of ['book','hammer','swords','users','enter','trophy','settings','gamepad'])document.querySelector('#icons').insertAdjacentHTML('beforeend',`<span style="display:block;width:28px;height:28px" data-icon="${key}"></span>`);fillIcons();await Promise.all([...document.images].map(img=>img.decode()));
    return [...document.images].map(img=>({src:img.getAttribute('src'),width:img.naturalWidth,height:img.naturalHeight,loaded:img.complete&&img.naturalWidth>0}));
  });assert.equal(report.portraits.length,28);assert.ok(report.portraits.every(p=>p.loaded));await gallery.screenshot({path:path.join(out,'28-original-portraits.png'),fullPage:true});
  report.orbSkins=await gallery.evaluate(async()=>{
    const [{HERO_PROFILES},{BALL_CATALOG},{drawOrb}]=await Promise.all([import('/packages/content/heroes.js'),import('/packages/content/balls.js'),import('/orb-materials.js')]);
    document.body.innerHTML='<main style="padding:28px;background:#101c28;color:#e8eff1;font:16px Segoe UI,sans-serif"><h1>28 HERO orb skins · T10 / T5 / T1</h1><p>Actual cached Canvas materials and complete original glyphs. Catalog tier skins; no live growth is claimed.</p><section id="skins" style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px"></section></main>';
    const rows=[],pixels=new Set();
    for(const p of HERO_PROFILES){const card=document.createElement('article');card.style='background:#1c2b36;padding:12px;text-align:center;border:1px solid #354b58;border-radius:12px';card.innerHTML=`<h2 style="font-size:15px;margin:0 0 8px">${p.name}</h2><div style="display:flex;justify-content:center;gap:6px"></div>`;document.querySelector('#skins').append(card);for(const tier of [10,5,1]){const form=BALL_CATALOG.find(f=>f.classId===p.id&&f.tier===tier),cell=document.createElement('div');cell.innerHTML=`<canvas width="96" height="96" style="display:block;background:#fff;border-radius:10px"></canvas><small>T${tier}</small>`;card.querySelector('div').append(cell);const canvas=cell.querySelector('canvas');drawOrb(canvas.getContext('2d'),form,48,48,32);pixels.add(canvas.toDataURL());rows.push({id:p.id,tier,ballId:form.id});}}
    return {count:rows.length,uniqueRasters:pixels.size,forms:rows};
  });assert.equal(report.orbSkins.count,84);assert.equal(report.orbSkins.uniqueRasters,84);await gallery.screenshot({path:path.join(out,'28-orb-tier-skins.png'),fullPage:true});await gallery.close();
  if(!assetsOnly){
    for(const [width,height] of [[1920,1080],[1280,720],[1024,768],[390,844],[360,800],[844,390]]){
      const page=await pageFor(width,height);
      const row=await page.evaluate(async()=>{
        const [{ArenaView},{createDemoArena},{stepArena,arenaSnapshot},{BALL_CATALOG},{audioOptions,unlockAudio,playCombatSound,audioDiagnostics,releaseAudio}]=await Promise.all([import('/arena.js'),import('/packages/sim/demo.js'),import('/packages/sim/arena.js'),import('/packages/content/balls.js'),import('/game-audio.js')]);
        document.body.innerHTML='<main style="padding:12px;max-width:1200px;margin:auto"><h1 style="font-size:20px">HERO UNIVERSE · 실제 전투 HUD</h1><p style="font-size:12px">준비된 원펀볼 시연 · 실제 판정 / 원본 프레임</p><canvas style="width:100%;height:max(360px,65vh);display:block"></canvas><button id="audio">음향 진단 시작</button></main>';
        const form=BALL_CATALOG.find(b=>b.classId==='one_punch'&&b.tier===1),arena=createDemoArena({...form,ballId:form.id,level:19},{seed:230120,awakening:true}),frames=[arenaSnapshot(arena)];
        while(arena.tick<360&&!arena.done){stepArena(arena);if(arena.tick%3===0)frames.push(arenaSnapshot(arena));}
        let index=frames.findIndex((f,i)=>i>0&&f.events.some(e=>e.sourceId==='demo'&&e.type==='hit'&&e.kind!=='body'&&e.damage>0));index=index<1?Math.min(30,frames.length-1):Math.min(index+1,frames.length-1);
        const current=frames[index],view=new ArenaView(document.querySelector('canvas'),{skin:innerWidth<540?'orb':'hybrid',low:innerWidth<540,reduced:innerWidth<540});view.observer.disconnect();view.bounds=view.canvas.getBoundingClientRect();cancelAnimationFrame(view.frameId);view.update(frames[Math.max(0,index-2)]);view.frame(0);cancelAnimationFrame(view.frameId);view.update(frames[index-1]);view.frame(50);cancelAnimationFrame(view.frameId);view.update(current);view.frame(100);cancelAnimationFrame(view.frameId);view.frame(200);cancelAnimationFrame(view.frameId);await new Promise(r=>setTimeout(r,120));view.frame(200);cancelAnimationFrame(view.frameId);window.auditView=view;
        window.audioOwner={};document.querySelector('#audio').onclick=()=>{unlockAudio();audioOptions(window.audioOwner,{sound:true});for(const [i,kind] of ['hero-fist','hero-bubble','hero-tentacle-tip','hero-needle','hero-bomb'].entries())playCombatSound({type:'hit',damage:20,kind,seq:i+1,rootAttackId:'audio-v23-'+i},window.audioOwner);};window.audioDiagnostics=audioDiagnostics;window.cleanup=()=>{releaseAudio(window.audioOwner);view.destroy();};
        return {width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth+1,canvas:{width:view.bounds.width,height:view.bounds.height},targets:view.targets,tick:current.tick,hp:current.balls.map(b=>b.hp),objects:current.objects.map(o=>o.kind),prepared:arena.demo?.setup||[],quality:{skin:view.options.skin,low:view.options.low,reduced:view.options.reduced}};
      });assert.equal(row.overflow,false);assert.ok(row.targets.every(p=>p.y>=150&&p.y<row.canvas.height));await page.screenshot({path:path.join(out,`hero-hud-${width}x${height}.png`),fullPage:true});await page.click('#audio');row.audio=await page.evaluate(()=>audioDiagnostics());assert.ok(row.audio.voices<=4&&row.audio.sfxNodes<=8);await page.evaluate(()=>cleanup());row.cleanup=await page.evaluate(()=>audioDiagnostics());assert.equal(row.cleanup.nodes,0);assert.equal(row.cleanup.owners,0);report.viewports.push(row);await page.close();
    }
    const page=await pageFor();
    report.coverage=await page.evaluate(async()=>{
      const [{ArenaView},{createDemoArena},{stepArena,arenaSnapshot},{CLASSES}]=await Promise.all([import('/arena.js'),import('/packages/sim/demo.js'),import('/packages/sim/arena.js'),import('/packages/content/classes.js')]);document.body.innerHTML='<canvas style="width:960px;height:600px;display:block"></canvas>';const canvas=document.querySelector('canvas'),rows=[];
      for(const skin of ['orb','portrait','hybrid']){const view=new ArenaView(canvas,{skin,low:skin==='orb',reduced:skin==='portrait'});view.observer.disconnect();view.bounds=canvas.getBoundingClientRect();cancelAnimationFrame(view.frameId);
        for(const awakening of [false,true])for(const id of Object.keys(CLASSES)){if(awakening&&id==='basic')continue;const a=createDemoArena(id,{seed:230120,awakening}),kinds=new Set(),starts=new Set();let prev=arenaSnapshot(a),frame=prev,peakGrowth=0;for(let i=0;i<360&&!a.done;i++){const seq=a.seq;stepArena(a);for(const e of a.events)if(e.seq>seq&&e.type==='awakening-start'&&e.sourceId==='demo')starts.add(e.seq);peakGrowth=Math.max(peakGrowth,a.balls[0].hero?.stage||0);if(a.tick%6===0){prev=frame;frame=arenaSnapshot(a);for(const o of frame.objects)kinds.add(o.kind);view.update(prev);view.frame(i*1000/60);cancelAnimationFrame(view.frameId);view.update(frame);view.frame(i*1000/60+50);cancelAnimationFrame(view.frameId);}}rows.push({id,skin,awakening,tick:a.tick,objects:[...kinds],fx:view.fx.length,awakeningStarts:starts.size,peakGrowth,prepared:a.demo?.setup||[],hero:frame.balls.find(b=>b.id==='demo')?.hero});}view.destroy();}
      return rows;
    });assert.equal(report.coverage.length,465);const preparedHeroes=report.coverage.filter(row=>row.awakening&&row.hero);assert.equal(preparedHeroes.length,84);assert.ok(preparedHeroes.every(row=>row.awakeningStarts===1),'each new prepared T1 must execute one authoritative awakening per skin');await page.close();
  }
  assert.deepEqual(report.errors,[]);
}finally{await browser.close();await app.close();report.sourceAfter=await sourceFingerprint('.');report.sourceStable=report.sourceBefore.sha256===report.sourceAfter.sha256;await fs.writeFile(path.join(out,assetsOnly?'asset-report.json':'visual-report.json'),JSON.stringify(report,null,2)+'\n');}
console.log(JSON.stringify({portraits:report.portraits.length,coverage:report.coverage.length,viewports:report.viewports.length,errors:report.errors}));
