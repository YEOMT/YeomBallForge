// Public entry UI over a local test server. No credentials or remote connections.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.16.0/opening';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID(),game=createGameServer({production:false,origins:[],password});

await mkdir(out,{recursive:true});
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/';
const report={engine,version:browser.version(),errors:[],layouts:[]};
const shot=async(p,name)=>p.screenshot({path:out+'/'+engine+'-'+name+'.png',scale:'css',animations:'disabled'});
async function page(width,height,path=''){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:width<900?2:1,
    isMobile:width<900,hasTouch:width<=1024,serviceWorkers:'block'});
  p.setDefaultTimeout(18000);
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,200)));
  p.on('response',r=>{if(r.status()>=400&&!r.url().includes('/duo-'))report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
  await p.addInitScript(()=>localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false})));
  await p.addInitScript(()=>{
    window.timing={lcp:null,interactive:null};
    if(PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint')){
      new PerformanceObserver(l=>{timing.lcp=l.getEntries().at(-1).startTime;})
        .observe({type:'largest-contentful-paint',buffered:true});
    }
    window.addEventListener('DOMContentLoaded',()=>{
      requestAnimationFrame(function check(){
        const btn=document.querySelector('#home [data-open=join]'),r=btn?.getBoundingClientRect();
        if(btn?.onclick&&r?.width&&btn.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))){
          timing.interactive=performance.now();return;
        }
        requestAnimationFrame(check);
      });
    });
  });
  await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());await p.goto(base+path);return p;
}

const dimensions=[[1440,900],[390,844],[320,680],[360,800],[430,932],[768,1024],[844,390],[1024,768],[1280,720],[1920,1080]];
try{
  for(const [width,height] of dimensions){
    const p=await page(width,height);
    await p.waitForFunction(()=>!!window.timing.interactive);
    const layout=await p.evaluate(async()=>{
      await document.fonts.ready;
      const art=document.querySelector('.opening[data-season] img');
      await art.decode();
      const controls=[...document.querySelectorAll('#home :is(button,a)')].filter(n=>n.getBoundingClientRect().width);
      const small=controls.filter(el=>{
        const r=el.getBoundingClientRect();return Math.min(r.width,r.height)<43.95;
      }).map(b=>b.dataset.open||b.className);
      return {...window.timing,width:innerWidth,height:innerHeight,doc:document.documentElement.scrollWidth,small,
        actionBottom:Math.round(document.querySelector('.hero-practice-note').getBoundingClientRect().bottom),
        assets:performance.getEntriesByType('resource').filter(r=>r.name.match(/\/duo-\d+\.webp$/)).map(r=>new URL(r.name).pathname.split('/').pop()),
        layers:document.querySelectorAll('.opening-body,.opening-fx').length};
    });
    report.layouts.push(layout);
    if([390,1440,768,844].includes(width))await shot(p,'home-'+width);
    if([360,1440].includes(width)){
      await p.locator('[data-open=settings]').click();
      await p.locator('dialog[open] label').filter({hasText:'저사양 모드'}).locator('input').check();
      await p.click('#dismiss');
      for(const key of ['join','create','art','practice','guide']){
        const opener=p.locator('#home [data-open='+key+']');
        if(width===360)await opener.tap();
        else{await opener.focus();await opener.press('Enter');}
        await p.locator('dialog[open]').first().waitFor();
        await p.locator('#dismiss').click();
      }
      report['controls'+width]=true;
    }
    await p.close();
  }
  const p=await page(390,844);
  await p.route('**/duo-*.webp',r=>r.fulfill({status:404}));
  await p.emulateMedia({reducedMotion:'reduce'});await p.reload();
  await p.waitForFunction(()=>document.querySelector('.opening-rail img')?.naturalWidth>0);
  report.fallback='missing WebP → original opening';
  await shot(p,'fallback');
  report.reduced=await p.locator('.opening-body').first().evaluate(el=>getComputedStyle(el).animationName);
  await p.close();
  assert.deepEqual(report.errors,[]);
  assert.equal(report.reduced,'none');
  for(const v of report.layouts){
    assert.ok(v.doc<=v.width+1&&v.actionBottom<=v.height,v.width+'px alignment');
    assert.deepEqual(v.small,[],v.width+'px touch targets');
    assert.equal(v.assets.length,1);
    assert.equal(v.layers,0);
  }
  report.passed=true;
}finally{
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
