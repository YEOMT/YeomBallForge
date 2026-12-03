import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {deflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {createGameServer} from '../apps/server/index.js';
import {encodeReplayFrame,REPLAY_FRAME_ENCODING,validateReplayRecord} from '../packages/replay/frame-codec.js';
import {sourceFingerprint} from './source-fingerprint.mjs';

const out=process.env.REPLAY_LAZY_OUT||'docs/evidence-v2.4/replay-lazy',sha=value=>createHash('sha256').update(value).digest('hex');
const report={startedAt:new Date().toISOString(),status:'RUNNING',checks:[],errors:[],screenshots:[],scope:'Current local replay viewer reads losslessly encoded copies of an actual completed v2.3 server archive. Native browser deflate decoding; delayed transport probes exercise seek/close/replacement races. No new simulator outcome, online rewards, deployment, performance result or 2MiB JavaScript heap claim.',notRun:['Real devices and unsupported old browser installations','Browser allocation profiler; serialized working-byte budget is not JS heap','Production server migration or AWS capacity']};
let app,browser,checksComplete=false;
try{
  await fs.mkdir(out,{recursive:true});report.sourceBefore=await sourceFingerprint('.');
  const original=JSON.parse(await fs.readFile('docs/evidence-v2.4/replay-compat/legacy-lv16-original.json','utf8'));
  const encoded={...original,frameEncoding:REPLAY_FRAME_ENCODING,frames:original.frames.map(f=>encodeReplayFrame(f,text=>deflateSync(text).toString('base64')))};
  const originalHash=sha(JSON.stringify({frame:original.frames.at(-1),events:original.events,outcome:original.frames.at(-1).outcome??undefined}));
  assert.equal(originalHash,original.finalHash);assert.equal(encoded.finalHash,original.finalHash);assert.deepEqual(encoded.events,original.events);
  report.archive={frames:encoded.frames.length,events:encoded.events.length,finalHash:originalHash,...validateReplayRecord(encoded),originalBytes:Buffer.byteLength(JSON.stringify(original)),source:'replay-compat/legacy-lv16-original.json'};
  const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href:'playwright');
  app=createGameServer({password:'local-lazy-replay-check',production:false});await new Promise((resolve,reject)=>{app.server.once('error',reject);app.server.listen(0,'127.0.0.1',resolve);});
  browser=await chromium.launch({headless:true});report.browser=browser.version();report.node=process.version;
  const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'}),origin='http://127.0.0.1:'+app.server.address().port;
  page.on('pageerror',e=>report.errors.push(e.stack));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});
  await page.goto(origin);await page.waitForFunction(()=>typeof window.openForgePractice==='function');
  await page.evaluate(async({encoded,original})=>{
    const api=await import('/replay-lab.js'),{ArenaView}=await import('/arena.js');
    const dialog=document.createElement('dialog');document.body.append(dialog);
    const probe=window.lazyReplay={api,dialog,encoded,original,updates:[],live:new Set(),destroyed:new WeakSet(),view:null,delay:0,inflates:0,maxTimeline:0,maxBeforeDecode:0,latePaints:0,NativeDecompressionStream:window.DecompressionStream};
    const refs=view=>[view.current,view.previous,view.latest,...view.timeline.frames].filter(Boolean);
    const update=ArenaView.prototype.update,destroy=ArenaView.prototype.destroy;
    ArenaView.prototype.update=function(frame){if(this.canvas.closest('dialog')===dialog){if(probe.destroyed.has(this))probe.latePaints++;probe.live.add(this);probe.view=this;probe.updates.push({tick:frame.tick,id:frame.id,at:performance.now()});}const result=update.call(this,frame);if(this.canvas.closest('dialog')===dialog)probe.maxTimeline=Math.max(probe.maxTimeline,new Set(refs(this).map(f=>f.tick)).size);return result;};
    ArenaView.prototype.destroy=function(){probe.live.delete(this);probe.destroyed.add(this);const result=destroy.call(this);if(refs(this).length)throw Error('Destroyed replay retained recorded frames');return result;};
    window.DecompressionStream=class{
      constructor(format){probe.inflates++;probe.maxBeforeDecode=Math.max(probe.maxBeforeDecode,...[...probe.live].map(view=>new Set(refs(view).map(f=>f.tick)).size),0);const native=new probe.NativeDecompressionStream(format),delay=probe.delay;return{writable:native.writable,readable:native.readable.pipeThrough(new TransformStream({async transform(chunk,controller){if(delay)await new Promise(resolve=>setTimeout(resolve,delay));controller.enqueue(chunk);}}))};}
    };
  },{encoded,original});
  const first=await page.evaluate(async()=>{const p=lazyReplay;await p.api.openReplay(p.dialog,p.encoded,{sound:false,reduced:true});p.dialog.querySelector('[data-replay-toggle]').click();return{title:p.dialog.querySelector('h2').textContent,firstTick:p.updates.at(-1)?.tick,inflates:p.inflates,live:p.live.size};});
  assert.match(first.title,/원본 기록 재생/);assert.equal(first.firstTick,original.frames[0].tick);assert.equal(first.live,1);assert.ok(first.inflates<=3&&first.inflates<encoded.frames.length);report.checks.push({name:'native-decoder-opens-only-final-integrity-and-current-frame',status:'PASS',...first});

  const positions=[0,Math.floor(original.frames.length/2),original.frames.length-1];
  for(const index of positions){
    const tick=original.frames[index].tick;
    await page.evaluate(tick=>{const p=lazyReplay,seek=p.dialog.querySelector('[data-replay-seek]');seek.value=tick;seek.dispatchEvent(new Event('input'));},tick);
    await page.waitForFunction(tick=>lazyReplay.view?.current?.tick===tick,tick);
    const actual=await page.evaluate(()=>{const f=lazyReplay.view.current;return{...f,events:[]};});assert.deepEqual(actual,{...original.frames[index],events:[]});
  }
  await page.screenshot({path:path.join(out,'encoded-original-final-frame.png'),fullPage:false});report.screenshots.push('encoded-original-final-frame.png');
  report.checks.push({name:'initial-middle-final-seek-preserves-exact-original-HP-position-outcome',status:'PASS',ticks:positions.map(i=>original.frames[i].tick)});

  const fast=await page.evaluate(async()=>{
    const p=lazyReplay,seek=p.dialog.querySelector('[data-replay-seek]'),send=tick=>{seek.value=tick;seek.dispatchEvent(new Event('input'));};
    p.delay=120;const count=p.inflates,from=p.updates.length;send(p.encoded.frames[10].tick);while(p.inflates===count)await new Promise(r=>setTimeout(r,0));
    send(p.encoded.frames[40].tick);send(p.encoded.frames[20].tick);return{target:p.encoded.frames[20].tick,from};
  });
  await page.waitForFunction(tick=>lazyReplay.view?.current?.tick===tick,fast.target);await page.waitForTimeout(180);
  const fastResult=await page.evaluate(from=>({ticks:lazyReplay.updates.slice(from).map(f=>f.tick),current:lazyReplay.view.current.tick,live:lazyReplay.live.size}),fast.from);
  assert.deepEqual(fastResult.ticks,[fast.target]);assert.equal(fastResult.live,1);report.checks.push({name:'slow-decode-fast-seek-coalesces-only-newest-position',status:'PASS',...fastResult});

  const running=await page.evaluate(async()=>{const p=lazyReplay;p.delay=0;const seek=p.dialog.querySelector('[data-replay-seek]');seek.value=0;seek.dispatchEvent(new Event('input'));p.dialog.querySelector('[data-replay-speed]').value='2';p.dialog.querySelector('[data-replay-speed]').dispatchEvent(new Event('change'));p.dialog.querySelector('[data-replay-toggle]').click();return{from:p.updates.length};});
  await page.waitForTimeout(700);
  const streamed=await page.evaluate(from=>{const p=lazyReplay;p.dialog.querySelector('[data-replay-toggle]').click();return{updates:p.updates.slice(from).map(f=>f.tick),maxTimeline:p.maxTimeline,maxBeforeDecode:p.maxBeforeDecode,rate:p.view.options.playbackRate};},running.from);
  assert.ok(streamed.updates.length>=3);assert.ok(streamed.maxTimeline<=2);assert.ok(streamed.maxBeforeDecode<=1);assert.equal(streamed.rate,2);report.checks.push({name:'forward-playback-decodes-with-at-most-one-old-frame-and-two-view-frames',status:'PASS',...streamed});

  const slowFrom=await page.evaluate(()=>{const p=lazyReplay;p.delay=120;const seek=p.dialog.querySelector('[data-replay-seek]');seek.value=0;seek.dispatchEvent(new Event('input'));p.dialog.querySelector('[data-replay-toggle]').click();return p.updates.length;});
  await page.waitForTimeout(700);
  const slowStream=await page.evaluate(from=>{const p=lazyReplay;p.dialog.querySelector('[data-replay-toggle]').click();return{ticks:p.updates.slice(from).map(f=>f.tick),maxTimeline:p.maxTimeline,maxBeforeDecode:p.maxBeforeDecode};},slowFrom);
  assert.ok(slowStream.ticks.length>=3,'Slow forward decoding must progress, not continually discard every in-flight frame');assert.ok(slowStream.ticks.at(-1)>slowStream.ticks[0]);assert.ok(slowStream.maxTimeline<=2);assert.ok(slowStream.maxBeforeDecode<=1);report.checks.push({name:'slow-forward-decoding-progresses-without-unbounded-request-queue',status:'PASS',...slowStream});

  await page.evaluate(async()=>{const p=lazyReplay;p.delay=120;const count=p.inflates,seek=p.dialog.querySelector('[data-replay-seek]');seek.value=p.encoded.frames[60].tick;seek.dispatchEvent(new Event('input'));while(p.inflates===count)await new Promise(r=>setTimeout(r,0));p.api.closeLab(p.dialog);});
  await page.waitForTimeout(180);assert.deepEqual(await page.evaluate(()=>({open:lazyReplay.dialog.open,live:lazyReplay.live.size,latePaints:lazyReplay.latePaints})),{open:false,live:0,latePaints:0});
  report.checks.push({name:'close-during-decode-discards-result-and-releases-all-view-frames',status:'PASS'});

  await page.evaluate(async()=>{const p=lazyReplay;p.delay=120;const count=p.inflates;p.pending=p.api.openReplay(p.dialog,p.encoded,{sound:false});while(p.inflates===count)await new Promise(r=>setTimeout(r,0));p.api.closeLab(p.dialog);await p.pending;});
  assert.equal(await page.evaluate(()=>lazyReplay.dialog.open),false);report.checks.push({name:'close-during-final-integrity-read-cannot-reopen-dialog',status:'PASS'});
  await page.evaluate(async()=>{const p=lazyReplay;p.delay=120;const count=p.inflates;p.pending=p.api.openReplay(p.dialog,p.encoded,{sound:false});while(p.inflates===count)await new Promise(r=>setTimeout(r,0));await p.api.openDemo(p.dialog,'earth-5-mace',{sound:false,reduced:true});await p.pending;p.delay=0;});
  assert.match(await page.locator('.sf-replay h2').innerText(),/능력 시연/);assert.equal(await page.evaluate(()=>lazyReplay.live.size),1);report.checks.push({name:'new-local-lab-wins-over-older-encoded-integrity-response',status:'PASS'});

  for(const variant of ['corrupt-final-hash','corrupt-first-frame','unsupported-encoding','unsupported-decoder']){
    const rejection=await page.evaluate(async variant=>{
      const p=lazyReplay;p.api.closeLab(p.dialog);const record=structuredClone(p.encoded),decoder=window.DecompressionStream;
      if(variant==='corrupt-final-hash')record.finalHash='f'.repeat(64);
      if(variant==='corrupt-first-frame')record.frames[0].data='AAAA';
      if(variant==='unsupported-encoding')record.frameEncoding='future-unknown';
      if(variant==='unsupported-decoder')window.DecompressionStream=undefined;
      await p.api.openReplay(p.dialog,record,{sound:false});window.DecompressionStream=decoder;
      return{title:p.dialog.querySelector('h2').textContent,note:p.dialog.querySelector('.sf-note').textContent,canvasHidden:p.dialog.querySelector('canvas').hidden,controlsHidden:p.dialog.querySelector('.replay-controls').hidden,live:p.live.size};
    },variant);
    assert.equal(rejection.title,'원본 재생 불가');assert.equal(rejection.canvasHidden,true);assert.equal(rejection.controlsHidden,true);assert.equal(rejection.live,0);assert.ok(rejection.note);report.checks.push({name:variant,status:'PASS',...rejection});
  }
  await page.screenshot({path:path.join(out,'unsupported-decoder-message.png'),fullPage:false});report.screenshots.push('unsupported-decoder-message.png');
  await page.evaluate(async()=>{const p=lazyReplay;await p.api.openReplay(p.dialog,p.original,{sound:false,reduced:true});});
  assert.match(await page.locator('.sf-replay h2').innerText(),/원본 기록 재생/);assert.equal(await page.evaluate(()=>lazyReplay.live.size),1);report.checks.push({name:'old-full-frame-original-remains-readable',status:'PASS'});
  console.log('PASS legacy/lazy13; checking actual generic modal replacement');

  // Exercise the actual SessionUI public entry point and its bankPreview
  // response, not a copied modal implementation or a synthetic close event.
  await page.evaluate(async()=>{
    const p=lazyReplay;p.api.closeLab(p.dialog);const mount=document.createElement('section');document.body.append(mount);
    const {startSession}=await import('/session.js');p.session=await startSession({mount,mode:'create',password:'local-lazy-replay-check',wsUrl:'/ws'});
    const stateDeadline=performance.now()+5000;while(!p.session.room?.runId||p.session.connection.runId!==p.session.room.runId){if(performance.now()>stateDeadline)throw Error('Initial teacher room state not received');await new Promise(r=>setTimeout(r,0));}
    p.session.root.querySelector('dialog').replaceWith(p.dialog);p.audio=await import('/game-audio.js');
    const request=p.session.connection.request.bind(p.session.connection);p.session.connection.request=async(...args)=>{const data=await request(...args);if(args[0]!=='bankPreview')return data;return new Promise(resolve=>{p.releaseBank=()=>resolve(data);});};
    p.bank=p.session.previewBank().catch(error=>{p.bankError=error.message;});const deadline=performance.now()+5000;while(!p.releaseBank){if(p.bankError||performance.now()>deadline)throw Error('Bank fixture did not receive actual response: '+JSON.stringify({error:p.bankError,room:p.session.room?.phase,run:p.session.connection.runId,ready:p.session.connection.ready}));await new Promise(r=>setTimeout(r,0));}
    await p.api.openReplay(p.dialog,p.encoded,{sound:true,music:true,volume:.1,reduced:true});
    const button=document.createElement('button');button.id='lazy-audio-unlock';button.textContent='검사 음향 켜기';button.onclick=()=>p.audio.unlockAudio();p.dialog.querySelector('header').append(button);
  });
  await page.locator('#lazy-audio-unlock').click();await page.waitForTimeout(600);
  const genericActive=await page.evaluate(async()=>{const p=lazyReplay,before=p.audio.audioDiagnostics();p.releaseBank();await p.bank;const count=p.updates.length;await new Promise(r=>setTimeout(r,180));return{title:p.dialog.querySelector('h2').textContent,before,after:p.audio.audioDiagnostics(),live:p.live.size,updatesAfterReplacement:p.updates.length-count,latePaints:p.latePaints};});
  report.genericModalDiagnostic=genericActive;
  assert.equal(genericActive.title,'교사용 문제 미리보기');assert.equal(genericActive.live,0);assert.equal(genericActive.updatesAfterReplacement,0);assert.equal(genericActive.latePaints,0);assert.equal(genericActive.after.owners,0);assert.equal(genericActive.after.nodes,0);assert.equal(genericActive.after.voices,0);report.checks.push({name:'delayed-real-bank-preview-replaces-replay-and-releases-RAF-audio',status:'PASS',...genericActive});

  const genericDecode=await page.evaluate(async()=>{const p=lazyReplay;p.delay=120;const count=p.inflates;p.pending=p.api.openReplay(p.dialog,p.encoded,{sound:false});while(p.inflates===count)await new Promise(r=>setTimeout(r,0));void p.session.modal('복사 안내','<p>공유 주소를 확인하세요.</p>');await p.pending;await new Promise(r=>setTimeout(r,150));return{title:p.dialog.querySelector('h2').textContent,live:p.live.size,latePaints:p.latePaints};});
  assert.deepEqual(genericDecode,{title:'복사 안내',live:0,latePaints:0});report.checks.push({name:'generic-modal-cancels-pending-native-frame-decode',status:'PASS',...genericDecode});

  const genericHash=await page.evaluate(async()=>{
    const p=lazyReplay;p.delay=0;const digest=crypto.subtle.digest.bind(crypto.subtle);let release,started=false;
    crypto.subtle.digest=async(...args)=>{const hash=await digest(...args);started=true;return new Promise(resolve=>{release=()=>resolve(hash);});};
    try{const pending=p.api.openReplay(p.dialog,p.encoded,{sound:false});while(!started)await new Promise(r=>setTimeout(r,0));void p.session.modal('공유 안내','<p>기록을 닫고 안내를 표시합니다.</p>');release();await pending;await new Promise(r=>setTimeout(r,100));return{title:p.dialog.querySelector('h2').textContent,live:p.live.size,latePaints:p.latePaints};}finally{crypto.subtle.digest=digest;}
  });
  assert.deepEqual(genericHash,{title:'공유 안내',live:0,latePaints:0});report.checks.push({name:'generic-modal-wins-over-late-integrity-result',status:'PASS',...genericHash});
  await page.evaluate(()=>lazyReplay.session.dispose(true));
  const cleanup=await page.evaluate(()=>{const p=lazyReplay;p.api.closeLab(p.dialog);return{live:p.live.size,latePaints:p.latePaints,open:p.dialog.open};});assert.deepEqual(cleanup,{live:0,latePaints:0,open:false});report.cleanup=cleanup;
  assert.deepEqual(report.errors,[]);checksComplete=true;
}catch(error){report.failure=error.stack;}
finally{await browser?.close();await app?.close();report.sourceAfter=await sourceFingerprint('.');report.sourceStable=report.sourceBefore?.sha256===report.sourceAfter.sha256;report.finishedAt=new Date().toISOString();report.status=checksComplete&&report.sourceStable&&!report.failure&&!report.errors.length?'PASS':'FAIL';await fs.mkdir(out,{recursive:true});await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));}
console.log(JSON.stringify({status:report.status,checks:report.checks.length,sourceStable:report.sourceStable,failure:report.failure,errors:report.errors,out}));if(report.status!=='PASS')process.exitCode=1;
