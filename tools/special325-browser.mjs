// Local production UI and real WebSockets. Accelerate only the fixture's server clock.
// Usage: PLAYWRIGHT_MODULE=/path/to/playwright/index.js node tools/special325-browser.mjs
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {lastPickById} from '../packages/content/last-pick.js';
import {TestPeer} from './ws-client.js';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const {chromium}=pw.default??pw;
const out=process.argv[2]??'docs/evidence-v3.25.0';
await mkdir(out,{recursive:true});
const real=Date.now;
let now=real();
const app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const base='http://127.0.0.1:'+app.server.address().port+'/',url=base.replace('http:','ws:')+'ws';
const report={version:meta.buildVersion,fixture:'Loopback WS, server clock, chosen builds, resumed teacher and student',checks:[],errors:[]};
const until=async fn=>{
  const timeout=performance.now()+15000;
  while(!fn()){assert.ok(performance.now()<timeout,'timeout at '+fn);await wait(30);}
};
async function enter(type,fields){
  const peer=await TestPeer.connect(url);
  peer.seat=await peer.send(type,{...meta,...fields},undefined,15000);
  await peer.until(p=>p.state,15000);
  return peer;
}
async function open(browser,seat,mobile=false){
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:768},
    serviceWorkers:'block',hasTouch:mobile,isMobile:mobile,reducedMotion:mobile?'reduce':'no-preference'});
  page.setDefaultTimeout(15000);
  page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    if(typeof payload!=='string')return;
    const m=JSON.parse(payload);
    if(m.type==='ack'&&!m.ok)report.errors.push(m.error);
    if(m.type==='state')page.packet=m;
  }));
  await page.addInitScript(identity=>{
    localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false}));
    sessionStorage.setItem('ds-ball-forge-session-v1',JSON.stringify(identity));
  },seat);
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await page.goto(base,{waitUntil:'domcontentloaded'});
  return page;
}
async function picture(page,label,selector){
  const region=page.locator(selector).first();
  await region.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await region.evaluate(el=>{for(const a of el.getAnimations({subtree:true}))if(a.effect?.getComputedTiming().endTime<Infinity)a.finish();});
  const {width,height}=page.viewportSize();
  // The final poster has animated light streaks intentionally clipped by the frame.
  const check=await region.evaluate(e=>{
    const box=e.getBoundingClientRect();
    const fits=e.matches('.stars-final')?[...e.querySelectorAll('figcaption')].every(el=>{
      const r=el.getBoundingClientRect();
      return r.left>=box.left&&r.right<=box.right&&r.bottom<=box.bottom;
    }):e.scrollWidth<=e.clientWidth+1;
    return {fits,pageFits:document.documentElement.scrollWidth<=innerWidth+1};
  });
  assert.ok(check.fits&&check.pageFits,label+' overflow '+JSON.stringify(check));
  await region.screenshot({path:out+'/'+label+'.jpg',quality:86,animations:'disabled'});
  report.checks.push({label,width,height,...check});
}
let browser;
try{
  Date.now=()=>now;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:process.env.CHROME_ARGS?.split(' ')});
  report.engine='Chromium '+browser.version();
  const host=await enter('create',{partyMode:'solo',finalMode:'individual_tournament'});
  const code=host.seat.code,room=app.rooms.get(code);
  const one=await enter('join',{code,name:'가람'});
  await enter('join',{code,name:'새봄'});
  const teacher=await open(browser,host.seat);
  const over=teacher.locator('[name=overdrive]'),last=teacher.locator('[name=lastPick]');
  await over.waitFor();
  assert.equal(await over.isChecked(),false);
  assert.equal(await last.isChecked(),false);
  await over.check();await last.check();
  await picture(teacher,'rules','.rules325');
  await teacher.locator('[data-form=settings] [type=submit]').click();
  await until(()=>room.settings.overdrive&&room.settings.lastPick);
  const student=await open(browser,one.seat,true);
  await until(()=>student.packet?.room.settings.overdrive);
  let serial=0;
  const command=(type,fields={})=>room.dispatch(room.teacher,{type,commandId:'setup'+ ++serial,
    runId:room.runId,phaseRevision:room.phaseRevision,connectionEpoch:room.teacher.epoch,...fields},now);
  const tick=ms=>room.tick(now+=ms);
  command('start');tick(120000);
  assert.equal(room.phase,'ACTIVE');
  const players=room.active();
  for(const [i,p] of players.entries()){
    assert.equal(p.inventory.tickets,50);
    Object.assign(p.inventory.slots[0],signaturePreset(i?'sig_meteor':'sig_iai',19,i?'bbbb':'aaaa'));
  }
  command('endSession',{confirm:true});tick(5000);
  assert.equal(room.phase,'LAST_PICK');
  const cards=student.locator('[data-action=chooseLastPick]');
  await cards.first().waitFor();
  const ids=()=>cards.evaluateAll(els=>els.map(e=>e.dataset.value));
  const before=await ids();
  assert.equal(new Set(before).size,3);
  await picture(student,'choices','.last325');
  await student.reload({waitUntil:'domcontentloaded'});
  await cards.first().waitFor();
  assert.deepEqual(await ids(),before);
  await student.setViewportSize({width:320,height:568});
  await picture(student,'compact','.last325');
  const lastBox=await cards.last().boundingBox();
  assert.ok(lastBox.y+lastBox.height<=568,'third card should fit without scrolling');
  await cards.nth(1).tap();
  await student.locator('.fixed325').waitFor();
  tick(1150);
  await until(()=>teacher.packet?.room.lastPick?.selected===1);
  await picture(teacher,'progress','.last325');
  const second=players.find(p=>p.name==='새봄');
  const fallback=room.state(second,now).me.lastPick.choices[0];
  tick(14000);
  assert.equal(room.lastPickIds[second.id],fallback);
  assert.equal(room.lastPickIds[players.find(p=>p.name==='가람').id],before[1]);
  await student.setViewportSize({width:390,height:844});
  await teacher.locator('.stars-final .stars-perk').first().waitFor();
  for(const [page,label] of [[teacher,'final'],[student,'final-mobile']]){
    await picture(page,label,'.stars-final');
    assert.deepEqual((await page.locator('.stars-final .stars-perk').allTextContents()).sort(),[before[1],fallback].map(id=>lastPickById(id).name).sort());
  }
  report.resumeSameOffer=true;
  report.timeoutFirstCard=true;
  assert.deepEqual(report.errors,[]);
  await writeFile(out+'/browser.json',JSON.stringify(report,null,2)+'\n');
  console.log('PASS',report.engine,report.checks.map(c=>c.label).join(', '));
}catch(err){
  console.error(report.errors);
  for(const c of browser?.contexts()??[])for(const p of c.pages())console.error((await p.locator('body').innerText().catch(()=>'')).slice(0,260));
  throw err;
}finally{Date.now=real;await browser?.close();await app.close();}
