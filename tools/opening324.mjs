// Browser verification uses loopback only. PLAYWRIGHT_MODULE may point to
// an external Playwright installation. Build dist before running this script.
import {once} from 'node:events';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
import {SIGNATURE_CLASSES as classes} from '../packages/content/signature-v3.js';
import {MOMENTS324} from '../packages/content/moments324.js';
import {scenes} from '../public/assets/ui/opening324/manifest.js';

const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE):'playwright');
const game=createGameServer({production:false,origins:[]});
game.server.listen(0,'127.0.0.1');
await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/';
const source='https://github.com/YEOMT/YeomBallForge/tree/main';
const out='docs/evidence-v3.24.0/opening';
const build=process.env.OPENING_DIST||'dist';
const sizes=[[320,568],[360,800],[390,844],[768,1024],[1024,768],[1366,768],[1920,1080],[844,390]];
const errors=[],expected=[],messages=[];
const delay=n=>new Promise(resolve=>setTimeout(resolve,n));
await mkdir(out,{recursive:true});

game.wss.on('connection',socket=>socket.on('message',raw=>{
  const msg=JSON.parse(raw);
  if(!['create','probe','join','resume'].includes(msg.type))return;
  messages.push({type:msg.type,keys:Object.keys(msg).sort(),partyMode:msg.partyMode,
    formationSeconds:msg.formationSeconds,finalTournament:msg.finalTournament});
}));
const created=()=>messages.filter(m=>m.type==='create');

let engine,browser;
async function page({width=1366,height=768,percent=0,touch=true,motion='reduce',pixelRatio=1,context}={}){
  const page=context?await context.newPage():await browser.newPage({
    viewport:{width,height},reducedMotion:motion,hasTouch:touch,deviceScaleFactor:pixelRatio
  });
  page.setDefaultTimeout(30000);
  page.setDefaultNavigationTimeout(90000);
  page.on('pageerror',e=>{console.error(engine,'page error',e.message);errors.push(['page',e.name]);});
  page.on('console',m=>{
    if(m.type()!=='error')return;
    const issue=['console',m.text().slice(0,100).replaceAll(base,'/')];
    (page.expectedFault?expected:errors).push(issue);
  });
  page.on('response',r=>{
    if(r.status()>=400)(page.expectedFault?expected:errors).push([r.status(),new URL(r.url()).pathname]);
  });
  page.on('request',r=>{
    if(r.url().startsWith('http')&&!r.url().startsWith(base))errors.push(['external',new URL(r.url()).origin]);
  });
  // Inject a deterministic *presentation* draw, leaving identity and command IDs untouched.
  await page.addInitScript(percent=>{
    const original=Crypto.prototype.getRandomValues;
    window.posterDraws=0;
    Crypto.prototype.getRandomValues=function(a){
      if(a instanceof Uint32Array&&a.length===1){
        window.posterDraws++;a[0]=Math.floor(percent*2**32/100);return a;
      }
      return original.call(this,a);
    };
    localStorage.setItem('ballforge-prefs','{"music":false}');
    new MutationObserver((_,obs)=>{
      if(document.querySelector('[data-poster]')){
        window.interactiveAt=Math.round(performance.now());obs.disconnect();
      }
    }).observe(document,{childList:true,attributes:true,subtree:true,attributeFilter:['data-poster']});
    performance.setResourceTimingBufferSize(2000);
  },percent);
  return page;
}

