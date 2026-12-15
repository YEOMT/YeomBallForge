// Real local teacher + pupil browser sessions, three additional headless WS peers.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {TestPeer} from './ws-client.js';

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.10.0/screens';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID(),game=createGameServer({production:false,origins:[],password});

await mkdir(out,{recursive:true});
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/',ws=base.replace('http:','ws:')+'ws';
const report={engine,version:browser.version(),errors:[],layouts:[]};
const shot=async(p,name)=>p.screenshot({path:out+'/'+engine+'-'+name+'.png',scale:'css',animations:'disabled'});
async function page(width,height,path=''){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:width<900?2:1,
    isMobile:width<900,hasTouch:width<=1024,serviceWorkers:'block'});
  p.setDefaultTimeout(30000);
  p.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    if(typeof payload!=='string')return;
    const message=JSON.parse(payload);
    if(message.type==='state')p.packet=message;
    if(message.type==='battle'||message.type==='state')p.frame=message.battle??message.room?.battle;
  }));
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,200)));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
  await p.addInitScript(()=>{localStorage.setItem("ballforge-auto-next","off");localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false}));});
  await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());await p.goto(base+path);return p;
}
async function until(fn,label,ms=14000){
  const end=Date.now()+ms;
  while(!fn()){assert.ok(Date.now()<end,label);await wait(25);}
}
const peers=[],pages=[];
const act=(p,key)=>p.locator('[data-action="'+key+'"]:visible').first();
const submit=p=>p.locator('.entry-form [type=submit]').click();
const approve=async(p,key)=>{await act(p,key).click();await p.locator('dialog[open] [value=ok]').click();};
async function layout(p,stage){
  await wait(280);
  const info=await p.evaluate(()=>({
    width:innerWidth,height:innerHeight,doc:document.documentElement.scrollWidth,
    cards:[...document.querySelectorAll('.class-awards .ct-podium')].map(el=>{
      const r=el.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.width)];
    })
  }));
  report.layouts.push({stage,...info});
  assert.ok(info.doc<=info.width+1,stage+' overflow');
  await shot(p,stage);
  return info.cards;
}
try{
  const h=await page(1366,768);pages.push(h);
  await h.locator('[data-open=create]').click();
  await h.getByText('수업 서버 연결됨',{exact:true}).waitFor();
  await h.locator('[name=password]').fill(password);await submit(h);
  await h.locator('[data-qr]').waitFor();
  const code=h.packet.room.code,room=game.rooms.get(code);
  assert.ok(room.settings.finalTournament&&room.settings.mode==='ranking');
  const a=await page(360,800,'?code='+code);pages.push(a);
  await a.locator('.entry-form [name=name]').fill('가람');await submit(a);
  await until(()=>a.packet,'join');
  for(const name of ['다온','한빛','하늘']){
    const peer=await TestPeer.connect(ws);peers.push(peer);
    await peer.send('join',{...meta,name,code});
  }
  await until(()=>h.packet.room.players.length===4,'roster');
  await act(h,'start').click();await until(()=>room.phase==='QUIZ','quiz');
  const me=room.students.get(a.packet.me.id);
  for(let n=1;n<=13;n++){
    const q=me.rankingQuestion;
    await a.locator('[data-question-key="'+q.attemptId+'"] [data-action="rankAnswer"][data-value="'+q.correctAnswer.id+'"]').tap();
    await act(a,'rankNext').waitFor();
    assert.equal(me.quizStreak,n);
    if(n<13)await act(a,'rankNext').tap();
  }
  const feedback=await a.locator('.clear-quiz').innerText();
  assert.ok(feedback.includes('연속 정답 13회! 보너스 +1장')&&feedback.includes('강화권 41장'),feedback);
  report.streak=13;await layout(a,'bonus');
  // Seeding and paid success RNG are controlled exclusively on this local fixture.
  room.active().forEach((p,i)=>Object.assign(p.inventory.slots[0],signaturePreset(['sig_rail','sig_golden_spin','sig_pure_basic','sig_vampire'][i],19,'abc','b',2)));
  const draws=[.039,.6];room.signatureDraw=()=>draws.shift();
  await approve(h,'advance');await act(a,'protectedEnhance').waitFor();
  await layout(a,'forge22');
  await act(a,'protectedEnhance').tap();
  await until(()=>me.inventory.slots[0].pendingChoice==='bulk','pending');
  await a.locator('[data-decision=bulk]').waitFor();
  await layout(a,'bulk');
  await a.reload();await a.locator('[data-decision=bulk]').waitFor();
  await a.locator('[data-action=sigPreview][data-value=b]').tap();
  await act(a,'sigConfirm').tap();
  await until(()=>me.inventory.slots[0].finalBulkPick==='b','pick');
  assert.equal(me.inventory.tickets,33);
  await a.getByText('Lv.23 MAX · 강타',{exact:true}).first().waitFor();
  await layout(a,'forge23');
  await approve(h,'advance');
  await a.locator('[data-action="rankTab"][data-value="live"]').tap();
  await act(a,'queue').waitFor();
  for(const [w,height] of [[360,800],[844,390],[768,1024],[390,844]]){
    await a.setViewportSize({width:w,height});
    await layout(a,'league-'+w);
  }
  await act(a,'queue').tap();
  await until(()=>me.queue,'waiting');
  for(const other of peers)await other.send('queue',signatureRef(room.students.get(other.state.me.id).inventory.slots[0]));
  await until(()=>room.ranking.active.size===2,'two matches');
  await wait(4800);await layout(a,'duel');
  await until(()=>room.ranking.completed.size===2,'two settlements',95000);
  await a.locator('.league-change:visible').first().waitFor();
  assert.equal(a.packet.me.activityPoints,3);
  await layout(a,'change');await layout(h,'teacher');
  await approve(h,'endRanking');await until(()=>room.cup,'finals');
  await h.locator('.cup-seed').first().waitFor();await layout(h,'seeds');
  for(let round=1;round<=2;round++){
    await until(()=>room.cup.stage==='round-results','cup results '+round,100000);
    await act(h,'cupAdvance').click();
    await until(()=>room.cup.stage!=='round-results','advance');
  }
  await h.locator('.class-awards').waitFor();await a.locator('.class-awards').waitFor();
  const pc=await layout(h,'podium-pc'),mobile=await layout(a,'podium-phone');
  assert.equal(pc.length,3);assert.equal(new Set(pc.map(v=>v[1])).size,1);
  assert.equal(mobile.length,3);assert.equal(new Set(mobile.map(v=>v[0])).size,1);
  assert.deepEqual(h.packet.room.results.awards,a.packet.room.results.awards);
  assert.equal(await h.locator('.title-tournament li').count(),3);
  assert.deepEqual(report.errors,[]);report.done=true;
}catch(error){
  for(const [i,p] of pages.entries()){
    console.log((await p.locator('body').innerText()).slice(-600));await shot(p,'debug-'+i);
  }
  throw error;
}finally{
  for(const p of peers)p.disconnect();
  await browser.close();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
