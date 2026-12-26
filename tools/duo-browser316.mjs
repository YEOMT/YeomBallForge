// Five independent browser sessions on 127.0.0.1. No production endpoint.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.16.0/classroom';
const slow=Math.max(1,Math.min(12,Number(process.env.DUO_BROWSER_SLOW)||1));
const fifty=process.env.DUO_BROWSER_FIFTY==='1';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID(),game=createGameServer({production:false,origins:[],password});

await mkdir(out,{recursive:true});
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
const base='http://127.0.0.1:'+game.server.address().port+'/';
const report={engine,version:browser.version(),entry:[],errors:[],layouts:[],matches:[],replayChunks:0,clock:"accelerated between captures"};
const shot=async(p,name)=>p.screenshot({path:out+'/'+engine+'-'+name+'.png',scale:'css',animations:'disabled',
  maskColor:'#39424c',mask:[p.locator('[data-qr]:visible, .sf-context .bf-copyable:visible, input[type=password]:visible')]});
// Keep the anonymous outcomes useful without retaining transient room or player identifiers.
function outcome({winnerTeamId,reason,tieRule,decisionTick,players}){
  return {winnerTeamId,reason,tieRule,decisionTick,
    players:players.map(({teamId,slot,alive,hp,maxHp,kills})=>({teamId,slot,alive,hp,maxHp,kills}))};
}
async function page(width,height,path=''){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:width<900?2:1,
    isMobile:width<900,hasTouch:width<=1024,reducedMotion:width===390?"reduce":"no-preference",serviceWorkers:'block'});
  p.setDefaultTimeout(12000*slow);
  p.setDefaultNavigationTimeout(20000*slow);
  p.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    if(typeof payload!=='string')return;
    const message=JSON.parse(payload);
    if(message.type==='state')p.packet=message;
    if(message.type==='ack'&&!message.ok)report.errors.push(message.error);
    if(message.type==='replayChunk')report.replayChunks++;
  }));
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,200)));
  p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
  await p.addInitScript(reduced=>{localStorage.setItem("ballforge-auto-next","off");localStorage.setItem('ballforge-prefs',JSON.stringify({music:false,sound:false,reduced,low:reduced}));},width===390);
  await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());await p.goto(base+path);return p;
}
async function until(fn,label,step=0,ms=18000){
  const end=performance.now()+ms*slow;
  while(!fn()){assert.ok(performance.now()<end,label);skew+=step;await wait(28);}
}
const pages=[];
const act=(p,key)=>p.locator('[data-action="'+key+'"]:visible').first();
const submit=p=>p.locator('.entry-form [type=submit]').click();
const approve=async(p,key)=>{await act(p,key).click();await p.locator('dialog[open] [value=ok]').click();};

const realNow=Date.now;
let skew=0;
Date.now=()=>realNow()+skew;
// On a saturated host, a fresh page load can outlast the entire 40-second
// final. Slow only the local clock while collecting the live screenshots.
// Preserve the exact elapsed server time when returning to normal speed.
function liveCaptureClock(){
  const normal=Date.now,start=realNow();
  if(slow>1){
    report.liveCaptureClock='1/'+slow+' speed';
    Date.now=()=>start+Math.floor((realNow()-start)/slow)+skew;
  }
  return ()=>{
    const elapsed=realNow()-start;
    skew+=Math.floor(elapsed/slow)-elapsed;
    Date.now=normal;
  };
}
const view=p=>p.packet?.room.teamFinal;
const current=p=>view(p)?.matches.find(m=>m.matchId===view(p)?.currentMatchId);
const stage=(label,step=0)=>until(()=>pages.every(p=>view(p)?.stage===label),label,step);
async function capture(p,label){
  await p.evaluate(()=>document.fonts.ready);
  if(fifty&&['league','battle','rejoined','replay'].includes(label)){
    // Observe the renderer's own cache. Do not fetch or inject missing art.
    await p.waitForFunction(async()=>{
      const {assetLoadStats}=await import('./visual-assets.js');
      const stats=assetLoadStats();
      return stats.failed||stats.loaded>=4&&!stats.pending;
    });
    const decoded=await p.evaluate(async()=>{
      const {assetLoadStats}=await import('./visual-assets.js');
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return assetLoadStats();
    });
    assert.equal(decoded.failed,0,label+' decode failure');
    (report.decodes??=[]).push({label,width:p.viewportSize().width,loaded:decoded.loaded,failed:decoded.failed});
  }
  const layout=await p.evaluate(()=>({
    width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,
    broken:[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>new URL(i.src).pathname)
  }));
  const name=label+'-'+layout.width;
  report.layouts.push({name,...layout});
  await shot(p,name);
  assert.ok(layout.scrollWidth<=layout.width+1,name+' horizontal overflow');
  assert.deepEqual(layout.broken,[],name+' broken images');
}

