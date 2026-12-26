// Capture real discovery filters on a loopback server and /YeomBallForge/ dist.
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createGameServer} from '../apps/server/index.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const app=createGameServer({production:false,password:randomUUID(),origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const dir='docs/evidence-v3.21.0', report={engine:browser.version(),checks:[],errors:[]};
await mkdir(dir,{recursive:true});
try{
  const base='http://127.0.0.1:'+app.server.address().port+'/';
  for(const [width,height] of [[390,844],[768,1024],[844,390],[1366,768]]){
    const page=await browser.newPage({viewport:{width,height}});
    const dist=width===768||width===844;
    if(dist)await page.route(base+'YeomBallForge/**',async route=>{
      const url=new URL(route.request().url());
      const file=decodeURIComponent(url.pathname).slice('/YeomBallForge/'.length)||'index.html';
      if(file.includes('..'))return route.abort();
      try{await route.fulfill({path:'dist/'+file})}catch{await route.fulfill({status:404})}
    });
    const images=[];
    page.on('pageerror',e=>report.errors.push(e.message));
    page.on('response',r=>{
      if(r.status()>=400)report.errors.push([r.status(),new URL(r.url()).pathname]);
      if(r.request().resourceType()==='image')images.push(r.url());
    });
    await page.goto(base+(dist?'YeomBallForge/':''),{waitUntil:'load',timeout:90000});
    await page.locator('[data-open=art]').click();
    await page.waitForSelector('.art-shelf');
    const shelf=page.locator('.art-shelf');
    const anonymous=await shelf.innerHTML();
    assert(!/sig_bido|sig_judge|비도볼|재판볼/.test(anonymous));
    const count=await page.locator('[data-guide-job]').count();
    assert.equal(count,50);
    await page.locator('[data-element=wind]').click();
    assert.equal(await page.locator('[data-guide-job=sig_iai]').count(),1);
    assert(!images.some(url=>/classes\/(judge|bido)\//.test(url)));
    await page.locator('[data-element=machine]').click();
    await page.locator('[data-guide-job=sig_siege]').click();
    await page.locator('[data-stage="20"]').click();
    await page.locator('.sg-zoom img').evaluateAll(nodes=>Promise.all(nodes.map(i=>i.decode())));
    assert.equal(await page.locator('.sg-zoom img').count(),4);
    await page.screenshot({path:dir+'/catalog-'+width+'.png'});
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    assert(overflow<=1);
    await page.locator('[data-shrink]').click();
    report.checks.push({width,height,dist,anonymous:count,overflow});
    if(width===1366){
      const proof=await page.evaluate(async()=>{
        const {portrait}=await import('./ball-ui.js');
        const {resolveBallVisual}=await import('./visual-assets.js');
        const {guideMarkup,bindGuide}=await import('./signature-guide.js');
        const found=['sig_bido','sig_judge'];
        const host=document.querySelector('.art-shelf').parentElement;
        host.innerHTML=guideMarkup(found);bindGuide(host,found);
        host.querySelector('[data-element=wind]').click();
        await Promise.all(Array.from(host.querySelectorAll('img'),img=>img.decode()));
        const gallery=host.querySelector('.art-shelf').innerText;
        if(!gallery.includes('비도볼')||!gallery.includes('발도볼'))throw Error('discovery');
        const rows=['iai','siege','siege','angler','bido','judge'];
        const evidence=[],permanent=[];
        for(const [i,id] of rows.entries())for(const level of [1,15,19]){
          const ball={classId:'sig_'+id,level,four:{form:i===2?'deployed':'mobile'}};
          const v=resolveBallVisual(ball);
          const item=document.createElement('div');
          item.innerHTML=portrait(ball,'art-card')+portrait(ball);
          host.appendChild(item);
          const targets=[];
          for(const img of item.querySelectorAll('img')){
            img.loading='eager';await img.decode();
            if(!img.naturalWidth)throw Error(img.src);
            if(!img.src.includes('/parts/'))targets.push(new URL(img.src).pathname);
          }
          evidence.push(...targets);
          permanent.push({id,stage:v.stage,name:v.visualId,card:v.cardUrl,icon:v.iconUrl,barrel:item.querySelector('img[src*="/parts/"]')?.src});
        }
        window.artRows=permanent;
        return evidence;
      });
      assert.equal(new Set(proof).size,36);
      report.portraits=proof;
      await page.screenshot({path:dir+'/discovered.png'});
      const board=await page.evaluate(async()=>{
        const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
        canvas.width=1510;canvas.height=1238;
        const ink=(msg,x,y,px,color)=>{c.fillStyle=color;c.font='bold '+px+'px "Malgun Gothic",sans-serif';c.fillText(msg,x,y)};
        c.fillStyle='#091322';c.fillRect(0,0,1510,1238);
        ink('BALL FORGE   /   THE FIFTY',32,54,30,'#eefff9');
        ink('18 FORMS    ·    128   /   48   /   32 PX',1010,52,20,'#75ebc7');
        ['기본','각성','초월'].forEach((s,i)=>ink(s,257+i*416,106,20,'#c7d4ed'));
        for(const [i,b]of window.artRows.entries()){
          const row=Math.floor(i/3),y=125+row*182,x=226+i%3*416;
          if(!(i%3)){
            ink(['발도볼','공성볼','공성볼','낚시볼','비도볼','재판볼'][row],32,y+78,25,'white');
            ink(['일반  ·  바람','기동  ·  기계','전개  ·  기계','일반  ·  물','히든  ·  바람','히든  ·  빛'][row],32,y+108,16,row>=4?'#fac580':'#87caee');
          }
          const imgs=await Promise.all([b.card,b.icon,b.barrel].map(async url=>{if(!url)return;const img=new Image;img.src=url;await img.decode();return img}));
          for(const [j,sz]of [128,48,32].entries()){
            const w=[198,107,76][j],left=x+[0,201,311][j],cx=left+w/2,cy=y+84;
            c.fillStyle=['#1e3451','#e8f2ff','#050c16'][(i+j)%3];
            c.beginPath();c.roundRect(left,y,w,168,12);c.fill();
            c.drawImage(imgs[+!!j],cx-sz/2,cy-sz/2,sz,sz);
            if(imgs[2]){
              c.save();c.translate(cx,cy-sz*(row===2?.374:.35));c.rotate(-.18);
              const d=sz*(row===2?.83:.71);
              c.drawImage(imgs[2],-d*.15,-d*.5,d,d);c.restore();
            }
          }
        }
        return canvas.toDataURL().split(',')[1];
      });
      await writeFile(dir+'/forms.png',Buffer.from(board,'base64'));
    }
    await page.close();
  }
  assert.deepEqual(report.errors,[]);
}finally{
  await writeFile(dir+'/gallery.json',JSON.stringify(report,null,2)+'\n');
  await browser.close();app.server.closeAllConnections();await app.close();
}
