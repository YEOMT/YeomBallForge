// Run on loopback only. Progression presets shorten the setup, while every
// attempt, reveal, choice, queue and result uses the normal WS command path.
import {randomUUID} from 'node:crypto';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createGameServer} from '../apps/server/index.js';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
const engine=process.argv[2]||'chromium';
const {[engine]:driver}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID();
const app=createGameServer({password,production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const url='http://127.0.0.1:'+app.server.address().port;
const browser=await driver.launch();
const cup=process.argv.includes('--tournament');
const out='docs/evidence-v3.4.1/'+(cup?'tournament':engine)+'/';
await mkdir(out,{recursive:true});
const report={browser:browser.version(),errors:[],buttons:[],gestures:[]};
const shot=(page,id)=>page.screenshot({path:out+id+'.png',animations:'disabled'});
const act=(page,key,v)=>page.locator('[data-action="'+key+'"]'+(v===undefined?'':'[data-value="'+v+'"]')).first();
const resize=(page,[width,height])=>page.setViewportSize({width,height});
const until=async(fn,label,limit=18000)=>{const end=Date.now()+limit;while(!await fn()){
 if(Date.now()>end)throw Error('Timed out '+label);await new Promise(r=>setTimeout(r,30));
}};
async function make(viewport={width:360,height:740},path='',desktop=false){
 const p=await browser.newPage({viewport,hasTouch:true,isMobile:!desktop});
 p.cdp=engine==='chromium'?await p.context().newCDPSession(p):null;
 p.setDefaultTimeout(16000);p.sent=[];
 p.on('pageerror',e=>report.errors.push(e.message));
 p.on('websocket',ws=>{
   ws.on('framesent',({payload})=>{if(typeof payload==='string')p.sent.push(JSON.parse(payload).type);});
   ws.on('framereceived',({payload})=>{if(typeof payload!=='string')return;const m=JSON.parse(payload);
     if(m.type==='state')p.packet=m;
     if(m.type==='ack'&&!m.ok)report.errors.push(m.error);
   });
 });
 await p.addInitScript(()=>{
   const send=WebSocket.prototype.send;
   WebSocket.prototype.send=function(s){
     send.call(this,s);
     if(window.repeatOnce&&JSON.parse(s).type===window.repeatOnce){
       window.repeatOnce=null;send.call(this,s);
     }
   };
 });
 await p.goto(url+path,{timeout:45000});
 await p.evaluate(async()=>{
   const {ArenaView}=await import('./arena.js'),update=ArenaView.prototype.update;
   ArenaView.prototype.update=function(frame){this.canvas.view=this;return update.call(this,frame);};
 });
 return p;
}
async function join(code,name){
 const p=await make(undefined,'/?code='+code);
 await p.locator('.entry-form [name=name]').fill(name);
 await p.locator('.entry-form [type=submit]').tap();
 await until(()=>p.packet?.me.name===name,'join '+name);
 return p;
}

async function inspect(node,tag,action='manipulation'){
  await node.waitFor({state:tag==='upload'?'attached':'visible'});
  const rec=await node.evaluate(b=>{
    const s=getComputedStyle(b);
    const allowed=b.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
    return {width:innerWidth,height:innerHeight,touch:s.touchAction,selection:s.userSelect||s.webkitUserSelect,
      allowed,font:parseFloat(s.fontSize),scale:visualViewport.scale};
  });
  report.buttons.push({tag,...rec});
  assert.equal(rec.touch,action,tag);
  assert.equal(rec.allowed,action==='auto',tag+' contextmenu');
  if(action!=='auto')assert.equal(rec.selection,'none',tag);
  else assert.notEqual(rec.selection,'none',tag);
  assert.ok(Math.abs(rec.scale-1)<.02,tag+' scale '+rec.scale);
  return rec;
}
async function center(node){
  await node.scrollIntoViewIfNeeded();
  const {x,y,width,height}=await node.boundingBox();
  return [x+width/2,y+height/2];
}
async function repeat(page,node,n=2){
  const [x,y]=await center(node);
  for(let i=0;i<n;i++)await page.touchscreen.tap(x,y);
}
async function gesture(page,node,kind){
  if(!page.cdp)return;
  const [x,y]=await center(node);
  const send=(type,touchPoints)=>page.cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const points=d=>kind==='pinch'?[{x:x-d,y,id:1},{x:x+d,y,id:2}]:[{x,y:y-d,id:1}];
  const before=await page.evaluate(()=>({scale:visualViewport.scale,scroll:scrollY}));
  await send('touchStart',points(8));
  if(kind==='hold')await page.waitForTimeout(720);
  else for(let i=2;i<=10;i++)await send('touchMove',points(i*8));
  await send('touchEnd',[]);
  await page.waitForTimeout(140);
  const after=await page.evaluate(()=>({scale:visualViewport.scale,scroll:scrollY,text:String(getSelection())}));
  assert.ok(Math.abs(after.scale-before.scale)<.02,kind+' accidental zoom');
  assert.equal(after.text,'');
  if(kind==='pinch')assert.equal(after.scroll,before.scroll);
  report.gestures.push({kind,before,after});
}
async function advance(h){
  const activate=el=>cup?el.click():el.tap();
  await activate(act(h,'advance'));await activate(h.locator('dialog[open] [value=ok]'));
}
async function watch(page){
  const canvas=page.locator('canvas.bf-game-canvas:visible').first();
  await inspect(canvas,'battle','none');
  await canvas.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.querySelector('.bf-game-canvas:not([hidden])')?.view?.targets?.length===2);
  await canvas.focus();await page.keyboard.press('ArrowRight');
  const id=await canvas.evaluate(el=>el.view.selected);
  assert.ok(id);
  const target=await canvas.evaluate(el=>{
    const ball=el.view.targets.find(b=>b.id!==el.view.selected),r=el.getBoundingClientRect();
    return {x:r.left+ball.x,y:r.top+ball.y,id:ball.id};
  });
  await page.touchscreen.tap(target.x,target.y);
  assert.equal(await canvas.evaluate(el=>el.view.selected),target.id);
  await repeat(page,canvas);
  await gesture(page,canvas,'pinch');
  await gesture(page,canvas,'hold');
  await inspect(canvas,'after double tap','none');
}

async function tournament(){
  // Use a separate loopback class. The teacher uses a real desktop
  // context, and sixteen entries make the roster scroll on a tablet.
  const {TestPeer}=await import('./ws-client.js');
  const {SIGNATURE_HANDSHAKE}=await import('../packages/protocol/index.js');
  const peers=[];
  try{
    h=await make({width:1440,height:900},'',true);
    await h.locator('[data-open=create]').click();
    await h.locator('[name=password]').fill(password);
    await h.locator('.entry-form [type=submit]').click();
    await until(()=>h.packet?.room.code,'tournament create');
    const code=h.packet.room.code;
    await h.locator('.sf-lobby-setup summary').click();
    await h.locator('.sf-settings select').selectOption('tournament');
    await h.locator('.sf-settings [type=submit]').click();
    await until(()=>h.packet.room.settings.mode==='tournament','tournament settings');
    p=await join(code,'여울');
    for(let i=1;i<16;i++){
      const peer=await TestPeer.connect(url.replace('http:','ws:')+'/ws');
      peers.push(peer);
      await peer.send('join',{...SIGNATURE_HANDSHAKE,code,name:'참가'+i},randomUUID());
    }
    await until(()=>h.packet.room.players.length===16,'roster');
    await act(h,'start').click();
    await h.locator('.ct-roster summary').click();
    const list=h.locator('.ct-roster ul');
    await list.scrollIntoViewIfNeeded();
    await gesture(h,list,'swipe');
    assert.ok(await list.evaluate(el=>el.scrollTop>0),'scrollable roster');
    await h.waitForTimeout(450);
    await shot(h,'pc-roster');
    await h.locator('.ct-roster summary').click();
    await advance(h);await act(p,'enhance').waitFor();
    await p.waitForTimeout(500);
    await advance(h);
    await until(()=>h.packet.room.phase==='LOCKED'||h.packet.room.phase==='BATTLE','locked');
    if(h.packet.room.phase==='LOCKED')await advance(h);
    const cheer=act(p,'cheer');
    await inspect(cheer,'cheer');
    await repeat(p,cheer);
    await until(()=>p.sent.includes('cheer'),'cheering');
    assert.equal(p.sent.filter(x=>x==='cheer').length,1);
    assert.ok(await p.locator('.bf-game-canvas:visible').count());
    await shot(p,'cheer');
    await shot(h,'pc-tournament');
    report.tournament={students:16,cheers:1};
  }finally{
    for(const x of peers)x.ws.close();
  }
}

let p,h;
try{
  if(cup)await tournament();
  else{
  p=await make({width:360,height:640});
  await p.locator('[data-open=guide]').first().click();
  const help=p.locator('.guide p').first();
  await help.waitFor();
  assert.ok(await help.evaluate(el=>el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))));
  await p.locator('#dismiss').tap();
  await p.locator('[data-open=art]').tap();
  const card=p.locator('.sg-card').first();
  await inspect(card,'guide');
  await gesture(p,card,'hold');
  const modal=p.locator('#overlay');
  const top=await modal.evaluate(el=>el.scrollTop);
  await gesture(p,modal,'swipe');
  if(p.cdp)assert.ok(await modal.evaluate(el=>el.scrollTop)>top,'guide scroll');
  await p.locator('#dismiss').tap();
  await p.close();

  h=await make({width:1024,height:768});
  await h.locator('[data-open=create]').click();
  const pw=h.locator('[name=password]');
  assert.ok((await inspect(pw,'password','auto')).font>=16);
  await pw.fill(password);await h.keyboard.press('Tab');
  assert.ok(await h.locator('.entry-form [type=submit]').evaluate(el=>el===document.activeElement));
  await h.keyboard.press('Enter');
  await until(()=>h.packet?.room.code,'created');
  const code=h.packet.room.code,room=app.rooms.get(code);
  const copy=h.locator('.sf-code');
  await inspect(copy,'room code','auto');
  assert.equal(await copy.evaluate(el=>{
    const r=document.createRange(),s=getSelection();r.selectNodeContents(el);s.removeAllRanges();s.addRange(r);
    const value=String(s);s.removeAllRanges();return value;
  }),code);
  await h.locator('.sf-lobby-setup summary').click();
  await inspect(h.locator('.sf-settings select'),'mode','auto');
  await inspect(h.locator('[data-file=bank]'),'upload','auto');
  await act(h,'bankPreview').click();
  await h.locator('dialog[open] [value=cancel]').click();
  await h.locator('.sf-lobby-setup summary').click();

  p=await make({width:360,height:640},'/?code='+code);
  const name=p.locator('.entry-form [name=name]');
  assert.ok((await inspect(name,'name','auto')).font>=16);
  await name.fill('나래');await resize(p,[360,340]);
  const submit=p.locator('.entry-form [type=submit]');
  await submit.scrollIntoViewIfNeeded();
  const rect=await submit.boundingBox();
  assert.ok(rect.y>=0&&rect.y+rect.height<=341);
  await resize(p,[360,640]);await submit.tap();
  await until(()=>p.packet?.me.name==='나래','join');
  const peer=await join(code,'하늘');
  const [student,other]=room.students.values();
  const sent=cmd=>p.sent.filter(t=>t===cmd).length;
  await inspect(act(h,'start'),'teacher');
  await act(h,'start').tap();
  await act(p,'rankAnswer').waitFor();
  const q=student.rankingQuestion;
  const wrong=act(p,'rankAnswer',q.answers.find(a=>a.id!==q.correctAnswer.id).id);
  await inspect(wrong,'quiz');
  await repeat(p,wrong,10);
  await act(p,'rankNext').waitFor();
  await gesture(p,p.locator('.sf-answer').first(),'hold');
  assert.equal(sent('answer'),1);assert.equal(student.inventory.tickets,10);
  await shot(p,'quiz-360');
  await act(p,'rankNext').tap();await p.locator('.sf-answer:enabled').first().waitFor();
  const right=act(p,'rankAnswer',student.rankingQuestion.correctAnswer.id);
  await right.focus();await p.keyboard.press('Enter');
  await until(()=>student.inventory.tickets===12,'keyboard answer');
  await p.locator('.sf-answer:enabled').first().waitFor();
  const rapid=act(p,'rankAnswer',student.rankingQuestion.correctAnswer.id);
  const point=await center(rapid);
  for(let i=0;i<10;i++){
    await p.touchscreen.tap(...point);
    await p.waitForTimeout(73);
  }
  await p.waitForTimeout(290);
  assert.equal(sent('answer'),3,'auto-advance must not accept leftover taps');
  assert.equal(student.inventory.tickets,14);
  await resize(h,[1366,1024]);await inspect(act(h,'advance'),'host advance');
  await advance(h);await act(p,'enhance').waitFor();
  room.signatureDraw=()=>.1;
  const debit=student.inventory.tickets;
  await inspect(act(p,'enhance'),'normal');
  await repeat(p,act(p,'enhance'));
  await p.locator('[data-decision=class]').waitFor();
  assert.equal(sent('enhance'),1);
  report.firstDebit=debit-student.inventory.tickets;
  assert.equal(report.firstDebit,1);
  const jobs=p.locator('.sig-classes button');
  assert.equal(await jobs.count(),12);
  for(let i=0;i<12;i++)await inspect(jobs.nth(i),'job '+i);
  await gesture(p,jobs.nth(6),'drag');
  await repeat(p,act(p,'sigPreview','bolt'));
  await p.locator('[data-value=bolt][aria-pressed=true]').waitFor();
  await shot(p,'choice-360');
  await repeat(p,act(p,'sigConfirm'));
  await until(()=>student.inventory.slots[0].classLocked,'class');
  assert.equal(sent('chooseClass'),1);
  assert.equal(sent('enhance'),1,'class confirmation must not buy another level');
  assert.equal(student.inventory.slots[0].classId,'bolt');

  await resize(p,[390,844]);
  await p.waitForTimeout(360);
  await act(p,'enhance').tap();
  await p.locator('[data-decision=augment]').waitFor();
  for(const choice of ['a','b','c']){
    const tile=act(p,'sigPreview',choice);
    await inspect(tile,'augment '+choice);
    await repeat(p,tile);
    assert.equal(await tile.getAttribute('aria-pressed'),'true');
  }
  await shot(p,'augment-390');
  await repeat(p,act(p,'sigConfirm'));
  await until(()=>!!student.inventory.slots[0].augmentPicks[3],'confirmed');
  assert.equal(student.inventory.slots[0].augmentPicks[3],'c');
  assert.equal(sent('chooseAugment'),1);
  assert.equal(sent('enhance'),2,'augment confirmation must not buy another level');
  await resize(p,[1024,768]);
  const ball=student.inventory.slots[0];
  const revision=ball.revision+1;
  Object.assign(ball,signaturePreset('bolt',13),{revision,safeguardUsed:true});
  student.inventory.safeguardUsed=true;student.inventory.tickets=16;room.ranking.version++;
  await until(()=>p.packet.me.inventory.slots[0].revision===revision,'preset');
  const safe=act(p,'protectedEnhance');
  await inspect(safe,'protect');
  await shot(p,'forge-1024');
  const attempts=sent('enhance');
  await p.evaluate(()=>window.repeatOnce='enhance');
  await repeat(p,safe);
  await until(()=>student.inventory.tickets===11,'single debit');
  await p.locator('[data-decision=augment]').waitFor();
  assert.equal(sent('enhance')-attempts,2,'one command plus one retransmission');
  assert.equal(student.inventory.tickets,11);
  report.duplicate={debit:16-student.inventory.tickets,frames:sent('enhance')-attempts};
  await act(p,'sigPreview','a').tap();await act(p,'sigConfirm').tap();
  await until(()=>!student.inventory.slots[0].pendingChoice,'lv15');
  await p.waitForTimeout(360);
  await act(p,'createBall',1).tap();
  await until(()=>student.inventory.growSlotId===1,'two slots');
  const slot=act(p,'selectBattleSlot',1);
  await inspect(slot,'slot');
  await repeat(p,slot);await until(()=>student.inventory.battleSlotId===1,'choose entry');
  assert.equal(sent('selectBattleSlot'),1);
  await act(p,'selectSlot','0').tap();
  await until(()=>student.inventory.growSlotId===0,'grow 0');
  assert.equal(student.inventory.battleSlotId,1);
  await p.waitForTimeout(360);
  await act(p,'selectBattleSlot',0).tap();
  await until(()=>student.inventory.battleSlotId===0,'choose original');
  const rival=other.inventory.slots[0];
  Object.assign(rival,signaturePreset('mace',14),{revision:rival.revision+1});room.ranking.version++;
  await advance(h);await act(p,'queue').waitFor();
  await resize(h,[1440,900]);await resize(p,[390,844]);
  await inspect(act(p,'queue'),'rank');
  await act(p,'queue').tap();await act(peer,'queue').tap();
  await until(()=>room.ranking.active.size===1,'match');
  await h.locator('.ct-window canvas:visible').waitFor();
  await inspect(h.locator('.ct-window canvas:visible'),'spectator','none');
  await shot(h,'teacher-pc');
  await shot(p,'arena-mobile');
  await watch(p);
  await act(p,'rankTab','history').waitFor({timeout:65000});
  await act(p,'rankTab','history').tap();
  const replay=act(p,'replay');
  await inspect(replay,'history');
  await replay.tap();
  const reCanvas=p.locator('dialog[open] .bf-game-canvas').first();
  await inspect(reCanvas,'replay','none');
  await shot(p,'replay');
  if(p.cdp){
    const holder=p.locator('dialog[open]').first();
    report.replayScroll=[];
    for(const place of ['boundary','side','above']){
    const panel=holder.locator('.sf-replay');
    await panel.evaluate(el=>{el.scrollTop=0;});
    await p.waitForTimeout(250);
    const before=await panel.evaluate(el=>el.scrollTop);
    const r=await reCanvas.boundingBox();
    const [x,y]=place==='above'?[r.x+r.width/2,r.y-22]:[r.x-(place==='side'?19:6),r.y+r.height/2];
    const scroller=await holder.evaluate((d,{x,y})=>{
      document.addEventListener('touchstart',e=>window.touched=e.target.tagName,{once:true,passive:true});
      const el=d.querySelector('.sf-replay');
      return {height:el.clientHeight,scrollHeight:el.scrollHeight,overflow:getComputedStyle(el).overflowY,
        target:document.elementFromPoint(x,y)?.tagName};
    },{x,y});
    const send=(type,touchPoints)=>p.cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await send('touchStart',[{x,y}]);
    for(let i=1;i<=10;i++)await send('touchMove',[{x,y:y-i*13}]);
    await send('touchEnd',[]);
    await p.waitForTimeout(250);
    const after=await panel.evaluate(el=>el.scrollTop);
    const target=await p.evaluate(()=>window.touched);
    report.replayScroll.push({place,before,after,scroller,target});
    }
    console.log(report.replayScroll);
    for(const swipe of report.replayScroll){
      // Some engines expand the canvas hit area beyond its painted edge.
      if(swipe.place==='boundary'&&swipe.target==='CANVAS')assert.equal(swipe.after,swipe.before);
      else assert.ok(swipe.after>swipe.before,'swipe '+swipe.place+' replay arena');
    }
  }
  report.sent=Object.fromEntries(['answer','enhance','chooseClass','chooseAugment','selectBattleSlot','queue','replay'].map(c=>[c,sent(c)]));
  assert.equal(sent('enhance'),4,'three presses plus deliberate retransmission');
  }
  assert.deepEqual(report.errors,[]);
  report.status='PASS';
  console.log(engine,report.status,report.sent||report.tournament);
}catch(e){
  report.status='FAIL';
  console.error(engine,e.stack.slice(0,750),report.buttons.at(-1),report.errors.slice(-4),h?.sent.slice(-6),p?.sent.slice(-9));
  for(const [i,page] of [p,h].entries())await page?.screenshot({path:'artifacts/v341/'+engine+i+'.png'}).catch(()=>{});
  process.exitCode=1;
}finally{
  await writeFile(out+'report.json',JSON.stringify(report,null,2)+'\n');
  await browser.close();await app.close();
}