async function shot(p,name){
  await p.screenshot({path:out+'/'+name+'.jpg',quality:90,scale:'css',animations:'disabled'});
}
async function decode(p){
  await p.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('#home img')].map(img=>img.decode()));
  });
}
async function sourceLink(locator){
  assert.deepEqual(await locator.evaluate(a=>[a.href,a.target,a.rel,a.getAttribute('aria-label'),a.textContent.trim()]),
    [source,'_blank','noopener noreferrer','GitHub 최신 소스 새 탭','GitHub']);
}
async function bounds(p){
  return p.evaluate(()=>{
    const rect=s=>{
      const {x,y,width,height}=document.querySelector(s).getBoundingClientRect();
      return [x,y,width,height].map(x=>+x.toFixed(2));
    };
    const selectors=['[data-open=join]','[data-open=create]','[data-open=practice]','[data-open=art]','#source'];
    const buttons=[...document.querySelectorAll('#home button,#home a')].filter(el=>el.getClientRects().length);
    const tooSmall=buttons.filter(el=>{
      const {width,height}=el.getBoundingClientRect();
      return width<43.99||height<43.99;
    }).map(el=>el.outerHTML.slice(0,65));
    const collisions=[];
    for(const [i,b] of buttons.entries()){
      const r=b.getBoundingClientRect();
      if(!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))collisions.push('hit '+i);
      for(const c of buttons.slice(i+1)){
        const q=c.getBoundingClientRect();
        if(Math.min(r.right,q.right)-Math.max(r.left,q.left)>1&&Math.min(r.bottom,q.bottom)-Math.max(r.top,q.top)>1)
          collisions.push([b.getAttribute('aria-label')||b.textContent,c.getAttribute('aria-label')||c.textContent]);
      }
    }
    return {width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,
      documentHeight:document.documentElement.scrollHeight,actions:selectors.map(rect),tooSmall,collisions};
  });
}
function assertBounds(data){
  assert.ok(data.documentWidth<=data.width);
  for(const [x,y,w,h] of data.actions)assert.ok(x>=0&&x+w<=data.width+1&&y>=0&&y+h<=data.height+1,JSON.stringify(data));
  assert.deepEqual(data.tooSmall,[],JSON.stringify(data));
  assert.deepEqual(data.collisions,[],JSON.stringify(data));
}
async function responsive(){
  const p=await page();
  await p.goto(base);
  await decode(p);
  await sourceLink(p.locator('#source'));
  const data=[];
  for(const [width,height] of sizes){
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const item=await bounds(p);
    console.log(engine,width,item.documentWidth,item.documentHeight,item.collisions);
    assertBounds(item);data.push(item);
    if(engine==='chromium'||width===320||width===844)await shot(p,engine+'-'+width);
  }
  assert.equal(await p.evaluate(()=>window.posterDraws),1);
  await p.setViewportSize({width:683,height:384});
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))); // 1366x768 at 200% layout size.
  assertBounds(await bounds(p));
  await p.locator('[data-open=join]').tap();
  await p.locator('input[name=code]').fill('003519');
  await p.keyboard.press('ArrowRight');
  assert.equal(await p.locator('[data-opening]').getAttribute('data-poster'),'P01');
  await p.locator('input[name=name]').fill('나래');
  await p.setViewportSize({width:390,height:306}); // reduced room above a keyboard
  await p.locator('.entry-form [type=submit]').scrollIntoViewIfNeeded();
  assert.ok(await p.locator('.entry-form [type=submit]').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  await p.setViewportSize({width:844,height:390});
  assert.equal(await p.inputValue('[name=code]'),'003519');
  assert.equal(await p.inputValue('[name=name]'),'나래');
  await p.locator('.entry-form [type=submit]').focus();
  await p.keyboard.press('Tab');
  assert.ok(await p.locator('#dismiss').evaluate(el=>el===document.activeElement));
  await p.keyboard.press('Shift+Tab');
  assert.ok(await p.locator('.entry-form [type=submit]').evaluate(el=>el===document.activeElement));
  await p.keyboard.press('Escape');
  await p.locator('dialog[open]').waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>window.posterDraws),1);
  await p.close();
  return data;
}
async function loadPoster(scene,percent,width,height,dpr){
  const p=await page({width,height,pixelRatio:dpr,percent});
  const sizes=[];
  p.on('response',res=>{
    if(res.request().resourceType()==='image'){
      sizes.push({path:new URL(res.url()).pathname,bytes:Number(res.headers()['content-length'])});
    }
  });
  await p.goto(base);
  await decode(p);
  assert.equal(await p.locator('[data-opening]').getAttribute('data-poster'),scene.id);
  assert.deepEqual(await p.locator('[data-star]').evaluateAll(rows=>rows.map(b=>b.dataset.star)),scene.cast);
  assert.equal(sizes.filter(x=>x.path.includes('/opening324/')).length,1);
  assert.equal(sizes.filter(x=>x.path.includes('/ball-v')).length,scene.cast.length);
  assertBounds(await bounds(p));
  const bytes=sizes.reduce((n,row)=>n+row.bytes,0);
  assert.ok(bytes>0&&bytes<=(width<600?650:1024)*1024,JSON.stringify({width,bytes,sizes}));
  const timing=await p.evaluate(()=>({
    interactiveMs:window.interactiveAt,decodedMs:Math.round(performance.now()),
    transferBytes:performance.getEntriesByType('resource').filter(r=>r.initiatorType==='img').reduce((n,r)=>n+(r.transferSize||0),0)
  }));
  if(width>600&&engine==='chromium'){
    await p.locator('[data-opening]').screenshot({path:out+'/'+scene.id+'.jpg',quality:90,scale:'css'});
  }
  if(!scene.cast.length){
    assert.equal(await p.locator('[data-star]').count(),0);
    const text=await p.locator('#home').innerHTML();
    for(const c of Object.values(classes).filter(c=>c.hidden))assert.ok(!text.includes(c.n[0])&&!text.includes(c.id));
    if(width>600)await p.keyboard.press('ArrowRight');
    else await p.locator('[data-step="-1"]').tap();
    assert.equal(await p.locator('[data-opening]').getAttribute('data-poster'),width>600?'P01':'P06');
    assert.equal(await p.evaluate(()=>window.posterDraws),1);
  }
  await p.close();
  return {scene:scene.id,width,height,dpr,bytes,...timing,images:sizes};
}
async function posters(){
  const data=[];
  let lower=0;
  for(const scene of scenes){
    const percent=lower+.5;
    console.log(engine,scene.id);
    const [mobile,desktop]=await Promise.all([
      loadPoster(scene,percent,390,844,3),loadPoster(scene,percent,1920,1080,1)]);
    data.push(mobile,desktop);
    lower+=scene.weight;
  }
  if(engine==='chromium'){
    const sheet=await browser.newPage({viewport:{width:1200,height:1450}});
    const posters=await Promise.all(scenes.map(async s=>{
      const src=await readFile(out+'/'+s.id+'.jpg');
      return '<img alt="'+s.id+'" src="data:image/jpeg;base64,'+src.toString('base64')+'">';
    }));
    await sheet.setContent('<style>body{margin:0;background:#0a1423;display:grid;grid-template-columns:repeat(2,1fr);gap:10px;padding:10px}img{width:100%}</style>'+posters.join(''));
    await sheet.screenshot({path:out+'/posters.jpg',quality:90,fullPage:true});
    await sheet.close();
  }
  return data;
}
async function skills(){
  const p=await page({width:390,height:844,motion:'no-preference'});
  await p.goto(base);await decode(p);
  const result={ordinary:[],hiddenGuideFixture:[]};
  const animation=await p.locator('.star-actor img').first().evaluate(el=>getComputedStyle(el).animationName);
  assert.ok(animation.includes('star-float'));
  const current=()=>p.locator('[data-opening]').getAttribute('data-poster');
  for(const scene of scenes.filter(s=>s.cast.length)){
    assert.equal(await current(),scene.id);
    for(const id of scene.cast){
      const button=p.locator('[data-star="'+id+'"]');
      if(engine==='chromium')await button.tap();
      else {await button.focus();await p.keyboard.press('Enter');}
      const preview=p.locator('.star-preview');
      assert.deepEqual(await preview.evaluate(el=>[...el.querySelectorAll('strong,span,p')].map(x=>x.textContent)),
        [classes[id].n[0],MOMENTS324[id].element,MOMENTS324[id].preview]);
      if(id==='sig_iai'){
        await p.waitForTimeout(480);
        await shot(p,engine+'-skill');
        await p.locator('[data-open=join]').tap();
        await p.locator('.entry-form').waitFor();
        await p.keyboard.press('Escape');
        await p.locator('[data-detail]').tap();
        await p.locator('.sg-zoom:not([hidden])').waitFor();
        assert.match(await p.locator('.sg-zoom').textContent(),/발도볼/);
        await p.locator('#dismiss').click();
        await p.locator('dialog[open]').waitFor({state:'hidden'});
      }else await p.keyboard.press('Escape');
      assert.ok(await button.evaluate(b=>document.activeElement===b),id);
      result.ordinary.push(id);
    }
    await p.keyboard.press('ArrowRight');
  }
  assert.equal(await current(),'P01');
  assert.equal(await p.evaluate(()=>window.posterDraws),1);
  await p.locator('[data-open=settings]').tap();
  const low=p.locator('.prefs label').filter({hasText:'모션 줄이기'}).locator('input');
  await low.check();
  await p.locator('#dismiss').tap();
  assert.equal(await p.locator('.star-actor img').first().evaluate(el=>getComputedStyle(el).animationName),'none');
  await p.locator('[data-star="sig_iai"]').tap();
  assert.ok(await p.locator('[data-replay-skill]').isHidden());
  await p.locator('[data-close-skill]').tap();
  await p.locator('[data-open=art]').tap();
  const hidden=Object.values(classes).filter(c=>c.hidden).map(c=>c.id);
  assert.equal(await p.locator('.sg-card:disabled').count(),16);
  // Use the game's guide with an explicit discovery fixture, separately from
  // the anonymous home. This neither marks a ball as found nor opens a seat.
  result.hiddenGuideFixture=await p.evaluate(async ids=>{
    const {guideMarkup,bindGuide}=await import('./signature-guide.js');
    const body=document.querySelector('#dialog-content');
    const checked=[];
    for(const id of ids){
      body.innerHTML=guideMarkup([id]);bindGuide(body,[id]);
      const known=body.querySelectorAll('.sg-found');
      if(known.length!==1||known[0].dataset.guideJob!==id)throw Error('discovery gate');
      known[0].click();
      body.querySelector('[data-skill]').click();
      checked.push([id,body.querySelector('.sg-skill p').textContent]);
    }
    return checked;
  },hidden);
  for(const [id,text] of result.hiddenGuideFixture)assert.equal(text,MOMENTS324[id].preview);
  assert.equal(result.hiddenGuideFixture.length,16);
  await p.waitForTimeout(350);
  await p.close();
  return result;
}

