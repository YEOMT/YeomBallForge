// Real local teacher + pupil browser sessions, three additional headless WS peers.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {TestPeer} from './ws-client.js';

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.9.4/cup-ui';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID(),game=createGameServer({production:false,origins:[],password});

await mkdir(out,{recursive:true});
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/',ws=base.replace('http:','ws:')+'ws';
const report={engine,version:browser.version(),errors:[],layouts:[]};
const shot=async(p,name)=>p.screenshot({path:out+'/'+engine+'-'+name+'.png',scale:'css',animations:'disabled'});
async function page(width,height,path=''){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:width<900?2:1,
    isMobile:width<900,hasTouch:width<=1024,serviceWorkers:'block'});
  p.setDefaultTimeout(16000);
  p.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    if(typeof payload!=='string')return;
    const message=JSON.parse(payload);
    if(message.type==='state')p.packet=message;
    if(message.type==='battle'||message.type==='state')p.frame=message.battle??message.room?.battle;
  }));
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,200)));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
  await p.addInitScript(()=>localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false})));
  await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());await p.goto(base+path);return p;
}
async function until(fn,label,ms=14000){
  const end=Date.now()+ms;
  while(!fn()){assert.ok(Date.now()<end,label);await wait(25);}
}
const peers=[],pages=[];
const act=(p,key)=>p.locator('[data-action="'+key+'"]:visible').first();
const submit=p=>p.locator('.entry-form [type=submit]').click();
const approve=async(p,key)=>{await act(p,key).click();await p.locator('dialog[open] [value=ok]').click();};
async function size(p,width,height){
  await p.setViewportSize({width,height});
  // Playwright WebKit can acknowledge rotation before the browser has
  // delivered the new layout to ResizeObserver. Observe the target viewport
  // and two paint opportunities, even with the battle timeline paused.
  await p.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height],{timeout:2000});
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const layout=await p.evaluate(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect();
    const arena=box('.cup-board canvas'),board=box('.cup-board'),canvas=document.querySelector('.cup-board canvas');
    return {width:innerWidth,height:innerHeight,doc:document.documentElement.scrollWidth,
      arena:[arena.x,arena.y,arena.width,arena.height].map(Math.round),bottom:Math.round(arena.bottom),
      distortion:Math.abs(canvas.width/canvas.height/(arena.width/arena.height)-1),ratio:+(arena.width/board.width).toFixed(3),
      tiny:[...document.querySelectorAll('.cup-board button')].filter(b=>{
        const {width,height}=b.getBoundingClientRect();return width>0&&height>0&&Math.min(width,height)<44;
      }).map(b=>b.dataset.action)};
  });
  report.layouts.push(layout);console.log(layout);
  await shot(p,'play-'+width);
}
try{
  const h=await page(1366,768);pages.push(h);
  await h.locator('[data-open=create]').click();
  await h.getByText('수업 서버 연결됨',{exact:true}).waitFor();
  await h.locator('[name=password]').fill(password);await submit(h);
  await h.locator('[data-qr]').waitFor();
  const code=h.packet.room.code,room=game.rooms.get(code);
  if(!await h.locator('[name=mode]').isVisible())await h.locator('.sf-lobby-setup summary').click();
  await h.locator('[name=mode]').selectOption('tournament');
  await h.locator('.sf-settings [type=submit]').click();
  await until(()=>room.settings.mode==='tournament','mode');
  const a=await page(360,800,'?code='+code);pages.push(a);
  await a.locator('.entry-form [name=name]').fill('가람');await submit(a);
  await until(()=>a.packet,'join');
  for(const name of ['다온','한빛','하늘']){
    const peer=await TestPeer.connect(ws);peers.push(peer);
    await peer.send('join',{...meta,name,code});
  }
  await until(()=>h.packet.room.players.length===4,'roster');
  await act(h,'start').click();await until(()=>room.phase==='QUIZ','quiz');await approve(h,'advance');
  await until(()=>room.phase==='FORGE','forge');
  const ids=['sig_rail','sig_golden_spin','sig_pure_basic','sig_vampire'];
  room.active().forEach((p,i)=>Object.assign(p.inventory.slots[0],signaturePreset(ids[i],19,'abc','b')));
  await approve(h,'advance');
  const stage=async(phase,ms=16000)=>h.locator('.cup-board[data-stage="'+phase+'"]').waitFor({timeout:ms});
  await stage('round-intro');await shot(h,'intro');
  await stage('round-live');await a.locator('.cup-board[data-view=own] canvas').waitFor();
  const own=a.frame.arenas[0].id,other=h.frame.bracket.find(m=>m.canWatch&&m.id!==own).id;
  await h.locator('[data-action=cupWatch][data-value="'+other+'"]').click();
  await h.locator('.cup-board[data-view=host] [data-match-countdown]:visible').waitFor();
  assert.equal(a.frame.arenas[0].id,own);
  assert.ok(await act(h,'cupAdvance').isDisabled());assert.equal(await act(a,'cupWatch').count(),0);
  await shot(h,'start');await shot(a,'personal');
  await until(()=>room.cup.playMs>550,'real playback');
  await act(h,'pause').click();await until(()=>room.paused&&a.packet.room.paused,'pause');
  const frozen=room.cup.playMs;
  for(const [w,y] of [[1366,768],[1920,1080],[1024,768]])await size(h,w,y);
  for(const [w,y] of [[360,800],[390,844],[430,932],[768,1024],[844,390]])await size(a,w,y);
  await h.setViewportSize({width:1366,height:768});await a.setViewportSize({width:390,height:844});
  await act(h,'cupSplit').click();await shot(h,'split');
  const epoch=room.teacher.epoch;
  await h.reload();await until(()=>room.teacher.epoch>epoch,'reload');
  await h.locator('.cup-board[data-view=host] canvas').waitFor();
  assert.equal(room.cup.playMs,frozen);assert.equal(room.teacher.focus,other);
  report.pauseResume=true;
  await act(h,'resumeGame').click();await until(()=>!room.paused,'resume');
  await stage('round-results',55000);
  await until(()=>room.cup.mode==='bracket','finished channel',30000);
  await h.locator('[data-action=cupWatch][data-value="'+other+'"]:enabled').waitFor();
  await until(()=>h.frame.bracket.find(m=>m.id===other)?.viewState==='watched','watched');
  await shot(h,'results');
  assert.ok(await act(h,'cupAdvance').isEnabled());
  const results=room.duelReports.size;
  await h.locator('[data-action=cupWatch][data-value="'+own+'"]').click();
  await a.locator('.cup-board[data-view=host] [data-match-countdown]:visible').waitFor();
  await until(()=>room.cup.playMs>250,'complete record');
  assert.equal(a.frame.cupPresentation.playbackId,h.frame.cupPresentation.playbackId);
  assert.equal(a.frame.arenas[0].id,own);await shot(a,'shared');
  const oldRevision=room.cup.channelRevision;
  await act(h,'cupRestart').click();
  await until(()=>room.cup.channelRevision>oldRevision&&room.cup.playMs<0,'restart');
  assert.equal(room.duelReports.size,results);report.watchedAndRestarted=true;
  await act(h,'cupAdvance').click();await stage('round-intro');await shot(h,'next');
  assert.equal(room.duelReports.size,results);report.manualAdvance=true;
  assert.deepEqual(report.errors,[]);
  for(const v of report.layouts){
    assert.ok(v.doc<=v.width+1&&v.bottom<=v.height+1,v.width+'px overflow');assert.deepEqual(v.tiny,[]);
    assert.ok(v.distortion<.005,v.width+'px paused canvas aspect changed');
    if(v.width>=960)assert.ok(v.ratio>=.65&&v.ratio<=.75,v.width+'px ratio');
  }
}catch(error){
  for(const [i,p] of pages.entries()){
    console.log((await p.locator('body').innerText()).slice(-600));await shot(p,'debug-'+i);
  }
  throw error;
}finally{
  for(const p of peers)p.disconnect();
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
