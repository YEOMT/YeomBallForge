// Local-only Chromium checks. Page routes never leave the checkout.
// Usage: node tools/signature-v33-render.mjs [--type]
// For before/after, unpack commit 09906d5 into V33_BASE or artifacts/v33-base.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch();
const out='docs/evidence-v3.3/';
const baseline=resolve(process.env.V33_BASE||'artifacts/v33-base');
const report={browser:browser.version(),errors:[],modes:[],captures:[]};
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const viewports=[[360,800],[390,844],[844,390],[1280,720],[1920,1080]];
await mkdir(out+'impact',{recursive:true});

async function open(width,height,{old=false,missing=false,dpr=1}={}){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr});
  p.on('pageerror',e=>report.errors.push(e.message));
  const root=old?baseline:process.cwd();
  await p.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.hostname!=='impact.invalid')return route.abort();
    const name=u.pathname;
    if(missing&&name.endsWith('LilitaOne-Regular.ttf'))return route.abort('failed');
    if(name==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8">'+
      '<link rel="stylesheet" href="/style.css">'+(old?'':'<link rel="stylesheet" href="/impact-v33.css">')+
      '<style>body{margin:0;background:#101c2c}canvas{display:block}</style><canvas></canvas>'});
    const path=resolve(root,name.startsWith('/packages/')?'.'+name:'public'+name);
    if(!path.startsWith(root+sep))return route.abort();
    try{await route.fulfill({path});}catch{report.errors.push(name);await route.abort();}
  });
  await p.goto('https://impact.invalid/');
  const loaded=await p.evaluate(async ({old,width,height})=>{
    const [renderer,assets,feedback,ink,audio]=await Promise.all([
      import('/arena.js'),import('/visual-assets.js'),import('/combat-feedback.js'),old?null:import('/damage-ink.js'),import('/game-audio.js')
    ]);
    const canvas=document.querySelector('canvas');
    canvas.style.cssText='width:'+width+'px;height:'+height+'px';
    window.qa={renderer,assets,feedback,ink,audio,canvas,start:options=>{
      const v=new renderer.ArenaView(canvas,options);
      cancelAnimationFrame(v.frameId);
      return v;
    }};
    return old?null:await ink.digitsReady;
  },{old,width,height});
  assert.equal(loaded,old?null:!missing);
  return p;
}

async function compareFaces(){
  const p=await open(1080,496);
  report.fonts=await p.evaluate(async()=>{
    const {canvas,feedback,ink}=qa;
    const barlow=await document.fonts.load('italic 800 32px "Barlow Condensed"','0123456789');
    if(barlow.length!==1)throw Error('Barlow not available');
    canvas.width=1080;canvas.height=496;
    const c=canvas.getContext('2d');
    c.fillStyle='#101c2c';c.fillRect(0,0,1080,496);
    c.fillStyle='#fff';c.font='800 22px system-ui';c.fillText('체력 400 기준 · 실제 피해 비율별 숫자 시안',28,40);
    c.fillStyle='#c3f665';c.font='700 16px system-ui';c.fillText('BALL FORGE    /    3.3',869,39);
    const rows=[
      ['Lilita One',undefined],['Barlow Condensed','italic 800 {size}px "Barlow Condensed", sans-serif'],
      ['글꼴 로드 실패 시','900 {size}px "Arial Black","Segoe UI",sans-serif']
    ];
    const metrics=[];
    for(const [i,[name,face]] of rows.entries()){
      const y=82+i*110;
      c.fillStyle='#f3f7fc';c.fillRect(16,y,1048,104);
      c.fillStyle='#263b53';c.textAlign='left';c.font='800 16px system-ui';c.fillText(name,32,y+48);
      c.fillStyle='#617189';c.font='600 13px system-ui';c.fillText(['Regular','ExtraBold Italic','시스템 글꼴'][i],32,y+70);
      c.textAlign='center';
      const rects=[];
      for(const [j,n] of [4,10,28,48,78].entries()){
        const label=feedback.damageNumber({type:'hit',damage:n,initialMaxHp:400},{abilityRevision:4});
        const box=ink.labelSprite(label,1,face),x=[274,405,545,710,932][j];
        c.drawImage(box.canvas,Math.round(x-box.width/2),Math.round(y+(104-box.height)/2));
        rects.push({n,size:label.size,width:box.width,height:box.height});
        if(!i){c.fillStyle='#adc6df';c.font='700 14px system-ui';c.fillText(['잔타 1%','보통 2.5%','강타 7%','폭발 12%','결정타 19.5%'][j],x,70);}
      }
      metrics.push({name,rects});
    }
    const variants=[{type:'block',blocked:11},{type:'heal',healing:3.5},{type:'block',kind:'absorb',blocked:18},
      {type:'hit',damage:.6,kind:'burn'},{type:'hit',damage:28.6}];
    c.fillStyle='#e5efff';c.textAlign='left';c.font='700 15px system-ui';c.fillText('방어 · 회복 · 흡수 · 지속 피해 · 강타',28,461);
    for(const [i,e] of variants.entries()){
      const box=ink.labelSprite(feedback.damageNumber(e,{abilityRevision:4,initialMaxHp:400}));
      c.drawImage(box.canvas,Math.round(396+i*143-box.width/2),Math.round(454-box.height/2));
    }
    return metrics;
  });
  await p.screenshot({path:out+'impact/fonts.png'});
  await p.close();
}
const seed=33002;
const builds=[['cue_master','c','b'],['gomu_pirate','abc','a']];
async function duel(old=false){
  const asset=file=>import(pathToFileURL(resolve(baseline,file)).href);
  const sim=old?await asset('packages/sim/arena.js'):{createArena,stepArena,arenaSnapshot};
  const {signaturePreset:preset}=old?await asset('packages/content/signature-build.js'):{signaturePreset};
  const players=builds.map(([job,picks,zone],i)=>({...preset(job,19,picks,zone),id:i?'B':'A',name:i?'여울':'하늘'}));
  const a=sim.createArena(players,{id:'impact',seed,outcomePolicy:'ranking'});
  const frames=[sim.arenaSnapshot(a)];
  let events=[];
  while(!a.done){
    sim.stepArena(a);events.push(...a.tickEvents);
    if(a.tick%6===0||a.done){frames.push({...sim.arenaSnapshot(a),events});events=[];}
  }
  return JSON.parse(JSON.stringify(frames));
}

