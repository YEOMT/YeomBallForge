// npm run build first. Exercise dist under the Pages project prefix without contacting Pages.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {roster} from '../public/visual-map.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch();
const base='http://127.0.0.1/YeomBallForge/',out='docs/evidence-v2.7',video=out+'/video-compare';
const report={browser:browser.version(),base,viewports:[],errors:[],practice:[]};
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
await mkdir(video,{recursive:true});
async function pageFor(failure=false){
  const p=await browser.newPage({viewport:{width:1280,height:900}});
  p.setDefaultTimeout(22000);
  p.on('pageerror',e=>report.errors.push(e.message));
  await p.route('**/*',async route=>{
    const url=route.request().url();
    const rel=decodeURIComponent(url.slice(base.length))||'index.html';
    const file=path.resolve('dist',rel);
    if(!url.startsWith(base)||!file.startsWith(path.resolve('dist')+path.sep)){
      report.errors.push(url);return route.abort();
    }
    if(failure&&/ball_mace_(core|icon)\.png$/.test(rel))return route.fulfill({status:404});
    if(failure&&/ball_moon_(core|icon)\.png$/.test(rel))return route.fulfill({contentType:'image/png',body:'broken'});
    try{await route.fulfill({path:file});}catch(e){report.errors.push(rel+' '+e.code);await route.abort();}
  });
  await p.goto(base);
  return p;
}
async function gallery(){
  const p=await pageFor();
  assert.equal(await p.evaluate(()=>performance.getEntriesByType('resource').filter(e=>e.name.includes('/ball-v27/')).length),0);
  await p.locator('[data-open=art]').click();
  const shelf=p.locator('.art-shelf');
  assert.equal(await shelf.locator('figure').count(),15);
  assert.equal(await shelf.locator('.art-rare figure').count(),3);
  assert.equal(await shelf.locator('[data-action],input,select').count(),0);
  await shelf.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
  assert.deepEqual(await shelf.locator('img').evaluateAll(imgs=>imgs.map(i=>i.src)),roster.map(r=>base+'assets/ball-v27/'+r.card));
  for(const [width,height] of [[1280,720],[1920,1080],[360,800],[390,844],[844,390],[1024,768]]){
    await p.setViewportSize({width,height});
    for(const size of [32,40,48,64]){
      await shelf.locator('[data-size="'+size+'"]').click();
      const good=await shelf.evaluate((el,n)=>el.closest('dialog').scrollWidth<=el.closest('dialog').clientWidth+1&&
        [...el.querySelectorAll('img')].every(img=>{
          const b=img.getBoundingClientRect(),r=img.closest('figure').getBoundingClientRect();
          return Math.abs(b.width-n)<1&&Math.abs(b.height-n)<1&&b.left>=r.left&&b.right<=r.right;
        }),size);
      assert.ok(good,'gallery '+width+' at '+size);
    }
    if(width===1920||width===390){
      if(width===1920&&await shelf.evaluate(el=>el.classList.contains('paper')))await shelf.locator('[data-paper]').click();
      await p.locator('#overlay').evaluate(el=>el.scrollTo(0,0));
      await p.locator('#overlay').screenshot({path:out+'/gallery-'+width+'.png'});
    }
    await shelf.locator('[data-paper]').click();
    report.viewports.push([width,height]);
  }
  // Independently decode all PNGs, including dormant art, only in this QA page.
  report.decoded=await p.evaluate(async rows=>{
    const files=new Set(rows.flatMap(r=>[r.core,r.card,r.icon,...Object.values(r.parts)]));
    const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});
    for(const file of files){
      const img=new Image();img.src='./assets/ball-v27/'+file;
      await img.decode();const n=img.naturalWidth;
      if(n!==img.naturalHeight||n!==(file.startsWith('icon/')?128:256))throw Error(file);
      c.width=c.height=n;ctx.drawImage(img,0,0);
      const pixels=ctx.getImageData(0,0,n,n).data;
      let solid=0;
      for(let i=0;i<n*n;i++)if(pixels[i*4+3]>32){
        solid++;
        if(file.startsWith('core/')&&Math.hypot(i%n+.5-n/2,Math.floor(i/n)+.5-n/2)>n*464/1024+1)throw Error('crop '+file);
      }
      if(!solid||pixels[3])throw Error('alpha '+file);
    }
    return files.size;
  },roster);
  assert.equal(report.decoded,54);
  await p.close();
}
async function practice(failure){
  const p=await pageFor(failure);
  await p.evaluate(async()=>{
    localStorage.setItem('ballforge-prefs',JSON.stringify({sound:true}));
    // Observe the existing audio graph and live canvas, with no microphone or system capture.
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(dst,...rest){
      if(dst===this.context.destination&&!window.tap){
        window.tap=this.context.createMediaStreamDestination();
        connect.call(this,window.tap);
      }
      return connect.call(this,dst,...rest);
    };
    const {ArenaView}=await import('./arena.js');
    const update=ArenaView.prototype.update;
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    window.drawn=new Set();window.hits=new Map();
    CanvasRenderingContext2D.prototype.drawImage=function(img,...rest){
      const res=draw.call(this,img,...rest);
      if(img?.src?.includes('/assets/ball'))drawn.add(img.src.split('/').pop());
      return res;
    };
    ArenaView.prototype.update=function(frame){
      const res=update.call(this,frame);
      window.tick=frame.tick;
      for(const e of frame.events||[])if(e.type==='hit')hits.set(e.seq,[e.tick,e.kind,e.sourceId,e.targetId,e.damage]);
      if(frame.done&&this.finish&&!window.result){
        window.end=this.finish.start;
        window.result={tick:frame.tick,outcome:frame.outcome,hp:frame.balls.map(b=>b.hp),hits:[...hits.values()]};
      }
      return res;
    };
    const text=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(s,...args){
      if(window.end&&s==='내 공 승리')window.titleAt??=performance.now()-end;
      return text.call(this,s,...args);
    };
    new MutationObserver(()=>{if(window.end&&document.querySelector('.practice-result'))window.release??=performance.now()-end;})
      .observe(document.body,{subtree:true,childList:true});
  });
  await p.locator('[data-open=practice]').first().click();
  await p.locator('[data-action=openLab]').click();
  const field=k=>p.locator('[data-practice-setting="'+k+'"]');
  for(const [side,ball] of [['left','earth-3-mace'],['right','blade-3-blade']]){
    await field(side+'Tier').selectOption('3');
    await field(side).selectOption(ball);
    await field(side+'Trait').selectOption('');
  }
  assert.equal(await field('labSeed').inputValue(),'230001');
  await p.locator('.lab-side img').evaluateAll(imgs=>Promise.all(imgs.map(async img=>{
    for(let i=0;i<60&&!img.naturalWidth;i++)await new Promise(requestAnimationFrame);
    await img.decode();
  })));
  const cards=await p.locator('.lab-side img').evaluateAll(imgs=>imgs.map(img=>img.src.split('/').pop()));
  assert.equal(cards.length,2);
  if(failure)assert.deepEqual(cards,['mace.svg','blade.svg']);
  else assert.ok(cards[0].includes('ball_mace_')&&cards[1].includes('ball_moon_'));
  await p.locator('[data-action=labBattle]').click();
  const canvas=p.locator('.practice-broadcast .sf-arena canvas');
  await canvas.waitFor();
  if(!failure){
    await p.waitForFunction(()=>window.tick>=480);
    await canvas.evaluate(c=>{
      const stream=c.captureStream(30);
      stream.addTrack(tap.stream.getAudioTracks()[0]);
      const rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:2200000});
      const chunks=[];
      rec.ondataavailable=e=>chunks.push(e.data);
      const done=new Promise(resolve=>{
        rec.onstop=async()=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));
        };
      });
      window.stopCapture=()=>{rec.stop();return done;};
      rec.start(500);
      window.captureAt=performance.now();
    });
  }
  await p.waitForFunction(()=>window.result);
  if(!failure){
    for(const [key,at] of [['crack',160],['split',480],['victory',1770]]){
      await p.waitForFunction(age=>performance.now()-window.end>=age,at);
      const data=await canvas.evaluate(c=>c.toDataURL('image/png').split(',')[1]);
      await writeFile(video+'/'+key+'.png',Buffer.from(data,'base64'));
    }
    await p.waitForFunction(()=>performance.now()-window.end>=4390);
    const data=await p.evaluate(()=>stopCapture());
    await writeFile('artifacts/v27-practice.webm',Buffer.from(data,'base64'));
  }
  await p.locator('.practice-result').waitFor();
  const state=await p.evaluate(async()=>({
    result,drawn:[...drawn],toKOms:window.captureAt?Math.round(end-captureAt):null,
    titleMs:Math.round(window.titleAt),releaseMs:Math.round(window.release),
    loader:(await import('./visual-assets.js')).assetLoadStats()
  }));
  const winner=p.locator('.practice-result img').first();
  await winner.evaluate(img=>img.decode());
  state.card=await winner.evaluate(img=>img.src.split('/').pop());
  assert.equal(state.card,failure?'mace.svg':'ball_mace_core.png');
  for(const name of failure?['mace.svg','blade.svg']:['ball_mace_core.png','ball_moon_core.png'])assert.ok(state.drawn.includes(name),name);
  assert.equal(state.loader.failed,failure?2:0);
  // The fade starts at 1270 ms and reaches full opacity at 1500 ms.
  console.log({failure,title:state.titleMs,release:state.releaseMs});
  assert.ok(state.titleMs>=1260&&state.titleMs<=1510);
  assert.ok(state.releaseMs>=4500&&state.releaseMs<5100);
  assert.equal(state.result.tick,942);
  assert.ok(state.result.hits.length>1);
  const {hits,...summary}=state.result;
  report.practice.push({...state,cards,failure,result:{...summary,hits:hits.length,hitHash:sha(hits)}});
  await p.close();
}
try{
  await gallery();
  await practice(false);
  await practice(true);
  assert.deepEqual(report.practice[0].result,report.practice[1].result);
  assert.deepEqual(report.errors,[]);
  report.status='PASS';
  console.log(JSON.stringify(report));
}finally{
  await browser.close();
  await writeFile(out+'/art-browser.json',JSON.stringify(report,null,2)+'\n');
}
