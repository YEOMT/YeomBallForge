// Classroom through an actual browser and two WebSocket peers. Only RNG
// and the two initial builds are fixtures. Keep all artwork on loopback.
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

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.9.4/countdown';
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
async function student(mode){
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
  let release;
  const hold=new Promise(resolve=>{release=resolve;});
  let delayed=0;
  await p.route('**/ball_rail_transcend_core.png',async route=>{
    delayed++;
    await hold;
    if(mode==='corrupt')return route.fulfill({status:200,contentType:'image/png',body:'intentionally corrupt PNG'});
    await route.continue();
  });
  await p.evaluate(()=>{
    window.painted=[];
    const ctx=CanvasRenderingContext2D.prototype,original=ctx.drawImage;
    ctx.drawImage=function(img,...rect){
      if(img?.src?.includes('/ball-v32/')||img?.src?.includes('/ball-v27/')){
        const src=img.src.split('/').pop();
        if(!window.painted.includes(src))window.painted.push(src);
      }
      return original.call(this,img,...rect);
    };
  });
  await teacher.send('advance',{confirm:true});
  await other.until(peer=>peer.state.room.phase==='FORGE');
  await teacher.send('advance',{confirm:true});
  await other.until(peer=>peer.state.room.phase==='ACTIVE',20000);
  await other.send('challenge',{...signatureRef(rail.inventory.slots[0]),targetId:me.id});
  const invitation=act('acceptInvite');
  await invitation.waitFor();
  const preloaded=delayed>0;
  await invitation.tap();
  await p.locator('canvas.bf-game-canvas:visible').first().waitFor();
  await until(()=>delayed>0,'rail preload');
  await wait(180);
  const tick=()=>room.ranking.active.get(me.currentMatch)?.arena.tick;
  const before=await p.evaluate(()=>window.painted);
  assert.equal(tick(),0);
  assert.ok(!before.some(n=>n.includes('ball_rail_')));
  if(mode==='slow')await shot(p,'waiting');
  release();
  const expected='ball_rail_transcend_'+(mode==='slow'?'core':'card')+'.png';
  await p.waitForFunction(src=>window.painted.includes(src),expected);
  const decodedTick=tick(),after=await p.evaluate(()=>window.painted);
  assert.equal(decodedTick,0);
  assert.ok(after.includes('ball_pure_basic_core.png'),JSON.stringify(after));
  assert.equal(delayed,1);
  await shot(p,mode);
  await until(()=>tick()>10,'live duel');
  report[mode]={preloaded,delayed,before,after,decodedTick,liveTick:tick()};
  await p.close();other.disconnect();teacher.disconnect();
}
try{
  for(const mode of ['slow','corrupt'])await student(mode);
  assert.deepEqual(report.errors,[]);
  console.log(report);
}finally{
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
