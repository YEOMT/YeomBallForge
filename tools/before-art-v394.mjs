// Run against main 33c00e6. Local WS with phase, success and offer RNG fixtures only.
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

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.9.4/before-art';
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

  const draws=[.001,.001,.96];room.signatureDraw=()=>draws.shift()??.001;
  await teacher.send('advance',{confirm:true});
  const pay=act('enhance');
  await pay.waitFor();await shot(p,'forge-360');
  const rect=async node=>node.evaluate(n=>{const {x,y,width,height}=n.getBoundingClientRect();return {x,y,width,height};});
  const before=await rect(pay);
  await pay.tap();
  const no=p.locator('[data-action="hidden"][data-value="no"]');
  await no.waitFor();
  const after=await rect(no),yes=await rect(p.locator('[data-action="hidden"][data-value="yes"]'));
  const center=r=>({x:r.x+r.width/2,y:r.y+r.height/2});
  const within=(point,r)=>point.x>=r.x&&point.x<=r.x+r.width&&point.y>=r.y&&point.y<=r.y+r.height;
  const point=center(before);
  report.touch={before,no:after,yes,point,overlapNo:within(point,after),overlapYes:within(point,yes)};
  console.log(report.touch);
  await shot(p,'offer-360');
  await p.touchscreen.tap(point.x,point.y);await wait(180);
  report.touch.samePointSelected=!me.inventory.slots[0].hiddenOffer;assert.ok(report.touch.overlapNo&&report.touch.samePointSelected);
  if(me.inventory.slots[0].hiddenOffer)await no.tap();
  await until(()=>!me.inventory.slots[0].hiddenOffer,'hidden');
  await teacher.send('advance',{confirm:true});
  await other.until(peer=>peer.state.room.phase==='ACTIVE',20000);
  await other.send('challenge',{...signatureRef(rail.inventory.slots[0]),targetId:me.id});
  // Delay only the first battle core to reproduce the cold-cache countdown.
  await p.route('**/ball_rail_transcend_core.png',async r=>{await wait(1500);await r.continue();});
  await act('acceptInvite').tap();
  await p.locator('canvas.bf-game-canvas:visible').first().waitFor();
  await wait(220);await shot(p,'countdown-360');
  await wait(1630);await shot(p,'decoded-360');
  report.countdown=await p.evaluate(()=>({text:document.body.innerText.slice(-250),
    art:performance.getEntriesByType('resource').filter(e=>e.name.includes('ball-v32')).map(r=>new URL(r.name).pathname)}));
  await until(()=>room.ranking.active.get(me.currentMatch)?.arena.tick>10,'live duel');
  await shot(p,'live-360');
  await p.close();other.disconnect();teacher.disconnect();
}
try{
  const home=await page(1366,768);
  await home.evaluate(()=>document.fonts.ready);await wait(400);
  await shot(home,'home-1366');await home.setViewportSize({width:360,height:800});
  await shot(home,'home-360');await home.close();
  await student();console.log(report.countdown);
}finally{
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
