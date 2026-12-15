// Loopback only. --tournament=2 uses regular student UI, --tournament=7 adds
// five WebSocket peers with legal fixtures to test byes, waiting and cheers.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {TestPeer} from './ws-client.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const before=process.argv.includes('--before');
const root=before?process.env.V331_BASE||'artifacts/v331-base':'.';
const source=f=>import(pathToFileURL(resolve(root,f)).href);
const {createGameServer}=await source('apps/server/index.js');
const {SIGNATURE_HANDSHAKE}=await source('packages/protocol/index.js');
const {signaturePreset,signatureRef}=await source('packages/content/signature-build.js');
const tour=Number(process.argv.find(a=>a.startsWith('--tournament='))?.split('=')[1]||0);
const out='docs/evidence-v3.3.1/'+(tour?'tournament/'+tour+'/':'teacher/')+(before?'before/':'');
await mkdir(out,{recursive:true});
const password=randomUUID();
const app=createGameServer({password,production:false,origins:[]});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const origin='http://127.0.0.1:'+app.server.address().port;
const browser=await chromium.launch();
const peers=[];
const report={browser:browser.version(),content:SIGNATURE_HANDSHAKE.contentVersion,
  scope:'Loopback WebSockets, one teacher, simulated classrooms. Chromium viewport.',views:[],errors:[]};
const act=(p,key)=>p.locator('[data-action="'+key+'"]').first();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,ms=12500){
  const limit=Date.now()+ms;
  while(!await fn()){
    if(Date.now()>=limit)throw Error('Timeout '+label);
    await wait(45);
  }
}
async function page(path=''){
  const p=await browser.newPage({viewport:{width:1280,height:720},hasTouch:true});
  p.on('pageerror',e=>{report.errors.push(e.message);console.error(e.message);});
  p.on('response',r=>{if(r.status()>=400)report.errors.push([r.status(),new URL(r.url()).pathname]);});
  p.on('websocket',ws=>ws.on('framereceived',({payload})=>{
    if(typeof payload!=='string')return;
    const m=JSON.parse(payload);
    if(m.type==='state')p.state=m;
    if(m.type==='battle')p.battle=m.battle;
    if((m.type==='error'||m.type==='ack'&&!m.ok)&&!p.expectError)report.errors.push(m.error);
  }));
  p.setDefaultTimeout(22000);
  p.setDefaultNavigationTimeout(45000);
  await p.goto(origin+path);
  return p;
}
async function snap(p,scene,width,height){
  await p.setViewportSize({width,height});
  await p.evaluate(async()=>{window.scrollTo(0,0);await document.fonts.ready;});
  await p.waitForTimeout(120);
  const geometry=await p.evaluate(()=>{
    const cards=[...document.querySelectorAll('.sf-lineup article')].map(e=>e.getBoundingClientRect());
    const own=document.querySelector('.sf-lineup article.is-mine')?.getBoundingClientRect();
    return {overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),
      ...(own?{ownVisible:own.y>=0&&own.bottom<=innerHeight}:{}),
      cards:cards.length,clipped:cards.filter(r=>r.left<0||r.right>innerWidth).length};
  });
  report.views.push({scene,width,height,...geometry});
  if(!before)assert.equal(geometry.overflow,0,scene);
  if(!before)assert.equal(geometry.clipped,0,scene);
  if(!before&&scene==='draw'&&width<950)assert.equal(geometry.ownVisible,true,scene+' '+width);
  await p.screenshot({path:out+scene+'-'+width+'.png',animations:'disabled'});
}
async function join(code,name){
  const p=await page('/?code='+code);
  await p.locator('.entry-form [name=name]').fill(name);
  await p.locator('.entry-form [type=submit]').click();
  await p.locator('.sf-lobby-name, .entry-form .error:not(:empty)').first().waitFor();
  if(await p.locator('.entry-form .error:not(:empty)').count())throw Error(await p.locator('.entry-form .error').innerText());
  return p;
}
async function advance(p){
  await act(p,'advance').click();
  await p.locator('dialog[open] [value=ok]').click();
}
async function create(){
  const host=await page();
  await host.locator('[data-open=create]').click();
  await host.locator('[name=password]').fill(password);
  await host.locator('.entry-form [type=submit]').click();
  await host.locator('.sf-code, .entry-form .error:not(:empty)').first().waitFor();
  if(await host.locator('.entry-form .error:not(:empty)').count())throw Error(await host.locator('.entry-form .error').innerText());
  const code=(await host.locator('.sf-code').innerText()).replace(/\s/g,'');
  assert.match(code,/^\d{6}$/);
  const room=app.rooms.get(code);
  await host.locator('.sf-invite img').evaluate(el=>el.decode());
  report.qr=await host.locator('.sf-invite img').evaluate(el=>{
    const invite=new URL(new URL(el.src).searchParams.get('url'));
    return {sameOrigin:invite.origin===location.origin,codeMatches:invite.searchParams.get('code')===document.querySelector('.sf-code').textContent.replace(/\s/g,''),size:el.naturalWidth};
  });
  assert.ok(report.qr.sameOrigin&&report.qr.codeMatches&&report.qr.size>0);
  return {host,room,code};
}

