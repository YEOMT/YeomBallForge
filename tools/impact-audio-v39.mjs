import {createServer} from 'node:http';
import {gunzipSync} from 'node:zlib';
import {unpackFrame} from '../apps/server/replay-record.js';
import {pathToFileURL} from 'node:url';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const engine=process.argv[2]||'chromium',out=process.argv[3]||'artifacts/v390/audio';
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
  const dir='docs/evidence-v3.9.0/replays/';
  for(const {classId,tick} of JSON.parse(await readFile(dir+'index.json'))){
    const data=JSON.parse(gunzipSync(await readFile(dir+classId+'.json.gz')));
    const frames=data.frames.filter(f=>Math.abs(f.tick-tick)<35).map(f=>({
      ...unpackFrame(f),events:data.events.filter(e=>e.tick>f.tick-6&&e.tick<=f.tick)
    }));
    for(const sound of [true,false]){
      const stats=await p.evaluate(async({frames,sound})=>{
        const {ArenaView}=await import('./arena.js');
        const {audioDiagnostics}=await import('./game-audio.js');
        const v=new ArenaView(document.querySelector('canvas'),{sound,music:true,volume:.1,sfxVolume:.2,replay:true});
        cancelAnimationFrame(v.frameId);
        const base=audioDiagnostics().played;
        let peak=0;
        for(let i=0;i<frames.length;i++){
          v.update(frames[i]);
          v.frame(1000+i*100);
          cancelAnimationFrame(v.frameId);
          const d=audioDiagnostics();
          peak=Math.max(peak,d.sfxNodes);
          if(d.voices>4||d.sfxNodes>8)throw Error('SFX budget');
        }
        v.destroy();
        const {played,nodes,voices}=audioDiagnostics();
        return {sound,played:played-base,peak,leaked:nodes+voices};
      },{frames,sound});
      if(!sound)assert.ok(!stats.played&&!stats.peak);
      assert.equal(stats.leaked,0);
      report.duels.push({classId,...stats});
    }
  }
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
