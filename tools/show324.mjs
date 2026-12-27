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
const out=process.argv[2]??'docs/evidence-v3.24.0/show';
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
  peer.seat=await peer.send(type,{...meta,...fields});
  await peer.until(p=>p.state);
  return peer;
}
async function exercise(browser){
  const engine=browser.browserType().name(),pages=[],peers=[];
  const h=await enter('create',{finalMode:'individual_tournament'}),code=h.seat.code;
  const room=app.rooms.get(code);
  for(const name of ['가람','새봄','단풍','푸름'])peers.push(await enter('join',{code,name}));
  const result={engine,version:browser.version(),screens:[],requests:[],duels:[]};
  const action=(type,params={})=>h.send(type,{phaseRevision:room.phaseRevision,phase:room.phase,
    connectionEpoch:h.seat.connectionEpoch,...params},undefined,20000);
  await action('settings',{showreel:'top3',showScope:'finals'});
  await action('start');now+=120010;room.tick(now);
  const ids=['sig_iai','sig_one_punch','sig_baseball','sig_pure_basic'];
  for(const [i,p] of room.active().entries())Object.assign(p.inventory.slots[0],signaturePreset(ids[i],19,'abcaba','a'));
  await action('endSession',{confirm:true});
  const untilResults=async()=>{
    for(let i=0;i<480;i++){
      now+=225;room.tick(now);
      if(room.cup?.stage==='round-results')return;
      if(i%24===0)await wait(20);
    }
    throw Error(room.cup?.stage);
  };
  await untilResults();
  const advance=()=>action('advance',{stageId:room.cup.stageId,channelRevision:room.cup.channelRevision,confirm:true});
  await advance();
  await untilResults();
  await advance();
  assert.equal(room.phase,'RESULTS');
  for(const a of room.duelReports.values())result.duels.push({duration:a.durationTicks,reason:a.reasonCode});
  const cards=room.state(room.teacher,now).room.results.moments;
  assert.ok(cards?.some(c=>c.available),'Missing clips '+JSON.stringify(result.duels));
  result.selected=cards.map(c=>[c.rank,c.ruleId,c.fromTick,c.focusTick,c.toTick,c.available]);
  console.log(engine,'selected',result.selected);
  async function open(seat,student=false){
    const page=await browser.newPage({viewport:student?{width:390,height:844}:{width:1366,height:768},
      serviceWorkers:'block',hasTouch:student,isMobile:student,reducedMotion:student?'reduce':'no-preference'});
    pages.push(page);page.setDefaultTimeout(35000);
    page.on('pageerror',e=>{console.error(e.message);report.errors.push(e.message);});
    page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
    page.on('websocket',ws=>ws.on('framesent',({payload})=>{
      if(typeof payload==='string'&&JSON.parse(payload).type==='momentReplay')result.requests.push(student?'student':'teacher');
    }));
    await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
    await page.addInitScript(({seat,low})=>{
      window.paints324=0;
      const rect=CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillRect=function(x,y,w,h){
        if(x===0&&y===0&&this.fillStyle==='#09111d'&&this.canvas.closest('.show-stage'))window.paints324++;
        return rect.apply(this,arguments);
      };
      localStorage.setItem('ballforge-prefs',JSON.stringify({low,music:false,sound:false}));
      sessionStorage.setItem('ds-ball-forge-session-v1',JSON.stringify(seat));
    },{seat,low:student});
    await page.goto(base);await page.locator('.show324').waitFor();
    return page;
  }
  async function shot(p,label){
    const root=p.locator('.show324');
    await root.scrollIntoViewIfNeeded();
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await p.screenshot({path:out+'/'+engine+'-'+label+'.png',scale:'css',mask:[p.locator('.bf-copyable:visible')]});
    result.screens.push(label);
  }
  const s=await open(peers[0].seat,true);
  await shot(s,'cards');
  assert.equal(result.requests.length,0);
  const teacher=await open(h.seat);
  const scene=teacher.locator('[data-scene] canvas:visible');
  await scene.waitFor();await wait(350);
  await shot(teacher,'auto');
  if(await teacher.locator('[data-next]:visible').count())await teacher.locator('[data-next]').click();
  if(await teacher.locator('[data-end]:visible').count())await teacher.locator('[data-end]').click();
  await teacher.locator('[data-moment]:visible').first().waitFor();
  await shot(teacher,'awards');
  await teacher.reload();await teacher.locator('[data-moment]:visible').first().waitFor();
  assert.equal(await teacher.locator('[data-scene]:visible').count(),0);
  await s.locator('[data-moment]').first().click();
  await s.locator('[data-scene] canvas:visible').waitFor();
  result.sample=await s.evaluate(async()=>{
    const a=performance.now(),before=window.paints324;let n=0;
    while(performance.now()-a<1250){await new Promise(requestAnimationFrame);n++;}
    const canvas=document.querySelector('[data-scene] canvas');
    const {width,height}=canvas;return {paintsPerSecond:+((window.paints324-before)*1000/(performance.now()-a)).toFixed(1),rafPerSecond:+(n*1000/(performance.now()-a)).toFixed(1),width,height};
  });
  assert.ok(result.sample.paintsPerSecond>0);
  await shot(s,'manual');
  assert.equal(result.requests.filter(x=>x==='student').length,1);
  assert.ok(result.requests.includes('teacher'));
  // Capture only the match canvas, never the surrounding session / room chrome.
  if(engine==='chromium'){
    const film=await teacher.evaluate(async()=>{
      const card=document.querySelector('[data-moment]');
      card.click();
      const start=performance.now();
      let canvas;
      do{
        await new Promise(requestAnimationFrame);
        canvas=document.querySelector('[data-scene] canvas:not([hidden])');
        if(performance.now()-start>3500)throw Error('clip did not open');
      }while(!canvas);
      const stream=canvas.captureStream(24),parts=[];
      const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:1100000});
      recorder.ondataavailable=e=>parts.push(e.data);
      const stopped=new Promise(resolve=>{recorder.onstop=resolve;});
      recorder.start();
      while(canvas.isConnected&&performance.now()-start<9000)await new Promise(requestAnimationFrame);
      recorder.stop();await stopped;
      stream.getTracks().forEach(t=>t.stop());
      return new Promise(resolve=>{
        const f=new FileReader();f.onload=()=>resolve(f.result.split(',')[1]);
        f.readAsDataURL(new Blob(parts,{type:'video/webm'}));
      });
    });
    const buffer=Buffer.from(film,'base64');
    assert.ok(buffer.length>8000);
    await writeFile(out+'/final.webm',buffer);
    result.recordedBytes=buffer.length;
  }
  report.cases.push(result);
  console.log('PASS',engine,result.requests,result.sample);
  await Promise.all(pages.map(page=>page.close()));
  for(const peer of [...peers,h])peer.disconnect();
}
try{
  Date.now=()=>now;
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch();
    try{await exercise(browser);}finally{await browser.close();}
  }
  assert.deepEqual(report.errors,[]);
  await writeFile(out+'/browser.json',JSON.stringify(report,null,2)+'\n');
}finally{Date.now=real;await app.close();}