async function fill(host,room,code,count){
  const students=[];
  for(let i=room.active().length;i<count;i++){
    const peer=await TestPeer.connect(origin.replace('http','ws')+'/ws');
    peers.push(peer);students.push(peer);
    await peer.send('join',{...SIGNATURE_HANDSHAKE,code,name:'참가자'+String(i+1).padStart(2,'0')});
    await peer.until(x=>x.state);
  }
  await until(()=>host.state?.room.players.length===count,'roster '+count);
  return students;
}

async function control(host,action,phase,count){
  const target=act(host,action);await target.waitFor();
  await host.evaluate(()=>scrollTo(0,0));
  const {width,height}=host.viewportSize();
  const result=await target.evaluate(el=>{
    const b=el.getBoundingClientRect();
    const hits=[[.5,.5],[.15,.2],[.85,.2],[.15,.8],[.85,.8]].filter(([x,y])=>el.contains(document.elementFromPoint(b.x+b.width*x,b.y+b.height*y)));
    return {top:Math.round(b.top),bottom:Math.round(b.bottom),height:Math.round(b.height),touches:hits.length};
  });
  (report.controls??=[]).push({action,phase,count,width,height,...result});
  if(!before)assert.ok(result.top>=0&&result.bottom<=height&&result.height>=44&&result.touches===5,JSON.stringify({action,phase,...result}));
}
async function views(host,count,phase,actions){
  await until(()=>host.state?.room.phase===phase,phase);
  for(const [width,height] of [[1280,720],[1920,1080]]){
    await host.setViewportSize({width,height});
    await host.evaluate(()=>scrollTo(0,0));await host.waitForTimeout(110);
    for(const action of actions)await control(host,action,phase,count);
    if(width===1280&&count===25||width===1920&&count===30&&!before)
      await snap(host,phase.toLowerCase()+'-'+count,width,height);
    if(!before&&['QUIZ','FORGE'].includes(phase)){
      assert.equal(await host.locator('.sf-learning[open]').count(),0);
      assert.equal(await host.locator('.sf-learning li:visible').count(),0);
    }
  }
  await host.setViewportSize({width:1280,height:720});
}

async function roomCheck(count){
  const {host,room,code}=await create();
  const people=await fill(host,room,code,count);
  await views(host,count,'LOBBY',['start']);
  await act(host,'start').click();
  if(!before){
    await Promise.all(people.slice(0,13).map(async peer=>{
      await peer.until(p=>p.state?.me.question);
      const question=peer.state.me.question;
      await peer.send('answer',{questionId:question.id,attemptId:question.attemptId,answerId:question.answers[0].id});
    }));
    await until(()=>host.state.room.players.filter(p=>p.answered).length===13,'13 respondents');
  }
  await views(host,count,'QUIZ',['advance','pause']);
  await act(host,'advance').click();
  await host.locator('dialog[open] [value=cancel]').click();
  assert.equal(room.phase,'QUIZ');
  await advance(host);
  await views(host,count,'FORGE',['advance','pause']);
  await advance(host);
  await views(host,count,'ACTIVE',['pause','endRanking']);
  if(!before){
    await act(host,'pause').click();
    await control(host,'resumeGame','ACTIVE',count);
    await act(host,'resumeGame').click();
    await until(()=>!room.paused,'resumed');
  }
  await act(host,'endRanking').click();
  await host.locator('dialog[open] [value=ok]').click();
  await views(host,count,'RESULTS',['rematch']);
  if(!before){
    assert.equal(await host.locator('.sf-champion,.sf-shell canvas,[data-action=queue],.rank-tabs').count(),0);
    assert.ok((await host.locator('[data-body]').innerText()).includes('오늘의 학습 결과'));
    await act(host,'rematch').click();
    await until(()=>room.phase==='LOBBY','rematch');
    await castCheck(host,room,people,count);
  }
  await host.close();
  for(const peer of people)peer.disconnect();
}

