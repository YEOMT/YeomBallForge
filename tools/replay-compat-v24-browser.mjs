import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {createGameServer} from '../apps/server/index.js';

// Run only after other browser/performance work is finished. No runtime or
// baseline files are patched. Recorded states come from the old server's actual
// RankingSession recorder/settlement; the current simulator is never substituted.
const baselineRoot=path.resolve(process.env.V24_BASELINE||'../ballforge-v24-baseline');
const out=process.env.REPLAY_COMPAT_OUT||'docs/evidence-v2.4/replay-compat';
const sha=value=>createHash('sha256').update(value).digest('hex');
const legacy=rel=>import(pathToFileURL(path.join(baselineRoot,rel)).href);
const report={startedAt:new Date().toISOString(),status:'RUNNING',scope:'Real completed v2.3 server archives read by the unmodified current openReplay viewer. Legal builds are assigned before queue admission; logical time advances in 100 ms increments without changing combat, HP, attacks, RNG seeds, frames, events or outcomes. This is a local compatibility check, not historical production recovery, deployment, performance or a natural awakening coverage claim.',cases:[],errors:[],screenshots:[],notRun:['Previously deployed server archives (none supplied)','Real classroom devices','Production migration and deployment']};
let oldApp,app,browser,cdp,checksComplete=false;

async function oldRecords(){
  const [{createGameServer:oldServer},{Room},{BALL_CATALOG,CONTENT_VERSION},{initialBuild,buildReady},{compatibleTraits},{RULESET_VERSION},{ECONOMY_VERSION}]=await Promise.all([
    legacy('apps/server/index.js'),legacy('apps/server/room.js'),legacy('packages/content/balls.js'),legacy('packages/content/forge.js'),legacy('packages/content/traits.js'),legacy('packages/sim/index.js'),legacy('packages/content/economy.js'),
  ]);
  assert.equal(CONTENT_VERSION,'2.3.0');assert.equal(RULESET_VERSION,'2.3.0');
  oldApp=oldServer({production:false,password:'local-replay-compat-baseline'});
  await new Promise((resolve,reject)=>{oldApp.server.once('error',reject);oldApp.server.listen(0,'127.0.0.1',resolve);});
  const cases=[{id:'legacy-lv16',profiles:['mace','blade'],level:16},{id:'hero-lv20',profiles:['bubble_crafter','thread_puppet'],level:20},{id:'legacy-lv20',profiles:['seed','rewind'],level:20}],records=[];
  for(const [caseIndex,fixture]of cases.entries()){
    const now=Date.now(),room=new Room(String(240100+caseIndex),now);
    oldApp.rooms.set(room.code,room);
    const pupils=fixture.profiles.map((profile,i)=>room.add('이전 기록 '+(i+1)));room.startQuiz(now);
    for(const [i,pupil]of pupils.entries()){
      const form=BALL_CATALOG.find(b=>b.classId===fixture.profiles[i]&&b.level===fixture.level-1);assert.ok(form,'Legal old catalog form');
      const old=pupil.inventory.slots[0],trait=compatibleTraits(form.classId)[0];
      const build={...initialBuild(),instanceId:old.instanceId,slotId:0,revision:old.revision,packId:'all',level:form.level,best:form.level,ballId:form.id,formId:form.id,classId:form.classId,profileId:form.classId,path:form.path||'fire',element:form.element,classChosen:true,traitId:trait.id,traitPreference:trait.id};
      delete build.tickets;delete build.shields;delete build.funded;
      assert.equal(buildReady(build),true,'Old queue must accept an unchanged legal build');pupil.inventory.slots[0]=build;
      room.ranking.queue(pupil,0);
    }
    room.ranking.matchWaiting();assert.equal(room.ranking.active.size,1);
    const match=[...room.ranking.active.values()][0],initial={frozenBuilds:structuredClone(match.builds),seed:match.seed,matchId:match.id},before=pupils.map(p=>({tickets:p.inventory.tickets,rating:p.rating}));
    let logicalNow=now;
    // Synchronous stepping prevents a wall-clock runner from interleaving. This
    // calls the old recorder on every real tick and the old settlement on done.
    for(let n=0;room.ranking.active.size&&n<500;n++)room.ranking.tick(logicalNow+=100);
    assert.equal(room.ranking.active.size,0,'Old match must naturally finish');
    const record=room.ranking.replay(pupils[0],match.id),final=record.frames.at(-1);
    assert.equal(record.summary.status,'complete');assert.equal(record.snapshot.rulesetVersion,RULESET_VERSION);assert.equal(record.snapshot.contentVersion,CONTENT_VERSION);assert.equal(record.snapshot.economyVersion,ECONOMY_VERSION);
    assert.ok(record.frames.length>2&&record.events.length>0);assert.equal(final.done,true);assert.ok(final.outcome);
    assert.deepEqual(record.snapshot.frozenBuilds,initial.frozenBuilds);assert.equal(record.snapshot.seed,initial.seed);
    for(let i=0;i<record.events.length;i++)assert.equal(record.events[i].seq,i+1,'Original sequence must not lose events');
    const computed=sha(JSON.stringify({frame:final,events:record.events,outcome:final.outcome}));assert.equal(computed,record.finalHash);assert.equal(record.summary.finalHash,computed);
    assert.equal(record.summary.winnerId,final.outcome.winnerId);assert.equal(record.summary.draw,final.outcome.draw);
    const text=JSON.stringify(record);await fs.writeFile(path.join(out,fixture.id+'-original.json'),text);
    records.push({fixture,record,originalSha256:sha(text),serverEvidence:{admission:'Room.startQuiz → RankingSession.queue → matchWaiting → tick → recordEvents/recordFrame → settle → replay',seed:initial.seed,versions:record.snapshot,frameCount:record.frames.length,eventCount:record.events.length,bytes:Buffer.byteLength(text),finalHash:computed,finalTick:final.tick,oldAwakeningEvents:record.events.filter(e=>e.type==='awakening'||e.type.startsWith('awakening-')).length,beforeSettlement:before,afterSettlement:pupils.map(p=>({tickets:p.inventory.tickets,rating:p.rating})),finalState:final.balls.map(b=>({id:b.id,x:b.x,y:b.y,hp:b.hp,alive:b.alive,rank:b.rank})),outcome:final.outcome}});
  }
  await oldApp.close();oldApp=null;return records;
}

