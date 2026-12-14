// Offline VP8 clips of the production renderer. One WebM cluster per 5 s excerpt.
import {createServer} from 'node:http';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {unpackFrame} from '../apps/server/replay-record.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const root=process.argv[2]||'docs/evidence-v3.9.1';
const dir=join(root,'clips');
mkdirSync(dir,{recursive:true});
const size=[480,548],fps=30;
function mux(chunks){
  const uint=(value,n=1)=>{const b=Buffer.alloc(n);b.writeUIntBE(value,0,n);return b;};
  const element=(id,...parts)=>{
    const data=Buffer.concat(parts),head=Buffer.from(id,'hex');
    return Buffer.concat([head,uint(0x10000000+data.length,4),data]);
  };
  const duration=Buffer.alloc(8);duration.writeDoubleBE(1000*chunks.length/fps);
  const header=element('1a45dfa3',element('4286',uint(1)),element('42f7',uint(1)),element('42f2',uint(4)),
    element('42f3',uint(8)),element('4282',Buffer.from('webm')),element('4287',uint(2)),element('4285',uint(2)));
  const app=Buffer.from('Ball Forge');
  const info=element('1549a966',element('2ad7b1',uint(1000000,3)),element('4489',duration),element('4d80',app),element('5741',app));
  const track=element('1654ae6b',element('ae',element('d7',uint(1)),element('73c5',uint(1)),element('83',uint(1)),
    element('86',Buffer.from('V_VP8')),element('23e383',uint(Math.round(1e9/fps),4)),
    element('e0',element('b0',uint(size[0],2)),element('ba',uint(size[1],2)))));
  const blocks=chunks.map(({key,t,data})=>element('a3',uint(0x81),uint(Math.round(t/1000),2),uint(key?128:0),Buffer.from(data,'base64')));
  return Buffer.concat([header,element('18538067',info,track,element('1f43b675',element('e7',uint(0)),...blocks))]);
}
const mime={js:'text/javascript',css:'text/css',png:'image/png',webp:'image/webp',svg:'image/svg+xml',woff2:'font/woff2',webm:'video/webm'};
const server=createServer((req,res)=>{
  const f=new URL(req.url,'http://localhost').pathname.slice(1);
  if(!f)return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end('<!doctype html><canvas style="width:480px;height:548px"></canvas>');
  if(f.includes('..')||f.includes('\\'))return res.writeHead(404).end();
  try{
    const data=readFileSync(f.endsWith('.webm')?join(dir,f):f.startsWith('packages/')?f:'public/'+f);
    res.writeHead(200,{'Content-Type':mime[f.split('.').pop()]||'application/octet-stream'}).end(data);
  }catch{res.writeHead(404).end();}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
try{
  const page=await browser.newPage({viewport:{width:500,height:600}});
  const errors=[],report=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  for(const {classId,tick,kind,seed} of JSON.parse(readFileSync(join(root,'replays/index.json')))){
    const file=classId+'.webm';
    const record=JSON.parse(gunzipSync(readFileSync(join(root,'replays',classId+'.json.gz'))));
    const from=Math.max(0,Math.floor((tick-127)/6)*6);
    const frames=record.frames.filter(f=>f.tick>=from&&f.tick<=from+312).map(e=>{
      const f=unpackFrame(e);f.events=record.events.filter(ev=>ev.tick>f.tick-6&&ev.tick<=f.tick);return f;
    });
    const {chunks,last}=await page.evaluate(async({frames,fps,size})=>{
      const {ArenaView}=await import('./arena.js');
      const {preloadVisuals}=await import('./visual-assets.js');
      const canvas=document.querySelector('canvas');
      await preloadVisuals(frames[0].balls.map(b=>({...b,abilityRevision:frames[0].abilityRevision})));
      const view=new ArenaView(canvas,{replay:true,sound:false});
      cancelAnimationFrame(view.frameId);
      const chunks=[];
      let fail;
      const encoder=new VideoEncoder({output(chunk){
        const buf=new Uint8Array(chunk.byteLength);chunk.copyTo(buf);
        let bytes='';for(let i=0;i<buf.length;i+=8192)bytes+=String.fromCharCode(...buf.subarray(i,i+8192));
        chunks.push({key:chunk.type==='key',t:chunk.timestamp,data:btoa(bytes)});
      },error:e=>fail=e.message});
      encoder.configure({codec:'vp8',width:size[0],height:size[1],framerate:fps,bitrate:1600000,latencyMode:'quality'});
      let k=0;
      for(let i=0;i<fps*5;i++){
        while(k<frames.length&&frames[k].tick<=frames[0].tick+i*60/fps+6)view.update(frames[k++]);
        view.frame(1000+i*1000/fps);cancelAnimationFrame(view.frameId);
        const frame=new VideoFrame(canvas,{timestamp:Math.round(i*1000000/fps)});
        encoder.encode(frame,{keyFrame:i%fps===0});frame.close();
        if(encoder.encodeQueueSize>8)await encoder.flush();
      }
      await encoder.flush();encoder.close();
      if(fail)throw Error(fail);
      const last=view.current?.tick;
      view.destroy();return {chunks,last};
    },{frames,fps,size});
    assert.ok(last>=tick);assert.equal(chunks.length,150);
    const video=mux(chunks);
    writeFileSync(join(dir,file),video);
    const duration=await page.evaluate(async file=>{
      const v=document.createElement('video');v.muted=true;v.src='./'+file;
      await new Promise((ok,no)=>{v.onloadeddata=ok;v.onerror=()=>no(Error('WebM decode'));});
      return v.duration;
    },file);
    assert.ok(Math.abs(duration-5)<.05);
    report.push({classId,revision:frames[0].abilityRevision,seed,from,kind,tick,last,bytes:video.length,duration,frames:chunks.length});
    console.log(file,duration,last);
  }
  assert.deepEqual(errors,[]);
  writeFileSync(join(dir,'clips.json'),JSON.stringify({browser:browser.version(),errors,report},null,2)+'\n');
}finally{await browser.close();server.close();}