function summary(frames){
  const events=frames.flatMap(f=>f.events||[]);
  const end=frames.at(-1),hits=events.filter(e=>e.type==='hit'&&e.damage>0);
  const strongest=hits.reduce((x,y)=>y.damage>x.damage?y:x);
  return {winner:end.outcome.winnerId,reason:end.outcome.reason,tick:end.tick,hp:end.balls.map(b=>b.hp),
    events:events.length,hits:hits.length,strongest,frames:frames.length,frameHash:sha(frames),eventHash:sha(events),ledgerHash:sha(hits)};
}

async function stills(frames,width,height,{old=false,missing=false,reduced=false,low=false,dpr=1}={}){
  const name=old?'before':missing?'fallback':String(width);
  const p=await open(width,height,{old,missing,dpr});
  const result=summary(frames);
  const index=frames.findIndex(f=>f.events.some(e=>e.seq===result.strongest.seq));
  assert.ok(index>0);
  const scenes=[
    {name:'hit',prior:frames[index-1],frame:frames[index]},
    {name:'winner',prior:frames.at(-2),frame:frames.at(-1),age:1800}
  ];
  if(width===390&&!missing)scenes.push({name:'ko',prior:frames.at(-2),frame:frames.at(-1),age:475});
  for(const item of scenes){
    const state=await p.evaluate(async ({prior,frame,age,low,reduced})=>{
      const v=qa.start({sound:false,low,reduced}),draw=stamp=>{v.frame(stamp);cancelAnimationFrame(v.frameId);};
      v.update(prior);await qa.assets.preloadVisuals(v.latest.balls);
      const now=performance.now();
      draw(now-100);v.update(frame);
      const names=[];
      const text=v.ctx.fillText.bind(v.ctx);
      v.ctx.fillText=(s,...args)=>{names.push(s);text(s,...args);};
      draw(age?v.finish.start+age:now);
      const data={tick:v.current.tick,names,diagnostics:qa.renderer.renderDiagnostics()};
      v.ctx.fillText=text;v.destroy();
      return data;
    },{...item,low,reduced});
    assert.equal(state.tick,item.frame.tick);
    if(!old){
      for(const b of item.frame.balls)assert.ok(state.names.includes(b.ballName),b.ballName);
      if(item.name==='winner'){
        const winner=item.frame.balls.find(b=>b.id===result.winner);
        assert.ok(state.names.includes(winner.ballName+' 승리!'));
        assert.ok(state.names.includes('플레이어 · '+winner.name));
      }
    }
    report.captures.push({name,scene:item.name,width,height,dpr,low,reduced,...state});
    await p.screenshot({path:out+'impact/'+item.name+'-'+name+'.png'});
  }
  await p.close();
}

