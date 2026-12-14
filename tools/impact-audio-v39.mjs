import {createServer} from 'node:http';
import {gunzipSync} from 'node:zlib';
import {unpackFrame} from '../apps/server/replay-record.js';
import {pathToFileURL} from 'node:url';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const engine=process.argv[2]||'chromium',out=process.argv[3]||'artifacts/v391/audio';
const driver=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const b=await driver[engine].launch(engine==='chromium'?{executablePath:process.env.CHROME_PATH||undefined}:{});
await mkdir(out,{recursive:true});
const report={engine,version:b.version(),duels:[],errors:[]};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname.slice(1);
  if(!path)return res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><body></body>');
  if(path.includes('..')||path.includes('\\'))return res.writeHead(404).end();
  try{
    const data=await readFile(path.startsWith('packages/')?path:'public/'+path);
    const type=({js:'text/javascript',mp3:'audio/mpeg',png:'image/png',svg:'image/svg+xml'})[path.split('.').pop()]||'application/octet-stream';
    const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    const start=range?Number(range[1]):0,end=Math.min(data.length-1,Number(range?.[2]||data.length-1));
    res.writeHead(range?206:200,{'Content-Type':type,'Accept-Ranges':'bytes','Content-Length':end-start+1,
      ...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+data.length}:{})}).end(data.subarray(start,end+1));
  }catch{res.writeHead(404).end();}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
try{
  const p=await b.newPage();
  p.on('pageerror',e=>report.errors.push(e.message));
  await p.goto('http://127.0.0.1:'+server.address().port+'/');
  await p.evaluate(async()=>{
    const music=await import('./background-music.js');
    const audio=await import('./game-audio.js');
    const Audio=window.AudioContext||window.webkitAudioContext;
    window.hasAudioContext=!!Audio;
    if(Audio)window.AudioContext=new Proxy(Audio,{construct(type,params){
      try{window.ctx=Reflect.construct(type,params);}catch(err){window.audioInitError=err.message;throw err;}
      return window.ctx;
    }});
    window.music=music.startBackgroundMusic();
    document.body.innerHTML='<button>Audio</button><button data-bgm></button><canvas></canvas>';
    document.querySelector('button').onclick=()=>audio.unlockAudio();
  });
  await p.click('button:first-child');
  await p.waitForFunction(()=>music.audio?.currentTime>.1||music.blocked||music.audio?.error);
  report.codec=await p.evaluate(()=>({mp3:music.audio.canPlayType('audio/mpeg'),error:music.audio.error?.message,blocked:music.blocked}));
  console.log(report.codec);
  assert.ok(!report.codec.blocked&&!report.codec.error);
  await p.click('[data-bgm]');
  const paused=await p.evaluate(()=>music.audio.paused&&music.audio.currentTime);
  assert.ok(paused>0);
  await p.click('[data-bgm]');
  await p.waitForFunction(at=>music.audio.currentTime>at+.12,paused);
  report.pause=paused;
  report.resume=await p.evaluate(()=>{window.firstMusic=music.audio;return firstMusic.currentTime;});
  await p.click('button:first-child');
  await p.waitForFunction(()=>window.ctx?.state==='running',null,{timeout:5000}).catch(()=>{});
  report.webAudio=await p.evaluate(()=>({supported:hasAudioContext,state:window.ctx?.state??'unavailable',reason:window.audioInitError,hidden:document.hidden}));
  console.log(report.webAudio);
  const dir=(process.argv[4]||'docs/evidence-v3.9.1/replays')+'/';
  for(const {classId,tick,name,kind,damage} of JSON.parse(await readFile(dir+'index.json'))){
    const data=JSON.parse(gunzipSync(await readFile(dir+classId+'.json.gz')));
    const frames=data.frames.filter(f=>Math.abs(f.tick-tick)<35).map(f=>({
      ...unpackFrame(f),events:data.events.filter(e=>e.tick>f.tick-6&&e.tick<=f.tick)
    }));
    for(const mode of ['normal','low','reduced']){
      const sound=mode==='normal';
      const stats=await p.evaluate(async({frames,sound,mode,tick,name,kind})=>{
        const {ArenaView}=await import('./arena.js');
        const {audioDiagnostics}=await import('./game-audio.js');
        const {preloadVisuals,assetLoadStats}=await import('./visual-assets.js');
        await preloadVisuals(frames[0].balls.map(b=>({...b,abilityRevision:frames[0].abilityRevision})));
        const canvas=document.querySelector('canvas');
        canvas.style.cssText='width:348px;height:402px';
        const v=new ArenaView(canvas,{sound,music:true,volume:.1,sfxVolume:.2,replay:true,
          low:mode==='low',reduced:mode==='reduced'});
        cancelAnimationFrame(v.frameId);
        const base=audioDiagnostics().played;
        let peak=0,fx=0,receipt,contact,still;
        const walls=new Set();
        // Drain the presentation delay even when the selected contact ends in a KO.
        for(let i=0;i<frames.length+3;i++){
          if(i<frames.length)v.update(frames[i]);
          v.frame(1000+i*100);
          cancelAnimationFrame(v.frameId);
          const d=audioDiagnostics();
          peak=Math.max(peak,d.sfxNodes);
          fx=Math.max(fx,v.fx.length);
          for(const e of v.fx){
            if(e.type==='wall')walls.add(e.seq);
            if(e.type==='hit'&&e.tick===tick&&e.kind===kind&&e.sourceId==='0')contact=e.damage;
          }
          if(!receipt)receipt=[...v.readout.totals.values()].find(r=>r.sourceId==='0'&&r.name===name&&r.tick===tick)?.text;
          if(mode==='normal'&&receipt&&contact&&!still)still=canvas.toDataURL().split(',')[1];
          if(d.voices>4||d.sfxNodes>8)throw Error('SFX budget');
        }
        const unknown=[...v.readout.unknown],failed=assetLoadStats().failed;
        v.destroy();
        const {played,nodes,voices}=audioDiagnostics();
        return {mode,revision:frames[0].abilityRevision,sound,played:played-base,peak,leaked:nodes+voices,fx,failed,unknown,receipt,contact,walls:walls.size,still};
      },{frames,sound,mode,tick,name,kind});
      if(stats.still){
        if(engine==='chromium')await writeFile(out+'/'+classId+'.png',Buffer.from(stats.still,'base64'));
        delete stats.still;
      }
      assert.equal(stats.contact,damage,classId+' '+mode+' FX damage');
      assert.ok(stats.receipt,classId+' '+mode+' readout');
      assert.equal(stats.failed,0);
      assert.deepEqual(stats.unknown,[]);
      assert.ok(stats.fx<=(mode==='low'?24:96));
      if(!sound)assert.ok(!stats.played&&!stats.peak);
      assert.equal(stats.leaked,0);
      report.duels.push({classId,...stats});
    }
  }
  assert.ok(report.duels.some(d=>d.walls>0));
  report.continuous=await p.evaluate(()=>music.audio===firstMusic&&!music.audio.paused&&music.audio.loop);
  report.audibleChecks=report.duels.filter(d=>d.sound&&d.played>0&&d.peak>0).length;
  assert.ok(report.continuous);
  report.sfx=report.webAudio.supported?'tested':'NOT RUN (no AudioContext)';
  if(report.webAudio.supported)assert.equal(report.audibleChecks,7);
  assert.deepEqual(report.errors,[]);
  console.log(engine,'BGM pass, audible SFX',report.audibleChecks,report.sfx);
}finally{
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
  await b.close(); server.close();
}