try{
  const h=await page(1440,900);pages.push(h);
  await h.locator('[data-open=create]').click();
  await h.getByText('수업 서버 연결됨',{exact:true}).waitFor();
  await h.locator('.entry-form [name=partyMode]').selectOption('duo');
  await h.locator('[name=password]').fill(password);await submit(h);
  await h.locator('[data-qr]').waitFor();
  const code=h.packet.room.code,room=game.rooms.get(code);
  assert.equal(room.settings.partyMode,'duo');
  if(room.settings.finalMode!=='individual_tournament'){
    await h.locator('[name=finalMode]').selectOption('individual_tournament');
    await h.locator('[data-form=settings] [type=submit]').click();
    await until(()=>room.settings.finalTournament,'cup setting');
  }
  const students=await Promise.all([[390,844,'서윤'],[768,1024,'은수'],[360,760,'새벽을달리는작은별'],[844,390,'동하']].map(async([w,height,name])=>{
    const p=await page(w,height,'?code='+code);
    await p.locator('.entry-form [name=name]').fill(name);
    await submit(p);await until(()=>!!p.packet,'student '+name);
    return p;
  }));
  pages.push(...students);
  const [a,b,c,d]=students;
  await until(()=>h.packet.room.players.length===4,'roster');
  await act(h,'formation.start').click();
  await until(()=>pages.every(p=>p.packet.room.duo?.phase==='forming'),'forming');
  console.log('Forming');
  const pick=(p,action,target)=>p.locator('[data-action="'+action+'"][data-value="'+target.packet.me.id+'"]:visible').first().click();
  await pick(a,'pair.request',b);
  await act(b,'pair.accept').waitFor();await capture(b,'pair');await act(b,'pair.accept').click();
  await until(()=>h.packet.room.duo.duos.length===1,'free pair');
  await pick(h,'duo.pick',c);await pick(h,'duo.pick',d);
  await until(()=>h.packet.room.duo.duos.length===2,'teacher pair');
  await act(h,'formation.close').click();
  await act(h,'formation.confirm').waitFor();
  await Promise.all([capture(h,'review'),capture(a,'review'),capture(d,'landscape')]);
  await act(h,'formation.confirm').click();
  await until(()=>pages.every(p=>p.packet.room.phase==='QUIZ'),'quiz');
  console.log('Quiz');
  await approve(h,'advance');await until(()=>pages.every(p=>p.packet.room.phase==='FORGE'),'forge');
  room.signatureDraw=()=>0;
  // Inject only the sample order. Every choice uses the normal paid receipt, UI and server confirmation.
  if(fifty)room.signatureCandidateDraw=()=>1-Number.EPSILON;
  const draft=fifty?['sig_angler','sig_iai','sig_siege','sig_pure_basic']:['sig_pure_basic'];
  await Promise.all(draft.map(async(id,i)=>{
    const p=students[i];
    await act(p,'enhance').click();
    const job=p.locator('.sig-classes [data-value="'+id+'"]');
    await job.waitFor();
    if(fifty)assert.equal(await p.locator('.sig-classes [data-value]').count(),6);
    await job.click();
    await act(p,'sigConfirm').click();
    await until(()=>p.packet.me.inventory.slots[0]?.classId===id,'first growth '+id);
  }));
  report.classes=draft;
  await wait(350);await capture(a,'forge');
  await approve(h,'advance');
  await until(()=>pages.every(p=>p.packet.room.phase==='ACTIVE'),'active');
  console.log('League');
  if(!await act(a,'duo.challenge').count()){
    const tab=a.locator('[data-action=rankTab][data-value=live]:visible').first();
    await tab.click();
    if(!await act(a,'duo.challenge').count())await act(a,'standings').click();
  }
  await act(a,'duo.challenge').click();
  await until(()=>students.every(p=>p.packet.room.duo?.invite),'league offer');
  await Promise.all([act(b,'duo.consent').click(),act(c,'duo.consent').click()]);
  await until(()=>d.packet.room.duo?.invite?.seats.filter(q=>q.accepted).length===3,'3 approvals');
  assert.equal(room.ranking.active.size,0);await capture(d,'consent');
  await act(d,'duo.consent').click();
  await until(()=>room.ranking.active.size===1,'league game');
  const match=[...room.ranking.active.values()][0];
  await until(()=>match.arena.tick>=90,'battle',50);
  await capture(h,'league');await capture(a,'league');
  skew+=42000;
  await until(()=>match.arena.done,'settle',210);
  await until(()=>pages.every(p=>p.packet.room.duo.duos.every(x=>x.officialLeagueMatches===1)),'rating',80);
  assert.equal(match.status,'complete');report.league=outcome(match.summary.outcome);
  console.log('Tournament');
  await approve(h,'endRanking');await stage('reveal-ready',60);
  await act(h,'teamReveal').click();await stage('ready',80);
  if(fifty){
    h.packet=null;await h.reload();
    await until(()=>view(h)?.stage==='ready','teacher resume');
    assert.equal(h.packet.room.code,code);await act(h,'teamStartMatch').waitFor();
    report.teacherResume='ready';
  }
  await capture(h,'cup');await capture(c,'cup');
  await act(h,'teamStartMatch').click();await stage('countdown');
  assert.equal(room.duo.invites.finals.size,0);
  for(const p of students)assert.equal(await act(p,'duo.consent').count(),0);
  await stage('live',45);console.log('Live');
  const restoreClock=liveCaptureClock();
  await h.locator('.bw-screen canvas:visible').first().waitFor();
  await wait(600);await Promise.all([capture(h,'battle'),capture(a,'battle'),capture(b,'battle'),capture(d,'battle')]);
  const bounds=await d.locator('.bw-screen canvas:visible').first().boundingBox();
  assert.ok(bounds.y>=0&&bounds.y+bounds.height<=391,JSON.stringify(bounds));
  report.landscapeCanvas=bounds;
  c.packet=null;await c.reload();
  await until(()=>view(c)?.stage==='live','resume',0,10000);
  assert.equal(current(c).matchId,current(h).matchId);
  report.studentResume='live';
  await c.locator('.bw-screen canvas:visible').first().waitFor();await capture(c,'rejoined');
  assert.equal(view(c).stage,'live');restoreClock();console.log('Rejoined');
  await act(h,'teamSkipResult').click();
  await until(()=>['result','holding'].includes(view(h)?.stage),'skip',60);await stage('result',100);
  for(const p of pages)assert.deepEqual(current(p).outcome,current(h).outcome);
  report.matches.push(outcome(current(h).outcome));
  await act(h,'teamNext').click();await stage('finished');
  await Promise.all(pages.map(p=>p.locator('.ct-podium.title-tournament').waitFor()));
  for(const p of pages)assert.deepEqual(p.packet.room.results.awards,h.packet.room.results.awards);
  await Promise.all([capture(h,'awards'),capture(a,'awards'),capture(b,'awards')]);
  const bracket=b.locator('details').filter({has:b.locator('summary',{hasText:'전체 대진과 다시보기'})}).first();
  await bracket.waitFor();
  if(!await bracket.evaluate(node=>node.open))await bracket.locator('summary').first().click();
  await bracket.locator('[data-action=replay]').first().click();
  await b.locator('dialog[open] .sf-replay canvas').first().waitFor();
  await b.waitForFunction(()=>Number(document.querySelector('dialog[open] [data-replay-seek]')?.value)>0);
  await capture(b,'replay');
  assert.match(await b.locator('dialog[open] .bw-replay-score').innerText(),/듀오 토너먼트/);
  assert.doesNotMatch(await b.locator('dialog[open] .bw-replay-score').innerText(),/흑백|0점/);
  assert.ok(Number(await b.locator('[data-replay-seek]').inputValue())>0);
  assert.deepEqual(report.errors,[]);
  console.log('PASS',report.layouts.length);
}catch(error){
  console.log(report.errors.slice(0,5));
  for(const p of pages)console.log(p.packet?.room.phase,view(p)?.stage,(await p.locator('body').innerText()).slice(-220));
  throw error;
}finally{
  Date.now=realNow;
  await browser.close();game.server.closeAllConnections();await game.close();
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
}
