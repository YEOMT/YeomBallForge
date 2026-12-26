// Usage: node tools/class323.mjs [evidence folder] [solo|duo|bw]
// Local two-player lesson or four-player final. Only the class builds and elapsed server clock are
// fixtures. Browser controls, consent, damage, replay and cup are authoritative.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {createReplayFrameReader} from '../packages/replay/frame-codec.js';
import {TestPeer} from './ws-client.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const password=randomUUID(),game=createGameServer({production:false,origins:[],password});
game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/',ws=base.replace('http:','ws:')+'ws';
const mode=process.argv[3]??'solo',team=mode!=='solo';
assert.ok(['solo','duo','bw'].includes(mode));
const out=process.argv[2]??'docs/evidence-v3.23.0/class';
await mkdir(out,{recursive:true});
const report={version:meta.buildVersion,engine:browser.version(),errors:[],captures:[],chunks:0};
const pages=[],real=Date.now,start=real();
let skew=0;
Date.now=()=>start+Math.floor((real()-start)/3)+skew;
const act=(p,key)=>p.locator('[data-action="'+key+'"]:visible').first();
const submit=p=>p.locator('.entry-form [type=submit]').click();
const advance=async(p,key='advance')=>{await act(p,key).click();await p.locator('dialog[open] [value=ok]').click()};
async function until(fn,step=0){
  const end=performance.now()+30000;
  while(!fn()){assert.ok(performance.now()<end,fn.toString());skew+=step;await wait(35)}
}
async function page(width,height,path=''){
  const p=await browser.newPage({viewport:{width,height},isMobile:width<900,hasTouch:width<900,serviceWorkers:'block'});
  pages.push(p);p.setDefaultTimeout(20000);
  p.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    if(typeof payload!=='string')return;
    const msg=JSON.parse(payload);
    if(msg.type==='state')p.packet=msg;
    const arena=(msg.battle??msg.room?.battle)?.arenas?.[0];
    if(arena)p.arena=arena;
    if(msg.type==='ack'&&!msg.ok)report.errors.push(msg.error);
    if(msg.type==='replayChunk')report.chunks++;
  }));
  p.on('pageerror',e=>report.errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname)});
  await p.addInitScript(()=>localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false})));
  await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await p.goto(base+path);
  return p;
}
async function shot(p,label){
  await p.evaluate(()=>document.fonts.ready);
  const screen=await p.evaluate(()=>({width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth-innerWidth,
    imagesMissing:[...document.images].filter(img=>img.complete&&!img.naturalWidth&&img.clientWidth>0).length,
    canvases:[...document.querySelectorAll('canvas')].filter(c=>c.clientWidth>0).map(c=>[c.clientWidth,c.clientHeight])}));
  if(/^(duo|bw)-(teacher|student)$/.test(label)){
    screen.arenaBounds=await p.locator('.bw-screen canvas:visible').first().evaluate(c=>{
      const {top,bottom}=c.getBoundingClientRect();
      return [Math.floor(top),Math.ceil(bottom)];
    });
    assert.ok(screen.arenaBounds[0]>=0&&screen.arenaBounds[1]<=screen.height,JSON.stringify(screen));
  }
  await p.screenshot({path:out+'/'+label+'.png',scale:'css',animations:'disabled',
    maskColor:'#24354b',mask:[p.locator('[data-qr]:visible,.sf-context .bf-copyable:visible,input[type=password]:visible')]});
  assert.ok(screen.overflow<=1);assert.equal(screen.imagesMissing,0);
  report.captures.push({label,...screen});
}
const peer=await TestPeer.connect(ws),extra=[];
try{
  const h=await page(1366,768);
  await h.locator('[data-open=create]').click();
  await h.getByText('수업 서버 연결됨',{exact:true}).waitFor();
  await h.locator('[name=password]').fill(password);await submit(h);await h.locator('[data-qr]').waitFor();
  const code=h.packet.room.code,room=game.rooms.get(code);
  console.log('host',room.settings.mode,room.settings.finalMode);
  const a=await page(390,844,'?code='+code);
  await a.locator('.entry-form [name=name]').fill('가람');await submit(a);await until(()=>a.packet);
  const seat=await peer.send('join',{...meta,name:'다온',code});
  const send=(type,fields)=>peer.send(type,{connectionEpoch:seat.connectionEpoch,...fields},randomUUID(),30000);
  const phase=label=>until(()=>[a,h,peer].every(p=>(p.packet??p.state)?.room.phase===label),50);
  await until(()=>h.packet.room.players.length===2);
  if(team){
    for(const name of ['지율','수현']){
      const guest=await TestPeer.connect(ws);extra.push(guest);
      await guest.send('join',{...meta,name,code});
    }
    const finalMode=mode==='bw'?'black_white':'individual_tournament';
    await until(()=>h.packet.room.players.length===4);
    const form=h.locator('[data-form=settings]');
    await form.locator('select[name=partyMode]').selectOption('duo');
    await form.locator('select[name=finalMode]').selectOption(finalMode);
    await form.locator('[type=submit]').click();
    await until(()=>room.settings.partyMode==='duo'&&room.settings.finalMode===finalMode);
    for(const key of ['start','close','confirm'])await act(h,'formation.'+key).click();
  }else await act(h,'start').click();
  await phase('QUIZ');await advance(h);await phase('FORGE');
  report.builds=team?['sig_tagbomb','sig_stormcloud','sig_baseball','sig_blackfang']:['sig_baseball','sig_stormcloud'];
  room.active().forEach((player,i)=>Object.assign(player.inventory.slots[0],signaturePreset(report.builds[i],19,'bbbcbba','a',3,'b')));
  await advance(h);await phase('ACTIVE');
  if(team){
    console.log('start',mode);
    await advance(h,'endRanking');
    await until(()=>room.teamFinal,155);
    const tf=room.teamFinal;
    await act(h,'teamReveal').click();
    await until(()=>tf.stage!=='reveal-ready',70);
    if(tf.stage==='revealing')await act(h,'teamReveal').click();
    await until(()=>tf.stage==='ready',100);
    await act(h,'teamStartMatch').waitFor();
    await shot(h,mode+'-bracket');
    assert.equal(tf.view(true).consent,null);
    await act(h,'teamStartMatch').click();
    await until(()=>tf.stage==='live'&&tf.arena.tick>=200,130);
    await until(()=>a.arena?.tick>0&&h.arena?.tick>0);
    for(const p of [h,a])await p.locator('canvas:visible').first().waitFor();
    assert.equal(h.arena.id,a.arena.id);
    assert.equal(tf.arena.balls.length,4);
    assert.deepEqual(tf.arena.balls.map(b=>b.classId).sort(),[...report.builds].sort());
    assert.equal(room.duo.invites.finals.size,0);
    await Promise.all([shot(h,mode+'-teacher'),shot(a,mode+'-student')]);
    await act(h,'teamSkipResult').click();
    await until(()=>tf.stage==='result',200);
    assert.equal(tf.current.damageChart.length,4);
    const replay=tf.replay(tf.current.matchId);
    assert.equal(replay.summary.finalHash,tf.current.finalHash);
    report.final={mode,consent:false,skip:true,seed:tf.arena.seed,tick:tf.arena.tick,
      hash:replay.summary.finalHash,frames:replay.frames.length,winner:tf.arena.outcome.winnerTeamId};
    await shot(a,mode+'-result');
    await act(h,'teamNext').click();
    await phase('RESULTS');
    report.final.awards=h.packet.room.results.battleAwards.length;
    assert.ok(report.final.awards>0);
  }else{
  console.log('league');
  await send('challenge',{targetId:a.packet.me.id,...signatureRef(peer.state.me.inventory.slots[0])});
  await act(a,'acceptInvite').waitFor();assert.equal(room.ranking.active.size,0);
  await act(a,'acceptInvite').click();await until(()=>room.ranking.active.size===1);
  const match=[...room.ranking.active.values()][0];
  await act(h,'rankWatch').click();
  await until(()=>match.arena.tick>=230,150);
  await h.locator('canvas:visible').first().waitFor();
  await a.locator('canvas:visible').first().waitFor();
  await until(()=>h.arena?.tick>0&&a.arena?.tick>0);
  console.log('spectating',a.arena.tick,h.arena.tick);
  await Promise.all([shot(h,'teacher-live'),shot(a,'student-live')]);
  assert.equal(h.arena.id,a.arena.id);
  await until(()=>room.ranking.completed.size===1,240);
  assert.equal(match.status,'complete');
  console.log('record');
  await until(()=>a.packet.me.recentMatches?.length>0,120);
  await a.locator('[data-live-history] details,[data-value=history],[data-action=replay]').first().waitFor({state:'attached'});
  await shot(a,'student-damage');
  const history=a.locator('[data-action=rankTab][data-value=history]').first();
  if(!await act(a,'replay').count()){
    if(!await history.isVisible())await a.locator('[data-live-history] summary').first().click();
    await history.click();
  }
  await act(a,'replay').waitFor();
  await act(a,'replay').click();
  await a.locator('dialog[open] .sf-replay canvas').first().waitFor();
  await a.waitForFunction(()=>Number(document.querySelector('dialog[open] [data-replay-seek]')?.value)>0);
  await shot(a,'student-replay');
  await a.keyboard.press('Escape');
  const replay=await send('replay',{matchId:match.id});
  const reader=createReplayFrameReader(replay);
  try{
    const frame=await reader.get(reader.length-1);
    assert.deepEqual(frame.outcome,match.arena.outcome);
    const hash=createHash('sha256').update(JSON.stringify({frame,events:replay.events,outcome:frame.outcome})).digest('hex');
    assert.equal(hash,replay.finalHash);assert.equal((await reader.get(0)).tick,0);
    report.league={teacherAndStudentSameArena:true,consent:true,seed:match.seed,tick:match.arena.tick,
      damage:match.arena.balls.map(b=>({id:b.classId,damage:b.damage})),frames:reader.length,events:replay.events.length,hash};
  }finally{reader.close()}
  console.log('cup');
  await advance(h,'endRanking');
  await until(()=>room.cup?.stage==='round-live',160);
  const final=room.competition.active[0];
  assert.deepEqual(final.balls.map(b=>b.classId).sort(),report.builds);
  await act(h,'cupWatch').click();
  await until(()=>room.cup.playMs>=2300,140);
  await h.locator('.cup-board canvas:visible').first().waitFor();
  console.log('watching cup');
  const choices=a.locator('.cup-board [data-action=cheer]:visible');
  await choices.first().waitFor();
  const labels=await choices.allTextContents();
  assert.deepEqual(labels,['가자','박수','힘내','최고']);
  await choices.nth(2).click();
  const caption='가람 · 힘내';
  for(const page of [a,h]){
    const chip=page.locator('.cup-board [data-cheer-id]').first();
    await chip.waitFor();assert.equal(await chip.textContent(),caption);
  }
  assert.equal(room.cheers.at(-1).emoji,'⚡');
  report.cheer={labels,caption,studentAndTeacher:true};
  await Promise.all([shot(h,'teacher-cup'),shot(a,'student-cheer')]);
  const skip=act(h,'cupSkipResult');
  await skip.click();report.skip=true;console.log('skipped');
  await until(()=>room.cup.stage==='round-results'&&room.cup.snapshot().canAdvance,200);
  await act(h,'cupAdvance').click();await phase('RESULTS');console.log('awards');
  assert.equal(room.competition.results.tournament[0].id,final.outcome.winnerId);
  await shot(h,'teacher-results');
  report.final={seed:final.seed,tick:final.tick,winner:final.balls.find(b=>b.id===final.outcome.winnerId)?.classId,
    awards:h.packet.room.results.battleAwards.length};
  assert.ok(report.chunks>0);
  }
  assert.deepEqual(report.errors,[]);
  await writeFile(out+'/'+(team?mode:'class')+'.json',JSON.stringify(report,null,2)+'\n');
  console.log('complete');
}catch(e){
  console.error(report.errors);
  for(const [i,p] of pages.entries()){
    console.error('page',i,p.packet?.room.phase,await p.locator('body').innerText().then(s=>s.slice(-380)).catch(()=>null));
    await shot(p,'error-'+i).catch(()=>{});
  }
  throw e;
}finally{Date.now=real;peer.disconnect();for(const guest of extra)guest.disconnect();await browser.close();await game.close()}
