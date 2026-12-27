// Exercise the production UI on loopback only. Use PLAYWRIGHT_MODULE to point
// at a local Playwright install. No remote server, accounts or saved seats.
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
const out=process.argv[2]??'docs/evidence-v3.24.0/rooms';
await mkdir(out,{recursive:true});
const real=Date.now;
let now=real();
const app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const base='http://127.0.0.1:'+app.server.address().port+'/',url=base.replace('http:','ws:')+'ws';
const report={version:meta.buildVersion,fixture:'Loopback WS, server clock, chosen builds, resumed teacher and student',cases:[],errors:[]};
const until=async fn=>{
  const timeout=performance.now()+45000;
  while(!fn()){assert.ok(performance.now()<timeout,'timeout at '+fn);await wait(24);}
};
async function enter(type,fields){
  const peer=await TestPeer.connect(url);
  peer.seat=await peer.send(type,{...meta,...fields},undefined,30000);
  await peer.until(p=>p.state,30000);
  return peer;
}
async function exercise(browser,kind){
  const engine=browser.browserType().name(),duo=kind==='duo',solo=kind==='solo';
  const count=duo?3:solo?2:7,finalMode=kind==='captain'?'black_white':'individual_tournament';
  const host=await enter('create',{partyMode:duo?'duo':'solo',finalMode}),code=host.seat.code;
  const room=app.rooms.get(code),students=[];
  for(const name of ['가람','새봄','단풍','푸름','은하','민준','초롱'].slice(0,count)){
    students.push(await enter('join',{code,name}));
  }
  let serial=0;
  const command=(type,fields={})=>room.dispatch(room.teacher,{type,commandId:'setup'+ ++serial,
    runId:room.runId,phaseRevision:room.phaseRevision,connectionEpoch:room.teacher.epoch,
    formationRevision:room.duo.formationRevision,stageRevision:room.teamFinal?.stageRevision,
    matchId:room.teamFinal?.currentMatchId,...fields},now);
  const tick=ms=>room.tick(now+=ms);
  command('settings',{showreel:'off'});
  if(duo){
    command('formation.start');command('formation.close');command('formation.confirm');
  }else command('start');
  tick(120000);
  const ids=['sig_iai','sig_meteor','sig_baseball','sig_stormcloud','sig_golden','sig_siege','sig_tagbomb'];
  for(const [i,p] of room.active().entries())Object.assign(p.inventory.slots[0],signaturePreset(ids[i],i%2?15:19,i%2?'bbbb':'aaaa'));
  command('endSession',{confirm:true});tick(5000);
  const tf=room.teamFinal;
  if(tf){
    command('teamReveal');command('teamReveal');
    while(!tf.tournament&&tf.current.kind!=='captain'){
      command('teamStartMatch');assert.equal(tf.stage,'countdown');tick(3000);
      for(let i=0;i<42&&tf.stage==='live';i++)tick(1000);
      assert.equal(tf.stage,'holding');tick(4500);command('teamNext');
    }
    command('teamStartMatch');assert.equal(tf.stage,'intro');
  }else assert.equal(room.cup.stage,'round-intro');
  tick(1700);
  const result={engine,version:browser.version(),kind,views:[],remainingAtResume:2300};
  const pages=[];
  async function open(seat,student=false){
    const viewport=student?{width:390,height:844}:{width:1366,height:768};
    const page=await browser.newPage({viewport,serviceWorkers:'block',hasTouch:student,isMobile:student,
      reducedMotion:student?'reduce':'no-preference'});
    pages.push(page);
    page.setDefaultTimeout(45000);
    const issue=message=>{console.error(engine,kind,message);report.errors.push({engine,kind,message});};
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
    await page.goto(base,{waitUntil:'domcontentloaded'});
    await page.locator('.stars-final').waitFor();
    const entrant=page.locator('.stars-cast figure');
    assert.equal(await entrant.count(),duo?4:2);
    assert.equal(await page.locator('.stars-final').getAttribute('data-still'),String(student));
    const cast=tf?tf.lineup(tf.current):room.cup.finalists;
    const names=await page.locator('.stars-cast').allTextContents();
    for(const p of cast)assert.ok(names.join('').includes(p.name));
    assert.equal(await page.locator('.stars-cast small').count(),duo?1:0);
    assert.equal(page.packet.room.remainingMs,2300);
    assert.equal(page.packet.me.role,student?'student':'teacher');
    return page;
  }
  async function shot(p,label,selector='.stars-final',save=true){
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await p.evaluate(()=>document.fonts.ready);
    const target=p.locator(selector).first();
    await target.waitFor();
    await target.evaluate(async el=>{
      await Promise.all(Array.from(el.querySelectorAll('img'),img=>img.decode().catch(()=>{})));
    });
    const bounds=await target.evaluate(el=>({
      width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth-innerWidth,
      missing:Array.from(el.querySelectorAll('img')).filter(img=>!img.naturalWidth).length,
      bottom:Math.round(el.getBoundingClientRect().bottom)
    }));
    assert.ok(bounds.overflow<=1,JSON.stringify(bounds));assert.equal(bounds.missing,0);
    const filename=[engine,kind,label].join('-')+'.jpg';
    if(save)await p.screenshot({path:out+'/'+filename,quality:85,scale:'css',animations:'disabled',
      mask:[p.locator('.bf-copyable:visible,[data-qr]:visible')],maskColor:'#26364b'});
    result.views.push({label,...bounds,...(save?{filename}:{})});
  }
  const [h,p]=await Promise.all([open(host.seat),open(students[0].seat,true)]);
  const skip='[data-action='+(solo?'cupAdvance':'teamSkipIntro')+']';
  assert.ok(await h.locator(skip).isDisabled());assert.equal(await p.locator(skip).count(),0);
  await shot(h,'desktop');await shot(p,'mobile');
  await p.setViewportSize({width:844,height:390});await shot(p,'landscape');
  await p.setViewportSize({width:820,height:1024});await shot(p,'tablet','.stars-final',false);
  now+=300;
  await h.locator(skip).click();
  await until(()=>tf?tf.stage==='countdown':room.cup.stage==='round-live');
  const arena=()=>tf?tf.arena:room.competition.active[0];
  assert.equal(arena().tick,0);
  assert.equal(room.frame(room.teacher).countdownRemainingMs,3000);
  now+=3000;await until(()=>tf?tf.stage==='live':room.cup.playMs>=0);
  assert.equal(arena().tick,0);now+=120;
  await until(()=>arena().tick>0);
  const fast=h.locator('[data-action='+(solo?'cupSkipResult':'teamSkipResult')+']');
  await fast.click();
  for(let i=0;i<300&&!arena().done;i++){now+=120;await wait(16);}
  await until(()=>arena().done);
  await shot(h,'winner','.stars-winner');
  result.finishTick=arena().tick;result.seed=arena().seed;
  now+=5000;
  await until(()=>tf?tf.stage==='result':room.cup.stage==='round-results');
  await h.locator(solo?skip:'[data-action=teamNext]').click();
  await until(()=>room.phase==='RESULTS');
  const medals=kind==='captain'?'.bw-award':'.stars-medal';
  await shot(h,'awards',medals);
  assert.equal(room.awards.tournament?.[0].id??tf.result.winnerTeam,solo?arena().outcome.winnerId:
    duo?tf.current.winnerId:tf.result.winnerTeam);
  report.cases.push(result);
  console.log('OK',engine,kind,JSON.stringify(result.views.map(v=>v.bottom)));
  await Promise.all(pages.map(page=>page.close()));
  for(const peer of students)peer.disconnect();
  host.disconnect();
}
try{
  Date.now=()=>now;
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch();
    try{for(const kind of ['solo','duo','captain'])await exercise(browser,kind);}
    finally{await browser.close();}
  }
  assert.deepEqual(report.errors,[]);
  await writeFile(out+'/browser.json',JSON.stringify(report,null,2)+'\n');
}finally{Date.now=real;await app.close();}
