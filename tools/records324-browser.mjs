// Loopback only. PLAYWRIGHT_MODULE may point at a local Playwright install.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {TestPeer} from './ws-client.js';
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const out=process.argv[2]??'docs/evidence-v3.24.0/records';
await mkdir(out,{recursive:true});
const real=Date.now;
let now=real();
const app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const base='http://127.0.0.1:'+app.server.address().port+'/',url=base.replace('http:','ws:')+'ws';
const report={version:meta.buildVersion,fixture:'Local WS, chosen builds, controlled clock, teacher and student',cases:[],errors:[]};
const until=async fn=>{
  const deadline=performance.now()+30000;
  while(!fn()){assert.ok(performance.now()<deadline,'timeout at '+fn);await wait(24);}
};
async function enter(type,fields){
  const peer=await TestPeer.connect(url);
  peer.seat=await peer.send(type,{...meta,...fields});
  await peer.until(p=>p.state);
  return peer;
}
async function exercise(browser){
  const engine=browser.browserType().name();
  const host=await enter('create',{partyMode:'duo',finalMode:'individual_tournament'}),code=host.seat.code;
  const room=app.rooms.get(code),students=[];
  for(const name of ['가람','새봄','단풍','푸름'])students.push(await enter('join',{code,name}));
  let serial=0;
  const command=(type,fields={})=>room.dispatch(room.teacher,{type,commandId:'setup'+ ++serial,
    runId:room.runId,phaseRevision:room.phaseRevision,connectionEpoch:room.teacher.epoch,
    formationRevision:room.duo.formationRevision,stageRevision:room.teamFinal?.stageRevision,
    matchId:room.teamFinal?.currentMatchId,...fields},now);
  command('settings',{showreel:'off'});
  command('formation.start');command('formation.close');command('formation.confirm');
  room.tick(now+=120000);
  const ids=['sig_baseball','sig_golden','sig_tagbomb','sig_slot'];
  for(const [i,p] of room.active().entries())Object.assign(p.inventory.slots[0],signaturePreset(ids[i],19,'aaaa'));
  command('endSession',{confirm:true});room.tick(now+=5000);
  const tf=room.teamFinal;
  command('teamReveal');command('teamReveal');command('teamStartMatch');assert.equal(tf.stage,'intro');
  const result={engine,version:browser.version(),views:[]};
  async function open(seat,student=false){
    const viewport=student?{width:390,height:844}:{width:1366,height:768};
    const page=await browser.newPage({viewport,serviceWorkers:'block',hasTouch:student,isMobile:student,
      reducedMotion:student?'reduce':'no-preference'});
    page.setDefaultTimeout(25000);
    const issue=message=>{console.error(engine,message);report.errors.push({engine,message});};
    page.on('response',r=>{if(r.status()>=400)issue(r.status()+' '+new URL(r.url()).pathname);});
    page.on('pageerror',e=>issue(e.message));
    page.on('console',m=>{if(m.type()==='error')issue(m.text().slice(0,150));});
    page.on('websocket',socket=>socket.on('framereceived',({payload})=>{
      if(typeof payload!=='string')return;
      const m=JSON.parse(payload);
      if(m.type==='ack'&&!m.ok)issue(m.error);
      if(m.type==='state')page.packet=m;
    }));
    await page.addInitScript(identity=>{
      localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false}));
      sessionStorage.setItem('ds-ball-forge-session-v1',JSON.stringify(identity));
    },seat);
    await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
    await page.goto(base);
    await page.locator('.stars-final').waitFor();
    assert.equal(page.packet.me.role,student?'student':'teacher');
    return page;
  }
  async function shot(page,label,selector,save=true){
    const target=page.locator(selector).first();await target.waitFor();
    await target.scrollIntoViewIfNeeded();await wait(260);
    const bounds=await target.evaluate(el=>({
      width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth-innerWidth,
      targetOverflow:el.scrollWidth-el.clientWidth
    }));
    assert.ok(bounds.overflow<=1,JSON.stringify(bounds));
    assert.ok(bounds.targetOverflow<=1,JSON.stringify(bounds));
    const filename=engine+'-'+label+'.jpg';
    if(save)await target.screenshot({path:out+'/'+filename,quality:90,scale:'css',animations:'disabled',
      mask:[page.locator('.bf-copyable:visible,[data-qr]:visible')],maskColor:'#26364b'});
    result.views.push({label,...bounds,...(save?{filename}:{})});
    console.log(engine,label);
  }
  const [h,p]=await Promise.all([open(host.seat),open(students[0].seat,true)]);
  now+=4000;await until(()=>tf.stage==='countdown');
  now+=3000;await until(()=>tf.stage==='live');
  for(let i=0;i<26&&tf.arena.tick<140;i++){now+=120;await wait(65);}
  result.liveTick=tf.arena.tick;
  const live='.bw-screen canvas:visible';
  await shot(h,'live',live);
  await shot(p,'phone',live);
  await p.setViewportSize({width:844,height:390});await shot(p,'landscape',live,false);
  await p.setViewportSize({width:820,height:1024});await shot(p,'tablet',live,false);
  await p.setViewportSize({width:390,height:844});
  await h.locator('[data-action=teamSkipResult]').click();
  for(let i=0;i<300&&!tf.arena.done;i++){now+=120;await wait(24);}
  await until(()=>tf.arena.done);
  result.finishTick=tf.arena.tick;
  now+=5000;await until(()=>tf.stage==='result');
  const own=p.locator('.damage319 .own324').first();
  await own.waitFor();result.mine=await own.textContent();
  assert.equal(await own.locator('span b').count(),2);
  await shot(p,'mine','.damage319:visible');
  await h.locator('.other324>summary').first().click();
  assert.equal(await h.locator('.moment324:visible').count(),4);
  await shot(h,'all','.damage319:visible');
  await p.locator('[data-action=replay]:visible').first().click();
  await p.locator('[data-replay-toggle]').click();
  await p.locator('[data-replay-seek]').evaluate((el,tick)=>{
    el.value=tick;el.dispatchEvent(new Event('input'));
  },result.liveTick);
  await shot(p,'replay','.sf-replay canvas');
  await p.locator('.replay324>summary').click();
  assert.equal(await p.locator('.replay324 .own324').textContent(),result.mine);
  await shot(p,'replay-result','.replay324',false);
  report.cases.push(result);
  for(const peer of students)peer.disconnect();
  host.disconnect();
}
try{
  Date.now=()=>now;
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch();
    try{await exercise(browser);}
    finally{await browser.close();}
  }
  assert.deepEqual(report.errors,[]);
  await writeFile(out+'/browser.json',JSON.stringify(report,null,2)+'\n');
}finally{Date.now=real;await app.close();}
