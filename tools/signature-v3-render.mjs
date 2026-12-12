import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const out='docs/evidence-v3.2/';
const gallery=process.argv.includes('--gallery');
await mkdir(out,{recursive:true});
const ids=Object.keys(SIGNATURE_CLASSES);
const report={errors:[],samples:[],benchmarks:[]};
function match(level,i,seed,target,picks=['a','bca'],zones=['b','a']){
  const pair=[ids[i],ids[i]==='gomu_pirate'?'muhahan':ids[(i+5)%ids.length]];
  const players=pair.map((c,k)=>({...signaturePreset(c,level-1,picks[k],zones[k]),id:k?'B':'A',name:k?'여울':'하늘'}));
  const a=createArena(players,{id:'demo-'+seed,seed,outcomePolicy:'ranking'});
  const frames=[arenaSnapshot(a)];
  let batch=[],first;
  while(!a.done){
    stepArena(a);batch.push(...a.tickEvents);
    if(!first&&a.tickEvents.some(e=>e.type==='signature'&&e.kind==='augment'))first=a.tick;
    if(a.tick%6===0||a.done){
      frames.push({...arenaSnapshot(a),events:batch});batch=[];
    }
  }
  const index=Math.min(frames.length-2,Math.ceil((target||first||120)/6)+1);
  report.samples.push({pair,picks,zones,seed,level,tick:frames[index].tick,firstAugment:first,final:a.tick,reason:a.outcome.reason,winner:a.outcome.winnerId});
  return {frames,index,level,seed};
}
const sheet=[match(3,0,35200),match(9,7,35201,136),match(16,3,35202,229),match(20,2,31020,70)];
const movie=match(20,ids.indexOf('gomu_pirate'),32508,72,['a','b'],['a','b']);
assert.equal(movie.frames.at(-1).outcome.reason,'ko');
const all=ids.map((_,i)=>match(20,i,31000+i*10,192));
const app=createGameServer({production:false,origins:[]});
await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||undefined});
report.browser=browser.version();
async function page(width,height){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  p.on('pageerror',e=>report.errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)report.errors.push([r.status(),new URL(r.url()).pathname]);});
  await p.goto('http://127.0.0.1:'+app.server.address().port+'/health');
  await p.evaluate(async()=>{
    document.body.innerHTML='';
    document.body.style.cssText='margin:0;background:#101c2c;color:#eff7ff;font:bold 16px system-ui';
    const [{ArenaView},assets,audio]=await Promise.all([import('/arena.js'),import('/visual-assets.js'),import('/game-audio.js')]);
    window.qa={assets,audio,views:[],setup:(width,height,mode='normal',label='')=>{
      const el=document.createElement('section'),canvas=document.createElement('canvas');
      if(label){
        const title=document.createElement('div');title.textContent=label;
        title.style.cssText='height:38px;line-height:38px;letter-spacing:0.5px';
        el.append(title);
      }
      canvas.style.cssText='display:block;width:'+width+'px;height:'+height+'px';
      el.append(canvas);document.body.append(el);
      return new ArenaView(canvas,{sound:false,low:mode==='low',reduced:mode==='reduced'});
    }};
  });
  return p;
}
async function capture(name,items,cols,w,h){
  const p=await page((w+12)*cols+12,Math.ceil(items.length/cols)*(h+50)+12);
  await p.evaluate(({items,cols,w,h})=>{
    document.body.style.cssText+=';display:grid;grid-template-columns:repeat('+cols+',1fr);padding:12px;gap:12px';
    for(const {prior,frame,label,age} of items){
      const v=qa.setup(w,h,'normal',label);cancelAnimationFrame(v.frameId);
      const stamp=performance.now();
      const draw=t=>{v.frame(t);cancelAnimationFrame(v.frameId);};
      v.update(prior);draw(stamp-100);v.update(frame);draw(age?v.finish.start:stamp);
      qa.views.push({v,draw:()=>draw(age?v.finish.start+age:stamp)});
    }
  },{items,cols,w,h});
  await p.waitForLoadState('networkidle');
  for(let i=0;i<3;i++){
    await p.waitForFunction(()=>qa.assets.assetLoadStats().pending===0);
    await p.evaluate(()=>qa.views.forEach(({draw})=>draw()));
  }
  const state=await p.evaluate(()=>({assets:qa.assets.assetLoadStats(),ticks:qa.views.map(({v})=>v.current?.tick)}));
  assert.deepEqual(state.ticks,items.map(x=>x.frame.tick));
  report[name]=state;
  await p.screenshot({path:out+name+'.png',fullPage:true});
  await p.close();
}
function tile({level,frames,index,seed}){
  const frame=frames[index];
  return {prior:frames[index-1],frame,label:'Lv.'+level+'   /   '+frame.balls.map(b=>b.ballName).join('  ×  ')+'   ·   '+frame.tick+'t'};
}
async function live(mode,width,height){
  const p=await page(width,height);
  const frames=mode==='normal'?movie.frames:movie.frames.slice(0,46);
  const stats=await p.evaluate(async({frames,mode,width,height})=>{
    const v=qa.setup(width,height,mode);
    cancelAnimationFrame(v.frameId);
    v.update(frames[0]);v.frame(performance.now());cancelAnimationFrame(v.frameId);
    await qa.assets.preloadVisuals(v.latest.balls);
    const chunks=[];
    let rec,done,stream;
    if(mode==='normal'){
      stream=v.canvas.captureStream(30);
      rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:2300000});
      rec.ondataavailable=e=>chunks.push(e.data);
      done=new Promise(r=>rec.onstop=r);
      rec.start();
    }
    const draw=[],delta=[];
    let last,start,index=1,peak=0,resumed=false;
    const original=v.frame.bind(v);
    await new Promise((resolve,reject)=>{
      v.frame=now=>{
        try{
          start??=now;
          while(index<frames.length&&frames[index].tick*1000/60<=now-start)v.update(frames[index++]);
          if(!resumed&&mode!=='normal'&&now-start>=1100){
            Object.defineProperty(document,'hidden',{value:true,configurable:true});
            document.dispatchEvent(new Event('visibilitychange'));
            delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));resumed=true;
          }
          const t=performance.now();original(now);
          if(last&&now-start>250){
            delta.push(now-last);draw.push(performance.now()-t);
          }
          last=now;peak=Math.max(peak,v.fx.length);
          if(index===frames.length&&v.current?.tick===frames.at(-1).tick&&(!v.finish||now-v.finish.start>=4600)){
            cancelAnimationFrame(v.frameId);resolve();
          }
          if(now-start>50000)throw Error('End presentation timeout');
        }catch(e){reject(e);}
      };
      requestAnimationFrame(t=>v.frame(t));
    });
    if(rec){
      rec.stop();await done;stream.getTracks().forEach(t=>t.stop());
      qa.clip=await new Promise(resolve=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));
      });
    }
    const p95=arr=>arr.sort((a,b)=>a-b)[Math.floor(.95*arr.length)];
    const finishMs=v.finish?Math.round(last-v.finish.start):0;
    v.destroy();
    const {owners,nodes,voices}=qa.audio.audioDiagnostics();
    return {mode,width,height,resumed,finishMs,frames:delta.length,peak,
      fps:+(1000*delta.length/delta.reduce((a,b)=>a+b,0)).toFixed(2),p95draw:+p95(draw).toFixed(2),p95interval:+p95(delta).toFixed(2),
      remaining:[v.fx.length,v.motionTrails.size,owners,nodes,voices]};
  },{frames,mode,width,height});
  if(mode==='normal'){
    const bytes=Buffer.from(await p.evaluate(()=>qa.clip),'base64');
    assert.ok(bytes.length>50000);
    await writeFile(out+'combat.webm',bytes);
    report.video={seed:movie.seed,bytes:bytes.length,muted:true};
  }
  await p.close();
  console.log(stats);report.benchmarks.push(stats);
  assert.deepEqual(stats.remaining,[0,0,0,0,0]);
}
async function parity(){
  const frames=movie.frames, end=frames.at(-1);
  const damage=frames=>frames.flatMap(f=>f.events||[]).filter(e=>e.type==='hit'&&e.damage>0)
    .map(e=>[e.tick,e.sourceId,e.targetId,e.abilityId??null,e.damage]);
  const ledger=damage(frames);
  const target={tick:end.tick,hp:end.balls.map(b=>b.hp),winner:end.outcome.winnerId,ledger};
  report.parity=[];
  for(const mode of ['normal','low','reduced','off','missing']){
    const p=await page(390,484);
    if(mode==='missing')await p.route('**/assets/ball-v32/**/*.png',r=>r.abort('failed'));
    const result=await p.evaluate(async ({frames,mode})=>{
      const v=qa.setup(390,484,mode);
      if(mode==='off')v.setOptions({effects:false,shake:false,reduced:true,low:true});
      cancelAnimationFrame(v.frameId);
      v.update(frames[0]);
      await qa.assets.preloadVisuals(v.latest.balls);
      const values=[];
      const t=performance.now();
      for(const f of frames){
        if(f.tick)v.update(f);
        v.frame(f.done?v.finish.start+200:t+f.tick*1000/60);
        cancelAnimationFrame(v.frameId);
        values.push(...(v.latest.events||[]).filter(e=>e.type==='hit'&&e.damage>0)
          .map(e=>[e.tick,e.sourceId,e.targetId,e.abilityId??null,e.damage]));
      }
      const out={tick:v.current.tick,hp:v.current.balls.map(b=>b.hp),winner:v.current.outcome.winnerId,ledger:values};
      v.destroy();
      return out;
    },{frames,mode});
    assert.deepEqual(result,target);
    await p.waitForFunction(()=>qa.assets.assetLoadStats().pending===0);
    const assets=await p.evaluate(()=>qa.assets.assetLoadStats());
    if(mode==='missing')assert.ok(assets.failed>0);
    else assert.equal(assets.failed,0);
    report.parity.push({...result,mode,ledger:result.ledger.length,assets});
    await p.close();
  }
  report.damageLedger=ledger;
}
try{
  if(gallery){
    const {showcase}=await import('./signature-v32-showcase.mjs');
    await showcase(page,capture);
  }else{
  await parity();
  const both=movie.frames.findIndex(frame=>frame.balls.every(b=>b.signature.zone));
  const cast=movie.frames.findIndex(frame=>frame.balls.every(b=>b.signature.releasedAt>0&&frame.tick-b.signature.releasedAt<25));
  assert.ok(both>0&&cast>0);
  await capture('simultaneous',[both,cast].map(index=>tile({...movie,index})),2,502,553);
  await capture('progression',sheet.map(tile),2,502,553);
  await capture('fighters',all.map(tile),3,390,450);
  await capture('finish',[475,1500,4400].map((age,i)=>({age,prior:movie.frames.at(-2),frame:movie.frames.at(-1),
    label:['KO   /   475 ms','승자   /   1,500 ms','승자   /   4,400 ms'][i]})),3,390,450);
  await live('normal',640,720);
  await live('low',390,484);
  await live('reduced',360,458);
  }
  assert.deepEqual(report.errors,[]);
}finally{
  await writeFile(out+(gallery?'gallery-render.json':'render.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();await app.close();
}