async function castCheck(host,room,people,count){
  await act(host,'start').click();
  await until(()=>host.state?.room.phase==='QUIZ','quiz again');
  await advance(host);
  await until(()=>host.state?.room.phase==='FORGE','forge again');
  const classes=['cue_master','seed','crimson','frost'];
  for(const [i,p] of room.active().slice(0,4).entries()){
    const b=p.inventory.slots[0];
    Object.assign(b,signaturePreset(classes[i],15,'abc','a'),{revision:b.revision+1});
  }
  room.ranking.version++;
  await advance(host);
  const queued=people.slice(0,4);
  for(const p of queued){
    await p.until(x=>x.state?.room.phase==='ACTIVE');
    const inv=p.state.me.inventory;
    await p.send('queue',signatureRef(inv.slots[inv.battleSlotId]));
  }
  await until(()=>room.ranking.active.size===2,'2 pairs',18000);
  const [a,b]=[...room.ranking.active.keys()];
  const select=async id=>{
    await host.locator('[data-live-selector] [data-value="'+id+'"]').click();
    await until(()=>room.teacher.focus===id,'manual switch');
    await host.locator('.ct-window canvas:visible').waitFor();
  };
  await select(a);await wait(1000);
  assert.equal(room.teacher.focus,a);
  await snap(host,'live-'+count,1280,720);
  await select(b);
  await act(host,'pause').click();
  await until(()=>room.paused,'battle pause');
  const tick=room.ranking.active.get(b).arena.tick;
  await snap(host,'live-'+count,1920,1080);
  await wait(600);
  assert.equal(room.ranking.active.get(b).arena.tick,tick);
  assert.equal(room.teacher.focus,b);
  await act(host,'resumeGame').click();
  await until(()=>!room.paused,'resumed');
  await act(host,'endRanking').click();
  await host.locator('dialog[open] [value=ok]').click();
  await views(host,count,'DRAINING',['pause']);
  await until(()=>host.state.room.phase==='RESULTS','last completed',65000);
  const results=host.state.room.results.ranking;
  assert.equal(results.length,4);
  await host.locator('.sf-champion').waitFor();
  assert.equal(await host.locator('.ct-list li').count(),4);
  assert.ok((await host.locator('.sf-champion').innerText()).includes(results[0].name));
  assert.equal(await host.locator('.sf-shell canvas').count(),0);
  assert.equal(await host.locator('.sf-learning[open],.ct-records[open]').count(),0);
  await snap(host,'awards-'+count,1280,720);
  await host.reload();
  await host.locator('.sf-champion').waitFor();
  assert.deepEqual(host.state.room.results.ranking,results);
  await snap(host,'awards-'+count,1920,1080);
  await host.locator('.ct-records>summary').click();
  await act(host,'replay').click();
  await host.locator('dialog[open] .sf-replay canvas').waitFor();
  await host.locator('dialog[open] [value=close]').click();
  await act(host,'close').click();
  await host.locator('dialog[open] [value=cancel]').click();
  assert.equal(room.phase,'RESULTS');
  await act(host,'rematch').click();
  await until(()=>room.phase==='LOBBY','second rematch');
  (report.ranking??=[]).push({count,participants:4,pairs:2,manualSwitch:true,pause:true,drained:true,reconnect:true,teacherReplay:true});
}

