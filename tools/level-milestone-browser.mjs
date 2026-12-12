import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {sourceFingerprint} from './source-fingerprint.mjs';

const phase=process.env.LEVEL_PHASE||'after';
const only=process.env.LEVEL_CHECK||null;
// Keep the historical suite reproducible. v2.6 changed combat timing, so its
// comparison uses the actual main tree and one extra natural finisher match.
const v26=process.env.LEVEL_V26==='1';
const baseDir=process.env.LEVEL_BASELINE_ROOT||(v26?'artifacts/v27-base':'artifacts/level-milestone-baseline');
const reports=v26?'artifacts/v27-level':'docs/evidence-level-milestones';
assert.ok(['before','after'].includes(phase));
const root=path.resolve(phase==='before'?baseDir:'.');
const out=path.resolve(process.env.LEVEL_OUT||path.join(reports,phase));
const load=p=>import(pathToFileURL(path.join(root,p)).href),hash=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v)).digest('hex');
const [{createGameServer},{createArena,stepArena,arenaSnapshot},{BALL_CATALOG},{compatibleTraits},{chromium}]=await Promise.all([
  load('apps/server/index.js'),load('packages/sim/arena.js'),load('packages/content/balls.js'),load('packages/content/traits.js'),
  import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href:'playwright'),
]);
const definitions=[['cannon',4,'ring',4],['thorn',5,'tide',5],['crystal',10,'idol',10],['mace',15,'blade',15],['mace',20,'blade',20],['beam',15,'tide',15],['cannon',4,'blade',20],['thread_puppet',20,'titan',20]];
await fs.mkdir(out,{recursive:true});
const report={phase,baselineCommit:v26?'0fd08668fa01ae0c4a8340c85a3b08ac4be4d8cd':'996a6cdcb1750e3cd563b6192e35be06b5d3998a',generatedAt:new Date().toISOString(),node:process.version,source:await sourceFingerprint(root),scope:'Natural legal catalog builds with fixed seeds; recorded authoritative snapshots rendered locally. A separately labeled contact-recipe atlas changes presentation tier only and is not a legal low-level mace match. CPU/RAF observations are headless-host measurements, not physical-device FPS.',matches:[],checks:[],images:[],performance:[],errors:[],notRun:['Physical mobile GPU/FPS/touch','Human audio and visual comfort','Public/AWS deployment','Natural classroom UI session']};
if(v26)definitions.push(['thread_puppet',20,'titan',20]);
const scenes=[];
for(const [index,def] of definitions.entries()){
  const builds=[def.slice(0,2),def.slice(2)].map(([classId,level],i)=>{const f=BALL_CATALOG.find(b=>b.classId===classId&&b.level===level-1);assert.ok(f,'Illegal build '+classId+level);return {id:'p'+i,name:f.name,ballId:f.id,classId,level:f.level,path:f.path,element:f.element,traitId:compatibleTraits(classId)[0]?.id??null};});
  const seed=index===8?261219:261210+index;
  const arena=createArena(builds,{id:'levels-'+index,seed,limitTicks:2400,outcomePolicy:'ranking'});
  const snapshots=[arenaSnapshot(arena)],events=[],shots={};let previous=snapshots[0],largest=0;
  while(!arena.done){
    const seq=arena.seq;stepArena(arena);const current=arenaSnapshot(arena),fresh=arena.events.filter(e=>e.seq>seq);events.push(...fresh);
    const own=fresh.filter(e=>e.sourceId==='p0'),hit=own.filter(e=>e.type==='hit'&&e.damage>0&&e.kind!=='body').sort((a,b)=>b.damage-a.damage)[0];
    if(hit&&hit.damage>largest){largest=hit.damage;shots.hit={previous,current,event:hit};}
    for(const [name,event] of [['guard',fresh.find(e=>e.type==='block')],['domain',own.find(e=>e.type==='domain-start')],['finisher',own.find(e=>e.type==='domain-finisher-warning')]])if(event&&!shots[name])shots[name]={previous,current,event};
    for(const shot of Object.values(shots))if(current.tick>shot.current.tick&&current.tick-shot.current.tick<=30)(shot.following??=[]).push(current);
    if(arena.tick%6===0||arena.done)snapshots.push(current);previous=current;
  }
  assert.ok(shots.hit,'No natural source skill hit '+def);
  const stats={definition:def,seed,builds,finalTick:arena.tick,final:previous.balls.map(b=>({id:b.id,hp:b.hp,alive:b.alive})),outcome:previous.outcome,snapshotCount:snapshots.length,snapshotHash:hash(snapshots),eventHash:hash(events),events:events.length,domainStarts:events.filter(e=>e.type==='domain-start').length,finisherWarnings:events.filter(e=>e.type==='domain-finisher-warning').length,finisherResolves:events.filter(e=>e.type==='domain-finisher-resolve').length,shots:Object.fromEntries(Object.entries(shots).map(([name,s])=>[name,{tick:s.current.tick,event:s.event}]))};
  report.matches.push(stats);scenes.push({shots,snapshots,stats});
}
let browser,app;
async function check(name,fn){if(only&&name!==only)return;try{report.checks.push({name,status:'PASS',evidence:await fn()});console.log('PASS '+name);}catch(e){report.checks.push({name,status:'FAIL',error:e.stack});console.error('FAIL '+name+': '+e.message);}}
try{
  app=createGameServer({password:'local-level-effects',production:false});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||undefined});report.browser=browser.version();
  const origin='http://127.0.0.1:'+app.server.address().port;
  async function pageFor(viewport){const page=await browser.newPage({viewport});page.on('pageerror',e=>report.errors.push(e.stack));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});await page.goto(origin);await page.evaluate(async phase=>{const [{ArenaView},audio]=await Promise.all([import('/arena.js'),import('/game-audio.js')]);const assets=phase==='after'?await (await import('/particle-sprites.js')).milestoneAssetsReady():[];if(phase==='after'&&(assets.length!==6||assets.some(x=>!x)))throw Error('All six optional texture decodes must succeed for these visual captures');window.qa={ArenaView,audio,assets};await document.fonts.ready;},phase);return page;}
  async function atlas(items,file,{columns=3,width=1440,cellHeight=390}={}){
    const page=await pageFor({width,height:Math.ceil(items.length/columns)*(cellHeight+48)+60});
    const result=await page.evaluate(async({items,columns,cellHeight,phase})=>{
      document.body.innerHTML='<main style="box-sizing:border-box;padding:12px;background:#142332;color:#edf1f5;font:14px sans-serif"><p>'+phase+' · Natural legal matches / recorded Canvas moments</p><section id="grid" style="display:grid;gap:10px;grid-template-columns:repeat('+columns+',minmax(0,1fr))"></section></main>';
      qa.views=[];const rows=[];
      for(const item of items){const article=document.createElement('article');article.innerHTML='<h3 style="margin:4px 0 8px;font-size:15px"></h3><canvas style="display:block;width:100%;height:'+cellHeight+'px"></canvas>';article.querySelector('h3').textContent=item.label;document.querySelector('#grid').append(article);const view=new qa.ArenaView(article.querySelector('canvas'),{sound:false,music:false,skin:'hybrid'});cancelAnimationFrame(view.frameId);view.update(item.shot.previous);view.frame(1000);cancelAnimationFrame(view.frameId);view.update(item.shot.current);view.frame(1040);cancelAnimationFrame(view.frameId);qa.views.push(view);}
      await new Promise(r=>setTimeout(r,150));
      for(const [i,view] of qa.views.entries()){
        view.frame(1040);cancelAnimationFrame(view.frameId);const item=items[i],e=item.shot.event;let now=1040,fx=view.fx.find(x=>x.eventId===e.eventId),age=0;
        if(item.poseMs){for(const snapshot of item.shot.following??[]){view.update(snapshot);view.frame(now+=16.667);cancelAnimationFrame(view.frameId);fx=view.fx.find(x=>x.eventId===e.eventId);age=fx?view.timeline.tick*1000/60-fx.at:null;if(age>=item.poseMs-9)break;}if(!(age>=66&&age<=95))throw Error('Natural follow-through did not reach requested age: '+age);}
        rows.push({label:item.label,tick:view.current.tick,eventId:e.eventId,source:e.sourceId,target:e.targetId,tier:fx?.presentationTier??null,displayEffectAgeMs:age,assetDecodes:qa.assets,canvas:[view.canvas.width,view.canvas.height]});
      }
      return rows;
    },{items,columns,cellHeight,phase});
    await page.screenshot({path:path.join(out,file),fullPage:true});report.images.push(file);await page.evaluate(()=>qa.views.forEach(v=>v.destroy()));await page.close();return result;
  }
  await check('legal-milestone-natural-atlas',async()=>{
    const items=scenes.slice(0,5).map(s=>({label:`Lv.${s.stats.definition[1]} ${s.stats.definition[0]} · tick ${s.shots.hit.current.tick}`,shot:s.shots.hit}));
    if(phase==='after')items.push({label:'Lv.20 mace · natural follow-through, display age 66–95ms',shot:scenes[4].shots.hit,poseMs:75});
    const rows=await atlas(items,'natural-milestones.png');
    if(phase==='after')assert.deepEqual(rows.slice(0,5).map(r=>r.tier),[0,1,2,3,4]);return rows;
  });
  if(phase==='after'){
    await check('unchanged-natural-outcomes-and-authority',async()=>{const before=JSON.parse(await fs.readFile(path.join(reports,'before/report.json'),'utf8'));
      if(v26)assert.equal(before.source.sha256,(await sourceFingerprint(path.resolve(baseDir))).sha256);
      assert.equal(before.matches.length,report.matches.length);for(const [i,m] of report.matches.entries()){assert.equal(m.snapshotHash,before.matches[i].snapshotHash,'Changed authoritative snapshots '+m.definition);assert.equal(m.eventHash,before.matches[i].eventHash,'Changed authoritative events '+m.definition);}return {matches:report.matches.length,snapshotHashesUnchanged:true,eventHashesUnchanged:true};});
    await check('beam-guard-domain-finisher-natural-atlas',async()=>{
      assert.ok(scenes[2].shots.guard);assert.ok(scenes[4].shots.domain);assert.ok(scenes.at(-1).shots.finisher);
      return atlas([{label:'Beam · Lv.15 actual hit',shot:scenes[5].shots.hit},{label:'Guard · Lv.10 actual block',shot:scenes[2].shots.guard},{label:'Domain · Lv.20 natural activation',shot:scenes[4].shots.domain},{label:'Finisher · Lv.20 natural warning',shot:scenes.at(-1).shots.finisher}],'natural-special-families.png',{columns:2,width:1280});
    });
    await check('source-level-not-target-and-legacy-payload',async()=>{
      const page=await pageFor({width:1280,height:720}),scene=scenes[6];
      const result=await page.evaluate(async({snapshots})=>{
        const original=JSON.stringify(snapshots);document.body.innerHTML='<canvas style="width:100%;height:600px"></canvas>';const rows=[];
        for(const options of [{replay:false},{replay:true,replayFrameLimit:2},{reduced:true}]){
          const view=new qa.ArenaView(document.querySelector('canvas'),{sound:false,...options});cancelAnimationFrame(view.frameId);let now=1000,maxHold=0,maxRamp=0,maxPulse=0,maxTrails=0;const seen=new Map();
          for(const snapshot of snapshots){view.update(snapshot);for(let n=0;n<30;n++){view.frame(now);cancelAnimationFrame(view.frameId);now+=16.667;maxHold=Math.max(maxHold,view.timeline.hold);maxRamp=Math.max(maxRamp,Number(!!view.timeline.ramp));maxPulse=Math.max(maxPulse,Number(!!view.impactPulse));maxTrails=Math.max(maxTrails,...[...view.motionTrails.values()].map(p=>p.length));for(const e of view.fx){if(e.type==='hit'&&e.sourceId&&e.targetId)seen.set(e.eventId,{source:e.sourceId,target:e.targetId,tier:e.presentationTier});}if(view.current?.tick===snapshot.tick)break;}if(view.current?.tick!==snapshot.tick)throw Error('Replay did not commit '+snapshot.tick);if(options.replay&&!view.releaseReplayFrames())throw Error('Replay release failed');}
          const final={tick:view.current.tick,balls:view.current.balls.map(b=>({id:b.id,hp:b.hp,alive:b.alive})),seq:view.seq};view.destroy();rows.push({options,final,events:[...seen.values()],maxHold,maxRamp,maxPulse,maxTrails,cleanup:qa.audio.audioDiagnostics()});
        }
        return {unchanged:original===JSON.stringify(snapshots),rows};
      },{snapshots:scene.snapshots});
      assert.equal(result.unchanged,true);for(const row of result.rows){assert.ok(row.events.some(e=>e.source==='p0'));assert.ok(row.events.some(e=>e.source==='p1'));for(const e of row.events)assert.equal(e.tier,e.source==='p0'?0:4);assert.deepEqual(row.final.balls,scene.stats.final);assert.equal(row.cleanup.owners,0);assert.equal(row.cleanup.nodes,0);if(row.options.reduced)assert.deepEqual([row.maxHold,row.maxRamp,row.maxPulse,row.maxTrails],[0,0,0,0]);}
      assert.deepEqual(result.rows[0].final,result.rows[1].final);await page.close();return {...result,rows:result.rows.map(({events,...r})=>({...r,eventCount:events.length,eventHash:hash(events),sourceTiers:[...new Set(events.map(e=>e.source+':'+e.tier))]}))};
    });
    await check('isolated-recipe-determinism-and-progression',async()=>{
      const page=await pageFor({width:1440,height:490});
      const result=await page.evaluate(async event=>{
        const [{drawContact},{feedbackFor}]=await Promise.all([import('/impact-render.js'),import('/combat-feedback.js')]);document.body.innerHTML='<main style="padding:16px;background:#142332;color:#eef3f9;font:14px sans-serif"><h3>Renderer-only recipe comparison · identical recorded contact / changed presentation tier · 3x diagnostic zoom</h3><p>Not legal low-level mace builds. Damage, radius and combat outcome are unchanged.</p><section id="grid" style="display:flex;gap:10px"></section></main>';const rows=[];
        for(let tier=0;tier<=4;tier++){const host=document.createElement('div');host.innerHTML='<p>Lv.'+[4,5,10,15,20][tier]+' / tier '+tier+'</p>';document.querySelector('#grid').append(host);const canvas=document.createElement('canvas');canvas.width=270;canvas.height=300;host.append(canvas);const e={...event,x:0,y:0,presentationTier:tier};e.feedback=feedbackFor(e);const paint=()=>{const c=canvas.getContext('2d');c.clearRect(0,0,270,300);c.fillStyle='#fff';c.fillRect(0,0,270,300);c.save();c.translate(135,145);c.scale(3,3);drawContact(c,e,55,{reduced:false,low:false,detail:true});c.restore();return canvas.toDataURL();};const first=paint(),second=paint();rows.push({tier,diagnosticZoom:3,deterministic:first===second,pixels:first,feedback:e.feedback});}
        return rows;
      },scenes[4].shots.hit.event);
      for(const r of result)assert.equal(r.deterministic,true);assert.equal(new Set(result.map(r=>r.pixels)).size,5,'All five tiers should be visually distinguishable');
      await page.screenshot({path:path.join(out,'isolated-tier-recipes.png')});report.images.push('isolated-tier-recipes.png');await page.close();return result.map(({pixels,...r})=>({...r,pixelHash:hash(pixels)}));
    });
  }
  await check('mobile-quality-captures-and-bounded-render-time',async()=>{
    const configs=phase==='before'?[{name:'normal',low:false,reduced:false}]:[{name:'normal',low:false,reduced:false},{name:'low',low:true,reduced:false},{name:'reduced',low:false,reduced:true}];
    const scene=scenes[4],index=Math.max(0,Math.min(scene.snapshots.length-60,scene.snapshots.findIndex(f=>f.tick>=scene.shots.hit.current.tick)-10)),snapshots=scene.snapshots.slice(index,index+60);assert.equal(snapshots.length,60);
    for(const config of configs){
      const page=await pageFor({width:390,height:844});const metrics=await page.evaluate(async({snapshots,config,shot})=>{
        document.body.innerHTML='<main style="padding:8px;box-sizing:border-box;width:100vw;height:100vh;background:#142332"><canvas style="display:block;width:100%;height:100%"></canvas></main>';const view=qa.view=new qa.ArenaView(document.querySelector('canvas'),{sound:false,music:false,...config});
        let frames=0,last,maxEffects=0,maxTrails=0,maxPulse=0,maxHold=0;const cpu=[],raf=[],original=view.frame.bind(view);view.frame=now=>{const start=performance.now();original(now);const elapsed=performance.now()-start;frames++;if(frames>10){cpu.push(elapsed);if(last!==undefined)raf.push(now-last);}last=now;maxEffects=Math.max(maxEffects,view.fx.length);maxTrails=Math.max(maxTrails,...[...view.motionTrails.values()].map(p=>p.length));maxPulse=Math.max(maxPulse,Number(!!view.impactPulse));maxHold=Math.max(maxHold,view.timeline.hold);};
        for(const snapshot of snapshots){view.update(snapshot);await new Promise(r=>setTimeout(r,100));}view.destroy();const stopped=frames;await new Promise(r=>setTimeout(r,80));
        const p=(a,n)=>[...a].sort((a,b)=>a-b)[Math.floor((a.length-1)*n)]??0,metrics={sampledFrames:cpu.length,renderP95Ms:p(cpu,.95),rafP95Ms:p(raf,.95),longFramesOver50ms:raf.filter(n=>n>50).length,maxEffects,maxTrails,maxPulse,maxHold,rafStopped:frames===stopped,audio:qa.audio.audioDiagnostics()};
        const frozen=qa.view=new qa.ArenaView(document.querySelector('canvas'),{sound:false,music:false,...config});cancelAnimationFrame(frozen.frameId);frozen.update(shot.previous);frozen.frame(1000);cancelAnimationFrame(frozen.frameId);frozen.update(shot.current);frozen.frame(1040);cancelAnimationFrame(frozen.frameId);return metrics;
      },{snapshots,config,shot:scene.shots.hit});
      assert.ok(metrics.sampledFrames>100);assert.ok(metrics.maxEffects<=(config.low?24:96));assert.ok(metrics.maxTrails<=4);assert.equal(metrics.rafStopped,true);assert.equal(metrics.audio.owners,0);assert.equal(metrics.audio.nodes,0);if(config.reduced)assert.deepEqual([metrics.maxPulse,metrics.maxHold,metrics.maxTrails],[0,0,0]);
      const file=`mobile-${config.name}.png`;await page.screenshot({path:path.join(out,file)});report.images.push(file);report.performance.push({config,tickRange:[snapshots[0].tick,snapshots.at(-1).tick],snapshotHash:hash(snapshots),...metrics});await page.evaluate(()=>qa.view.destroy());await page.close();console.log(JSON.stringify({phase,quality:config.name,p95:metrics.renderP95Ms,raf:metrics.rafP95Ms}));
    }
    return {cases:report.performance.length,secondsPerCase:6};
  });
}catch(e){report.errors.push(e.stack);}
finally{await browser?.close();await app?.close();report.sourceAfter=await sourceFingerprint(root);report.sourceStable=report.source.sha256===report.sourceAfter.sha256;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));}
assert.equal(report.sourceStable,true);assert.deepEqual(report.errors,[]);assert.ok(report.checks.every(c=>c.status==='PASS'),JSON.stringify(report.checks.filter(c=>c.status!=='PASS')));
console.log(JSON.stringify({phase,checks:report.checks.length,images:report.images.length,sourceStable:report.sourceStable}));