async function replay(frames,mode){
  const missing=mode==='missing';
  const p=await open(390,484,{missing,dpr:mode==='normal'?2:1});
  const result=await p.evaluate(async({frames,mode})=>{
    const v=qa.start({replay:true,low:mode==='low',reduced:mode==='reduced',sound:mode!=='mute'});
    const accepted=[],original=v.accept.bind(v);
    v.accept=(f,t)=>{
      // Only the art revision on each ball is presentation-local.
      accepted.push({...f,balls:f.balls.map(({abilityRevision,...b})=>b)});
      return original(f,t);
    };
    let peak=0,at=performance.now(),outside=0,visible=0;
    const sprites=new WeakSet();
    const fill=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){
      if(this.canvas!==v.canvas&&/^[+−]\d/.test(text))sprites.add(this.canvas);
      return fill.call(this,text,...args);
    };
    const draw=v.ctx.drawImage.bind(v.ctx);
    v.ctx.drawImage=(img,...args)=>{
      if(sprites.has(img)){
        const [x,y,w,h]=args;
        if(x<0||y<97||x+w>390||y+h>484)outside++;
        visible++;
      }
      draw(img,...args);
    };
    for(const frame of frames){
      v.update(frame);
      if(frame.tick===0)await qa.assets.preloadVisuals(v.latest.balls);
      // Hold every supplied snapshot until it has really been committed.
      for(let n=0;n<5;n++){
        at+=100;v.frame(at);cancelAnimationFrame(v.frameId);
        peak=Math.max(peak,v.fx.length);
        if(v.current.tick===frame.tick)break;
      }
    }
    CanvasRenderingContext2D.prototype.fillText=fill;
    const finalTick=v.current.tick;
    v.destroy();
    const {owners,nodes,voices}=qa.audio.audioDiagnostics();
    return {accepted,finalTick,visible,outside,peak,remaining:[owners,nodes,voices,v.fx.length,v.motionTrails.size],
      diagnostics:qa.renderer.renderDiagnostics()};
  },{frames,mode});
  const {accepted,...metrics}=result,verdict=summary(accepted);
  assert.deepEqual(verdict,summary(frames));
  assert.equal(metrics.finalTick,verdict.tick);
  assert.equal(metrics.outside,0);
  assert.ok(metrics.visible>0);
  assert.ok(metrics.peak<=(mode==='low'?24:96));
  assert.ok(metrics.diagnostics.damageLabels<=96);
  assert.deepEqual(metrics.remaining,[0,0,0,0,0]);
  await p.close();
  report.modes.push({mode,...metrics,...verdict});
}

async function video(frames){
  const p=await open(640,720);
  const {url,...data}=await p.evaluate(async frames=>{
    const v=qa.start({sound:false});
    v.update(frames[0]);await qa.assets.preloadVisuals(v.latest.balls);
    v.frame(performance.now());cancelAnimationFrame(v.frameId);
    const chunks=[],stream=v.canvas.captureStream(30);
    const rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:3000000});
    const stopped=new Promise(resolve=>rec.onstop=resolve);
    rec.ondataavailable=e=>chunks.push(e.data);
    rec.start();
    const draws=[],intervals=[];
    let i=1,start,previous;
    await new Promise((resolve,reject)=>{
      function step(now){
        try{
          start??=now;
          while(i<frames.length&&frames[i].tick*1000/60<=now-start)v.update(frames[i++]);
          const stamp=performance.now();
          v.frame(now);cancelAnimationFrame(v.frameId);
          if(previous!==undefined){intervals.push(now-previous);draws.push(performance.now()-stamp);}
          previous=now;
          if(v.finish&&now-v.finish.start>4550)return resolve();
          if(now-start>50000)throw Error('capture timed out');
          requestAnimationFrame(step);
        }catch(e){reject(e);}
      }
      requestAnimationFrame(step);
    });
    const finalTick=v.current.tick,finishMs=Math.round(previous-v.finish.start);
    v.destroy();rec.stop();await stopped;stream.getTracks().forEach(t=>t.stop());
    const blob=new Blob(chunks,{type:'video/webm'});
    const player=document.createElement('video');
    player.muted=true;player.src=URL.createObjectURL(blob);player.playbackRate=3;
    await new Promise((resolve,reject)=>{
      player.onended=resolve;player.onerror=()=>reject(Error('video decode failed'));player.play().catch(reject);
    });
    URL.revokeObjectURL(player.src);
    const url=await new Promise(resolve=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(blob);
    });
    const p95=values=>+values.sort((a,b)=>a-b)[Math.floor(values.length*.95)].toFixed(2);
    return {url,finalTick,finishMs,width:player.videoWidth,height:player.videoHeight,muted:true,
      frames:player.getVideoPlaybackQuality().totalVideoFrames,seconds:+player.currentTime.toFixed(2),
      p95DispatchMs:p95(draws),p95IntervalMs:p95(intervals),fps:+(1000*draws.length/(previous-start)).toFixed(2)};
  },frames);
  assert.equal(data.finalTick,frames.at(-1).tick);
  assert.ok(data.frames>100&&data.seconds>frames.at(-1).tick/60+4);
  const bytes=Buffer.from(url,'base64');
  await writeFile(out+'combat.webm',bytes);
  report.video={...data,bytes:bytes.length};
  await p.close();
}

