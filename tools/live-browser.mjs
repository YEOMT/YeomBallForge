// Browser journey against a locally built Pages subtree and an isolated WSS server.
// node tools/live-browser.mjs chromium [--tournament] [--cut] [--out artifacts/screens]
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:https';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import jsQR from 'jsqr';
import {PNG} from 'pngjs';
import {createGameServer} from '../apps/server/index.js';
import {TestPeer} from './ws-client.js';
import {signatureRef} from '../packages/content/signature-build.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';

const engine=process.argv[2]||'chromium', cup=process.argv.includes('--tournament');
const faults=process.argv.includes('--cut');
const dir=process.argv.includes('--out')?process.argv[process.argv.indexOf('--out')+1]:'artifacts/live-browser';
const out=dir+'/'+engine+(cup?'-cup':faults?'-cut':'-rank');
await mkdir(out,{recursive:true});
const {[engine]:driver}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID();
const openssl='C:/Program Files/Git/usr/bin/openssl.exe';
const pem=execFileSync(existsSync(openssl)?openssl:'openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
 '-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout','-','-out','-'],{encoding:'utf8',windowsHide:true});
const [key,cert]=[...pem.matchAll(/-----BEGIN ([A-Z ]+)-----[\s\S]*?-----END \1-----/g)].map(m=>m[0]);
const tls=createServer({key,cert});
tls.listen(0,'127.0.0.1');await once(tls,'listening');
const host='127.0.0.1:'+tls.address().port,origin='https://'+host,wsUrl='wss://'+host+'/ws';
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
execFileSync(process.execPath,['tools/build-client.js'],{env:{...process.env,BALLFORGE_WS_URL:wsUrl,BALLFORGE_PAGES_BUILD:'1',BALLFORGE_BUILD_SHA:sha}});
const game=createGameServer({password,production:true,origins:[origin],buildSha:sha});
const base=origin+'/YeomBallForge/';
tls.on('upgrade',(...args)=>game.server.emit('upgrade',...args));
tls.on('request',async(req,res)=>{
  const url=new URL(req.url,origin);
  if(url.pathname==='/api/qr')return game.server.emit('request',req,res);
  const file=decodeURIComponent(url.pathname).slice('/YeomBallForge/'.length)||'index.html';
  if(!url.pathname.startsWith('/YeomBallForge/')||file.includes('..')||file.includes('\\'))return res.writeHead(404).end();
  const mime={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',png:'image/png',webp:'image/webp',
    svg:'image/svg+xml',woff2:'font/woff2',mp3:'audio/mpeg',json:'application/json'};
  try{
    const bytes=await readFile('dist/'+file);
    res.writeHead(200,{'Content-Type':mime[file.split('.').at(-1)]||'application/octet-stream'}).end(bytes);
  }catch{res.writeHead(404).end();}
});
const browser=await driver.launch();
const report={browser:engine+' '+browser.version(),scope:'local TLS /YeomBallForge/, same-origin WSS, teacher advances prep, seeded successful class roll',mode:cup?'tournament':'ranking',screens:[],cuts:[],errors:[]};
const peers=[];
const timeline=report.timeline={};
const mark=key=>timeline[key]??=Math.round(performance.now());
const act=(page,key,v)=>page.locator('[data-action="'+key+'"]'+(v===undefined?'':'[data-value="'+v+'"]')).first();
async function until(fn,label,ms=10000){
  const start=performance.now();
  while(!await fn()){
    if(performance.now()-start>ms)throw Error('timeout '+label);
    await sleep(25);
  }
}
async function shot(page,name){
  await page.evaluate(()=>document.fonts.ready);
  const dim=await page.evaluate(()=>[innerWidth,innerHeight,document.documentElement.scrollWidth]);
  report.screens.push({name,dim});
  assert.ok(dim[2]<=dim[0]+1,'horizontal overflow '+name);
  await page.screenshot({path:out+'/'+name+'.png',animations:'disabled',timeout:6000});
  console.log(name);
}
async function make(width,height,path=base){
  const p=await browser.newPage({viewport:{width,height},hasTouch:width<1366,isMobile:width<1024,ignoreHTTPSErrors:true});
  p.setDefaultTimeout(11000);p.sent=[];p.count=0;
  p.on('pageerror',e=>report.errors.push(e.name+': '+e.message.slice(0,90)));
  p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))report.errors.push('http '+r.status()+' '+new URL(r.url()).pathname);});
  p.on('websocket',ws=>{
    ws.on('framesent',({payload})=>{if(typeof payload==='string')p.sent.push(JSON.parse(payload).type);});
    ws.on('framereceived',({payload})=>{
      if(typeof payload!=='string')return;
      const m=JSON.parse(payload);
      if(m.type==='state'){
        p.packet=m;p.count++;
        if(m.room.phase==='RESULTS')mark('received'+width);
      }
    });
  });
  if(faults)await p.addInitScript(()=>{
    const Native=window.WebSocket;
    window.WebSocket=class extends Native{
      constructor(...args){
        super(...args);
        this.addEventListener('message',e=>{
          if(this.cut){e.stopImmediatePropagation();return;}
          if(window.cutReplay&&e.data.startsWith('{"type":"replayChunk"')&&JSON.parse(e.data).index===1){
            window.cutReplay=false;
            this.cut=true;
            e.stopImmediatePropagation();this.close();
          }
        });
      }
    };
  });
  await p.goto(path);
  // Observe the real displayed frames, including the last HP change.
  await p.evaluate(async url=>{
    const {ArenaView}=await import(url);
    const proto=ArenaView.prototype,update=proto.update,accept=proto.accept,destroy=proto.destroy;
    const logs=window.impactLogs=[],records=new WeakMap();
    proto.update=function(f){
      if(!this.options.replay&&f?.done&&this.latest?.id===f.id&&!this.latest.done&&!f.skipEndAnimation){
        const row={revision:f.abilityRevision,tick:f.tick,from:this.current?.tick,
          expected:f.balls.map(b=>b.hp),elapsed:null,commits:0,seen:[]};
        records.set(this,{row,at:performance.now(),id:f.id});logs.push(row);
      }
      return update.apply(this,arguments);
    };
    proto.accept=function(f){
      const active=records.get(this),result=accept.apply(this,arguments);
      if(active?.id===f.id){
        const {row,at}=active;row.seen.push(f.tick);
        if(f.done){
          row.elapsed=Math.round(performance.now()-at);row.commits++;
          row.displayed=this.current.balls.map(b=>b.hp);
        }
      }
      return result;
    };
    proto.destroy=function(){
      const active=records.get(this);
      if(active)active.row.released=Math.round(performance.now()-active.at);
      return destroy.apply(this,arguments);
    };
  },base+'arena.js');
  return p;
}
async function approve(h,action){
  await act(h,action).click();
  await h.locator('dialog[open] [value=ok]').click();
}
async function disconnect(page,user,label,waitMs=0){
  const old=user.epoch,id=user.id,run=page.packet.room.runId,n=page.count;
  if(waitMs)await page.context().setOffline(true);
  user.socket?.terminate();
  await page.locator('.sf-wrap[inert]').waitFor();
  let cdp;
  if(waitMs){
    await shot(page,'offline-'+label);
    if(engine==='chromium'){
      cdp=await page.context().newCDPSession(page);
      await cdp.send('Page.setWebLifecycleState',{state:'frozen'});
    }
    await sleep(waitMs);
  }
  const at=performance.now();
  if(waitMs)await page.context().setOffline(false);
  if(cdp){
    await cdp.send('Page.setWebLifecycleState',{state:'active'});
    await page.bringToFront();
    await cdp.detach();
  }
  await until(async()=>user.epoch>old&&page.count>n&&await page.locator('.sf-wrap:not([inert])').count(),label,16000);
  assert.equal(page.packet.me.id,id);assert.equal(page.packet.room.runId,run);
  report.cuts.push({label,waitMs,frozen:!!cdp,restoreMs:Math.round(performance.now()-at)});
  if(waitMs)await shot(page,'restored-'+label);
}
function decode(bytes){
  const {data,width,height}=PNG.sync.read(bytes);
  return jsQR(new Uint8ClampedArray(data),width,height)?.data;
}
async function run(){
  const h=await make(1366,768,base+'?unrelated=1#omit');
  await h.locator('[data-open=create]').click();
  await h.getByText('수업 서버 연결됨',{exact:true}).waitFor();
  assert.equal(game.rooms.size,0);
  assert.deepEqual(h.sent,['probe']);
  await shot(h,'compatible');
  const submit=p=>p.locator('.entry-form [type=submit]').click();
  await h.locator('[name=password]').fill(randomUUID());await submit(h);
  await h.locator('.entry-form .error').filter({hasText:'비밀번호'}).waitFor();
  assert.equal(game.rooms.size,0);
  await h.locator('[name=password]').fill(password);await submit(h);
  await h.locator('[data-qr]').waitFor();
  const code=h.packet.room.code,room=game.rooms.get(code);
  const link=await act(h,'copy').getAttribute('data-value');
  const png=await h.request.get(await h.locator('[data-qr]').getAttribute('src'));
  assert.equal(link,base+'?code='+code);
  assert.equal(decode(await png.body()),link);
  report.qr='PNG = copy link = subpath + code only';
  if(cup){
    await h.locator('.sf-lobby-setup summary').click();
    await h.locator('.sf-settings select').selectOption('tournament');
    await h.locator('.sf-settings [type=submit]').click();
    await until(()=>room.settings.mode==='tournament','settings');
  }
  const a=await make(360,640,link),b=await make(390,844);
  await a.locator('.entry-form [name=name]').fill('새봄');
  assert.equal(await a.locator('[name=code]').isVisible(),false);
  await shot(a,'qr-entry');
  await submit(a);
  await b.locator('.hero-play').click();
  await b.locator('.entry-form [name=name]').fill('가람');
  await b.locator('[name=code]').fill(code==='000000'?'000001':'000000');
  await submit(b);await b.locator('.entry-form .error').filter({hasText:'방을 찾을'}).waitFor();
  assert.equal(await b.locator('.entry-form [name=name]').inputValue(),'가람');
  await b.locator('[name=code]').fill(code);await submit(b);
  await until(()=>a.packet&&b.packet&&h.packet.room.players.length===2,'roster');
  const one=room.students.get(a.packet.me.id),two=room.students.get(b.packet.me.id);
  // Observe the existing live clock. Sampling adds no game state or time.
  const observe=setInterval(()=>{
    if(room.phase==='DRAINING')mark('draining');
    if(!cup&&room.ranking?.records.size&&!room.ranking.active.size)mark('settled');
    if(room.phase==='RESULTS'){mark('serverResults');clearInterval(observe);}
  },5).unref();
  if(faults){
    for(const name of ['마루','여울']){
      const p=await TestPeer.connect(wsUrl,{ca:cert,origin});peers.push(p);
      await p.send('join',{...meta,name,code});
    }
    await until(()=>h.packet.room.players.length===4,'two matches');
  }
  await shot(h,'lobby-pc');await shot(b,'lobby-phone');
  await h.setViewportSize({width:1024,height:768});await shot(h,'lobby-tablet');
  await h.setViewportSize({width:1366,height:768});
  if(faults)await disconnect(h,room.teacher,'host',10000);
  await act(h,'start').click();
  await act(a,'rankAnswer').waitFor();
  await act(a,'rankAnswer',one.rankingQuestion.correctAnswer.id).tap();
  await until(()=>one.inventory.tickets===12,'answer');
  if(faults)await disconnect(a,one,'answer');
  assert.equal(one.inventory.tickets,12);
  await shot(b,'quiz');
  await approve(h,'advance');
  await act(a,'enhance').waitFor();
  room.signatureDraw=()=>.1;
  await act(a,'enhance').tap();
  await a.locator('[data-decision=class]').waitFor();
  if(faults)await disconnect(a,one,'choice',30000);
  await act(a,'sigPreview','bolt').tap();await act(a,'sigConfirm').tap();
  await until(()=>one.inventory.slots[0].classLocked,'class');
  assert.equal(one.inventory.tickets,11);
  await a.reload();await act(a,'enhance').waitFor();
  await until(()=>a.packet.me.inventory?.slots[0].classId==='bolt','reload');
  assert.equal(room.students.get(a.packet.me.id),one);
  assert.equal(a.sent.filter(t=>t==='join').length,1);
  await shot(a,'reload-forge');
  await approve(h,'advance');
  if(!cup){
    await act(a,'queue').tap();
    await until(()=>one.queue,'queue');
    if(faults){
      await disconnect(a,one,'queue');
      await a.getByText(/대기가 취소됐어요/).first().waitFor();
      assert.equal(one.queue,null);
      await act(a,'queue').tap();
    }
    await act(b,'queue').tap();
    await until(()=>one.currentMatch&&one.currentMatch===two.currentMatch,'paired');
    if(faults){
      for(const p of peers){
        await p.until(x=>x.state?.room.phase==='ACTIVE');
        await p.send('queue',signatureRef(p.state.me.inventory.slots[0]));
      }
      await until(()=>room.ranking.active.size===2,'second match');
      const other=[...room.ranking.active.keys()].find(id=>id!==one.currentMatch);
      await act(h,'rankWatch',other).click();
      await until(()=>room.teacher.focus===other,'host selection');
      assert.equal(a.packet.me.currentMatch,one.currentMatch);
      await shot(h,'switch');
      await disconnect(b,two,'battle');
    }
  }
  await a.locator('canvas.bf-game-canvas:visible').first().waitFor({timeout:20000});
  await shot(a,'battle');
  if(!cup){
    await approve(h,'endRanking');
    await until(()=>a.packet.room.phase==='DRAINING','draining');
    await shot(h,'draining');
    if(faults){
      await until(()=>one.recentMatches.length,'winner',50000);
      await disconnect(a,one,'winner');
    }
  }
  await until(()=>[a,b,h].every(p=>p.packet.room.phase==='RESULTS'),'results',65000);
  await act(h,'rematch').waitFor();
  await b.locator('.ct-records').first().waitFor();
  await a.locator('.ct-records').first().waitFor();
  mark('visibleAcrossThree');
  report.impact=await Promise.all([a,b,h].map(p=>p.evaluate(()=>window.impactLogs)));
  // Client A is deliberately disconnected at settlement in the cut run.
  const watched=report.impact[1];
  assert.ok(watched.length,'uninterrupted student saw the terminal update');
  for(const item of watched){
    assert.equal(item.revision,meta.abilityRevision);
    assert.equal(item.commits,1);assert.deepEqual(item.displayed,item.expected);
    assert.equal(item.seen.at(-1),item.tick);
  }
  await shot(h,'awards');await shot(b,'result');
  if(!cup){
    assert.equal(room.ranking.finalStandings.length,room.students.size);
    assert.equal(one.rating+two.rating,one.initialRating+two.initialRating);
    assert.equal(one.ratingDelta+two.ratingDelta,0);
    report.points={initial:one.initialRating+two.initialRating,final:one.rating+two.rating};
    if(faults)await disconnect(b,two,'results');
    await b.locator('.ct-records summary').first().click();
    if(faults)await b.evaluate(()=>window.cutReplay=true);
    await act(b,'replay').click();
    await b.locator('dialog[open] canvas').first().waitFor();
    report.replayRequests=b.sent.filter(t=>t==='replay').length;
    assert.equal(report.replayRequests,faults?2:1);
    await shot(b,'replay');
  }
  const previous=room.runId;
  await act(h,'rematch').click();
  await until(()=>room.runId!==previous&&[a,b,h].every(p=>p.packet.room.phase==='LOBBY'),'rematch');
  assert.equal(h.packet.room.code,code);
  await shot(a,'rematch');
  await h.locator('.sf-close-room summary').click();
  await approve(h,'close');
  await until(()=>game.rooms.size===0,'close');
  assert.deepEqual(report.errors,[]);
  await until(()=>timeline.serverResults!==undefined,'server marker');
  const start=timeline.draining??timeline.serverResults;
  for(const k in timeline)timeline[k]-=start;
  report.completed=true;
}
try{await run();}finally{
  await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
  for(const p of peers)p.disconnect();
  await browser.close();await game.close();tls.close();
}
