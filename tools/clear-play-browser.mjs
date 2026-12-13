// Actual Chromium tabs, WebSocket authority on loopback. No production server or student data.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
const before=process.argv.includes('--before');
const root=before?process.env.V331_BASE||'artifacts/v331-base':'.';
const load=name=>import(pathToFileURL(resolve(root,name)).href);
const {createGameServer}=await load('apps/server/index.js');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const app=createGameServer({password:'local-test-clear',production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const url='http://127.0.0.1:'+app.server.address().port;
const browser=await chromium.launch();
const out='docs/evidence-v3.3.1/student/'+(before?'before/':'');
await mkdir(out,{recursive:true});
const sizes=[[360,640],[360,740],[390,844],[412,915],[844,390]];
const report={before,browser:browser.version(),errors:[],buttons:[],sends:[]};
const shot=(page,id)=>page.screenshot({path:out+id+'.png',animations:'disabled'});
const act=(page,key,v)=>page.locator('[data-action="'+key+'"]'+(v===undefined?'':'[data-value="'+v+'"]')).first();
const resize=(page,[width,height])=>page.setViewportSize({width,height});
const until=async(fn,label,limit=18000)=>{const end=Date.now()+limit;while(!await fn()){
 if(Date.now()>end)throw Error('Timed out '+label);await new Promise(r=>setTimeout(r,30));
}};
async function make(viewport={width:360,height:740},path=''){
 const p=await browser.newPage({viewport,hasTouch:true});
 p.setDefaultTimeout(16000);p.sent=[];
 p.on('pageerror',e=>report.errors.push(e.message));
 p.on('websocket',ws=>{
   ws.on('framesent',({payload})=>{if(typeof payload==='string')p.sent.push(JSON.parse(payload).type);});
   ws.on('framereceived',({payload})=>{if(typeof payload!=='string')return;const m=JSON.parse(payload);
     if(m.type==='state')p.packet=m;
     if(m.type==='ack'&&!m.ok)report.errors.push(m.error);
   });
 });
 await p.goto(url+path,{timeout:45000});
 return p;
}
async function join(code,name){
 const p=await make(undefined,'/?code='+code);
 await p.locator('.entry-form [name=name]').fill(name);
 await p.locator('.entry-form [type=submit]').tap();
 await until(()=>p.packet?.me.name===name,'join '+name).catch(async e=>{await p.screenshot({path:'artifacts/v331-results/join.png'});throw e;});
 return p;
}
async function probe(p,node,tag){
 await node.waitFor();
 const record=await node.evaluate(b=>{
   const r=b.getBoundingClientRect(),points=[[.5,.5],[.2,.25],[.8,.25],[.2,.75],[.8,.75]];
   const hits=points.map(([x,y])=>{const at=document.elementFromPoint(r.left+r.width*x,r.top+r.height*y);return b.contains(at)?'ok':at?.closest('[data-action]')?.dataset.action||at?.tagName||'outside';});
   return {width:innerWidth,height:innerHeight,top:Math.round(r.top),bottom:Math.round(r.bottom),min:Math.min(r.width,r.height),inside:r.top>=0&&r.left>=0&&r.right<=innerWidth+.1&&r.bottom<=innerHeight+.1,hits};
 });
 report.buttons.push({tag,...record});
 if(!before)assert.ok(record.inside&&record.min>=44&&record.hits.every(x=>x==='ok'),tag+' '+JSON.stringify(record));
}
async function advance(host){
 await act(host,'advance').click();await host.locator('dialog[open] [value=ok]').click();
}
let p,h,room;
try{
 h=await make({width:1280,height:720});
 await h.locator('[data-open=create]').click();await h.locator('[name=password]').fill('local-test-clear');
 await h.locator('.entry-form [type=submit]').click();await until(()=>h.packet?.room.code,'created');
 const code=h.packet.room.code;room=app.rooms.get(code);
 if(!before){
   await h.locator('[data-file=bank]').setInputFiles({name:'empty.txt',mimeType:'text/plain',buffer:Buffer.alloc(0)});
   await h.locator('.sf-toast').filter({hasText:/빈 파일/}).waitFor();
   assert.match(report.errors.shift(),/빈 파일/);
   assert.equal(room.bank.count,50);report.emptyFile='rejected and 50 retained';
 }
 p=await join(code,'나래');const other=await join(code,before?'하늘':'열여섯글자이름으로참가하는하늘이');
 const [student,peer]=room.students.values();
 if(!before){
   const old=student.socket,id=student.id;
   await p.locator('.sf-lobby-name').waitFor();old.terminate();
   await p.locator('[data-banner]').filter({hasText:'다시 연결'}).waitFor();
   await p.context().setOffline(true);await p.waitForTimeout(1600);await p.context().setOffline(false);
   await until(()=>student.socket&&old!==student.socket&&p.sent.includes('resume'),'resume');
   assert.equal(room.students.size,2);assert.equal(student.id,id);report.resumed=true;
 }
 await act(h,'start').click();await act(p,'rankAnswer').waitFor();
 const q=student.rankingQuestion,wrong=q.answers.find(a=>a.id!==q.correctAnswer.id);
 await act(p,'rankAnswer',wrong.id).tap();
 await act(p,'rankNext').waitFor();
 for(const size of sizes){
   await resize(p,size);await p.evaluate(()=>window.scrollTo(0,0));
   await probe(p,act(p,'rankNext'),'wrong-next');
   await shot(p,'quiz-'+size.join('x'));
 }
 await resize(p,sizes[1]);await act(p,'rankNext').tap();
 await act(p,'rankAnswer',student.rankingQuestion.correctAnswer.id).tap();
 await until(()=>student.inventory.tickets===12,'1 correct');
 if(!before){
   const next=p.locator('[data-action=rankNext]');
   const box=await next.boundingBox();
   assert.ok(box,'immediate correct feedback');
   const newKey=student.rankingQuestion.attemptId;
   await p.waitForTimeout(460);
   await p.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
   await p.waitForTimeout(340);
   assert.equal(await p.locator('.clear-quiz').getAttribute('data-question-key'),newKey);
   assert.equal(student.inventory.tickets,12);
   assert.equal(p.sent.filter(x=>x==='answer').length,2);
   await act(p,'quizAuto').tap();
   await act(p,'rankAnswer',student.rankingQuestion.correctAnswer.id).tap();
   await act(p,'rankNext').waitFor();await p.waitForTimeout(640);
   assert.equal(await act(p,'rankNext').isVisible(),true);
   assert.equal(await p.evaluate(()=>localStorage.getItem('ballforge-auto-next')),'off');
   await act(p,'rankNext').tap();
   await act(p,'quizAuto').tap();
 }
 await advance(h);await act(p,'enhance').waitFor();
 await shot(p,'forge');
 room.signatureDraw=()=>.1;
 if(!before)await p.evaluate(()=>{
   Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});
   document.dispatchEvent(new Event('visibilitychange'));
 });
 await act(p,'enhance').tap();
 if(!before){
   await p.locator('[data-result-id]').waitFor();
   await p.waitForTimeout(1050);
   assert.match(await p.locator('[data-result-id]').innerText(),/강화 성공/);
   assert.equal(p.sent.filter(x=>x==='ackForge').length,0);
   await shot(p,'success');
   await p.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
 }
 await p.locator('[data-decision=class]').waitFor();
 await shot(p,'class');
 const job=act(p,'sigPreview','scrap_mech');
 if(!before){
   const jobs=p.locator('.sig-classes button');
   assert.equal(await jobs.count(),12);
   for(const size of sizes){
     await resize(p,size);await p.evaluate(()=>window.scrollTo(0,0));
     await p.locator('.sig-options').evaluate(el=>el.scrollTop=el.scrollHeight);
     for(let i=9;i<12;i++)await probe(p,jobs.nth(i),'row4-'+i);
     await probe(p,act(p,'sigConfirm'),'confirm');
   }
   await resize(p,sizes[1]);
   for(let i=0;i<12;i++){
     await probe(p,jobs.nth(i),'class-'+i);
     await jobs.nth(i).tap();
     assert.equal(await jobs.nth(i).getAttribute('aria-pressed'),'true');
   }
   await shot(p,'selected');
 }
 await job.tap();
 await act(p,'sigConfirm').tap();
 await until(()=>student.inventory.slots[0]?.classLocked,'confirmed');
 await advance(h);
 await p.locator('[data-live-entry] [data-action=battlePicker]').first().waitFor();
 const pick=p.locator('[data-live-entry] [data-action=battlePicker]').first();
 for(const size of sizes){
   await resize(p,size);await p.evaluate(()=>window.scrollTo(0,0));
   await probe(p,pick,'entry');await probe(p,p.locator('[data-live-entry] [data-action=rankTab][data-value=quiz]').first(),'quiz');
   await shot(p,'live-'+size.join('x'));
 }

 if(!before){
   await resize(p,sizes[1]);await p.waitForTimeout(2700);
   const open=act(p,'standings'),modal=p.locator('dialog[open] [data-mobile-standings]');
   await probe(p,open,'standings');await open.tap();await modal.waitFor();
   assert.equal(await modal.locator('.mine').count(),1);
   await p.keyboard.press('Escape');await modal.waitFor({state:'hidden'});
   await until(()=>p.evaluate(()=>document.activeElement.dataset.action==='standings'),'focus');
   await pick.tap();await act(p,'selectBattleSlot',0).tap();await pick.waitFor();
   assert.equal(p.sent.filter(x=>x==='selectBattleSlot').length,1);
   await p.locator('[data-live-entry] [data-action=rankTab][data-value=quiz]').tap();
   await act(p,'rankAnswer').waitFor();
   assert.equal(await modal.isVisible(),false);
   await shot(p,'free-quiz');
   await act(p,'rankTab','live').tap();
   await probe(p,act(p,'queue'),'queue');await act(p,'queue').tap();
   await probe(p,act(p,'cancelQueue'),'cancel');await act(p,'cancelQueue').tap();
   await act(p,'queue').waitFor();await act(p,'queue').tap();
   await act(p,'cancelQueue').waitFor();await open.tap();await modal.waitFor();
   await act(other,'queue').tap();
   await modal.waitFor({state:'hidden'});
   await p.locator('.cp-fighting').waitFor();await p.waitForTimeout(1200);
   await shot(p,'battle');
   await p.locator('.cp-result').waitFor({timeout:75000});
   await shot(p,'match');
   assert.match(await p.locator('.cp-result').innerText(),/승리|패배/);
   await probe(p,act(p,'retryMatch'),'retry');
   await act(p,'retryMatch').tap();await act(p,'cancelQueue').waitFor();
   await act(p,'cancelQueue').tap();await act(p,'retryMatch').waitFor();
   for(const [cmd,count] of Object.entries({answer:3,ackForge:1,enhance:1,selectBattleSlot:1,queue:3,cancelQueue:2})){
     const n=p.sent.filter(x=>x===cmd).length;report.sends.push([cmd,n]);assert.equal(n,count,cmd);
   }
   const prior=await p.locator('.cp-result').innerText();
   await act(p,'rankTab','forge').tap();await act(p,'createBall','1').tap();
   await until(()=>!!student.inventory.slots[1],'second slot');
   await act(p,'rankTab','live').tap();
   await pick.tap();await act(p,'selectBattleSlot','1').tap();
   await until(()=>student.inventory.battleSlotId===1,'swap');
   await act(p,'rankTab','history').tap();
   await act(p,'replay').waitFor();
   assert.equal(await p.locator('.rank-history .cp-result').innerText(),prior);
   await shot(p,'history');
   await act(p,'replay').tap();
   await p.locator('dialog[open] canvas:visible').waitFor();
   await p.locator('dialog[open] [value=close]').click();
   await act(p,'retryMatch').tap();
   await p.locator('.rank-battle-picks').waitFor();
   assert.equal(p.sent.filter(x=>x==='queue').length,3);
   await act(p,'selectBattleSlot','1').tap();await act(p,'queue').waitFor();
   assert.equal(await p.locator('.cp-result').innerText(),prior);
   report.frozenHistory=report.changeConfirmation='PASS';
   const late=structuredClone(p.packet);
   assert.equal(late.room.phase,'ACTIVE');
   await act(h,'endRanking').click();await h.locator('dialog[open] [value=ok]').click();
   await p.locator('.ct-results').waitFor();
   student.socket.send(JSON.stringify(late));
   student.socket.send(JSON.stringify({type:'battle',stateSeq:late.room.stateSeq,runId:late.room.runId,battle:late.room.battle}));
   await p.waitForTimeout(350);
   assert.equal(await p.locator('.ct-results').count(),1);
   assert.equal(await p.locator('.ranking-app,.cp-seed,.rank-tabs').count(),0);
   report.latePackets='PASS';
   await p.reload();await p.locator('.ct-results').waitFor();
   assert.equal(await p.locator('.ranking-app,.cp-seed,.rank-tabs').count(),0);
   await shot(p,'results');
   await act(h,'rematch').click();
   await until(()=>p.packet.room.phase==='LOBBY','rematch');
 }
 if(before)assert.ok(report.buttons.some(x=>!x.inside||x.hits.includes('standings')));
 assert.deepEqual(report.errors,[]);
 report.status=before?'REPRODUCED':'PASS';
 console.log(report.status,report.buttons.length,report.buttons.filter(r=>r.hits.some(x=>x!=='ok')).map(r=>[r.tag,r.height,r.top,r.hits[0]]));
}catch(err){
 console.error(err.stack?.slice(0,640),p?.packet?.room?.phase,report.errors,h?.sent.slice(-8),p?.sent.slice(-8));
 if(!p&&h)await h.screenshot({path:'artifacts/v331-results/host.png'}).catch(()=>{});
 if(p)await p.screenshot({path:'artifacts/v331-results/failure.png'}).catch(()=>{});
 process.exitCode=1;
}finally{
 await writeFile(out+'report.json',JSON.stringify(report,null,2)+'\n');
 await browser.close();await app.close();
}