try{
  await fs.mkdir(out,{recursive:true});report.sourceBefore=await sourceFingerprint('.');report.baselineBefore=await sourceFingerprint(baselineRoot);
  if(process.env.EXPECTED_SOURCE_SHA)assert.equal(report.sourceBefore.sha256,process.env.EXPECTED_SOURCE_SHA,'Current source differs from requested freeze');
  const records=await oldRecords();
  const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href:'playwright');
  app=createGameServer({production:false,password:'local-replay-compat-current'});await new Promise((resolve,reject)=>{app.server.once('error',reject);app.server.listen(0,'127.0.0.1',resolve);});
  browser=await chromium.launch({headless:true});report.browser=browser.version();report.node=process.version;
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),origin='http://127.0.0.1:'+app.server.address().port;
  page.on('pageerror',e=>report.errors.push(e.stack));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});page.on('websocket',s=>report.errors.push('Read-only replay attempted WebSocket '+s.url()));
  cdp=await page.context().newCDPSession(page);await cdp.send('Profiler.enable');await cdp.send('Profiler.startPreciseCoverage',{callCount:true,detailed:true});
  await page.goto(origin);await page.waitForFunction(()=>typeof window.openForgePractice==='function');
  report.servedSource=[];for(const file of ['replay-lab.js','arena.js']){const actual=await page.evaluate(async file=>(await fetch('/'+file)).text(),file),expected=await fs.readFile('public/'+file,'utf8');assert.equal(actual,expected,'Unmodified current viewer source '+file);report.servedSource.push({file,sha256:sha(actual)});}
  await page.evaluate(async()=>{
    const {ArenaView}=await import('/arena.js'),lab=await import('/replay-lab.js');window.compatLab=lab;window.compatUpdates=[];window.compatView=null;
    const update=ArenaView.prototype.update;ArenaView.prototype.update=function(frame){window.compatView=this;window.compatUpdates.push(structuredClone(frame));return update.call(this,frame);};
    window.compatDialog=document.createElement('dialog');document.body.append(window.compatDialog);
  });
  const coverageBefore=(await cdp.send('Profiler.takePreciseCoverage')).result;
  const simulatorFunctions=coverage=>coverage.filter(s=>s.url===origin+'/packages/sim/arena.js').flatMap(s=>s.functions.filter(f=>['createArena','stepArena'].includes(f.functionName)).map(f=>({url:s.url,function:f.functionName,count:f.ranges[0].count})));
  report.currentSimulatorBefore=simulatorFunctions(coverageBefore);
  for(const name of ['createArena','stepArena']){const rows=report.currentSimulatorBefore.filter(f=>f.function===name);assert.ok(rows.length,'CDP must initially observe the uncalled '+name+' function');assert.ok(rows.every(f=>f.count===0),'Current simulator already ran before playback');}
  // V8 omits an unchanged script in later coverage deltas. The initial snapshot
  // proves both functions are instrumented; absence in the next delta is zero.
  for(const entry of records){
    const inspected=await page.evaluate(async({record})=>{
      const text=JSON.stringify(record);window.compatOriginal=record;window.compatUpdates=[];
      const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const child of Object.values(value))freeze(child);}};freeze(record);
      await window.compatLab.openReplay(window.compatDialog,record,{sound:false,music:false,reduced:true,shake:false});
      const root=window.compatDialog,seek=root.querySelector('[data-replay-seek]');if(root.querySelector('h2').textContent==='원본 재생 불가')throw Error(root.innerText);
      root.querySelector('[data-replay-toggle]').click();
      const indices=[0,Math.floor(record.frames.length/2),record.frames.length-1],snapshots=[];
      for(const i of indices){const expected=record.frames[i],before=window.compatUpdates.length;seek.value=expected.tick;seek.dispatchEvent(new Event('input',{bubbles:true}));const deadline=performance.now()+5000;while(window.compatUpdates.length===before||window.compatUpdates.at(-1)?.tick!==expected.tick){if(performance.now()>deadline)throw Error('Viewer did not read recorded frame '+expected.tick);await new Promise(r=>setTimeout(r,16));}const actual=window.compatUpdates.at(-1),clean=f=>({...f,events:[]});if(JSON.stringify(clean(actual))!==JSON.stringify(clean(expected)))throw Error('Viewer replaced recorded frame '+expected.tick);snapshots.push({index:i,tick:actual.tick,balls:actual.balls.map(b=>({id:b.id,x:b.x,y:b.y,hp:b.hp,alive:b.alive,rank:b.rank})),outcome:actual.outcome});}
      await new Promise(r=>setTimeout(r,160));const final=record.frames.at(-1),view=window.compatView;
      if(view.current?.tick!==final.tick)throw Error('Renderer has not accepted final original frame');
      if(JSON.stringify(view.current.balls)!==JSON.stringify(final.balls)||JSON.stringify(view.current.outcome)!==JSON.stringify(final.outcome))throw Error('Renderer changed final HP, position or outcome');
      if(JSON.stringify(record)!==text)throw Error('Read-only archive was mutated');
      return {title:root.querySelector('h2').textContent,status:root.querySelector('[data-replay-status]').textContent,clock:root.querySelector('[data-replay-time]').textContent,originalUnchanged:true,frozenRecord:true,checkedFrames:snapshots,rendererFinalTick:view.current.tick,rendererOutcome:view.current.outcome,visible:!root.querySelector('canvas').hidden,recordsOnly:true};
    },{record:entry.record});
    assert.equal(inspected.visible,true);assert.equal(inspected.status,entry.record.summary.draw?'무승부':entry.record.summary.reason||'확정 결과');
    assert.equal(inspected.rendererFinalTick,entry.record.frames.at(-1).tick);assert.deepEqual(inspected.rendererOutcome,entry.record.frames.at(-1).outcome);
    const file=entry.fixture.id+'-original-last-frame.png';await page.screenshot({path:path.join(out,file),fullPage:false});report.screenshots.push(file);
    const {record,...details}=entry;report.cases.push({...details,viewer:inspected,screenshot:file});await page.evaluate(()=>window.compatLab.closeLab(window.compatDialog));
  }
  const corrupt=structuredClone(records[0].record);corrupt.frames.at(-1).balls[0].hp+=1;
  report.rejectedCorrupt=await page.evaluate(async record=>{await window.compatLab.openReplay(window.compatDialog,record,{sound:false});const d=window.compatDialog;return{title:d.querySelector('h2').textContent,message:d.querySelector('.sf-note').textContent,canvasHidden:d.querySelector('canvas').hidden,controlsHidden:d.querySelector('.replay-controls').hidden};},corrupt);
  assert.equal(report.rejectedCorrupt.title,'원본 재생 불가');assert.match(report.rejectedCorrupt.message,/무결성/);assert.equal(report.rejectedCorrupt.canvasHidden,true);assert.equal(report.rejectedCorrupt.controlsHidden,true);
  await page.screenshot({path:path.join(out,'corrupt-original-rejected.png'),fullPage:false});report.screenshots.push('corrupt-original-rejected.png');
  report.unavailable=await page.evaluate(async()=>{window.compatLab.closeLab(window.compatDialog);await window.compatLab.openReplay(window.compatDialog,{unavailableReason:'이전 기록에 보존된 전장 상태가 없어 원본을 재생할 수 없습니다.'},{sound:false});const d=window.compatDialog;return{title:d.querySelector('h2').textContent,message:d.querySelector('.sf-note').textContent,canvasHidden:d.querySelector('canvas').hidden};});
  assert.equal(report.unavailable.title,'원본 재생 불가');assert.equal(report.unavailable.canvasHidden,true);
  const coverage=(await cdp.send('Profiler.takePreciseCoverage')).result,delta=simulatorFunctions(coverage);
  report.currentSimulatorCalls=report.currentSimulatorBefore.map(initial=>{const row=delta.find(f=>f.function===initial.function);return{...initial,count:row?.count??0,coverageDelta:row?'explicit function count':'unchanged script omitted by V8; initial function was instrumented'};});
  assert.ok(report.currentSimulatorCalls.every(f=>f.count===0),'Current simulator was invoked while reading old record');
  report.readOnly={currentRooms:app.rooms.size,currentSimulationCalls:0,noWebSocket:!report.errors.some(e=>e.includes('WebSocket')),noRewards:true};assert.equal(app.rooms.size,0);assert.deepEqual(report.errors,[]);checksComplete=true;
}catch(error){report.failure=error.stack;}
finally{
  await browser?.close();await app?.close();await oldApp?.close();
  report.sourceAfter=await sourceFingerprint('.');report.baselineAfter=await sourceFingerprint(baselineRoot);report.sourceStable=report.sourceBefore?.sha256===report.sourceAfter.sha256;report.baselineStable=report.baselineBefore?.sha256===report.baselineAfter.sha256;
  report.finishedAt=new Date().toISOString();report.status=checksComplete&&report.sourceStable&&report.baselineStable&&!report.failure&&!report.errors.length?'PASS':'FAIL';await fs.mkdir(out,{recursive:true});await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));
}
console.log(JSON.stringify({status:report.status,cases:report.cases.length,currentSimulatorCalls:report.currentSimulatorCalls,sourceStable:report.sourceStable,baselineStable:report.baselineStable,failure:report.failure,errors:report.errors,out}));if(report.status!=='PASS')process.exitCode=1;
