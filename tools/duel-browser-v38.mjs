// Browser journey against a locally built Pages subtree and an isolated WSS server.
// node tools/duel-browser-v38.mjs chromium 30 [--tournament] [--out artifacts/v380/screens]
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:https';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {createGameServer} from '../apps/server/index.js';
import {TestPeer} from './ws-client.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
const size=+process.argv[3]||15;
const engine=process.argv[2]||'chromium', cup=process.argv.includes('--tournament');
const dir=process.argv.includes('--out')?process.argv[process.argv.indexOf('--out')+1]:'artifacts/v380/screens';
const out=dir+'/'+engine+'-'+size+(cup?'-cup':'-league');
await mkdir(out,{recursive:true});
const {[engine]:driver}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID();
const openssl='C:/Program Files/Git/usr/bin/openssl.exe';
const pem=execFileSync(existsSync(openssl)?openssl:'openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
 '-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout','-','-out','-'],{encoding:'utf8',windowsHide:true});
const [key,cert]=[...pem.matchAll(/-----BEGIN ([A-Z ]+)-----[\s\S]*?-----END \1-----/g)].map(m=>m[0]);
const tls=createServer({key,cert});
tls.listen(0,'127.0.0.1');await once(tls,'listening');
const host='127.0.0.1:'+tls.address().port,origin='https://'+host,wsUrl='wss://'+host+'/ws';
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
execFileSync(process.execPath,['tools/build-client.js'],{env:{...process.env,BALLFORGE_WS_URL:wsUrl,BALLFORGE_PAGES_BUILD:'1',BALLFORGE_BUILD_SHA:sha}});
const game=createGameServer({password,production:true,origins:[origin],buildSha:sha});
const base=origin+'/YeomBallForge/';
tls.on('upgrade',(...args)=>game.server.emit('upgrade',...args));
tls.on('request',async(req,res)=>{
  const url=new URL(req.url,origin);
  if(url.pathname==='/api/qr')return game.server.emit('request',req,res);
  const file=decodeURIComponent(url.pathname).slice('/YeomBallForge/'.length)||'index.html';
  if(!url.pathname.startsWith('/YeomBallForge/')||file.includes('..')||file.includes('\\'))return res.writeHead(404).end();
  const mime={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',png:'image/png',webp:'image/webp',
    svg:'image/svg+xml',woff2:'font/woff2',mp3:'audio/mpeg',json:'application/json'};
  try{
    const bytes=await readFile('dist/'+file);
    res.writeHead(200,{'Content-Type':mime[file.split('.').at(-1)]||'application/octet-stream'}).end(bytes);
  }catch{res.writeHead(404).end();}
});
const browser=await driver.launch(engine==='chromium'&&process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
const report={browser:engine+' '+browser.version(),scope:'local TLS and WSS, generated roster, preset builds; real classroom clocks',
  size,mode:cup?'tournament':'league',screens:[],warnings:[],errors:[],stages:[]};
const peers=[],pages=[];
const act=(page,key,v)=>page.locator('[data-action="'+key+'"]'+(v===undefined?'':'[data-value="'+v+'"]')).first();
async function until(fn,label,ms=10000){
  const start=performance.now();
  while(!await fn()){
    if(performance.now()-start>ms)throw Error('timeout '+label);
    await sleep(25);
  }
}
async function shot(p,name){
  await p.evaluate(()=>document.fonts.ready);
  // WebKit can expose the portrait canvas for a frame after viewport rotation.
  // Wait for the responsive canvas pass before measuring and capturing it.
  if(name==='landscape-cup'||name==='tablet'){
    await p.waitForFunction(()=>{
      const canvas=document.querySelector('.cup-board canvas');
      const r=canvas?.getBoundingClientRect();
      return r?.height>0 && r.bottom<=innerHeight+1;
    },undefined,{timeout:5000});
  }
  const dim=await p.evaluate(()=>{
    const modal=document.querySelector('.dc-invite[open]'),rect=modal?.getBoundingClientRect();
    const bounded=el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1};
    const status=document.querySelector('.is-student .sf-status')?.getBoundingClientRect();
    const tools=document.querySelector('.is-student .sf-top-tools')?.getBoundingClientRect();
    const overlap=!!(tools?.width&&status?.width&&Math.min(tools.bottom,status.bottom)>Math.max(tools.top,status.top)+1&&
      Math.min(tools.right,status.right)>Math.max(tools.left,status.left)+1);
    return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overlap,doc:document.documentElement.scrollWidth,
      canvasBottom:Math.round(document.querySelector('.cup-board canvas')?.getBoundingClientRect().bottom??0),
      modalOK:!modal||rect.top>=0&&rect.bottom<=innerHeight&&[...modal.querySelectorAll('button')].every(bounded),
      channelCount:document.querySelectorAll('[data-cup-channels] button').length,
      matches:document.querySelectorAll('.cup-pair').length,
      scroll:document.querySelector('.cup-scroll')?.scrollLeft};
  });
  report.screens.push({name,...dim});
  await p.screenshot({path:out+'/'+name+'.png',animations:'disabled',timeout:10000});
  assert.ok(dim.doc<=dim.width+1&&dim.modalOK&&!dim.overlap&&dim.canvasBottom<=dim.height+1,'viewport '+name);
  console.log(name);
}
async function make(width,height,path=base,dpr=1){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr,hasTouch:width<1366,isMobile:width<1024,
    reducedMotion:width<1366?'reduce':'no-preference',ignoreHTTPSErrors:true});
  pages.push(p);p.setDefaultTimeout(30000);
  p.on('pageerror',e=>report.errors.push(e.name+' '+e.message.slice(0,150)));
  p.on('console',msg=>{if(['error','warning'].includes(msg.type()))report.warnings.push(msg.text().replaceAll(origin,'loopback').slice(0,160));});
  p.on('response',r=>{if(r.status()>=400)report.errors.push('http '+r.status()+' '+new URL(r.url()).pathname);});
  p.on('websocket',ws=>ws.on('framereceived',({payload})=>{
    if(typeof payload!=='string')return;
    const m=JSON.parse(payload);
    if(m.type==='state'||m.type==='battle')p.cupFrame=(m.room?.battle??m.battle);
    if(p===pages[0]&&p.cupFrame?.cupPresentation?.stage==='round-live'&&p.cupFrame.bracket){
      const playing=p.cupFrame.bracket.filter(row=>!row.done&&row.state==='playing');
      report.livePacketPeak=Math.max(report.livePacketPeak??0,playing.length);
    }
    if(m.type==='state'){
      p.packet=m;
      const cp=m.room.battle?.cupPresentation;
      if(p===pages[0]&&cp&&report.stages.at(-1)?.id!==cp.stageId)
        report.stages.push({id:cp.stageId,round:cp.roundSize,stage:cp.stage});
    }
  }));
  if(width<1366)await p.addInitScript(()=>localStorage.setItem('ballforge-prefs',JSON.stringify({low:true,music:false,sound:false,shake:false,reduced:true})));
  await p.goto(path);return p;
}
async function approve(h,action){
  await act(h,action).click();
  await h.locator('dialog[open] [value=ok]').click();
}
const submit=p=>p.locator('.entry-form [type=submit]').click();
async function join(page,name){
  await page.locator('.entry-form [name=name]').fill(name);
  await submit(page);await until(()=>page.packet,'student joined');
}
async function send(page,target){
  await page.locator('[data-action="standings"]:visible').last().tap();
  await page.locator('dialog[open] [data-action="challenge"][data-value="'+target.packet.me.id+'"]').tap();
  await target.locator('.dc-invite[open]').waitFor();
}
// Exercise both display densities on the actual production components. Use
// snapshots captured on the live connection above. No timers are advanced.
async function matrix(invitation,intro){
  report.layouts=[];
  for(const dpr of [1,2]){
    const p=await make(360,800,base,dpr);
    await p.evaluate(async()=>{
      const [{InvitePanel},{CupBoard}]=await Promise.all([import('./duel-invites.js'),import('./cup-bracket.js')]);
      const root=document.createElement('main');
      root.className='sf-session';
      root.innerHTML='<div class="sf-shell"><div class="sf-wrap"><div data-body></div></div></div>';
      document.body.replaceChildren(root);
      const app=root.querySelector('[data-body]');
      window.layout=async({invitation,intro})=>{
        const inside=el=>{
          const r=el.getBoundingClientRect();
          return r.width>0&&r.height>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1;
        };
        const student={root,me:invitation.me,room:invitation.room,serverOffset:invitation.room.serverTime-Date.now()};
        const panel=new InvitePanel(student,app);
        panel.update();await document.fonts.ready;
        const buttons=[...panel.modal.querySelectorAll('button')];
        const modal=inside(panel.modal)&&buttons.length===2&&buttons.every(inside)&&
          buttons[0].getBoundingClientRect().right<buttons[1].getBoundingClientRect().left;
        panel.destroy();
        const s={teacher:innerWidth>=1024,me:intro.me,room:intro.room,options:{}};
        const board=new CupBoard({s,root:app,syncArenas(){},refreshCheers(){}});
        const frame=intro.room.battle;
        board.update(frame);
        const node=board.tree.firstElementChild;
        for(let i=0;i<20;i++)board.update(frame);
        const stable=node===board.tree.firstElementChild;
        const pairs=[...board.tree.querySelectorAll('.cup-pair')];
        const collision=pairs.some(card=>{
          const next=card.parentNode.nextElementSibling?.querySelector('.cup-pair');
          return next&&card.getBoundingClientRect().bottom>next.getBoundingClientRect().top+.5;
        });
        const controls=[...board.board.querySelectorAll('button')].filter(el=>el.offsetWidth);
        const allVisible=innerWidth<1150||pairs.every(inside);
        board.go(board.tree.children.length,true);
        const last=board.tree.lastElementChild.getBoundingClientRect(),r=board.scroll.getBoundingClientRect();
        const reachable=last.left>=r.left-1&&last.right<=r.right+1;
        const bounds=document.documentElement.scrollWidth<=innerWidth+1&&controls.every(inside);
        return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,modal,stable,collision,bounds,allVisible,reachable};
      };
    });
    for(const [width,height] of [[360,800],[390,844],[844,390],[1024,768],[1366,768],[1920,1080]]){
      await p.setViewportSize({width,height});
      const row=await p.evaluate(data=>window.layout(data),{invitation,intro});
      report.layouts.push(row);
      if(!row.modal||!row.stable||row.collision||!row.bounds||!row.allVisible||!row.reachable||
        row.width!==width||row.height!==height||row.dpr!==dpr)await shot(p,'layout-'+width+'-'+dpr);
    }
    await p.close();pages.pop();
  }
  assert.ok(report.layouts.every(r=>r.modal&&r.stable&&!r.collision&&r.bounds&&r.allVisible&&r.reachable),
    'layout matrix failed');
}
async function run(){
  let invitation;
  const h=await make(size===30?1366:1920,size===30?768:1080);
  await h.locator('[data-open=create]').click();
  await h.getByText('수업 서버 연결됨',{exact:true}).waitFor();
  await h.locator('[name=password]').fill(password);await submit(h);
  await h.locator('[data-qr]').waitFor();
  const code=h.packet.room.code,room=game.rooms.get(code),link=base+'?code='+code;
  if(cup){
    if(!await h.locator('[name=mode]').isVisible())await h.locator('.sf-lobby-setup summary').click();
    await h.locator('[name=mode]').selectOption('tournament');
    await h.locator('.sf-settings [type=submit]').click();
    await until(()=>room.settings.mode==='tournament','mode');
  }else assert.ok(room.settings.finalTournament);
  const a=await make(360,800,link,2),b=await make(390,844,link,2);
  await join(a,'가람');await join(b,'새봄');
  const names='노을 다온 은하 온유 여름 태양 산들 이든 하루 지우 가을 나래 소담 하늘 아라 누리 도윤 세아 한결 해솔 나린 재인 모아 시우 아침 바다 주원 유진'.split(' ');
  for(let i=2;i<size;i++){
    const p=await TestPeer.connect(wsUrl,{ca:cert,origin});peers.push(p);
    await p.send('join',{...meta,name:names[i-2],code});
  }
  await until(()=>h.packet.room.players.length===size,'roster');
  await act(h,'start').click();
  await until(()=>h.packet.room.phase==='QUIZ','quiz');await approve(h,'advance');
  await until(()=>h.packet.room.phase==='FORGE','forge');
  // Give the isolated roster high-level public portraits to exercise width
  // and battle duration. No fake brackets, winners, times or invite replies.
  const ids=Object.keys(SIGNATURE_CLASSES);
  room.active().forEach((p,i)=>Object.assign(p.inventory.slots[0],signaturePreset(ids[i%ids.length],19-i%4)));
  await approve(h,'advance');
  if(!cup){
    await until(()=>[a,b,h].every(p=>p.packet.room.phase==='ACTIVE'),'league');
    await act(b,'rankTab','quiz').tap();await sleep(150);
    await act(b,'rankTab','quiz').focus();
    await send(a,b);
    assert.equal(room.ranking.active.size,0);
    invitation=structuredClone(b.packet);
    await b.getByRole('dialog',{name:/대결을 신청했습니다/}).getByRole('button',{name:'수락'}).waitFor();
    // Do not spend the 15 s consent window serially encoding three pages.
    await Promise.all([shot(b,'invite-390'),shot(a,'outgoing-360'),shot(h,'pending-teacher')]);
    await b.setViewportSize({width:844,height:390});await shot(b,'invite-landscape');
    await b.keyboard.press('Tab');
    assert.equal(await b.evaluate(()=>document.activeElement.dataset.action),'declineInvite');
    await b.keyboard.press('Escape');
    await until(()=>!room.ranking.invites.entries.size,'esc');
    assert.equal(room.ranking.active.size,0);
    await b.locator('.dc-invite[open]').waitFor({state:'hidden'});
    assert.equal(await b.locator('.ranking-app').getAttribute('data-activity'),'quiz');
    await b.waitForFunction(()=>document.activeElement.dataset.value==='quiz');
    report.focusRestored=true;
    await b.setViewportSize({width:390,height:844});
    await act(b,'rankTab','live').tap();await act(a,'rankTab','forge').tap();
    await send(b,a);await shot(a,'invite-360');
    if(engine==='chromium'){
      const cdp=await a.context().newCDPSession(a);
      await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1.25});
      report.visualScale=await a.evaluate(()=>visualViewport.scale);
      assert.ok(report.visualScale>1.2);
      await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});await cdp.detach();
    }
    assert.equal(room.ranking.active.size,0);
    await act(a,'acceptInvite').focus();await a.keyboard.press('Enter');
    await until(()=>a.packet.me.currentMatch&&a.packet.me.currentMatch===b.packet.me.currentMatch,'consent');
    const match=room.ranking.active.get(a.packet.me.currentMatch);
    assert.equal(match.kind,'challenge');assert.equal(match.playAt-match.startedAt,3000);
    await shot(a,'countdown-360');
    await until(()=>match.arena.tick>5,'duel');await shot(b,'duel-390');
    await until(()=>room.ranking.completed.size===1,'settled',55000);
    assert.equal(room.active().reduce((sum,p)=>sum+p.wins,0),1);
    report.duel={decline:'Esc',before:0,after:1,countdown:3000,settled:room.ranking.completed.size};
    if(process.argv.includes('--consent-only'))return;
    await h.bringToFront();
    await approve(h,'endRanking');
  }
  const stage=async (what,ms=35000)=>h.locator('.cup-board[data-stage="'+what+'"]').waitFor({timeout:ms});
  await stage('round-intro');
  const intro=structuredClone(h.packet);
  {
    await act(h,'pause').click();await until(()=>room.paused,'pause intro');
    await act(h,'resumeGame').waitFor();
    await act(h,'cupDetail').click();await shot(h,'details');
    await act(h,'cupDetail').click();
  }
  await shot(h,'intro-'+size);
  assert.equal(await h.locator('.cup-pair.bye').count(),size===30?2:1);
  await shot(a,'phone-tree');
  await act(h,'resumeGame').click();await until(()=>!room.paused,'resume intro');
  // Check concurrency at the server, the frame received by the teacher and
  // the first live DOM, before waiting for potentially slow screenshot IO.
  await Promise.all([
    until(()=>room.competition.active.filter(a=>!a.done&&a.tick>0&&!a.eventOverflow).length===4,'four server arenas',35000),
    h.waitForFunction(()=>document.querySelectorAll('.cup-board[data-stage="round-live"] [data-cup-channels] button').length===4,
      undefined,{timeout:35000})
  ]);
  report.liveServerPeak=4;
  assert.equal(report.livePacketPeak,4);
  report.liveDomPeak=4;
  const channels=h.locator('[data-cup-channels] button');
  const second=await channels.nth(1).getAttribute('data-value');
  report.selectedCard={index:2,bracketPair:room.competition.bracket.find(m=>m.id===second).pair+1};
  await Promise.all([shot(h,'four-live'),act(h,'cupWatch',second).click()]);
  await until(()=>room.teacher.focus===second,'pin #2');
  await h.locator('.cup-board[data-mode=manual] canvas').waitFor();
  const old=room.teacher.epoch;
  // Screenshot encoding may take longer than a short knockout. Freeze the
  // actual classroom before inspecting the view and reloading the browser.
  await act(h,'pause').click();await until(()=>room.paused,'pause');
  await act(h,'resumeGame').waitFor();
  await shot(h,'manual-2');
  await act(h,'cupSplit').click();await shot(h,'split');
  assert.equal(room.teacher.focus,second);
  await h.reload({waitUntil:'domcontentloaded',timeout:45000});await until(()=>room.teacher.epoch>old,'teacher resume',30000);
  assert.equal(room.teacher.focus,second);
  await h.locator('.cup-board[data-mode=manual] canvas').waitFor();
  assert.equal(room.teacher.focus,second);await shot(h,'reload-pinned');
  const pupil=room.students.get(b.packet.me.id),epoch=pupil.epoch;
  await b.reload({waitUntil:'domcontentloaded',timeout:45000});await until(()=>pupil.epoch>epoch&&b.packet.room.paused,'paused student resume',30000);
  await b.locator('.cup-board canvas').waitFor();
  report.pupilResumed=true;
  await b.setViewportSize({width:844,height:390});await shot(b,'landscape-cup');
  await b.setViewportSize({width:1024,height:768});await shot(b,'tablet');
  await act(h,'resumeGame').click();await until(()=>!room.paused,'resume');
  await until(()=>room.duelReports.has(second),'selected KO',55000);
  // The teacher sees delayed playback. Check the server hold on its own
  // presentation clock rather than sleeping after the browser receives KO.
  assert.equal(room.teacher.focus,second);
  const endedAt=room.cup.ended.get(second);
  assert.ok(Number.isFinite(endedAt));
  await until(()=>h.cupFrame?.arenas.some(a=>a.id===second&&a.done),'teacher final frame');
  await shot(h,'hold');
  await until(()=>room.teacher.focus===null,'release');
  report.holdElapsedMs=room.cup.clock-endedAt;
  assert.ok(report.holdElapsedMs>=4500,'KO presentation ended early');
  assert.equal(room.cup.mode,'bracket');
  await stage('round-results',205000);
  assert.ok(room.competition.bracket.filter(m=>m.round===1).every(m=>m.done&&m.ids.includes(m.winnerId)));
  await shot(h,'results-'+size);await shot(a,'phone-results');
  const pageControl=engine==='chromium'?await b.context().newCDPSession(b):null;
  await pageControl?.send('Page.setWebLifecycleState',{state:'frozen'});
  await stage('round-intro');await shot(h,'round-two');
  if(pageControl){
    await pageControl.send('Page.setWebLifecycleState',{state:'active'});
    await pageControl.detach();
    await until(()=>b.packet.room.battle?.cupPresentation?.round===2,'foreground resync');
    report.roundResume=true;
  }
  await stage('round-live');await act(h,'cupAuto').click();
  await until(()=>room.cup.mode==='auto'&&room.teacher.focus,'auto');
  await shot(h,'auto');
  report.selectedReturned=true;
  if(process.argv.includes('--through-final')){
    await h.locator('.cup-board[data-stage="round-results"] [data-cup-title]').filter({hasText:'결승 결과'}).waitFor({timeout:330000});
    await shot(h,'final-tree');
    const champion=room.competition.bracket.at(-1).winnerId;
    await until(()=>[h,a,b].every(p=>p.packet?.room.phase==='RESULTS'),'awards');
    assert.ok(champion&&[h,a,b].every(p=>p.packet.room.results.tournament[0].id===champion));
    assert.equal(room.duelReports.size,size-1);
    report.awards={matches:room.duelReports.size,championAgrees:true};
    await shot(h,'awards');
  }
  if(invitation&&process.argv.includes('--matrix')){
    if(room.phase!=='RESULTS'){
      await act(h,'pause').click();await until(()=>room.paused,'matrix pause');
    }
    await matrix(invitation,intro);
  }
}
try{
  await run();
  assert.deepEqual(report.errors,[]);
  report.complete=true;
}catch(e){
  console.error(e.message);report.failure=e.message.slice(0,260);process.exitCode=1;
  for(const [i,p] of pages.entries())await p.screenshot({path:out+'/failed-'+i+'.png',timeout:3500}).catch(()=>{});
}finally{
  await browser.close();for(const p of peers)p.disconnect();
  await game.close();tls.close();
  await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
  console.log(report.complete,report.errors,report.warnings.slice(0,3));
}
