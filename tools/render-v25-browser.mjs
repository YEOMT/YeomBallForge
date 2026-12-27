import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {sourceFingerprint} from './source-fingerprint.mjs';

// Run only in the coordinated quiet window. No simulation runs during playback.
const smoke=process.argv.includes('--smoke'),runs=smoke?1:3,feeds=smoke?12:60;
const out=process.env.RENDER_OUT||`docs/evidence-v2.5/performance/render${smoke?'-smoke':''}.json`;
const baselineRoot=path.resolve(process.env.V25_BASELINE_ROOT||'../ballforge-v2.4');
const baseline=await import(pathToFileURL(path.join(baselineRoot,'apps/server/index.js')).href);
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href:'playwright');
const configs=[{name:'normal',low:false,reduced:false},{name:'low',low:true,reduced:false},{name:'reduced',low:false,reduced:true}].slice(0,smoke?1:3);
const sizes=[{width:390,height:844},{width:1280,height:720}].slice(0,smoke?1:2);
const candidates=[{profiles:['elastic','blade'],seed:250503},{profiles:['room_surgeon','blade'],seed:250507},{profiles:['summoner','blade'],seed:250505},{profiles:['one_punch','blade'],seed:250508}];
const report={startedAt:new Date().toISOString(),scope:'Local headless Chromium two-ball Lv.20 Canvas CPU, RAF and retained-heap observations. Identical legal builds, traits and seed before/after; naturally occurring six-second windows contain two active domains and actual heavy hits or burning. Each version chooses its first qualifying window, so game ticks and load may differ. Every snapshot is simulated before measured playback. Audio stress is a separately disclosed synthetic budget test after a real click. No deployed-server, hardware-GPU, low-end-device FPS or human listening claim.',smoke,runs,feeds,baselineCommit:'64d733f56c96801866ef5632037c803b554e7806',baselineSource:await sourceFingerprint(baselineRoot),sourceBefore:await sourceFingerprint('.'),node:process.version,platform:process.platform,candidates:[],cases:[],audio:null,errors:[],notRun:['Physical low-end mobile FPS','Hardware GPU time and power','Heap allocation profiler / forced-GC retained size','Human audio listening and game-feel evaluation']};
const heavy=e=>e.type==='hit'&&e.damage>0&&e.kind!=='pressure'&&((e.impactGrade??0)>=2||e.damage/Math.max(1,e.initialMaxHp??300)>=.08);
async function prepare(root,candidate){
 const load=p=>import(pathToFileURL(path.join(root,p)).href),[{createArena,stepArena,arenaSnapshot},{BALL_CATALOG},{compatibleTraits}]=await Promise.all([load('packages/sim/arena.js'),load('packages/content/balls.js'),load('packages/content/traits.js')]);
 const builds=candidate.profiles.map((classId,i)=>{const f=BALL_CATALOG.find(b=>b.classId===classId&&b.level===19);assert.ok(f,'missing legal Lv.20 '+classId);return{id:'render-'+i,name:classId,ballId:f.id,classId,level:f.level,path:f.path,element:f.element,traitId:compatibleTraits(classId)[0]?.id??null};});
 const started=performance.now(),a=createArena(builds,{id:'natural-v25-render',seed:candidate.seed,outcomePolicy:'ranking',limitTicks:2400}),frames=[];
 while(!a.done&&a.tick<2400){stepArena(a);if(a.tick%6===0)frames.push(arenaSnapshot(a));}
 let selected;
 for(let i=0;i+60<=frames.length;i++){const window=frames.slice(i,i+60),events=[...new Map(window.flatMap(f=>f.events).map(e=>[e.seq,e])).values()],domainFrames=window.filter(f=>(f.domain?.regions?.length??0)===2).length,burningFrames=window.filter(f=>f.burning).length,heavyHits=events.filter(heavy).length;if(domainFrames>=30&&(burningFrames||heavyHits)){selected={frames:window,domainFrames,burningFrames,heavyHits};break;}}
 if(!selected)return{candidate,builds,qualifies:false,finalTick:a.tick,simulationPreparationMs:performance.now()-started};
 const {frames:snapshots,...coverage}=selected,events=[...new Map(snapshots.flatMap(f=>f.events).map(e=>[e.seq,e])).values()];
 return {candidate,builds,qualifies:true,prepared:false,simulationPreparationMs:performance.now()-started,finalTick:a.tick,firstTick:snapshots[0].tick,lastTick:snapshots.at(-1).tick,coverage,eventCount:events.length,maxObjects:Math.max(...snapshots.map(f=>f.objects.length)),maxDomains:Math.max(...snapshots.map(f=>f.domain?.regions?.length??0)),snapshotBytes:Buffer.byteLength(JSON.stringify(snapshots)),snapshotHash:createHash('sha256').update(JSON.stringify(snapshots)).digest('hex'),snapshots};
}
let browser;
try{
 let scenes;
 for(const candidate of candidates){const before=await prepare(baselineRoot,candidate),after=await prepare(path.resolve('.'),candidate);report.candidates.push({candidate,before:{qualifies:before.qualifies,finalTick:before.finalTick},after:{qualifies:after.qualifies,finalTick:after.finalTick}});if(before.qualifies&&after.qualifies){assert.deepEqual(before.builds,after.builds);scenes={before,after};break;}}
 assert.ok(scenes,'No natural paired scene met domain/impact coverage; do not silently inject a fixture');
 report.scenes=Object.fromEntries(Object.entries(scenes).map(([k,{snapshots,...v}])=>[k,v]));
 browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||undefined});report.browser=browser.version();
 for(const version of ['before','after']){
  const app=(version==='before'?baseline.createGameServer:createGameServer)({production:false});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  try{for(const viewport of sizes)for(const config of configs)for(let run=1;run<=runs;run++){
   const page=await browser.newPage({viewport,reducedMotion:config.reduced?'reduce':'no-preference'});page.on('pageerror',e=>report.errors.push(e.stack));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});await page.goto('http://127.0.0.1:'+app.server.address().port);
   const metrics=await page.evaluate(async({snapshots,config})=>{
    const [{ArenaView,renderDiagnostics},audio]=await Promise.all([import('/arena.js'),import('/game-audio.js')]);document.body.innerHTML='<canvas style="display:block;width:calc(100vw - 24px);max-width:1100px;height:calc(100vh - 32px);margin:16px auto"></canvas>';
    const canvas=document.querySelector('canvas'),view=new ArenaView(canvas,{...config,skin:'hybrid',sound:false,music:false,shake:true});let last,frames=0,maxEffects=0;const cpu=[],raf=[],updateCpu=[],original=view.frame.bind(view),heapBefore=performance.memory?.usedJSHeapSize??null;
    view.frame=now=>{const started=performance.now();original(now);const elapsed=performance.now()-started;frames++;if(frames>10){cpu.push(elapsed);if(last!=null)raf.push(now-last);}last=now;maxEffects=Math.max(maxEffects,view.fx.length);};
    const started=performance.now();for(const frame of snapshots){const t=performance.now();view.update(frame);updateCpu.push(performance.now()-t);await new Promise(r=>setTimeout(r,100));}const playbackMs=performance.now()-started,cache=renderDiagnostics?.()??null,heapAfter=performance.memory?.usedJSHeapSize??null,canvasCss={width:canvas.clientWidth,height:canvas.clientHeight},canvasPixels={width:canvas.width,height:canvas.height};
    view.destroy();const stoppedAt=frames;await new Promise(r=>setTimeout(r,80));const cleanup={rafStopped:frames===stoppedAt,audio:audio.audioDiagnostics()},percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.floor((values.length-1)*p)]??0;
    return{snapshotCount:snapshots.length,frames,sampledFrames:cpu.length,renderCpuMeanMs:cpu.reduce((s,n)=>s+n,0)/Math.max(1,cpu.length),renderCpuMedianMs:percentile(cpu,.5),renderCpuP95Ms:percentile(cpu,.95),renderCpuMaxMs:Math.max(0,...cpu),updateCpuP95Ms:percentile(updateCpu,.95),rafIntervalP95Ms:percentile(raf,.95),rafMedianMs:percentile(raf,.5),longFrames:{over33ms:raf.filter(n=>n>33.4).length,over50ms:raf.filter(n=>n>50).length,over100ms:raf.filter(n=>n>100).length},heapBefore,heapAfter,retainedHeapDelta:heapBefore!==null&&heapAfter!==null?heapAfter-heapBefore:null,maxEffects,cache,canvasCss,canvasPixels,playbackMs,cleanup};
   },{snapshots:scenes[version].snapshots.slice(0,feeds),config});
   assert.equal(metrics.snapshotCount,feeds);assert.ok(metrics.frames>10);assert.ok(metrics.maxEffects<=(config.low?24:96));assert.equal(metrics.cleanup.rafStopped,true);assert.equal(metrics.cleanup.audio.owners,0);assert.equal(metrics.cleanup.audio.nodes,0);
   report.cases.push({version,viewport,config,run,snapshotHash:scenes[version].snapshotHash,...metrics});console.log(JSON.stringify({version,viewport,quality:config.name,run,renderP95:metrics.renderCpuP95Ms,rafP95:metrics.rafIntervalP95Ms,maxEffects:metrics.maxEffects}));
   if(version==='after'&&!report.audio){
    await page.evaluate(async()=>{const audio=await import('/game-audio.js');window.audioTest=audio;const button=document.createElement('button');button.id='audio-budget-test';button.textContent='Audio diagnostic';button.onclick=()=>audio.unlockAudio();document.body.append(button);});await page.locator('#audio-budget-test').click();await page.waitForTimeout(40);
    report.audio=await page.evaluate(async()=>{const a=window.audioTest,owner='diagnostic',other='silent-owner',timers=new Set(),set=window.setInterval,clear=window.clearInterval;window.setInterval=(fn,ms,...args)=>{const id=set(fn,ms,...args);timers.add(id);return id;};window.clearInterval=id=>{timers.delete(id);return clear(id);};a.audioOptions(owner,{sound:true,music:false,volume:.1});const start=a.audioDiagnostics();let sequence=0;for(const event of [{type:'shot',kind:'crescent'},{type:'wall',kind:'wall'},{type:'hit',kind:'body',damage:2},{type:'hit',kind:'mace',damage:2}])a.playCombatSound({...event,seq:++sequence,rootAttackId:event.kind,initialMaxHp:300},owner);const full=a.audioDiagnostics();a.playCombatSound({type:'ko',kind:'ko',seq:100,rootAttackId:'priority-ko'},owner);const priority=a.audioDiagnostics();a.audioOptions(owner,{music:true});await new Promise(r=>setTimeout(r,600));const music=a.audioDiagnostics();a.audioOptions(other,{sound:false,music:false});a.playCombatSound({type:'domain-start',kind:'domain',seq:101,rootAttackId:'old-owner'},owner);const switched=a.audioDiagnostics();a.releaseAudio(other);a.releaseAudio(owner);const timersAfter=timers.size;window.setInterval=set;window.clearInterval=clear;await new Promise(r=>setTimeout(r,80));return{scope:'Synthetic budget and priority exercise after real click; not human listening',start,full,priority,music,switched,timersAfter,cleanup:a.audioDiagnostics(),highPriorityAccepted:priority.played===full.played+1,oldOwnerSilent:switched.played===priority.played};});
    assert.equal(report.audio.full.voices,4);assert.ok(report.audio.highPriorityAccepted&&report.audio.oldOwnerSilent);assert.ok(report.audio.priority.peakVoices<=4&&report.audio.priority.peakNodes<=8);assert.ok(report.audio.music.nodes-report.audio.music.sfxNodes<=2);assert.equal(report.audio.cleanup.nodes,0);assert.equal(report.audio.cleanup.owners,0);assert.equal(report.audio.cleanup.voices,0);assert.equal(report.audio.timersAfter,0);
   }await page.close();
  }}finally{app.server.closeAllConnections();await app.close();}
 }
 assert.deepEqual(report.errors,[]);
 const heapValues=report.cases.flatMap(c=>[c.heapBefore,c.heapAfter]).filter(Number.isFinite),uniformHeap=heapValues.length>0&&new Set(heapValues).size===1;
 report.heapMeasurement={method:'performance.memory.usedJSHeapSize; no forced GC',samples:heapValues.length,distinctValues:new Set(heapValues).size,status:!heapValues.length?'UNAVAILABLE':uniformHeap?'INCONCLUSIVE_UNIFORM_BROWSER_VALUE':'OBSERVED_WITHOUT_ALLOCATION_PROFILING',limitation:uniformHeap?'Every browser value is identical; quantized values cannot establish a retained-heap regression or improvement.':null};
 const range=values=>values.length?{min:Math.min(...values),max:Math.max(...values),mean:values.reduce((a,b)=>a+b,0)/values.length}:null;
 report.comparisons=sizes.flatMap(viewport=>configs.map(config=>{const select=version=>report.cases.filter(c=>c.version===version&&c.viewport.width===viewport.width&&c.config.name===config.name),before=select('before'),after=select('after'),metrics={};for(const key of ['renderCpuP95Ms','rafIntervalP95Ms','heapAfter']){const b=range(before.map(c=>c[key]).filter(Number.isFinite)),a=range(after.map(c=>c[key]).filter(Number.isFinite)),interpretable=key!=='heapAfter'||!uniformHeap&&heapValues.length>0;metrics[key]={before:b,after:a,interpretable,increasePercent:interpretable&&b?.mean&&a?(a.mean/b.mean-1)*100:null};}return{viewport,quality:config.name,metrics,needsAnalysis:Object.values(metrics).some(m=>m.increasePercent>20)};}));
 report.checksComplete=true;
}catch(error){report.failure=error.stack;}
finally{await browser?.close();report.sourceAfter=await sourceFingerprint('.');report.sourceStable=report.sourceBefore.sha256===report.sourceAfter.sha256;report.finishedAt=new Date().toISOString();report.status=report.checksComplete&&!report.failure?(report.sourceStable?(smoke?'SMOKE_PASS':'PASS'):'SOURCE_CHANGED'):'FAIL';await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(report,null,2));}
console.log(JSON.stringify({status:report.status,cases:report.cases.length,sourceStable:report.sourceStable,failure:report.failure,out}));if(!['PASS','SMOKE_PASS'].includes(report.status))process.exitCode=1;