async function loading(){
  const p=await page({width:390,height:844,motion:'no-preference'});
  let allow;
  const gate=new Promise(resolve=>allow=resolve);
  await p.route('**/assets/**',async route=>{
    if(route.request().resourceType()==='image')await gate;
    await route.continue();
  });
  await p.goto(base,{waitUntil:'domcontentloaded'});
  await p.locator('[data-poster]').waitFor();
  const before=await bounds(p);
  const interactiveMs=await p.evaluate(()=>window.interactiveAt);
  await p.locator('[data-open=create]').tap();
  await p.getByText('수업 서버 연결됨',{exact:true}).waitFor();
  const firstSubmit=await p.locator('.entry-form [type=submit]').boundingBox();
  const paused=await p.locator('.star-actor img').first().evaluate(el=>getComputedStyle(el).animationPlayState);
  assert.equal(paused,'paused');
  allow();
  await decode(p);
  assert.deepEqual(await p.locator('.entry-form [type=submit]').boundingBox(),firstSubmit);
  await p.locator('#dismiss').tap();
  const after=await bounds(p);
  assert.deepEqual(before.actions,after.actions);
  await p.close();

  const broken=await page({width:390,height:844});
  broken.expectedFault=true;
  await broken.route(/opening324\/P01-\d+\.webp|ball_iai_icon\.png/,route=>route.fulfill({status:404,body:''}));
  await broken.goto(base);await broken.waitForSelector('[data-poster]');
  await broken.waitForFunction(()=>document.querySelector('[data-star="sig_iai"] img')?.naturalWidth>0);
  assert.equal(await broken.locator('.star-backdrop img').count(),0);
  const fallback=await bounds(broken);
  assert.deepEqual(before.actions,fallback.actions);
  await shot(broken,engine+'-fallback');
  await broken.close();
  return {interactiveMs,before,after,fallback,paused};
}
async function entries(){
  const summary={attempts:[]};
  const initial=game.rooms.size;
  for(const seconds of [0,30,60,90,120]){
    const start=created().length;
    const width=seconds?390:1366,height=seconds?844:768;
    const p=await page({width,height});
    await p.goto(base);
    await p.locator('[data-open=create]').tap();
    await p.getByText('수업 서버 연결됨',{exact:true}).waitFor();
    await p.keyboard.press('Escape');
    await p.locator('[data-open=create]').tap();
    await p.getByText('수업 서버 연결됨',{exact:true}).waitFor();
    assert.equal(created().length,start);
    const form=p.locator('.entry-form');
    const time=form.locator('[name=formationSeconds]');
    assert.equal(await p.locator('input[type=password],input[name=password],input[autocomplete*=password]').count(),0);
    assert.equal(await form.locator('[name=partyMode]:checked').inputValue(),'solo');
    assert.ok(await time.isDisabled()&&await time.isHidden());
    if(!seconds)await shot(p,engine+'-solo');
    await form.locator('[value=duo]').check();
    assert.equal(await time.inputValue(),'60');
    await time.selectOption(String(seconds||90));
    if(!seconds){
      await form.locator('[value=solo]').check();
      assert.ok(await time.isDisabled()&&await time.isHidden());
    }else if(seconds===90)await shot(p,engine+'-duo');
    const commit=form.locator('[type=submit]');
    await commit.tap();
    await form.evaluate(form=>{form.requestSubmit();form.requestSubmit();});
    await p.keyboard.press('Enter');
    await p.locator('[data-qr]').waitFor();
    await p.locator('[data-qr]').evaluate(img=>img.decode());
    assert.equal(created().length,start+1);
    const sent=created().at(-1);
    const expected=[...Object.keys(SIGNATURE_HANDSHAKE),'commandId','type','partyMode','finalTournament'];
    if(seconds)expected.push('formationSeconds');
    assert.deepEqual(sent.keys,expected.sort());
    assert.equal(sent.finalTournament,true);
    assert.equal(sent.partyMode,seconds?'duo':'solo');
    assert.equal(sent.formationSeconds,seconds||undefined);
    const code=await p.locator('.sf-code').textContent();
    assert.match(code,/^\d{6}$/);
    const room=game.rooms.get(code);
    assert.equal(room.settings.partyMode,sent.partyMode);
    if(seconds)assert.equal(room.settings.formationSeconds,seconds);
    summary.attempts.push(sent);
    if(!seconds){
      await shot(p,engine+'-lobby');
      const qr=new URL(await p.locator('[data-qr]').getAttribute('src'));
      assert.equal(qr.searchParams.get('url'),base+'?code='+code);
      assert.equal(qr.searchParams.size,1);
      const epoch=room.teacher.epoch;
      await p.reload();
      await p.locator('[data-qr]').waitFor();
      assert.equal(room.teacher.epoch,epoch+1);
      assert.equal(await p.evaluate(()=>window.posterDraws),0);
      assert.equal(created().length,start+1);
      summary.teacherReload=true;
      const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
      const q=await page({context});
      await q.goto(qr.searchParams.get('url'));
      assert.equal(await q.inputValue('[name=code]'),code);
      assert.equal(await q.evaluate(()=>window.posterDraws),0);
      await shot(q,engine+'-qr');
      await q.locator('[data-other-room]').tap();
      assert.equal(await q.inputValue('[name=code]'),'');
      await q.locator('[name=code]').fill(code);
      await q.locator('[name=name]').fill('나래');
      await q.locator('.entry-form [type=submit]').tap();
      await q.locator('.sf-lobby-name').waitFor();
      assert.equal(room.active().length,1);
      const member=room.active()[0],firstEpoch=member.epoch;
      assert.equal(member.role,'student');
      assert.equal(await q.locator('[data-qr]').count(),0);
      const r=await page({context});
      await q.close();
      await r.goto(base+'?code='+code);
      assert.equal(await r.locator('.entry-form [type=submit]').innerText(),'내 공으로 이어하기');
      assert.ok(await r.locator('[data-forget]').isVisible());
      await r.locator('.entry-form [type=submit]').click();
      await r.locator('.sf-lobby-name').waitFor();
      assert.equal(room.active().length,1);
      assert.equal(room.active()[0].id,member.id);
      assert.equal(room.active()[0].epoch,firstEpoch+1);
      summary.qrRole=member.role;
      summary.sameSeatOnNewTab=true;
      await context.close();
    }
    await p.close();
  }
  assert.equal(game.rooms.size,initial+5);
  return summary;
}