async function tournament(count){
  const {host,room,code}=await create();
  report.scope='Chromium. Independent teacher and two student sessions; '+(count-2)+' extra loopback peers with preset builds.';
  const menu=host.locator('.sf-lobby-setup details');
  const expand=async()=>{if(!await menu.evaluate(el=>el.open))await menu.locator('summary').click();};
  await expand();
  await host.locator('select[name=mode]').selectOption('tournament');
  await host.locator('[data-form=settings] [type=submit]').click();
  await until(()=>room.settings.mode==='tournament','tournament');
  if(!before&&count===2){
    await expand();
    await host.locator('[data-file=bank]').setInputFiles({name:'example.txt',mimeType:'text/plain',buffer:Buffer.from('room|교실|산|물|바다')});
    await until(()=>room.bank.count===1,'teacher upload');
    await expand();
    await act(host,'bankReset').click();
    await host.locator('dialog[open] [value=ok]').click();
    await until(()=>room.bank.count===50&&room.bank.isDefault,'default restore');
    report.bank='custom 1 → default 50';
  }
  if(await menu.evaluate(el=>el.open))await menu.locator('summary').click();
  const pupils=[await join(code,'하늘'),await join(code,'미르')];
  await fill(host,room,code,count);
  const players=room.active();assert.equal(players.length,count);
  await host.locator('.sf-toast').waitFor({state:'hidden'});
  await act(host,'start').click();
  await Promise.all(pupils.map(p=>act(p,'rankAnswer').click()));
  await until(()=>players.slice(0,2).every(p=>p.answered===1),'quiz paid');
  await advance(host);
  await until(()=>room.phase==='FORGE','forge');
  if(count>2){
    const ids=['cue_master','muhahan','gomu_pirate','crimson','frost','seed','scrap_mech'];
    for(const [i,p] of players.slice(2).entries()){
      const b=p.inventory.slots[0];
      Object.assign(b,signaturePreset(ids[i%ids.length],i%3===2?15:19,'abc',i%2?'a':'b'),{revision:b.revision+1});
    }
    room.ranking.version++;
  }
  // Lv.2 is a paid roll. A miss must consume the receipt and allow a real retry.
  await Promise.all(pupils.map(async p=>{
    for(let attempt=0;attempt<10;attempt++){
      const before=p.state.me.inventory.tickets;
      await act(p,'enhance').click();
      await until(()=>p.state?.me.pendingForge?.resultId&&p.state.me.inventory.tickets===before-1,'receipt');
      const pick=p.locator('[data-action=sigPreview],[data-action=enhance]').first();
      await pick.waitFor({timeout:10000});
      if(await act(p,'sigPreview').isVisible())return;
    }
    throw Error('No Lv.2 after 10 rolls');
  }));
  for(const [i,p] of pupils.entries()){
    await p.locator('[data-action=sigPreview]').nth(i).click();
    if(i===0||before||count>2)await act(p,'sigConfirm').click();
  }
  await until(()=>players[0].inventory.slots[0].classLocked,'class');
  if(count===2&&!before){
    await advance(host);
    await until(()=>host.state.room.choiceOnly,'5s grace');
    assert.equal(host.state.room.pendingStudents,1);
    assert.equal(await host.locator('[data-action=advance],.ct-roster').count(),0);
    await act(pupils[1],'sigConfirm').click();
    report.grace={pending:1,decision:'student 2',preserved:true};
  }else{
    await until(()=>players[1].inventory.slots[0].classLocked,'class 2');
    await advance(host);
  }
  await until(()=>room.phase==='LOCKED','lineup');
  await host.locator('.sf-lineup').waitFor();
  await act(host,'pause').click();
  await until(()=>room.paused,'lineup pause');
  for(const p of pupils)await p.locator('.sf-lineup').waitFor();
  assert.ok(players.slice(0,2).every(p=>p.build.level===1&&p.inventory.slots[0].classId===p.build.classId));
  await snap(host,'draw',1280,720);
  await snap(pupils[0],'draw',360,800);
  await snap(host,'draw',1920,1080);
  await snap(pupils[1],'draw',844,390);
  const text=await host.locator('.sf-lineup').innerText();
  for(const build of room.competition.builds)assert.ok(text.includes(build.ballName),build.ballName);
  const mine=pupils.findIndex((p,i)=>room.competition.active.some(a=>a.balls.some(b=>b.id===players[i].id)));
  assert.ok(mine>=0);
  const student=pupils[mine],me=players[mine];
  await student.setViewportSize({width:390,height:844});
  await host.setViewportSize({width:1280,height:720});
  await act(host,'resumeGame').click();
  await until(()=>room.phase==='BATTLE','start');
  await host.locator('.sf-stages canvas').waitFor();
  await student.locator('.sf-stages canvas').waitFor();
  const target=room.competition.active.find(a=>a.id!==room.teacher.focus&&!a.balls.some(b=>b.id===me.id));
  if(count>2){
    assert.ok(target);
    await host.locator('[data-switch] [data-value="'+target.id+'"]').click();
    await until(()=>room.teacher.focus===target.id,'manual broadcast');
  }
  const all=[host,...pupils];
  await Promise.all(all.map(p=>p.evaluate(()=>{
    window.cheerCount=0;
    new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(el=>{if(el.dataset?.cheerId)window.cheerCount++;})))
      .observe(document.querySelector('[data-cheers]'),{childList:true});
  })));
  await act(student,'cheer').click();
  await until(()=>room.cheers.length>0,'cheer ack');
  await wait(650);
  const displayed=await Promise.all(all.map(p=>p.evaluate(()=>({id:document.querySelector('[data-cheer-id]')?.dataset.cheerId,shown:window.cheerCount}))));
  report.cheer={displayed:displayed.map(d=>d.shown),sameId:displayed.every(d=>d.id===room.cheers[0].id)};
  if(before){
    assert.deepEqual(report.cheer.displayed,[0,0,0]);
    await snap(host,'cheer',1280,720);
    return;
  }
  assert.ok(report.cheer.sameId);
  assert.deepEqual(report.cheer.displayed,[1,1,1]);
  await act(host,'pause').click();
  await until(()=>room.paused,'battle pause');
  const ticks=room.competition.active.map(a=>a.tick);
  assert.ok(ticks.every(t=>t>0&&t===ticks[0]));
  assert.equal(await act(student,'cheer').isEnabled(),false);
  await snap(host,'cheer',1280,720);
  await snap(student,'battle',390,844);
  for(const p of [host,student]){
    const visible=await p.locator('[data-cheer-id]').first().evaluate(el=>{
      const rect=el.getBoundingClientRect();
      return rect.bottom<=innerHeight && rect.top>=0 && el.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
    });
    assert.ok(visible);
  }
  await student.reload();
  await student.locator('.sf-stages canvas').waitFor();
  assert.equal(student.state.me.id,me.id);
  assert.equal(student.state.room.battle.arenas.length,1);
  assert.ok(student.state.room.battle.arenas[0].balls.some(b=>b.id===me.id));
  if(target)assert.equal(host.state.room.battle.arenas[0].id,target.id);
  assert.equal(await host.locator('.sf-bracket [data-status=bye]').count(),count%2);
  await snap(host,'bracket',1920,1080);
  assert.deepEqual(room.competition.active.map(a=>a.tick),ticks);
  await until(async()=>await host.locator('[data-cheer-id]').count()===0,'cheer expiry');
  await act(host,'resumeGame').click();
  await until(()=>!room.paused,'battle resumed');
  report.battle={resumed:true,simultaneous:ticks.length,manualFocus:!!target,studentOnlyOwn:true};
  if(count>2){
    await until(()=>pupils.some(p=>p.state?.room.battle.bracket.some(m=>m.ids.includes(p.state.me.id)&&m.winnerId&&m.winnerId!==p.state.me.id)),'lost',115000);
    const out=pupils.find(p=>p.state.room.battle.bracket.some(m=>m.ids.includes(p.state.me.id)&&m.winnerId&&m.winnerId!==p.state.me.id));
    await out.locator('.ct-cast-hp').waitFor({timeout:24000});
    assert.equal(await out.locator('.sf-stages canvas').count(),0);
    assert.equal(await out.locator('.ct-cast-hp strong').count(),2);
    await act(out,'cheer').click();
    await host.locator('[data-cheer-id]').first().waitFor();
    await snap(out,'spectator',390,844);
    await until(()=>room.competition.active.some(a=>a.roundSize===2)||host.state?.room.battle.roundSize===2,'final',165000);
    await snap(host,'final',1280,720);
    report.battle.spectator='HP only, sent cheer, final reached';
  }
  await until(()=>room.phase==='RESULTS','finish',155000);
  await host.locator('.sf-champion').waitFor();
  const winner=room.competition.results.tournament[0];
  const title=await host.locator('.sf-champion').innerText();
  assert.ok(title.includes(winner.name)&&title.includes(winner.ballName));
  assert.equal(room.completedDuels.size,count-1);
  report.champion={player:winner.name,ball:winner.ballName};
  await snap(host,'award',1280,720);
  await snap(student,'award',390,844);
  await student.reload();
  await student.locator('.ct-personal').waitFor();
  assert.match(await student.locator('.ct-personal').innerText(),/상대/);
  await act(host,'rematch').click();
  await until(()=>room.phase==='LOBBY','rematch');
  assert.equal(room.active().length,count);
  assert.equal(room.completedDuels.size,0);
  await Promise.all(pupils.map(p=>p.locator('.sf-lobby-name').waitFor()));
  report.rematch=true;
}

async function run(){
  if(tour)return tournament(tour);
  for(const count of [25,30])await roomCheck(count);
}
try{
  await run();
  assert.deepEqual(report.errors,[]);
  report.status='PASS';
  console.log(report.status,report.views.length,report.battle,report.champion);
}finally{
  await writeFile(out+'report.json',JSON.stringify(report,null,2)+'\n');
  for(const p of peers)if(p.ws.readyState===1)p.disconnect();
  await browser.close();await app.close();
}