async function run(){
  const current=await duel(),old=await duel(true);
  report.match={seed,builds,prior:summary(old),current:summary(current)};
  assert.equal(report.match.current.reason,'ko');
  assert.equal(report.match.current.winner,'A');
  await stills(old,390,844,{old:true});
  for(const [w,h] of viewports)await stills(current,w,h,{dpr:w===390?2:1});
  await stills(current,360,800,{missing:true,low:true,reduced:true});
  console.log('captures',report.captures.length);
  for(const mode of ['normal','low','reduced','mute','missing'])await replay(current,mode);
  console.log('replay modes',report.modes.length);
  await video(current);
  console.log('video',report.video);
}
async function performanceSample(frames,width,height,{old=false,low=false}={}){
  const p=await open(width,height,{old});
  const data=await p.evaluate(async ({frames,low})=>{
    const v=qa.start({sound:false,low});
    v.update(frames[0]);await qa.assets.preloadVisuals(v.latest.balls);
    const intervals=[],dispatch=[];
    let start,previous,index=1,peakBytes=0,peakFrames=0;
    await new Promise((resolve,reject)=>{
      function draw(now){
        try{
          start??=now;
          while(index<frames.length&&frames[index].tick*1000/60<=now-start)v.update(frames[index++]);
          const t=performance.now();v.frame(now);cancelAnimationFrame(v.frameId);
          if(now-start>=500){intervals.push(now-previous);dispatch.push(performance.now()-t);}
          peakBytes=Math.max(peakBytes,qa.ink?.labelBytes()||0);
          peakFrames=Math.max(peakFrames,v.timeline.frames.length);
          previous=now;
          if(now-start>=6500)return resolve();
          requestAnimationFrame(draw);
        }catch(e){reject(e);}
      }
      requestAnimationFrame(draw);
    });
    v.destroy();
    const p95=values=>+values.sort((a,b)=>a-b)[Math.floor(values.length*.95)].toFixed(2);
    return {fps:+(1000*intervals.length/intervals.reduce((a,b)=>a+b,0)).toFixed(2),
      n:intervals.length,p95IntervalMs:p95(intervals),p95DispatchMs:p95(dispatch),peakFrames,
      peakRgbaBytes:qa.ink?peakBytes:null,limitRgbaBytes:qa.ink?.LABEL_BYTES??null,
      diagnostics:qa.renderer.renderDiagnostics()};
  },{frames,low});
  assert.ok(data.peakFrames<=64&&data.diagnostics.damageLabels<=96);
  if(!old)assert.ok(data.peakRgbaBytes>0&&data.peakRgbaBytes<=data.limitRgbaBytes);
  await p.close();
  return {version:old?'3.2':'3.3',width,height,low,...data};
}
async function benchmark(){
  const current=await duel(),old=await duel(true);
  const samples=[];
  for(const [w,h,options] of [[640,720,{old:true}],[640,720,{}],[390,484,{}],[390,484,{low:true}]]){
    const sample=await performanceSample(options.old?old:current,w,h,options);
    console.log(sample.version,w,sample.low,sample.fps);
    samples.push(sample);
  }
  await writeFile(out+'impact-perf.json',JSON.stringify({browser:browser.version(),seed,builds,
    scope:'Muted Chromium, local files and preloaded cores, DPR 1, no capture, 0.5s warmup + 6s, one run per configuration. Each version uses its own authoritative recording.',samples},null,2)+'\n');
}
const perf=process.argv.includes('--perf'),fonts=process.argv.includes('--type');
try{
  if(perf)await benchmark();
  else{
    await compareFaces();
    if(!fonts)await run();
  }
  assert.deepEqual(report.errors,[]);
}finally{
  if(!perf&&!fonts)await writeFile(out+'impact.json',JSON.stringify(report,null,2)+'\n');
  await browser.close();
}
