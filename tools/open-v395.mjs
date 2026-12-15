// Public entry UI over a local test server. No credentials or remote connections.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.9.5/opening';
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
  p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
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

const before=out.endsWith('before');
const dimensions=[[1366,768],[360,800],[390,844],[430,932],[768,1024],[844,390],[1024,768],[1280,720],[1920,1080]];
try{
  for(const [width,height] of dimensions){
    const p=await page(width,height);
    await p.waitForFunction(()=>document.querySelectorAll('.opening-body img').length>=5);
    await p.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('.opening img')].map(img=>img.decode()));
    });
    const layout=await p.evaluate(async before=>{
      const start=performance.now();let t=start,frames=0;
      while(t-start<600){t=await new Promise(requestAnimationFrame);frames++;}
      const fps=Math.round(frames*1000/(t-start));
      function box(selector){return document.querySelector(selector).getBoundingClientRect();}
      const controls=[...document.querySelectorAll('#home :is(button,a)')].filter(n=>n.getBoundingClientRect().width);
      const small=controls.filter(el=>{
        const r=el.getBoundingClientRect();return Math.min(r.width,r.height)<43.95;
      }).map(b=>b.dataset.open||b.className);
      const collisions=[],art=[...document.querySelectorAll('.opening-body img')];
      for(const selector of ['.hero h1','.hero p','.hero-actions','.connection-status','.hero-practice-note']){
        const r=box(selector);for(const img of art){
          const b=img.getBoundingClientRect(),pad=b.width*.08;
          if(r.left<b.right-pad&&r.right>b.left+pad&&r.top<b.bottom-pad&&r.bottom>b.top+pad)
            collisions.push([selector,img.dataset.ballFallback]);
        }
      }
      const left=box('.opening-gold'),center=box(before?'.opening-center':'.opening-rail'),right=box('.opening-vamp');
      return {...window.timing,fps,width:innerWidth,height:innerHeight,doc:document.documentElement.scrollWidth,small,collisions,
        actionBottom:Math.round(box('.hero-practice-note').bottom),centered:left.left<center.left&&right.left>center.left,
        assets:[...document.querySelectorAll('.opening img')].map(n=>new URL(n.currentSrc).pathname.split('/').pop())};
    },before);
    assert.ok(layout.interactive);if(!before)assert.equal(layout.assets.length,8);report.layouts.push(layout);console.log(width,layout.small,layout.collisions,layout.doc,layout.actionBottom);
    if(!before||[360,1366].includes(width))await shot(p,'home-'+width);
    if(width===360||width===1366){
      await p.locator('[data-open=settings]').click();
      await p.locator('dialog[open] label').filter({hasText:'저사양 모드'}).locator('input').check();
      await p.click('#dismiss');
      assert.equal(await p.locator('.opening-body').first().evaluate(el=>getComputedStyle(el).animationName),'none');
      for(const key of ['join','create','art','practice']){
        const opener=p.locator('#home [data-open='+key+']');
        if(width===360)await opener.tap();
        else {await opener.focus();await opener.press('Enter');}
        await p.locator('dialog[open]').first().waitFor();
        if(!before&&key==='art'){
          const cards=p.locator('.art-shelf .sg-card');
          assert.equal(await cards.count(),26);
          assert.equal(await p.locator('.art-rare button:disabled').count(),10);
          assert.ok(!await p.locator('.art-rare img').count());
          await shot(p,'guide-'+width);
          await cards.first().click();
          const enlarged=p.locator('.sg-zoom img'),urls=new Set();
          for(const stage of [2,16,20]){
            await p.locator('[data-stage="'+stage+'"]').click();
            await enlarged.evaluate(img=>img.decode());urls.add(await enlarged.getAttribute('src'));
          }
          assert.equal(urls.size,3);
          await shot(p,'zoom-'+width);
          await p.locator('[data-shrink]').click();
          assert.ok(await cards.first().evaluate(c=>document.activeElement===c));
          const known=await p.evaluate(async()=>{
            const {guideMarkup,bindGuide}=await import('./signature-guide.js');
            const root=document.querySelector('.art-shelf').parentElement;
            root.innerHTML=guideMarkup(['sig_vampire']);bindGuide(root,['sig_vampire']);
            return document.querySelectorAll('.art-rare img').length;
          });
          assert.equal(known,1);await p.locator('.art-rare .sg-card:enabled').click();
          await enlarged.evaluate(img=>img.decode());await shot(p,'found-'+width);
        }
        await p.locator('#dismiss').click();
      }
      report['controls'+width]=true;
    }
    await p.close();
  }
  if(!before){
  const p=await page(390,844);
  const src=await p.locator('.opening-rail img').first().getAttribute('src');await p.route('**/'+src.split('/').at(-1),r=>r.abort());
  await p.reload();await p.waitForFunction(()=>{
    const img=document.querySelector('.opening-rail img');
    return img?.naturalWidth>0&&img.src.endsWith('_icon.png');
  });
  report.fallback='card failure → same class icon';await shot(p,'fallback');
  await p.emulateMedia({reducedMotion:'reduce'});
  report.reduced=await p.locator('.opening-body').first().evaluate(el=>getComputedStyle(el).animationName);
  await p.close();
  assert.deepEqual(report.errors,[]);
  assert.equal(report.reduced,'none');
  }
  for(const v of report.layouts){
    assert.ok(v.doc<=v.width+1&&v.centered&&v.actionBottom<=v.height,v.width+'px alignment');
    assert.deepEqual(v.small,[]);assert.deepEqual(v.collisions,[]);
    assert.ok(v.assets.every(a=>a.endsWith('.png')));
  }
  report.passed=true;
}finally{
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
