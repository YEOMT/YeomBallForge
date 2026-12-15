// Local simulation, unmodified 10Hz server snapshots on an isolated ArenaView replay clock.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.9.4/rail-ui';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID(),game=createGameServer({production:false,origins:[],password});
const pure='sig_pure_basic';
await mkdir(out,{recursive:true});
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/',ws=base.replace('http:','ws:')+'ws';
const report={engine,version:browser.version(),errors:[]};
const shot=async(p,name)=>p.screenshot({path:out+'/'+engine+'-'+name+'.png',scale:'css',animations:'disabled'});
async function page(width,height,path=''){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:width<900?2:1,
    isMobile:width<900,hasTouch:width<=1024,serviceWorkers:'block'});
  p.setDefaultTimeout(18000);
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,200)));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
  await p.addInitScript(()=>localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false})));
  await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());await p.goto(base+path);return p;
}

function records(){
  const players=['sig_rail',pure].map((job,i)=>({...signaturePreset(job,19,'abc','b'),id:i?'e':'p',name:i?'한빛':'별빛'}));
  for(let seed=39489;seed<39510;seed++){
    const a=createArena(players,{seed,id:'rail-test'});
    const frames=[],notes=[];
    while(!a.done&&a.tick<200){
      stepArena(a);
      for(const e of a.tickEvents)if(e.kind?.startsWith('rail-'))notes.push(e);
      if(a.tick%6===0)frames.push(arenaSnapshot(a));
      const launch=notes.find(e=>e.kind==='rail-launch');
      if(!launch||a.tick<launch.tick+20)continue;
      const slide=notes.find(e=>e.kind==='rail-slide'&&e.rootAttackId===launch.rootAttackId);
      const warn=notes.find(e=>e.kind==='rail-warning'&&e.rootAttackId===launch.rootAttackId);
      if(!slide||!warn)break;
      return {seed,frames:frames.filter(f=>f.tick>=slide.tick-15),slide,warn,launch};
    }
  }
  throw Error('No complete rail window');
}
try{
  const record=records();
  report.seed=record.seed;report.result=[];
  report.notes=[record.slide,record.warn,record.launch].map(({kind,tick,rootAttackId,nx,ny})=>({kind,tick,rootAttackId,nx,ny}));
  for(const [width,height] of [[1366,768],[360,800]]){
    const p=await page(width,height);
    await p.evaluate(async()=>{
      const audio=await import('./game-audio.js');
      document.addEventListener('click',()=>audio.unlockAudio(),{once:true,capture:true});
    });
    await p.click('[data-open="art"]');await p.click('#dismiss');
    const {png,...stats}=await p.evaluate(async({record,reduced})=>{
      const {slide,warn,launch,frames}=record;
      const {ArenaView}=await import('./arena.js');
      const {preloadVisuals,assetLoadStats}=await import('./visual-assets.js');
      const {audioOptions,playCombatSound,releaseAudio,audioDiagnostics}=await import('./game-audio.js');
      await preloadVisuals(frames[0].balls.map(b=>({...b,abilityRevision:frames[0].abilityRevision})));
      const owner={},played=()=>audioDiagnostics().played;
      audioOptions(owner,{sound:true});
      const start=played();
      const cue={...launch,abilityRevision:frames[0].abilityRevision,sourceClassId:'sig_rail'};
      playCombatSound(cue,owner,244);playCombatSound(cue,owner,244);
      const voices=played()-start;
      audioOptions(owner,{sound:false});playCombatSound({...cue,rootAttackId:'mute'},owner,244);
      const afterMute=played()-start;releaseAudio(owner);
      const canvas=document.createElement('canvas');document.body.replaceChildren(canvas);
      const side=Math.min(innerWidth-12,innerHeight-100,640);
      canvas.style.cssText='display:block;width:'+side+'px;height:'+(side+85)+'px';
      const v=new ArenaView(canvas,{replay:true,sound:true,reduced,low:reduced});
      cancelAnimationFrame(v.frameId);
      const raw=JSON.stringify(frames),ctx=v.ctx,stroke=ctx.stroke.bind(ctx);
      const png={},seen=[],sounds=[];
      let stripes,tip,spring,angleError=0;
      const consume=v.consume.bind(v);
      v.consume=(...args)=>{
        const result=consume(...args);
        for(const note of result?.sounds||[])if(note.kind?.startsWith('rail-'))sounds.push(note.kind);
        return result;
      };
      ctx.stroke=(...args)=>{
        if(ctx.strokeStyle==='#50eddf'&&Math.abs(ctx.lineWidth-1.4)<.001)stripes=true;
        if(ctx.strokeStyle==='#86fff3'&&Math.abs(ctx.lineWidth-1.65)<.001){
          tip=true;
          const {a,b}=ctx.getTransform(),length=Math.hypot(a,b);
          angleError=Math.max(angleError,Math.hypot(a/length-launch.nx,b/length-launch.ny));
        }
        if(ctx.strokeStyle==='#cffff5')spring=true;
        return stroke(...args);
      };
      let i=0;
      for(let n=0;n<180;n++){
        if(i<frames.length&&(!i||frames[i-1].tick-v.timeline.tick<6))v.update(frames[i++]);
        stripes=tip=spring=false;
        v.frame(1000+n*17);cancelAnimationFrame(v.frameId);
        const tick=v.timeline.tick;
        const expected=tick>=warn.tick&&tick<launch.tick;
        if(expected!==tip)throw Error('telegraph @'+tick+' expected '+expected+' got '+tip);
        if(tip)seen.push(+tick.toFixed(2));
        const tag=tip&&tick>=warn.tick+2?'warning':spring&&tick>=launch.tick+3?'launch':
          stripes&&!tip&&tick>=slide.tick+7?'slide':null;
        if(tag&&!png[tag])png[tag]=canvas.toDataURL().split(',')[1];
        if(tick>=frames.at(-1).tick)break;
      }
      const result={png,voices,afterMute,sounds,seen,angleError,unchanged:JSON.stringify(frames)===raw,failed:assetLoadStats().failed,
        unknown:[...v.readout.unknown],reduced};v.destroy();return result;
    },{record,reduced:width===360});
    await p.close();
    report.result.push({width,...stats});console.log(width,stats);
    for(const [label,b64] of Object.entries(png))await writeFile(out+'/'+engine+'-'+width+'-'+label+'.png',Buffer.from(b64,'base64'));
    assert.equal(stats.voices,1);assert.equal(stats.afterMute,1);
    assert.ok(stats.unchanged&&!stats.failed&&stats.seen.length>0&&stats.angleError<.0001);
    assert.deepEqual(stats.sounds,['rail-slide','rail-warning','rail-launch']);
    assert.deepEqual(stats.unknown,[]);
    assert.deepEqual(Object.keys(png),['slide','warning','launch']);
  }
  assert.deepEqual(report.errors,[]);report.passed=true;
}finally{
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
