// Exercise the real teacher and two student views. Extra seats are WebSocket
// clients. Inject only the pre-built legal entrants for a reproducible lineup.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {TestPeer} from './ws-client.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const before=process.argv.includes('--before');
const root=before?process.env.V33_BASE||'artifacts/v33-base':'.';
const source=f=>import(pathToFileURL(resolve(root,f)).href);
const {createGameServer}=await source('apps/server/index.js');
const {SIGNATURE_HANDSHAKE}=await source('packages/protocol/index.js');
const {signaturePreset}=await source('packages/content/signature-build.js');
const out='docs/evidence-v3.3/tournament/'+(before?'before/':'');
await mkdir(out,{recursive:true});
const password=randomUUID();
const app=createGameServer({password,production:false,origins:[]});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const origin='http://127.0.0.1:'+app.server.address().port;
const browser=await chromium.launch();
const peers=[];
const report={browser:browser.version(),content:SIGNATURE_HANDSHAKE.contentVersion,
  scope:'Loopback WebSockets, one teacher, two browser students and five socket students. Legal preset builds, manually advanced preparation. Headless emulated viewports.',views:[],errors:[]};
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
    if(m.type==='error'||m.type==='ack'&&!m.ok)report.errors.push(m.error);
  }));
  p.setDefaultTimeout(11000);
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
  assert.equal(geometry.overflow,0,scene);
  assert.equal(geometry.clipped,0,scene);
  if(!before&&scene==='draw'&&width<950)assert.equal(geometry.ownVisible,true,scene+' '+width);
  await p.screenshot({path:out+scene+'-'+width+'.png',animations:'disabled'});
}
async function join(code,name){
  const p=await page('/?code='+code);
  await p.locator('.entry-form [name=name]').fill(name);
  await p.locator('.entry-form [type=submit]').click();
  await p.locator('.sf-lobby-name').waitFor();
  return p;
}
async function advance(p){
  await act(p,'advance').click();
  await p.locator('dialog[open] [value=ok]').click();
}
async function run(){
  const host=await page();
  await host.locator('[data-open=create]').click();
  await host.locator('[name=password]').fill(password);
  await host.locator('.entry-form [type=submit]').click();
  const code=(await host.locator('.sf-code').innerText()).replace(/\s/g,'');
  assert.match(code,/^\d{6}$/);
  const room=app.rooms.get(code);
  await host.locator('.sf-invite img').evaluate(el=>el.decode());
  report.qr=await host.locator('.sf-invite img').evaluate(el=>{
    const invite=new URL(new URL(el.src).searchParams.get('url'));
    return {sameOrigin:invite.origin===location.origin,codeMatches:invite.searchParams.get('code')===document.querySelector('.sf-code').textContent.replace(/\s/g,''),size:el.naturalWidth};
  });
  assert.ok(report.qr.sameOrigin&&report.qr.codeMatches&&report.qr.size>0);
  const menu=host.locator('.sf-lobby-setup details');
  const expand=async()=>{if(!await menu.evaluate(el=>el.open))await menu.locator('summary').click();};
  await expand();
  await host.locator('select[name=mode]').selectOption('tournament');
  await host.locator('[data-form=settings] [type=submit]').click();
  await until(()=>room.settings.mode==='tournament','tournament');
  if(!before){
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
  for(const name of ['솔이','해솔','유리','별이','여울']){
    const peer=await TestPeer.connect(origin.replace('http','ws')+'/ws');
    peers.push(peer);
    await peer.send('join',{...SIGNATURE_HANDSHAKE,code,name});
    await peer.until(x=>x.state);
  }
  const players=room.active();assert.equal(players.length,7);
  await until(()=>host.state?.room?.players?.length===7,'roster');
  await host.locator('.sf-toast').waitFor({state:'hidden'});
  await snap(host,'lobby',1280,720);
  if(!before)await snap(host,'lobby',1920,1080);
  await act(host,'start').click();
  await act(pupils[0],'rankAnswer').waitFor();
  await advance(host);
  await until(()=>room.phase==='FORGE','forge');
  const ids=['cue_master','muhahan','gomu_pirate','crimson','frost','seed','scrap_mech'];
  players.forEach((p,i)=>{
    const b=p.inventory.slots[0];
    Object.assign(b,signaturePreset(ids[i],i%3===2?15:19,'abc',i%2?'a':'b'),{revision:b.revision+1});
  });
  room.ranking.version++;
  await advance(host);
  await until(()=>room.phase==='LOCKED','lineup');
  await host.locator('.sf-lineup').waitFor();
  await act(host,'pause').click();
  await until(()=>room.paused,'lineup pause');
  for(const p of pupils)await p.locator('.sf-lineup').waitFor();
  await snap(host,'draw',1280,720);
  await snap(pupils[0],'draw',360,800);
  if(before)return;
  await snap(host,'draw',1920,1080);
  await snap(pupils[0],'draw',390,844);
  await snap(pupils[1],'draw',844,390);
  for(const build of room.competition.builds){
    const text=await host.locator('.sf-lineup').innerText();
    assert.ok(text.includes(build.ballName),build.ballName);
  }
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
  assert.ok(target);
  await host.locator('[data-switch] [data-value="'+target.id+'"]').click();
  await until(()=>room.teacher.focus===target.id,'manual broadcast');
  await host.waitForTimeout(1000);
  await act(host,'pause').click();
  await until(()=>room.paused,'battle pause');
  const ticks=room.competition.active.map(a=>a.tick);
  assert.ok(ticks.every(t=>t>0&&t===ticks[0]));
  await student.reload();
  await student.locator('.sf-stages canvas').waitFor();
  assert.equal(student.state.me.id,me.id);
  assert.equal(student.state.room.battle.arenas.length,1);
  assert.ok(student.state.room.battle.arenas[0].balls.some(b=>b.id===me.id));
  assert.equal(host.state.room.battle.arenas[0].id,target.id);
  assert.equal(await host.locator('.sf-bracket [data-status=bye]').count(),1);
  await snap(host,'bracket',1280,720);
  await snap(host,'bracket',1920,1080);
  assert.deepEqual(room.competition.active.map(a=>a.tick),ticks);
  await act(host,'resumeGame').click();
  await until(()=>!room.paused,'battle resumed');
  await snap(student,'student',390,844);
  await snap(host,'broadcast',1280,720);
  report.battle={resumed:true,simultaneous:ticks.length,manualFocus:true,studentOnlyOwn:true};
  await until(()=>room.phase==='RESULTS','finish',155000);
  await host.locator('.sf-champion').waitFor();
  const winner=room.competition.results.tournament[0];
  const title=await host.locator('.sf-champion').innerText();
  assert.ok(title.includes(winner.name)&&title.includes(winner.ballName));
  assert.equal(room.completedDuels.size,6);
  report.champion={player:winner.name,ball:winner.ballName};
  await snap(host,'award',1280,720);
  await snap(student,'award',390,844);
  await act(host,'rematch').click();
  await until(()=>room.phase==='LOBBY','rematch');
  assert.equal(room.active().length,7);
  assert.equal(room.completedDuels.size,0);
  report.rematch=true;
}
try{
  await run();
  assert.deepEqual(report.errors,[]);
  report.status='PASS';
  console.log(report.status,report.views.length,report.battle,report.champion);
}finally{
  await writeFile(out+'report.json',JSON.stringify(report,null,2)+'\n');
  for(const p of peers)p.disconnect();
  await browser.close();await app.close();
}
