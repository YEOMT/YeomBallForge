// Locally generated authority frames are losslessly compressed by the server's
// codec, decoded in the browser and scrubbed by the game renderer.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.11.0/ui';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID(),game=createGameServer({production:false,origins:[],password});

await mkdir(out,{recursive:true});
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/';
const report={engine,version:browser.version(),errors:[]};

import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {packFrame} from '../apps/server/replay-record.js';
import {REPLAY_FRAME_ENCODING} from '../packages/replay/frame-codec.js';
const pairs=[['sig_bomb_reborn','sig_sporearmor'],['sig_pendulum','sig_mason'],['sig_current','sig_dice']];
function record(pair,i){
  const builds=pair.map((classId,j)=>({...signaturePreset(classId,19,'acbcacc',j?'a':'b',3,'a'),
    id:String(j),name:['해솔','하늘'][j]}));
  const seed=3111000+i;
  const a=createArena(builds,{id:'demo'+i,seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  const events=[],frames=[];
  let previous=-1,feature,domain,best=0;
  do{
    if(a.tick)events.push(...a.tickEvents);
    if(!(a.tick%6)||a.done){
      const f=arenaSnapshot(a,{sinceTick:previous});
      f.events=[];previous=a.tick;
      frames.push(packFrame(f));
      const [l,r]=f.balls.map(v=>v.six);
      const [p,q]=f.balls;
      const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
      const score=i===0&&l?.attached&&r?.clouds.length?Math.min(d(p,q),100):
        i===1&&r?.walls?.some(w=>w.active)?150-Math.abs(p.x-l.ax)+Math.min(d(p,q),80):
        i===2&&l?.waves?.length&&r?.face&&f.tick<r.releaseAt?
          Math.min(d(p,l.waves[0]),d(q,l.waves[0]),d(p,q),l.waves[0].x,l.waves[0].y,
            f.width-l.waves[0].x,f.height-l.waves[0].y):0;
      if((!feature||score>best)&&score>0&&f.tick<1040){feature=frames.length-1;best=score;}
      if(!domain&&f.balls.every(v=>v.signature?.zone))domain=frames.length-1;
    }
    if(a.done)break;
    stepArena(a);
  }while(true);
  assert.ok(feature&&domain,'expected a real six/zone moment '+pair);
  return {pair,seed,feature,domain,winner:a.outcome.winnerId,reason:a.outcome.reason,
    record:{events,frames,frameEncoding:REPLAY_FRAME_ENCODING}};
}
report.matches=[];
try{
  const p=await browser.newPage({viewport:{width:680,height:820}});
  p.on('pageerror',e=>report.errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(new URL(r.url()).pathname);});
  await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await p.goto(base);
  await p.evaluate(async video=>{
    document.body.replaceChildren();
    const canvas=document.createElement('canvas');document.body.append(canvas);
    canvas.width=620;canvas.height=760;canvas.style.cssText='display:block;width:620px;height:760px';
    const {ArenaView}=await import('./arena.js');
    const {preloadVisuals,assetLoadStats}=await import('./visual-assets.js');
    const {withArtRevision}=await import('./awakened-visuals.js');
    const {createReplayFrameReader}=await import('./packages/replay/frame-codec.js');
    let view,reader,frames,parts=new Set(),recorder;
    const ctx=canvas.getContext('2d'),draw=ctx.drawImage.bind(ctx);
    ctx.drawImage=(image,...args)=>{
      if(image.src?.includes('/ball-v32/'))parts.add(image.src.split('/').pop());
      return draw(image,...args);
    };
    function stop(){view?.destroy();reader?.close();}
    window.read=async record=>{
      stop();reader=createReplayFrameReader(record);parts.clear();
      // Bounded sample scrub. The test harness, not the product, holds these
      // decoded frames to allow synchronous recording and reverse scrubbing.
      frames=[];let index=0;
      for(let i=0;i<reader.length;i++){
        const f=await reader.get(i),events=[];
        while(index<record.events.length&&record.events[index].tick<=f.tick)events.push(record.events[index++]);
        frames.push(withArtRevision({...f,events}));
      }
      await preloadVisuals(frames[0].balls);
      view=new ArenaView(canvas,{replay:true,sound:false,skin:'painted-core'});
      cancelAnimationFrame(view.frameId);
      return {count:reader.length,cached:reader.cachedFrames,events:index};
    };
    let clock=performance.now();
    window.show=(index,alpha=0,options={})=>{
      const f=frames[index],next=frames[index+1]||f;
      clock+=100/3;
      view.setOptions({low:false,reduced:false,effects:true,...options});
      view.accept(f,clock);
      view.paintSample({alpha,tick:f.tick+(next.tick-f.tick)*alpha,next,frame:f,effectTime:clock},clock);
      return f.tick;
    };
    const chunks=[];
    if(video){
      recorder=new MediaRecorder(canvas.captureStream(24),{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:2200000});
      recorder.ondataavailable=e=>chunks.push(e.data);
    }
    window.finishClip=async()=>{
      stop();
      if(!recorder)return null;
      const ready=new Promise(resolve=>recorder.onstop=resolve);recorder.stop();
      await ready;
      const blob=new Blob(chunks,{type:'video/webm'});
      const link=URL.createObjectURL(blob),probe=document.createElement('video');
      probe.src=link;probe.muted=true;
      await new Promise((ok,no)=>{probe.onloadeddata=ok;probe.onerror=no;});
      if(!probe.videoWidth)throw Error('no frames');
      URL.revokeObjectURL(link);
      return new Promise(resolve=>{const f=new FileReader();f.onload=()=>resolve(f.result.split(',')[1]);f.readAsDataURL(blob);});
    };
    window.playExcerpt=async first=>{
      if(!recorder)return;
      if(recorder.state==='inactive')recorder.start();
      else recorder.resume();
      for(let i=Math.max(0,first-8);i<Math.min(frames.length,first+33);i++){
        for(let j=0;j<3;j++){
          window.show(i,j/3);
          await new Promise(r=>setTimeout(r,33));
        }
      }
      recorder.pause();
    };
    window.profile=()=>{
      const samples=[];
      for(let i=0;i<frames.length;i+=3){
        const start=performance.now();window.show(i);samples.push(performance.now()-start);
      }
      samples.sort((a,b)=>a-b);
      const q=p=>samples[Math.floor(samples.length*p)];
      return {samples:samples.length,paintP50Ms:q(.5),paintP95Ms:q(.95),paintP99Ms:q(.99)};
    };
    window.inspect=()=>({drawn:[...parts],stats:assetLoadStats(),cached:reader.cachedFrames});
  },engine==='chromium');
  for(const [i,pair] of pairs.entries()){
    const {record:data,...meta}=record(pair,i);
    const info=await p.evaluate(data=>window.read(data),data);
    assert.equal(info.events,data.events.length);assert.ok(info.cached<=2);
    const shots={};
    for(const [name,n] of [['feature',meta.feature],['domain',meta.domain],['ko',info.count-1]]){
      await p.evaluate(n=>window.show(n),Math.max(0,n-1));
      shots[name]=await p.evaluate(n=>window.show(n),n);
      await p.locator('canvas').first().screenshot({path:out+'/'+engine+'-'+i+'-'+name+'.png'});
    }
    const target=meta.feature;
    for(const options of [{low:true},{effects:false},{reduced:true}])
      assert.equal(await p.evaluate(([n,o])=>window.show(n,0,o),[target,options]),shots.feature);
    await p.evaluate(first=>window.playExcerpt(first),target);
    const profile=await p.evaluate(()=>window.profile());
    const inspect=await p.evaluate(()=>window.inspect());
    assert.ok(inspect.drawn.length>=7);assert.equal(inspect.stats.failed,0);assert.equal(inspect.stats.pending,0);
    report.matches.push({...meta,...info,shots,profile,...inspect});
    console.log(i,meta.pair,info.count,shots,inspect.drawn.join(','));
  }
  const video=await p.evaluate(()=>window.finishClip());
  if(video){await writeFile(out+'/six-replay.webm',Buffer.from(video,'base64'));report.videoBytes=Buffer.from(video,'base64').length;}
  assert.deepEqual(report.errors,[]);report.done=true;
}finally{
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'-replay.json',JSON.stringify(report,null,2)+'\n');
}
