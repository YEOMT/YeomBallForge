// Isolated local browser acceptance. No production server or credentials.
// PLAYWRIGHT_MODULE and optional CHROMIUM_HELPER_MODULE select installed tools.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
import {TestPeer} from './ws-client.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const launch={headless:true};
if(process.env.CHROMIUM_HELPER_MODULE){
  const {default:helper}=await import(pathToFileURL(process.env.CHROMIUM_HELPER_MODULE).href);
  launch.executablePath=await helper.executablePath();launch.args=helper.args;
}else if(process.env.CHROMIUM_EXECUTABLE_PATH)launch.executablePath=process.env.CHROMIUM_EXECUTABLE_PATH;
const browser=await chromium.launch(launch),password=randomUUID();
const app=createGameServer({password,production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const origin='http://127.0.0.1:'+app.server.address().port;
const out='artifacts/v37-browser';await mkdir(out,{recursive:true});
const checks=[],errors=[],peers=[];
const note=(name,extra={})=>{checks.push({name,...extra});console.log('PASS',name);};
const hostContext=await browser.newContext({viewport:{width:1440,height:1000}});
const pupilContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2});
const teacher=await hostContext.newPage(),student=await pupilContext.newPage();
for(const page of [teacher,student]){page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));}
try{
  await teacher.goto(origin);
  await teacher.locator('.hero-create').click();
  await teacher.locator('[data-server-status]').filter({hasText:'수업 서버 연결됨'}).waitFor();
  await teacher.locator('[name=password]').fill(password);
  await teacher.locator('.entry-form [type=submit]').click();
  await teacher.locator('[name=sessionMinutes]').waitFor();
  assert.equal(await teacher.locator('[name=finalMode]').inputValue(),'individual_tournament');
  await teacher.locator('[name=sessionMinutes]').fill('1');
  await teacher.locator('[data-form=settings] [type=submit]').click();
  await teacher.waitForFunction(()=>document.querySelector('.sf-schedule')?.textContent.includes('1분'));
  const room=[...app.rooms.values()][0],code=room.code;
  assert.equal(room.settings.sessionMinutes,1);assert.equal(room.settings.finalTournament,true);
  await teacher.screenshot({path:out+'/teacher-lobby.png',fullPage:true});
  note('visible host duration and default league-final setting');

  await student.goto(origin+'/?code='+code);
  await student.locator('[name=name]').waitFor();
  await student.locator('[name=name]').fill('모바일 학생');
  await student.locator('.entry-form [type=submit]').click();
  await student.locator('.sf-lobby-name').waitFor();
  for(let i=0;i<29;i++){
    const peer=await TestPeer.connect(origin.replace('http:','ws:')+'/ws');peers.push(peer);
    await peer.send('join',{...SIGNATURE_HANDSHAKE,code,name:'학생 '+String(i+2).padStart(2,'0')});
    await peer.until(p=>!!p.state);
  }
  assert.equal(room.students.size,30);note('30 participants including a mobile browser');

  const music=await student.evaluate(async()=>{
    const p=(await import('./background-music.js')).startBackgroundMusic();
    return {loop:p.audio?.loop,paused:p.audio?.paused,position:p.audio?.currentTime??0,src:p.audio?.src};
  });
  assert.equal(music.loop,true);assert.equal(music.paused,false);assert.match(music.src,/ball-forge\.mp3$/);
  note('attached MP3 starts after user interaction and loops',{position:music.position});
  await teacher.locator('[data-action=start]').click();
  await teacher.locator('[data-action=advance]').click();
  await teacher.locator('dialog[open] button[value=ok]').click();
  await teacher.waitForFunction(()=>document.querySelector('.sf-shell')?.dataset.phase==='FORGE');
  await teacher.locator('[data-action=advance]').click();
  await teacher.locator('dialog[open] button[value=ok]').click();
  await student.waitForFunction(()=>document.querySelector('.sf-shell')?.dataset.phase==='ACTIVE');
  const beforeMusic=await student.evaluate(async()=>(await import('./background-music.js')).startBackgroundMusic().audio.currentTime);
  assert.ok(beforeMusic>=music.position);note('music survives preparation and league transitions');

  await student.locator('[data-action=standings]').first().click();
  const board=student.locator('dialog[open] [data-mobile-standings]');
  assert.equal(await board.locator('.rank-board > li').count(),30);
  assert.equal(await student.locator('dialog[open]').evaluate(dialog=>{
    const bounds=dialog.getBoundingClientRect(),close=dialog.querySelector('button[value="cancel"]').getBoundingClientRect();
    return close.bottom<=bounds.bottom&&close.top>=bounds.top&&bounds.bottom<=innerHeight;
  }),true,'the mobile close button stays inside the visible dialog');
  const target=board.locator('[data-action=challenge]:not([disabled])').first();
  const targetId=await target.getAttribute('data-value');
  await student.screenshot({path:out+'/mobile-full-rankings.png',fullPage:true});
  await target.click();
  const countdown=student.locator('[data-match-countdown]');
  await countdown.waitFor({state:'visible'});
  const counts=new Set();
  for(let i=0;i<36;i++){
    const count=await countdown.evaluate(el=>el.hidden?null:el.querySelector('strong')?.textContent?.trim());
    if(count)counts.add(count);
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.ok(counts.has('3')&&counts.has('2')&&counts.has('1'));
  const pupil=[...room.students.values()].find(p=>p.name==='모바일 학생');
  assert.ok(pupil.currentMatch);assert.equal(room.students.get(targetId).currentMatch,pupil.currentMatch);
  assert.equal(await student.locator('.rank-canvas').isVisible(),true);
  await student.screenshot({path:out+'/mobile-duel.png',fullPage:true});
  note('full leaderboard direct challenge and shared 3-2-1 countdown',{observed:[...counts]});

  // A local fixture ends this one match quickly after real countdown checks.
  // It tests stream/ending/playlist integration, not natural combat balance.
  const match=room.ranking.active.get(pupil.currentMatch);
  const victim=match.arena.balls[1];victim.hp=.1;
  match.arena.balls[0].x=105;match.arena.balls[0].y=122;match.arena.balls[0].vx=180;match.arena.balls[0].vy=0;
  victim.x=137;victim.y=122;victim.vx=-180;victim.vy=0;
  const hostCountdown=teacher.locator('[data-match-countdown]');
  await hostCountdown.waitFor({state:'visible'});
  const hostCounts=new Set();
  for(let i=0;i<36;i++){
    const count=await hostCountdown.evaluate(el=>el.hidden?null:el.querySelector('strong')?.textContent?.trim());
    if(count)hostCounts.add(count);
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.ok(hostCounts.has('3')&&hostCounts.has('2')&&hostCounts.has('1'));
  await teacher.locator('[data-auto-broadcast-label]').filter({hasText:'기록 중계'}).waitFor();
  await teacher.screenshot({path:out+'/teacher-broadcast.png',fullPage:true});
  note('teacher plays official record from the beginning with 3-2-1',{observed:[...hostCounts]});
  await student.waitForFunction(()=>!!document.querySelector('.cp-result'),null,{timeout:16000});
  note('final impact completes before the next entry controls',{fixture:'local terminal collision'});
  await teacher.locator('[data-live-entry]').filter({hasText:'다음 경기 기록을 기다려요'}).waitFor({timeout:18000});
  note('recorded broadcast completes combat and ending before awaiting the next match');
  assert.equal(errors.length,0,errors.join('\n'));

  await student.locator('[data-action=autoMatches]').click();
  await student.waitForFunction(()=>document.querySelector('[data-action=autoMatches]')?.textContent==='자동 대전 끄기');
  await peers[1].send('queue',{...((await import('../packages/content/signature-build.js')).signatureRef(room.students.get(peers[1].state.me.id).inventory.slots[0]))});
  await student.waitForFunction(()=>document.querySelector('[data-match-countdown]')?.hidden===false,null,{timeout:14000});
  note('optional automatic next match queues after the finish');
  await student.locator('[data-action=autoMatches]').click();
  assert.equal(await student.locator('[data-action=autoMatches]').textContent(),'자동 대전 켜기');

  await teacher.locator('[data-action=rankWatch]').first().click();
  await teacher.locator('[data-action=autoWatch]').filter({hasText:'자동 중계 꺼짐'}).waitFor();
  await teacher.locator('canvas[aria-label="선택한 실시간 경기"]').waitFor({state:'visible'});
  await teacher.locator('[data-action=autoWatch]').click();
  await teacher.locator('[data-action=autoWatch]').filter({hasText:'자동 중계 켜짐'}).waitFor();
  note('teacher can switch to a live match and resume automatic record broadcast');
  await teacher.locator('[data-action=endRanking]').click();
  await teacher.locator('dialog[open] button[value=ok]').click();
  await teacher.waitForFunction(()=>['DRAINING','LOCKED','BATTLE'].includes(document.querySelector('.sf-shell')?.dataset.phase));
  note('host can close league into the tournament drain');
  assert.equal(errors.length,0,errors.join('\n'));
  const result={version:SIGNATURE_HANDSHAKE.buildVersion,browser:browser.version(),checks,errors,
    limits:['Local loopback only; not AWS or school Wi-Fi.','One terminal collision used a local fixture.','Tournament completion and frozen seeding are separately covered by server tests.']};
  await writeFile(out+'/report.json',JSON.stringify(result,null,2)+'\n');
  console.log('Browser acceptance complete:',checks.length,'checks');
}catch(error){
  await teacher.screenshot({path:out+'/failure-teacher.png',fullPage:true}).catch(()=>{});
  await student.screenshot({path:out+'/failure-student.png',fullPage:true}).catch(()=>{});
  throw error;
}finally{
  for(const peer of peers)peer.disconnect();
  await browser.close();await app.close();
}
