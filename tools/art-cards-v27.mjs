// Capture the existing practice picker with catalog builds. Never unlock a class in a room.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {CLASSES} from '../packages/content/classes.js';
import {roster} from '../public/visual-map.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch(),app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
try{
  const p=await browser.newPage({viewport:{width:1280,height:900}});
  const images=[],errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  await p.goto('http://127.0.0.1:'+app.server.address().port);
  await p.locator('[data-open=practice]').first().click();
  await p.locator('[data-action=openLab]').click();
  const field=k=>p.locator('[data-practice-setting="'+k+'"]');
  await field('leftTier').selectOption('3');
  const card=p.locator('.lab-side').first().locator('.ball-card');
  for(const row of roster){
    const b=BALL_CATALOG.find(b=>b.tier===3&&b.classId===row.classId);
    await field('left').selectOption(b.id);
    assert.equal(await field('left').inputValue(),b.id);
    assert.equal(await card.locator('strong').innerText(),CLASSES[row.classId].name);
    const url=await card.locator('img').evaluate(async img=>{await img.decode();return img.src;});
    assert.ok(url.endsWith('/assets/ball-v27/'+row.icon));
    images.push((await card.screenshot({animations:'disabled'})).toString('base64'));
  }
  assert.deepEqual(errors,[]);
  const sheet=await p.evaluate(async images=>{
    const cards=await Promise.all(images.map(async src=>{
      const i=new Image();i.src='data:image/png;base64,'+src;await i.decode();return i;
    }));
    const tileW=Math.max(...cards.map(c=>c.width))+8,tileH=Math.max(...cards.map(c=>c.height))+8;
    const canvas=document.createElement('canvas');
    canvas.width=tileW*3+8;canvas.height=tileH*5+8;
    const c=canvas.getContext('2d');
    c.fillStyle='#171c1b';c.fillRect(0,0,canvas.width,canvas.height);
    cards.forEach((i,n)=>c.drawImage(i,8+tileW*(n%3),8+tileH*Math.floor(n/3)));
    return canvas.toDataURL().split(',')[1];
  },images);
  await writeFile('docs/evidence-v2.7/selection.png',Buffer.from(sheet,'base64'));
  console.log('PASS',images.length,'legal practice cards');
}finally{await browser.close();await app.close();}
