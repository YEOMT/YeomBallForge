// Local catalog + interactive choice checks. No identity or game-planning data is injected into the public build.
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_CLASSES as classes} from '../packages/content/signature-v3.js';
import {signatureElement,SIGNATURE_ELEMENT_NAMES as names} from '../packages/content/signature-elements.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const dir='docs/evidence-v3.22.0/catalog',report={engine:browser.version(),checks:[],errors:[]};
const hidden=Object.values(classes).filter(c=>c.hidden);
const base='http://127.0.0.1:'+app.server.address().port+'/';
const ordinary=['sig_pure_basic','sig_rail','seed','sig_paint','prism','hourglass'];
const special=['sig_golden_spin','gomu_pirate','sig_eclosion'];
await mkdir(dir,{recursive:true});
async function capture(page,name,width){
  const overflow=await page.evaluate(async()=>{
    await document.fonts.ready;
    const images=[...document.querySelectorAll('img')].filter(img=>img.getBoundingClientRect().width>0);
    await Promise.all(images.map(img=>{img.loading='eager';return img.decode()}));
    return Math.max(document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('.sg-cycle-panel,.art-shelf,.sig-classes,.sig-candidate,.sig-inspect,.rare-picks')].map(e=>e.scrollWidth-e.clientWidth));
  });
  await page.screenshot({path:dir+'/'+name+'-'+width+'.png',animations:'disabled',scale:'css'});
  assert.ok(overflow<=1,name+' '+width+': overflow '+overflow);
}
async function verify(width,height,dist){
  const p=await browser.newPage({viewport:{width,height},hasTouch:true});
  p.setDefaultTimeout(30000);
  p.on('pageerror',e=>report.errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)report.errors.push([r.status(),new URL(r.url()).pathname]);});
  const images=[];
  await p.route('**/*',async route=>{
    const request=route.request(),url=request.url();
    if(!url.startsWith(base))return route.abort();
    if(request.resourceType()==='image')images.push(new URL(url).pathname);
    if(!dist||!url.startsWith(base+'YeomBallForge/'))return route.continue();
    const file=decodeURIComponent(new URL(url).pathname).slice('/YeomBallForge/'.length)||'index.html';
    if(file.includes('..'))return route.abort();
    try{await route.fulfill({path:'dist/'+file})}catch{await route.fulfill({status:404})}
  });
  await p.goto(base+(dist?'YeomBallForge/':''),{waitUntil:'load',timeout:90000});
  await p.locator('[data-open=art]').click();
  const shelf=p.locator('.art-shelf');
  assert.equal(await shelf.locator('[data-guide-job]').count(),50);
  assert.equal(await shelf.locator('[data-guide-job=sig_pure_basic]').count(),1);
  const anonymous=await shelf.innerHTML();
  for(const c of hidden)for(const token of [c.id,c.n[0],'/classes/'+c.visualId+'/'])assert(!anonymous.includes(token),token);
  await capture(p,'catalog',width);
  await shelf.locator('[data-rarity=hidden]').tap();
  assert.equal(await shelf.locator('.sg-mystery').count(),12);
  await capture(p,'locked',width);
  await shelf.locator('[data-element=space]').tap();
  assert.equal(await shelf.locator('[data-guide-job]').count(),0);
  await shelf.locator('[data-rarity=normal]').tap();
  const current=shelf.locator('[data-guide-job]');
  assert.deepEqual(await current.evaluateAll(els=>els.map(e=>e.dataset.guideJob)),['portal','hourglass']);
  await capture(p,'filter',width);
  await shelf.locator('[data-element=machine]').tap();
  await shelf.locator('[data-guide-job=sig_siege]').tap();
  await shelf.locator('[data-stage="20"]').tap();
  assert.equal(await shelf.locator('.sg-zoom img').count(),4);
  await shelf.locator('.sg-zoom summary').tap();
  const detail=await shelf.locator('.sg-zoom').innerText();
  assert.match(detail,/바람에게 주는 데미지 \+6%/);
  assert.match(detail,/시공에게 받는 데미지 \+6%/);
  await capture(p,'detail',width);
  for(const c of hidden)assert(!images.some(url=>url.includes('/classes/'+c.visualId+'/')),c.id);
  await shelf.locator('[data-shrink]').tap();
  await shelf.locator('[data-element=all]').tap();
  assert.equal(await current.count(),38);
  await p.evaluate(()=>document.querySelector('dialog[open]').close());
  // Use the actual SessionUI and command guard. Only state delivery and command transport are fixtures.
  await p.evaluate(async ordinary=>{
    const {SessionUI}=await import('./session.js');
    const {signaturePreset}=await import('./packages/content/signature-build.js');
    const mount=document.querySelector('#session');
    document.querySelector('#home').hidden=true;mount.hidden=false;
    const ui=window.ui=new SessionUI({mount,wsUrl:'ws://127.0.0.1'});
    const b={...signaturePreset('sig_pure_basic',1),slotId:0,instanceId:'s0',generation:1,
      classLocked:false,pendingChoice:'class',classOffer:{offerId:'class',candidates:ordinary,rerollsRemaining:1}};
    const players=[{id:'p0',name:'연습생',connected:true,rank:1,initialRank:1,leagueScore:1200,rating:1200,status:'ready'}];
    ui.serverOffset=0;ui.connection={ready:true};ui.teacher=false;ui.options.reduced=true;
    ui.room={phase:'FORGE',runId:'run',phaseRevision:1,settings:{mode:'ranking',partyMode:'solo'},
      code:'101010',players,serverTime:Date.now(),deadline:Date.now()+60000,remainingMs:60000,announcements:[],ranking:{standings:players.slice()}};
    ui.me={...players[0],role:'student',inventory:{tickets:10,slots:[b,null],growSlotId:0,battleSlotId:0}};
    window.commands=[];
    ui.cmd=async(type,fields)=>{window.commands.push({type,...fields});};
    ui.attach();
  },ordinary);
  await p.locator('.sig-classes').waitFor();
  for(const [mode,ids]of [['ordinary',ordinary],['hidden',special]]){
    if(mode==='hidden')await p.evaluate(candidates=>{
      const b=window.ui.me.inventory.slots[0];
      window.ui.room.ranking.clockMs=20000;
      window.ui.room.serverTime=Date.now();
      Object.assign(b,{level:6,pendingChoice:'hidden-offer',revision:b.revision+1,classOffer:null,
        hiddenOffer:{offerId:'rare',candidates,expiresAt:window.ui.room.ranking.clockMs+30000}});
      window.ui.render();
    },ids);
    const cards=p.locator('.sig-candidate');
    const actual=await cards.evaluateAll(items=>items.map(el=>[el.querySelector('[data-action]').dataset.value,el.querySelector('.sig-element').innerText]));
    assert.deepEqual(actual,ids.map(id=>[id,names[signatureElement(id)]]));
    await capture(p,mode,width);
    const candidate=cards.nth(mode==='ordinary'?4:0);
    const info=candidate.locator('.sig-inspect');
    await info.tap();
    assert.equal(await info.getAttribute('aria-expanded'),'true');
    assert.match(await info.innerText(),/어둠에게 주는 데미지 \+6%/);
    assert.equal(await p.locator('.sig-card[aria-pressed=true]').count(),0);
    await capture(p,'info-'+mode,width);
    await info.tap();
    assert.equal(await info.getAttribute('aria-expanded'),'false');
    await candidate.locator('[data-action]').focus();
    await p.keyboard.press('Tab');
    assert.equal(await info.getAttribute('aria-expanded'),'true');
    await p.keyboard.press('Escape');
    assert.equal(await info.getAttribute('aria-expanded'),'false');
    assert.equal(await p.evaluate(()=>window.commands.length),0);
    if(mode==='ordinary'){
      await candidate.locator('[data-action]').tap();
      assert.equal(await p.locator('.sig-card[aria-pressed=true]').count(),1);
    }else{
      const remaining=parseInt(await p.locator('[data-offer-end]').innerText(),10);
      assert(remaining>0&&remaining<=30,'ranking clock must match the offer deadline');
      await p.waitForTimeout(500);
      await candidate.locator('[data-action]').tap();
      assert.deepEqual(await p.evaluate(()=>window.commands.map(({type,classId,accept})=>[type,classId,accept])),
        [['hidden',special[0],true]]);
    }
  }
  await p.close();
  report.checks.push({width,height,dist,anonymous:38,locked:12,space:['portal','hourglass'],orders:[ordinary,special],accidentalCommands:0});
  console.log('PASS',width,dist?'dist':'local');
}
try{
  for(const [w,h] of [[390,844],[1366,768],[768,1024],[844,390]])
    await verify(w,h,w===768||w===844);
  assert.deepEqual(report.errors,[]);
}finally{
  await writeFile(dir+'/checks.json',JSON.stringify(report,null,2)+'\n');
  await browser.close();app.server.closeAllConnections();await app.close();
}
