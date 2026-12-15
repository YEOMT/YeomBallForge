// Local simulation, unmodified 10Hz server snapshots on an isolated ArenaView replay clock.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.9.5/rail-ui';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID(),game=createGameServer({production:false,origins:[],password});
const pure='sig_pure_basic';
await mkdir(out,{recursive:true});
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/',ws=base.replace('http:','ws:')+'ws';
const report={engine,version:browser.version(),errors:[]};

async function page(width,height,path=''){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:width<900?2:1,
    isMobile:width<900,hasTouch:width<=1024,serviceWorkers:'block'});
  p.setDefaultTimeout(18000);
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,200)));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
  await p.addInitScript(()=>localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false})));
  await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());await p.goto(base+path);return p;
}


// Mux local WebCodecs frames, without changing the live view or the client bundle.
try{
  for(const level of [9,16,20]){
    const fights=[];
    let total=0;
    for(let seed=395000;total<1900&&seed<395100;seed++){
      const players=['sig_rail',pure].map((job,i)=>({...signaturePreset(job,level-1,'abc','b'),id:i?'e':'p',name:i?'한빛':'별빛'}));
      const a=createArena(players,{seed,id:'duel-'+seed}),frames=[arenaSnapshot(a)],notes=[];
      while(!a.done){
        stepArena(a);
        if(a.tick%6===0||a.done)frames.push(arenaSnapshot(a));
        for(const e of a.tickEvents)if(e.kind?.startsWith('rail-'))notes.push({kind:e.kind,tick:a.tick});
      }
      if(!notes.some(e=>e.kind==='rail-ram'&&e.tick<450))continue;
      fights.push({seed,frames,notes});total+=a.tick;
    }
    const p=await page(1024,800);
    await p.addScriptTag({path:process.env.WEBM_MUXER});
    const {data,poster,ticks}=await p.evaluate(async fights=>{
      const {ArenaView}=await import('./arena.js'),{preloadVisuals}=await import('./visual-assets.js');
      const {Muxer,ArrayBufferTarget}=WebMMuxer;
      const canvas=document.createElement('canvas'),film=document.createElement('canvas');
      film.width=560;film.height=648;
      document.body.replaceChildren(canvas);
      canvas.style.cssText='display:block;width:560px;height:648px';
      const ctx=film.getContext('2d'),target=new ArrayBufferTarget(),fps=24;
      const mux=new Muxer({target,video:{codec:'V_VP8',width:560,height:648,frameRate:fps}});
      let failure,poster;const ticks=[];
      const enc=new VideoEncoder({output:(chunk,meta)=>mux.addVideoChunk(chunk,meta),error:e=>failure=e});
      enc.configure({codec:'vp8',width:560,height:648,framerate:fps,bitrate:1150000});
      let n=0;
      for(const {seed,frames,notes} of fights){
        await preloadVisuals(frames[0].balls.map(b=>({...b,abilityRevision:frames[0].abilityRevision})));
        const view=new ArenaView(canvas,{replay:true,sound:false});
        cancelAnimationFrame(view.frameId);
        let i=0;const start=n;
        const cue=notes.find(e=>e.kind==='rail-warning')?.tick;
        while(n<fps*30){
          if(i<frames.length&&(!i||frames[i-1].tick-view.timeline.tick<6))view.update(frames[i++]);
          view.frame(1000+n*1000/fps);cancelAnimationFrame(view.frameId);
          ctx.drawImage(canvas,0,0,560,648);
          if(!poster&&view.timeline.tick>=cue+2)poster=film.toDataURL().split(',')[1];
          const vf=new VideoFrame(film,{timestamp:Math.round(n*1000000/fps),duration:Math.round(1000000/fps)});
          enc.encode(vf,{keyFrame:n===start||n%48===0});vf.close();n++;
          if(enc.encodeQueueSize>8)await enc.flush();
          if(failure)throw failure;
          if(view.timeline.tick>=frames.at(-1).tick)break;
        }
        ticks.push({seed,start,n,tick:view.timeline.tick,events:notes.filter(e=>e.tick<=view.timeline.tick)});
        view.destroy();if(n>=fps*30)break;
      }
      await enc.flush();enc.close();mux.finalize();
      if(n!==720)throw Error('short clip '+n);
      const blob=new Blob([target.buffer],{type:'video/webm'});
      const check=document.createElement('video');check.src=URL.createObjectURL(blob);
      await new Promise((ok,no)=>{check.onloadedmetadata=ok;check.onerror=no});
      if(Math.abs(check.duration-30)>.06)throw Error('duration '+check.duration);
      const data=await new Promise(ok=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',')[1]);f.readAsDataURL(blob);});
      return {data,poster,ticks};
    },fights);
    console.log(level,ticks.map(({seed,tick})=>[seed,tick]));
    assert.ok(ticks.flatMap(t=>t.events).some(e=>e.kind==='rail-ram'));
    await writeFile(out+'/lv'+level+'.webm',Buffer.from(data,'base64'));
    await writeFile(out+'/lv'+level+'.png',Buffer.from(poster,'base64'));
    await writeFile(out+'/lv'+level+'.json',JSON.stringify(ticks,null,2)+'\n');
    await p.close();
  }
  assert.deepEqual(report.errors,[]);
}finally{await browser.close();await game.close();}
