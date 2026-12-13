// Run after the local practice build. All files are served by the browser fixture.
import {pathToFileURL} from 'node:url';
import {resolve,sep} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch(),out='docs/evidence-v3.6.0/screens/practice';
await mkdir(out,{recursive:true});
const report={version:browser.version(),errors:[],states:[]};
try{
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,deviceScaleFactor:2});
  page.on('pageerror',err=>report.errors.push(err.message));
  const base='http://127.0.0.1/YeomBallForge/';
  await page.route('**/*',async r=>{
    if(!r.request().url().startsWith(base))return r.abort();
    const file=decodeURIComponent(new URL(r.request().url()).pathname.slice('/YeomBallForge/'.length))||'index.html';
    const path=resolve('dist',file);
    if(!path.startsWith(resolve('dist')+sep))return r.abort();
    await r.fulfill({path}).catch(()=>r.abort());
  });
  await page.goto(base);
  const click=a=>page.locator('[data-action="'+a+'"]:visible').first().click();
  async function shot(name){
    await page.evaluate(()=>document.fonts.ready);
    const row=await page.evaluate(()=>{
      const visible=[...document.querySelectorAll('canvas.bf-game-canvas')].filter(node=>node.clientWidth>0).at(-1);
      return {background:visible&&getComputedStyle(visible).backgroundColor,fullscreen:!!document.fullscreenElement,
        viewport:[innerWidth,innerHeight],width:document.documentElement.scrollWidth};
    });
    report.states.push({name,...row});
    assert.ok(row.width<=row.viewport[0]+1);
    if(name!=='winner')assert.equal(row.background,'rgb(9, 17, 29)');
    await page.screenshot({path:out+'/'+name+'.png',animations:'disabled'});
  }
  await page.locator('[data-open="practice"]:visible').click();
  await click('openLab');
  await page.locator('.lab-settings summary').click();
  await page.locator('[data-practice-setting="useSeed"]').check();
  await page.locator('[data-practice-setting="labSeed"]').fill('3607');
  await click('labBattle');
  await page.locator('canvas.bf-game-canvas:visible').first().waitFor();
  await click('fullscreen');await page.waitForFunction(()=>!!document.fullscreenElement);
  await shot('landscape');assert.equal(report.states[0].fullscreen,true);
  await page.evaluate(()=>document.exitFullscreen());
  await page.locator('[data-practice-setting="speed"]').selectOption('4');
  await page.setViewportSize({width:390,height:844});
  await page.locator('[data-result-seed="3607"]').waitFor({timeout:60000});
  await shot('winner');await click('labReplay');
  const seek=page.locator('[data-replay-seek]:visible');
  await seek.waitFor();
  await page.locator('[data-replay-toggle]:visible').click();
  report.seek=await seek.evaluate(async node=>{
    const targets=[+node.max,0,Math.floor(node.max/2),+node.max];
    for(const tick of targets){
      node.value=tick;
      node.dispatchEvent(new Event('input',{bubbles:true}));
      await new Promise(res=>setTimeout(res,200));
    }
    return targets;
  });
  await shot('seek');
  assert.deepEqual(report.errors,[]);
  report.completed=true;
}finally{
  await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
  await browser.close();
}