async function pages(){
  const p=await page({width:390,height:844});
  await p.route(base+'YeomBallForge/**',async route=>{
    const file=decodeURIComponent(new URL(route.request().url()).pathname).slice('/YeomBallForge/'.length)||'index.html';
    if(file.includes('..'))return route.abort();
    return route.fulfill({path:build+'/'+file});
  });
  const path=base+'YeomBallForge/';
  await p.goto(path);
  await decode(p);
  await sourceLink(p.locator('#source'));
  assert.deepEqual(await p.evaluate(()=>[BALLFORGE_CONFIG.requiresBackend,BALLFORGE_CONFIG.wsUrl]),[true,'']);
  const leadingZero=await p.evaluate(async()=>{
    const {studentLink}=await import('./classroom-live.js');
    return String(studentLink('https://yeomt.github.io/YeomBallForge/?other=bad#unused','001204'));
  });
  assert.equal(leadingZero,'https://yeomt.github.io/YeomBallForge/?code=001204');
  await p.goto(path+'?code=001204');
  await p.getByText('서버 설정 필요',{exact:true}).last().waitFor();
  await sourceLink(p.locator('#dialog-content a'));
  await shot(p,engine+'-server-setup');
  await p.locator('#try-practice').tap();
  await p.locator('.practice-app').waitFor();
  await p.locator('#dismiss').tap();
  await p.locator('[data-open=art]').tap();
  await p.locator('.art-shelf').waitFor();
  assert.equal(await p.locator('.sg-card:disabled').count(),16);
  await p.close();
  const q=await page();
  await q.goto(base+'?code=001204&role=teacher&create=1');
  assert.equal(await q.inputValue('[name=code]'),'001204');
  assert.ok(await q.locator('[data-other-room]').isVisible());
  assert.equal(await q.evaluate(()=>window.posterDraws),0);
  await q.close();
  return {homeSource:source,setupSource:source,leadingZero,practice:true,guide:true};
}
async function faults(){
  const p=await page({width:360,height:800});
  const initial=created().length;
  // Keep real sockets and the original server. Test-only loss and delay occur
  // before the application's message listener, never on outgoing commands.
  await p.addInitScript(()=>{
    const Native=WebSocket;
    window.WebSocket=class extends Native{
      constructor(...args){
        super(...args);
        this.addEventListener('message',event=>{
          if(window.loss==='drop')event.stopImmediatePropagation();
          if(window.loss==='delay'){
            event.stopImmediatePropagation();
            setTimeout(()=>this.onmessage?.(event),900);
          }
        });
      }
    };
  });
  await p.goto(base);
  const poster=await p.locator('[data-opening]').getAttribute('data-poster');
  const checkStable=async(a,b)=>{
    for(const key of ['x','y','height','width'])assert.ok(Math.abs(a[key]-b[key])<1,'changed submit '+key);
  };
  const c=p.locator('[data-open=create]'),submit=p.locator('.entry-form [type=submit]');
  const retry=p.locator('[data-recheck]');
  await p.evaluate(()=>{window.loss='drop';});
  await c.tap();
  const submitBefore=await submit.boundingBox();
  await p.getByText('서버 연결 실패',{exact:true}).waitFor();
  await checkStable(submitBefore,await submit.boundingBox());
  await shot(p,engine+'-probe-timeout');
  await p.evaluate(()=>{window.loss=null;});
  await retry.tap();
  await p.getByText('수업 서버 연결됨',{exact:true}).waitFor();
  assert.equal(created().length,initial);
  await checkStable(submitBefore,await submit.boundingBox());
  await p.evaluate(()=>{window.loss='drop';});
  await submit.tap();
  await p.getByText('만드는 중',{exact:true}).waitFor();
  await p.keyboard.press('Enter');
  await p.keyboard.press('Escape');
  await p.locator('form.entry-form').evaluate(f=>{f.requestSubmit();f.requestSubmit();});
  await p.getByText('서버 연결 실패',{exact:true}).waitFor();
  await delay(850);
  assert.equal(created().length,initial+1);
  assert.equal(await p.locator('[data-opening]').getAttribute('data-poster'),poster);
  assert.equal(await p.evaluate(()=>window.posterDraws),1);
  await p.evaluate(()=>{window.loss=null;});
  await retry.tap();
  await p.getByText('수업 서버 연결됨',{exact:true}).waitFor();
  assert.equal(created().length,initial+1);
  await p.evaluate(()=>{window.loss='delay';});
  await submit.tap();
  await p.getByText('만드는 중',{exact:true}).waitFor();
  await p.locator('form.entry-form').evaluate(f=>{f.requestSubmit();f.requestSubmit();});
  await p.locator('[data-qr]').waitFor();
  assert.equal(created().length,initial+2);
  await p.close();
  const q=await page();
  q.expectedFault=true;
  await q.goto(base);
  await q.evaluate(()=>{BALLFORGE_CONFIG.version='3.23.0';});
  await q.locator('[data-open=create]').tap();
  await q.getByText('새로고침 필요',{exact:true}).waitFor();
  await q.locator('#dismiss').tap();
  // An ephemeral port that has just been released cannot host a classroom.
  const offline=createGameServer({production:false,origins:[]});
  offline.server.listen(0,'127.0.0.1');await once(offline.server,'listening');
  const port=offline.server.address().port;
  await offline.close();
  await q.evaluate(port=>{delete BALLFORGE_CONFIG.version;BALLFORGE_CONFIG.wsUrl='ws://127.0.0.1:'+port+'/ws';},port);
  await q.locator('[data-open=create]').tap();
  await q.getByText('서버 연결 실패',{exact:true}).waitFor();
  assert.equal(await q.locator('[data-recheck]').innerText(),'다시 확인');
  await q.locator('#dismiss').tap();
  await q.locator('[data-open=practice]').tap();
  await q.locator('.practice-app').waitFor();
  await q.close();
  return {probeLoss:true,createAckLoss:true,manualRetries:1,automaticResends:0,delayedResponseMs:900,
    versionMismatchBlocked:true,stoppedServerPractice:true,submitUnchanged:true};
}
async function cold(){
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,deviceScaleFactor:3});
  const p=await page({context,motion:'no-preference'});
  await p.goto(base);
  await decode(p);
  const metrics=async p=>p.evaluate(()=>{
    const resources=performance.getEntriesByType('resource');
    return {readyMs:window.interactiveAt,observedMs:Math.round(performance.now()),
      scripts:resources.filter(r=>/\.js$/.test(r.name)).length,
      images:resources.filter(r=>r.initiatorType==='img').length,
      transferBytes:resources.filter(r=>r.initiatorType==='img').reduce((n,r)=>n+r.transferSize,0)};
  });
  const mobile=await metrics(p);
  const visibility=await p.evaluate(()=>{
    window.visibilitySamples=[];
    document.addEventListener('visibilitychange',()=>window.visibilitySamples.push(document.visibilityState));
    return document.visibilityState;
  });
  const other=await context.newPage();
  await other.bringToFront();await delay(200);
  await p.bringToFront();await delay(200);
  const samples=await p.evaluate(()=>window.visibilitySamples);
  if(!samples.includes('hidden')){
    // Many headless windows remain "visible" in background tabs. Exercise the
    // exact same event handler, recording explicitly that this was a fixture.
    await p.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await p.locator('.star-actor img').first().evaluate(el=>getComputedStyle(el).animationPlayState),'paused');
    await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
  }
  assert.equal(await p.locator('.star-actor img').first().evaluate(el=>getComputedStyle(el).animationPlayState),'running');
  await context.close();
  const q=await page({width:1920,height:1080,motion:'no-preference'});
  await q.goto(base);await decode(q);
  const desktop=await metrics(q);
  await q.locator('[data-open=create]').click();
  await q.getByText('수업 서버 연결됨',{exact:true}).waitFor();
  await q.locator('.entry-form [type=submit]').click();
  await q.locator('[data-qr]').waitFor();
  assert.ok(await q.locator('#home').isHidden());
  assert.equal(await q.locator('.star-actor img').first().evaluate(el=>getComputedStyle(el).animationPlayState),'paused');
  await q.close();
  return {mobile,desktop,visibility,samples,backgroundFixture:!samples.includes('hidden'),sessionPaused:true};
}
const targets=process.argv.slice(2);
try{
  for(engine of process.env.OPENING_ENGINES?.split(',')||['chromium','webkit']){
    browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:process.env.WEBKIT_PATH});
    try{
      for(const [key,run] of Object.entries({cold,responsive,posters,skills,loading,pages,faults,entries})){
        if(targets.length&&!targets.includes(key))continue;
        console.log(engine,key);
        const result=await run();
        await writeFile(out+'/'+engine+'-'+key+'.json',JSON.stringify({engine,version:browser.version(),result,errors,expected},null,2)+'\n');
        assert.deepEqual(errors,[]);
        expected.length=0;
      }
    }finally{await browser.close();}
  }
}finally{await game.close();}
