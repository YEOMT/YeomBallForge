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

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.9.5/before';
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
  await teacher.send('advance',{confirm:true});
  await other.until(peer=>peer.state.room.phase==='ACTIVE',20000);
  const tap=async sel=>p.locator(sel+':visible').first().tap();
  await tap('[data-action="rankTab"][data-value="live"]');
  await wait(300);await shot(p,'live');
  report.selection=me.inventory.battleSlotId;
  console.log('battle',report.selection,await p.locator('.rank-entry').innerText({timeout:3000}));
  report.quick=[];
  if(!await act('queue').count()){
    await act('battlePicker').tap();await act('selectBattleSlot').tap();
    report.quick.push('battlePicker','selectBattleSlot');
  }
  await act('queue').tap();report.quick.push('queue');
  await until(()=>me.queue,'queue');await shot(p,'queue');
  await act('cancelQueue').tap();await until(()=>!me.queue,'cancel');
  await p.locator('.rank-entry [data-action="standings"]').tap();await wait(200);
  await shot(p,'standings');
  await act('challenge').tap();
  await other.until(peer=>peer.state.me.incomingChallenge);
  assert.ok(!me.currentMatch);
  report.direct=['standings','challenge'];await shot(p,'challenge');
  await p.close();other.disconnect();teacher.disconnect();
}
try{
  const home=await page(1366,768);
  await home.evaluate(()=>document.fonts.ready);await wait(450);
  await shot(home,'home');await home.getByText('볼 도감',{exact:true}).first().click();
  await home.locator('.sig-guide summary').first().click();await wait(200);await shot(home,'guide');
  await home.close();await student();
}finally{
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
