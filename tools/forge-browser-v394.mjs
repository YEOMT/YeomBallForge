// Regression test for main 33c00e6. Local WS with phase, success and offer RNG fixtures only.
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

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.9.4/forge';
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
async function student(width,mode){
  const teacher=await TestPeer.connect(ws),other=await TestPeer.connect(ws);
  const {code}=await teacher.send('create',{...meta,password});
  await other.send('join',{...meta,name:'레일',code});
  const room=game.rooms.get(code),p=await page(width,width<900?800:860,'?code='+code);
  const act=key=>p.locator('[data-action="'+key+'"]:visible').first();
  await p.locator('.entry-form [name=name]').fill('한빛');
  await p.locator('.entry-form [type=submit]').click();
  await until(()=>room.active().length===2,'join');
  await teacher.send('start');await teacher.until(peer=>peer.state.room.phase==='QUIZ');
  const [rail,me]=room.active();
  const ball=()=>me.inventory.slots[0],wallet=()=>me.inventory.tickets;
  const shots=label=>shot(p,label+'-'+width+'-'+mode);
  const result=report[mode]={width};
  if(mode==='reset'){
    Object.assign(ball(),signaturePreset('sig_vampire',17,'abc','b'),{investedTickets:40});
    me.inventory.safeguardUsed=ball().safeguardUsed=true;
  }else Object.assign(ball(),signaturePreset(pure,3,'abc','b'));
  Object.assign(rail.inventory.slots[0],signaturePreset('sig_rail',19,'abc','b'));

  const draws=[.001,.001,.96];room.signatureDraw=()=>draws.shift()??.001;
  await teacher.send('advance',{confirm:true});

  if(mode==='reset'){
    const btn=act('resetBall');
    await btn.waitFor();
    assert.match(await btn.innerText(),/\+24장/);
    await shots('forge');
    await act('askRisk').click();
    assert.match(await p.locator('.sig-risk').innerText(),/Lv\.18 → 실패 시 Lv\.8/);
    await shots('risk');await act('cancelRisk').click();
    const previous=wallet();await btn.click();
    const dialog=p.locator('dialog[open]');
    result.summary=await dialog.innerText();
    assert.match(result.summary,/히든/);assert.match(result.summary,/40장 중 24장/);
    await shots('confirm');
    await dialog.locator('[value="cancel"]').click();
    assert.equal(wallet(),previous);assert.equal(ball().classId,'sig_vampire');
    await btn.click();await dialog.locator('[value="ok"]').click();
    await until(()=>!!ball().resetChoiceId,'reset capability');await act('sigPreview').waitFor();
    const choices=await p.locator('[data-action=sigPreview]').count();
    assert.equal(choices,16);
    assert.equal(wallet(),previous+24);assert.equal(ball().pendingChoice,'class');
    const token=ball().resetChoiceId;
    await p.reload();await act('sigPreview').waitFor();assert.equal(ball().resetChoiceId,token);
    result.resumed=true;
    await shots('choice');
    await p.locator('[data-action=sigPreview][data-value='+pure+']').click();
    await act('sigConfirm').click();await until(()=>ball().classId===pure,'choose');
    assert.equal(wallet(),previous+24);assert.equal(ball().level,1);
    Object.assign(result,{refunded:wallet()-previous,choices,after:ball().classId});
  }else{
    const pay=act('enhance'),no=p.locator('[data-action="hidden"][data-value="no"]'),yes=p.locator('[data-action="hidden"][data-value="yes"]');
    const rect=async node=>node.evaluate(n=>{const {x,y,width,height}=n.getBoundingClientRect();return {x,y,width,height};});
    const center=r=>({x:r.x+r.width/2,y:r.y+r.height/2});
    const within=(point,r)=>point.x>=r.x&&point.x<=r.x+r.width&&point.y>=r.y&&point.y<=r.y+r.height;
    await pay.waitFor();await shots('forge');const before=await rect(pay);
    width<900?await pay.tap():await pay.click();
    await no.waitFor();
    const point=center(before);
    Object.assign(result,{point,no:await rect(no),yes:await rect(yes),expires:ball().hiddenOffer.expiresAt});
    const id=ball().hiddenOffer.offerId,unchanged=()=>assert.equal(ball().hiddenOffer?.offerId,id);
    const pick=width<900?p.touchscreen.tap.bind(p.touchscreen):p.mouse.click.bind(p.mouse);
    const fast=center(result.yes);
    await pick(fast.x,fast.y);await pick(point.x,point.y);await p.keyboard.press('Escape');
    await wait(120);unchanged();
    await shots('offer');
    for(const r of [result.yes,result.no]){
      assert.equal(within(point,r),false);assert.ok(r.height>=44);
    }
    await wait(490);
    for(let i=0;i<4;i++)await pick(point.x,point.y);
    await p.evaluate(()=>{
      const n=document.querySelector('[data-action=hidden][data-value=no]');
      n.dispatchEvent(new PointerEvent('pointerup',{pointerId:5,isPrimary:true,bubbles:true}));
      n.dispatchEvent(new MouseEvent('click',{detail:1,bubbles:true,cancelable:true}));
    });
    await wait(100);unchanged();
    result.overflow=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
    assert.equal(result.overflow,false);
    await p.setViewportSize({width:width===360?390:width-20,height:810});
    unchanged();assert.equal(ball().hiddenOffer.expiresAt,result.expires);
    if(mode==='keyboard'){
      await p.reload();await no.waitFor();unchanged();
      assert.equal(ball().hiddenOffer.expiresAt,result.expires);
      assert.equal(await p.evaluate(()=>document.activeElement.dataset.action==='hidden'),false);
      result.resumed=true;
      await no.focus();await no.press('Enter');
    }else if(mode==='touch')await yes.tap();
    else await no.click();
    await until(()=>!ball().hiddenOffer,'decision');
    assert.equal(ball().hidden,mode==='touch');
    result.after={classId:ball().classId,level:ball().level+1};
  }
  console.log(mode,result);
  await p.close();other.disconnect();teacher.disconnect();
}
try{
  for(const [width,mode] of [[360,'touch'],[1366,'mouse'],[390,'keyboard'],[360,'reset']])await student(width,mode);
  assert.deepEqual(report.errors,[]);
}catch(e){
  for(const c of browser.contexts())for(const p of c.pages()){
    console.log((await p.locator('body').innerText()).slice(-850));
    await shot(p,'debug');
  }
  throw e;
}finally{
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
