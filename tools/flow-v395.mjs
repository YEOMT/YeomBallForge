// Run against main ab01445. Local WS with phase, success and offer RNG fixtures only.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {TestPeer} from './ws-client.js';

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.9.5/flow';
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
async function until(fn,label,ms=14000){
  const end=Date.now()+ms;
  while(!fn()){assert.ok(Date.now()<end,label);await wait(25);}
}
async function student(){
  const teacher=await TestPeer.connect(ws),other=await TestPeer.connect(ws);
  const {code}=await teacher.send('create',{...meta,password});
  await other.send('join',{...meta,name:'레일',code});
  const room=game.rooms.get(code),p=await page(360,800,'?code='+code);
  const act=key=>p.locator('[data-action="'+key+'"]:visible').first();
  await p.locator('.entry-form [name=name]').fill('한빛');
  await p.locator('.entry-form [type=submit]').click();
  await until(()=>room.active().length===2,'join');
  await teacher.send('start');await teacher.until(peer=>peer.state.room.phase==='QUIZ');
  const [rail,me]=room.active();
  Object.assign(me.inventory.slots[0],signaturePreset(pure,3,'abc','b'));
  Object.assign(rail.inventory.slots[0],signaturePreset('sig_rail',19,'abc','b'));

  await teacher.send('advance',{confirm:true});
  await act('enhance').waitFor();
  me.inventory.battleSlotId=null;
  report.messages=[];
  me.socket.on('message',bytes=>{const msg=JSON.parse(bytes);if(msg.commandId)report.messages.push(msg.type);});
  const send=me.socket.send.bind(me.socket);
  // Delay the ordered stream including the state tied to each ACK.
  me.socket.send=(text,...args)=>setTimeout(()=>send(text,...args),420);
  await teacher.send('advance',{confirm:true});
  await other.until(peer=>peer.state.room.phase==='ACTIVE',20000);
  const tap=async sel=>p.locator(sel+':visible').first().tap();

  await tap('[data-action="rankTab"][data-value="live"]');
  report.sizes=[];
  for(const [width,height] of [[360,800],[390,844],[430,932],[768,1024],[844,390],[1024,768],[1366,768],[1920,1080]]){
    await p.setViewportSize({width,height});await wait(180);
    const q=act('queue');await q.waitFor();await q.focus();
    const box=await q.boundingBox(),doc=await p.evaluate(()=>document.documentElement.scrollWidth);
    report.sizes.push({width,height,box,doc,scroll:await p.evaluate(()=>scrollY)});
    await shot(p,'quick-'+width);
    assert.ok(box&&box.height>=44&&doc<=width+1&&box.y+box.height<=height+1,JSON.stringify(report.sizes.at(-1)));
  }
  await p.setViewportSize({width:360,height:800});await wait(250);
  const pos=await act('queue').boundingBox(),press=()=>p.touchscreen.tap(pos.x+pos.width/2,pos.y+pos.height/2);
  await act('queue').tap();await press();await wait(300);await press();
  await until(()=>me.queue,'one eligible');
  await act('cancelQueue').waitFor();await wait(630);await shot(p,'wait');
  assert.equal(report.messages.filter(m=>m==='queue').length,1);
  assert.equal(report.messages.filter(m=>m==='selectBattleSlot').length,1);
  assert.equal(me.inventory.battleSlotId,0);
  await act('cancelQueue').tap();await until(()=>!me.queue,'cancel');await wait(1000);
  me.socket.send=send;
  const sendInvite=()=>other.send('challenge',{...signatureRef(rail.inventory.slots[0]),targetId:me.id});
  await p.locator('.rank-entry [data-action="standings"]').tap();await wait(200);await shot(p,'board');
  await act('challenge').tap();await other.until(peer=>peer.state.me.incomingChallenge);
  assert.ok(!me.currentMatch);await wait(550);await shot(p,'outgoing');
  await act('cancelInvite').tap();await until(()=>!room.ranking.invites.has(me),'cancel invite');await wait(630);
  await sendInvite();await act('declineInvite').waitFor();await shot(p,'incoming');
  await act('declineInvite').tap();await until(()=>!room.ranking.invites.has(me),'decline');
  assert.ok(!me.currentMatch);await wait(750);
  await p.locator('.rank-entry [data-action="standings"]').tap();
  await act('challenge').tap({timeout:4500});await other.until(peer=>peer.state.me.incomingChallenge);
  assert.ok(!me.currentMatch);
  await other.send('challengeRespond',{inviteId:other.state.me.incomingChallenge.inviteId,accept:true});
  await until(()=>me.currentMatch,'approved');const id=me.currentMatch;
  await until(()=>me.recentMatches[0]===id,'settle',52000);
  await p.getByText('다시 빠른 대전',{exact:true}).first().waitFor();
  await shot(p,'result');await act('queue').tap();await until(()=>me.queue,'retry');
  assert.equal(me.recentMatches.length,1);
  await wait(600);await act('cancelQueue').tap();await until(()=>!me.queue,'cancel retry');
  await wait(600);await p.reload();await until(()=>room.active().includes(me)&&me.socket?.readyState===1,'resume');
  await tap('[data-action="rankTab"][data-value="live"]');await wait(650);
  assert.ok(!me.queue&&!me.currentMatch);
  assert.equal(report.messages.filter(m=>m==='queue').length,2);
  report.done=true;assert.deepEqual(report.errors,[]);await p.close();other.disconnect();teacher.disconnect();
}
try{await student();}finally{
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
