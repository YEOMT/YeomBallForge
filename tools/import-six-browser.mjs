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

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.11.0/ui';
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
    isMobile:width<900,hasTouch:true,serviceWorkers:'block'});
  p.setDefaultTimeout(30000);
  p.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    if(typeof payload!=='string')return;
    const message=JSON.parse(payload);
    if(message.type==='state')p.packet=message;
    if(message.type==='battle'||message.type==='state')p.frame=message.battle??message.room?.battle;
  }));
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,200)));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
  await p.addInitScript(()=>{localStorage.setItem("ballforge-auto-next","off");localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false}));});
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
const dimensions=[[360,780],[390,844],[430,932],[768,1024],[1024,768],[1366,768],[1920,1080],[844,390]];
async function grid(a,width,height){
  await a.setViewportSize({width,height});
  const pick=a.locator('.sig-classes [data-value=sig_mason]'),confirm=act(a,'sigConfirm');
  await pick.scrollIntoViewIfNeeded();await pick.tap();await confirm.waitFor();
  await a.waitForFunction(()=>document.querySelector('.sig-classes [data-value=sig_mason][aria-pressed=true]'));
  await wait(220);
  const m=await a.evaluate(()=>{
    const list=document.querySelector('.sig-classes'),cards=[...list.querySelectorAll('button')];
    const btn=document.querySelector('[data-action=sigConfirm]'),active=list.querySelector('[aria-pressed=true]');
    const r=btn.getBoundingClientRect(),h=active.getBoundingClientRect();
    return {width:innerWidth,height:innerHeight,doc:document.documentElement.scrollWidth,
      btnBottom:r.bottom,btnHeight:r.height,btnActive:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===btn,
      activeVisible:document.elementFromPoint(h.x+h.width/2,h.y+h.height/2)?.closest('button')===active,
      cols:new Set(cards.map(b=>b.offsetLeft)).size,gridWidth:list.clientWidth,gridHeight:list.clientHeight,
      shortest:Math.min(...cards.map(b=>b.offsetHeight)),count:cards.length,new:list.querySelectorAll('.sig-new').length,
      overflow:cards.filter(b=>b.scrollWidth>b.clientWidth+1||b.scrollHeight>b.clientHeight+1).map(b=>b.dataset.value)};
  });
  report.layouts.push(m);console.log(width,JSON.stringify(m));
  await shot(a,'choose-'+width);
  await a.locator('.sig-classes [data-value=crimson]').tap();
}
try{
  const h=await page(1366,768);pages.push(h);
  await h.locator('[data-open=create]').click();
  await h.getByText('수업 서버 연결됨',{exact:true}).waitFor();
  await h.locator('[name=password]').fill(password);await submit(h);
  await h.locator('[data-qr]').waitFor();
  const code=h.packet.room.code,room=game.rooms.get(code);
  const a=await page(360,780,'?code='+code);pages.push(a);
  await a.locator('.entry-form [name=name]').fill('하늘');await submit(a);
  await until(()=>a.packet,'join');
  for(const name of ['다온','한빛','여름']){
    const peer=await TestPeer.connect(ws);peers.push(peer);
    await peer.send('join',{...meta,name,code});
  }
  await until(()=>h.packet.room.players.length===4,'roster');
  await act(h,'start').click();await until(()=>room.phase==='QUIZ','quiz');
  const me=room.students.get(a.packet.me.id);
  room.signatureDraw=()=>0;
  await approve(h,'advance');await act(a,'enhance').tap();
  await a.locator('.sig-classes').waitFor();
  for(const [width,height] of dimensions)await grid(a,width,height);
  await a.locator('.sig-classes [data-value=sig_mason]').tap();
  await act(a,'sigConfirm').tap();await until(()=>me.inventory.slots[0].classId==='sig_mason','confirmed');
  report.selected=me.inventory.slots[0].classId;
  assert.ok(report.layouts.every(m=>m.doc<=m.width+1&&m.shortest>=44&&m.btnHeight>=44&&m.btnActive&&m.activeVisible&&
    !m.overflow.length&&m.count===20&&m.new===4&&m.cols>=3&&m.cols<=5));
  assert.deepEqual(report.errors,[]);
  report.done=true;
}catch(error){
  const p=pages.at(-1);if(p){console.error((await p.locator('body').innerText()).slice(-510));await p.screenshot({path:'artifacts/v311/ui/'+engine+'-debug.png'});}
  throw error;
}finally{
  for(const p of peers)p.disconnect();
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
