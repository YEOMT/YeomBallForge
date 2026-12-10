import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {sourceFingerprint} from './source-fingerprint.mjs';

// Natural authoritative matches, then unchanged snapshots through the real
// renderer. This harness does not claim classroom, human-feel or hardware FPS QA.
const phase=process.env.FEEL_PHASE||'after';
assert.ok(['before','after'].includes(phase));
const root=path.resolve(phase==='before'?(process.env.FEEL_BASELINE_ROOT||'artifacts/game-feel-baseline'):'.');
const out=path.resolve(process.env.FEEL_OUT||`docs/evidence-game-feel/${phase}`);
const moduleUrl=p=>pathToFileURL(path.join(root,p)).href;
const [{createGameServer},{createArena,stepArena,arenaSnapshot},{BALL_CATALOG},{compatibleTraits},{chromium}]=await Promise.all([
  import(moduleUrl('apps/server/index.js')),import(moduleUrl('packages/sim/arena.js')),
  import(moduleUrl('packages/content/balls.js')),import(moduleUrl('packages/content/traits.js')),
  import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href:'playwright'),
]);
await fs.mkdir(out,{recursive:true});
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const report={phase,generatedAt:new Date().toISOString(),baselineCommit:'bb03472f3681060b23ad15fcad2cd88a30429fb2',source:await sourceFingerprint(root),scope:'Local headless Chromium: legal natural full simulations, identical recorded snapshots through live/replay Canvas paths, desktop/mobile emulation and bounded renderer measurements. No forced HP, damage, positions, gauge, hits or outcomes. Presentation captures use a frozen natural moment, not a fabricated event. CPU/RAF metrics describe this host only.',matches:[],captures:[],checks:[],performance:[],errors:[],notRun:['Public/AWS connection','Physical mobile GPU/FPS or touch','Human audio listening and perceived game feel','Natural classroom UI session']};
const candidates=[['mace','blade'],['elastic','blade'],['one_punch','blade'],['cannon','blade']];
const scenes=[];
for(const [index,profiles] of candidates.entries()){
  const builds=profiles.map((classId,i)=>{const form=BALL_CATALOG.find(b=>b.classId===classId&&b.level===19);assert.ok(form);return {id:'p'+i,name:classId,ballId:form.id,classId,level:form.level,path:form.path,element:form.element,traitId:compatibleTraits(classId)[0]?.id??null};});
  const arena=createArena(builds,{id:'feel-'+index,seed:251210+index,outcomePolicy:'ranking',limitTicks:2400});
  const snapshots=[arenaSnapshot(arena)],events=[],shots={};let previous=snapshots[0],maximum=0;
  while(!arena.done){
    const seq=arena.seq;stepArena(arena);const current=arenaSnapshot(arena),fresh=arena.events.filter(e=>e.seq>seq);events.push(...fresh);
    const heavy=fresh.filter(e=>e.type==='hit'&&e.damage>0&&e.impactGrade>=2).sort((a,b)=>b.damage-a.damage)[0];
    if(heavy&&heavy.damage>maximum){maximum=heavy.damage;shots.impact={previous,current,event:heavy};}
    if(!shots.lowHp&&current.balls.some(b=>b.alive&&b.hp/b.maxHp<=.20))shots.lowHp={previous,current};
    if(arena.tick%6===0||arena.done)snapshots.push(current);
    if(arena.done)shots.finish={previous,current,event:fresh.find(e=>e.type==='ko')??null};
    previous=current;
  }
  assert.ok(shots.impact,'Natural match must contain an actual heavy hit');
  const stats={profiles,builds,seed:251210+index,finalTick:arena.tick,done:arena.done,snapshotCount:snapshots.length,snapshotHash:hash(snapshots),events:events.length,heavyHits:events.filter(e=>e.type==='hit'&&e.damage>0&&e.impactGrade>=2).length,wallSlams:events.filter(e=>e.kind==='wallslam').length,kos:events.filter(e=>e.type==='ko').length,finalHp:shots.finish.current.balls.map(b=>({id:b.id,hp:b.hp,alive:b.alive})),shots:Object.fromEntries(Object.entries(shots).map(([k,s])=>[k,{tick:s.current.tick,event:s.event??null}]))};
  report.matches.push(stats);scenes.push({snapshots,shots,stats});
}
const scene=scenes.find(s=>s.shots.finish.event&&s.shots.lowHp);
assert.ok(scene,'Need natural impact, low-HP and KO coverage');
let browser,app;
const check=async(name,fn)=>{try{const evidence=await fn();report.checks.push({name,status:'PASS',evidence});console.log('PASS '+name);}catch(e){report.checks.push({name,status:'FAIL',error:e.stack});console.error('FAIL '+name+': '+e.message);}};
try{
  app=createGameServer({password:'local-game-feel-evidence',production:false});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||undefined});report.browser=browser.version();
  const origin='http://127.0.0.1:'+app.server.address().port;
  async function pageFor(viewport,options={}){
    const page=await browser.newPage({viewport,reducedMotion:options.reduced?'reduce':'no-preference'});
    page.on('pageerror',e=>report.errors.push(e.stack));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});
    await page.goto(origin);await page.evaluate(()=>document.fonts.ready);
    await page.evaluate(async options=>{
      const [{ArenaView},audio]=await Promise.all([import('/arena.js'),import('/game-audio.js')]);
      document.body.innerHTML='<main style="padding:8px;box-sizing:border-box;width:100vw;height:100vh;background:#111e2a"><canvas style="display:block;width:100%;height:100%"></canvas></main>';
      window.qa={ArenaView,audio,options,canvas:document.querySelector('canvas')};
    },options);return page;
  }
  await check('natural-impact-low-hp-and-ko-captures',async()=>{
    const rows=[];
    for(const viewport of [{width:1280,height:720},{width:390,height:844}]){
      const page=await pageFor(viewport);
      for(const [name,shot] of Object.entries(scene.shots)){
        const data=await page.evaluate(async({shot,phase})=>{
          qa.view?.destroy();const view=qa.view=new qa.ArenaView(qa.canvas,{sound:false,music:false,skin:'hybrid',shake:true});
          cancelAnimationFrame(view.frameId);const start=performance.now();
          view.update(shot.previous);view.frame(start);cancelAnimationFrame(view.frameId);
          await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
          view.update(shot.current);view.frame(start+40);cancelAnimationFrame(view.frameId);
          // Allow portrait resources to load, then redraw at the same display time.
          await new Promise(r=>setTimeout(r,120));view.frame(start+40);cancelAnimationFrame(view.frameId);
          return {tick:view.current.tick,expectedTick:shot.current.tick,hp:view.current.balls.map(b=>({id:b.id,hp:b.hp,alive:b.alive})),fx:view.fx.length,impactPulse:view.impactPulse??null,trailPlayers:view.motionTrails?.size??null,canvas:[qa.canvas.width,qa.canvas.height],overflow:document.documentElement.scrollWidth>innerWidth,phase};
        },{shot,phase});
        assert.equal(data.tick,shot.current.tick);assert.equal(data.overflow,false);
        assert.deepEqual(data.hp,shot.current.balls.map(b=>({id:b.id,hp:b.hp,alive:b.alive})));
        const file=`${name}-${viewport.width}x${viewport.height}.png`;await page.screenshot({path:path.join(out,file)});report.captures.push(file);rows.push({name,viewport,...data});
      }
      await page.evaluate(()=>qa.view.destroy());await page.close();
    }
    return rows;
  });
  await check('recorded-replay-authority-and-cleanup',async()=>{
    const page=await pageFor({width:1280,height:720});
    const data=await page.evaluate(async snapshots=>{
      const encoded=JSON.stringify(snapshots),results=[];
      for(const reduced of [false,true])for(const replay of [false,true]){
        const view=new qa.ArenaView(qa.canvas,{sound:false,music:false,reduced,replay,replayFrameLimit:replay?2:64,playbackRate:1});cancelAnimationFrame(view.frameId);
        const commits=[],original=view.accept.bind(view);view.accept=(f,t)=>{const prior=view.current,result=original(f,t);if(view.current!==prior)commits.push({tick:f.tick,hp:f.balls.map(b=>b.hp),seq:view.seq});return result;};
        let now=performance.now(),maxEffects=0,maxTrails=0,pulses=0,maxHold=0;
        for(const snapshot of snapshots){
          view.update(snapshot);
          for(let i=0;i<24;i++){
            view.frame(now);cancelAnimationFrame(view.frameId);now+=16.667;
            maxEffects=Math.max(maxEffects,view.fx.length);maxTrails=Math.max(maxTrails,...[...(view.motionTrails?.values()??[])].map(v=>v.length));pulses+=Number(!!view.impactPulse);maxHold=Math.max(maxHold,view.timeline.hold??0);
            if(view.current?.tick===snapshot.tick)break;
          }
          if(view.current?.tick!==snapshot.tick)throw Error('Display did not commit authoritative tick '+snapshot.tick);
          if(replay&&!view.releaseReplayFrames())throw Error('Committed replay frame did not release');
        }
        const final={tick:view.current.tick,hp:view.current.balls.map(b=>b.hp),done:view.current.done,seq:view.seq};
        view.destroy();results.push({reduced,replay,commits,final,maxEffects,maxTrails,pulses,maxHold,cleanup:{frames:view.timeline.frames.length,fx:view.fx.length,hits:view.hits.size,audio:qa.audio.audioDiagnostics()}});
      }
      return {unchanged:encoded===JSON.stringify(snapshots),results};
    },scene.snapshots);
    assert.equal(data.unchanged,true);const expected=scene.snapshots.map(f=>({tick:f.tick,hp:f.balls.map(b=>b.hp)}));
    for(const row of data.results){assert.deepEqual(row.commits.map(({tick,hp})=>({tick,hp})),expected);assert.equal(row.final.tick,scene.stats.finalTick);assert.equal(row.final.done,true);assert.ok(row.maxEffects<=96);assert.ok(row.maxTrails<=4);assert.equal(row.cleanup.frames,0);assert.equal(row.cleanup.fx,0);assert.equal(row.cleanup.hits,0);assert.equal(row.cleanup.audio.owners,0);assert.equal(row.cleanup.audio.nodes,0);if(row.reduced){assert.equal(row.pulses,0);assert.equal(row.maxHold,0);assert.equal(row.maxTrails,0);}if(phase==='after'&&!row.reduced)assert.ok(row.pulses>0,'Natural strong hits should activate a display pulse');}
    assert.deepEqual(data.results[0].commits,data.results[1].commits,'live/replay authoritative commits');
    await page.close();return {...data,results:data.results.map(({commits,...r})=>({...r,commits:commits.length,commitHash:hash(commits)}))};
  });
  if(phase==='after')await check('crossed-frames-and-live-reduced-option',async()=>{
    const page=await pageFor({width:390,height:844});
    const data=await page.evaluate(async({shots,snapshots})=>{
      const view=new qa.ArenaView(qa.canvas,{sound:false,music:false});cancelAnimationFrame(view.frameId);let now=performance.now();
      view.update(shots.impact.previous);view.frame(now);cancelAnimationFrame(view.frameId);
      view.update(shots.impact.current);view.frame(now+=40);cancelAnimationFrame(view.frameId);
      const active=!!view.impactPulse;
      view.setOptions({reduced:true});view.frame(now+=16.667);cancelAnimationFrame(view.frameId);
      const reduced={pulse:view.impactPulse,trailPlayers:view.motionTrails.size,hold:view.timeline.hold,ramp:view.timeline.ramp};view.destroy();
      const burst=new qa.ArenaView(qa.canvas,{sound:false,reduced:true});cancelAnimationFrame(burst.frameId);
      const commits=[],original=burst.accept.bind(burst);burst.accept=(f,t)=>{commits.push(f.tick);return original(f,t);};
      burst.update(snapshots[0]);burst.frame(now);cancelAnimationFrame(burst.frameId);
      snapshots.slice(1,5).forEach(f=>burst.update(f));burst.setOptions({playbackRate:4});
      burst.frame(now+=100);cancelAnimationFrame(burst.frameId);const once=commits.slice();
      burst.frame(now+=16);cancelAnimationFrame(burst.frameId);const repeated=commits.slice();burst.destroy();
      return {active,reduced,expected:snapshots.slice(0,5).map(f=>f.tick),once,repeated};
    },{shots:scene.shots,snapshots:scene.snapshots});
    assert.equal(data.active,true);assert.deepEqual(data.reduced,{pulse:null,trailPlayers:0,hold:0,ramp:null});assert.deepEqual(data.once,data.expected);assert.deepEqual(data.repeated,data.once);
    await page.close();return data;
  });
  if(!process.argv.includes('--no-performance'))await check('bounded-realtime-renderer-budget',async()=>{
    const hit=scene.shots.impact.current.tick,start=Math.max(0,scene.snapshots.findIndex(f=>f.tick>=hit)-10),snapshots=scene.snapshots.slice(start,start+60);
    assert.equal(snapshots.length,60);
    for(const viewport of [{width:1280,height:720},{width:390,height:844}])for(const config of [{name:'normal',low:false,reduced:false},{name:'low',low:true,reduced:false},{name:'reduced',low:false,reduced:true}]){
      const page=await pageFor(viewport,config);
      const metrics=await page.evaluate(async({snapshots,config})=>{
        const view=qa.view=new qa.ArenaView(qa.canvas,{...config,sound:false,music:false,skin:'hybrid',shake:true});
        let frames=0,last,maxEffects=0,maxTrails=0,pulses=0;const cpu=[],raf=[],update=[],original=view.frame.bind(view);
        view.frame=now=>{const t=performance.now();original(now);const elapsed=performance.now()-t;frames++;if(frames>10){cpu.push(elapsed);if(last!==undefined)raf.push(now-last);}last=now;maxEffects=Math.max(maxEffects,view.fx.length);maxTrails=Math.max(maxTrails,...[...(view.motionTrails?.values()??[])].map(v=>v.length));pulses+=Number(!!view.impactPulse);};
        for(const snapshot of snapshots){const t=performance.now();view.update(snapshot);update.push(performance.now()-t);await new Promise(r=>setTimeout(r,100));}
        const p=(a,n)=>[...a].sort((a,b)=>a-b)[Math.floor((a.length-1)*n)]??0;
        view.destroy();const stopped=frames;await new Promise(r=>setTimeout(r,100));
        return {sampledFrames:cpu.length,renderCpuMedianMs:p(cpu,.5),renderCpuP95Ms:p(cpu,.95),renderCpuMaxMs:Math.max(...cpu),rafMedianMs:p(raf,.5),rafP95Ms:p(raf,.95),longFramesOver50ms:raf.filter(n=>n>50).length,updateP95Ms:p(update,.95),maxEffects,maxTrails,pulses,rafStopped:frames===stopped,audio:qa.audio.audioDiagnostics()};
      },{snapshots,config});
      assert.ok(metrics.sampledFrames>30);assert.ok(metrics.maxEffects<=(config.low?24:96));assert.ok(metrics.maxTrails<=4);assert.equal(metrics.rafStopped,true);assert.equal(metrics.audio.owners,0);assert.equal(metrics.audio.nodes,0);if(config.reduced){assert.equal(metrics.pulses,0);assert.equal(metrics.maxTrails,0);}
      report.performance.push({viewport,config,snapshotHash:hash(snapshots),tickRange:[snapshots[0].tick,snapshots.at(-1).tick],...metrics});console.log(JSON.stringify({phase,viewport,config:config.name,p95:metrics.renderCpuP95Ms,raf:metrics.rafP95Ms}));await page.close();
    }
    return {cases:report.performance.length,windowSeconds:6,samplesPerCase:60};
  });
}catch(error){report.errors.push(error.stack);}
finally{await browser?.close();await app?.close();report.sourceAfter=await sourceFingerprint(root);report.sourceStable=report.source.sha256===report.sourceAfter.sha256;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));}
assert.equal(report.sourceStable,true,'Runtime changed during browser verification');
assert.deepEqual(report.errors,[]);
assert.ok(report.checks.every(c=>c.status==='PASS'),JSON.stringify(report.checks.filter(c=>c.status!=='PASS')));
console.log(JSON.stringify({phase,checks:report.checks.length,captures:report.captures.length,performance:report.performance.length,sourceStable:report.sourceStable}));
