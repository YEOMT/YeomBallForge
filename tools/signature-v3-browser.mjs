// Launch local ephemeral WebSocket authority. Inject successful RNG and a
// practice wallet only in this process. Every selection travels over the socket.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {guideAudit,verifyNames,receiptCapture} from './signature-v33-browser.mjs';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_CLASSES,AUGMENT_LEVELS} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {TestPeer} from './ws-client.js';
import {SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
import {signatureStyle} from '../public/signature-feedback.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const out=process.env.SIGNATURE_BROWSER_OUT||'artifacts/clear-play-classroom';
await mkdir(out,{recursive:true});
const app=createGameServer({password:'local-only-ui-fixture',production:false,origins:[]});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const origin='http://127.0.0.1:'+app.server.address().port;
const browser=await chromium.launch();
const sizes=[[360,800],[390,844],[844,390],[1920,1080],[1280,720]];
const report={browser:browser.version(),scope:'Loopback + headless viewport simulation. Injected successful draws, forced hidden offer, 90 tickets after prep, preset opponent at Lv.19, injected second successful draw at Lv.20. No production rooms or real devices.',geometry:[],scenes:[],errors:[],levels:[]};
const act=(p,name,value)=>p.locator('[data-action="'+name+'"]'+(value===undefined?'':'[data-value="'+value+'"]')).first();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,label,timeout=9000){
  const start=Date.now();
  while(!await test()){
    if(Date.now()-start>timeout)throw Error('Timed out waiting for '+label);
    await sleep(35);
  }
}
async function page(path=''){
  const p=await browser.newPage({viewport:{width:1280,height:720},hasTouch:true});
  p.setDefaultTimeout(9500);
  p.on('pageerror',e=>{
    report.errors.push(e.message);console.error('Browser error',e.stack||e.message);
  });
  p.on('response',response=>{if(response.status()>=400)report.errors.push([response.status(),new URL(response.url()).pathname]);});
  p.on('websocket',ws=>ws.on('framereceived',({payload})=>{
    if(typeof payload!=='string')return;
    const m=JSON.parse(payload);if(m.type==='state')p.state=m;
    if(m.type==='error'||m.type==='ack'&&!m.ok)report.errors.push(m.error);
  }));
  await p.goto(origin+path);
  return p;
}
async function join(code,name){
  const p=await page('/?code='+code);
  await p.locator('.entry-form [name=name]').fill(name);
  await p.locator('.entry-form [type=submit]').click();
  await p.locator('.sf-lobby-name').waitFor();
  return p;
}
async function snap(p,name){
  await p.screenshot({path:out+'/'+name+'.png',animations:'disabled'});
  report.scenes.push(name);
}
async function capture(p,mode,count,scene=mode){
  const panel=p.locator('[data-decision="'+mode+'"]');
  await panel.waitFor();
  assert.equal(await panel.locator('.sig-card').count(),count);
  for(const [width,height] of sizes){
    await p.setViewportSize({width,height});
    await panel.evaluate(el=>el.scrollIntoView({block:'end',behavior:'instant'}));
    const geometry=await panel.evaluate(el=>{
      const cards=[...el.querySelectorAll('.sig-card')];
      const rects=cards.map(c=>c.getBoundingClientRect()),bounds=el.getBoundingClientRect();
      const buttons=[...el.querySelectorAll('button')];
      return {
        columns:rects.filter(b=>b.top===rects[0]?.top).length,
        overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth,el.scrollWidth-el.clientWidth),
        clipped:rects.filter(b=>b.left<bounds.left-1||b.right>bounds.right+1).length,
        overlap:rects.filter(b=>Math.min(b.bottom,el.querySelector('.sig-options').getBoundingClientRect().bottom)>el.querySelector('.sig-actions').getBoundingClientRect().top+1).length,
        minTarget:Math.min(...buttons.flatMap(b=>[b.offsetWidth,b.offsetHeight])),
        failed:cards.filter(c=>c.querySelector('img').complete&&!c.querySelector('img').naturalWidth).length
      };
    });
    report.geometry.push({mode:scene,width,height,...geometry});
    assert.equal(geometry.overlap,0);
    assert.equal(geometry.overflow,0);assert.equal(geometry.clipped,0);assert.equal(geometry.failed,0);
    assert.ok(geometry.minTarget>=44);
    if(width>=1280&&count===12)assert.equal(geometry.columns,4);
    if(width===1280||width===390||['class','awakening','finisher'].includes(mode)){
      const name=scene+'-'+width;
      await panel.screenshot({path:out+'/'+name+'.png',animations:'disabled'});
      report.scenes.push(name);
    }
  }
}
async function advance(host){
  await act(host,'advance').click();
  await host.locator('dialog[open] [value=ok]').click();
}
// Isolate instrumentation from the classroom tab. Replay real snapshots in
// bursts to stress voice limits, then force hidden and return before closing.
async function testLifecycle(){
  const p=await page('/health');
  const players=['seed','mace'].map((job,i)=>({...signaturePreset(job,19,i?'c':'b',i?'a':'b'),id:String(i),name:i?'새봄':'우주'}));
  const arena=createArena(players,{id:'audio',seed:32108,outcomePolicy:'ranking'});
  const frames=[arenaSnapshot(arena)];
  let batch=[];
  while(!arena.done&&arena.tick<276){
    stepArena(arena);
    batch.push(...arena.tickEvents);
    if(arena.tick%6===0){
      frames.push({...arenaSnapshot(arena),events:batch});batch=[];
    }
  }
  assert.ok(frames.some(f=>f.events?.some(e=>e.abilityId&&e.type==='hit'&&e.damage>0)));
  await p.evaluate(async()=>{
    document.body.innerHTML='<button>소리 켜기</button>';
    const [{ArenaView},audio]=await Promise.all([import('/arena.js'),import('/game-audio.js')]);
    window.qa={ArenaView,audio};
    document.querySelector('button').addEventListener('click',audio.unlockAudio,{once:true});
  });
  await p.locator('button').click();
  await p.waitForTimeout(150);
  report.lifecycle=await p.evaluate(frames=>{
    const {ArenaView,audio}=window.qa;
    const assert=(check,msg)=>{if(!check)throw Error(msg);};
    const callbacks=new Set(),observers=new Set(),intervals=new Set(),timeouts=new Set(),rafs=new Set();
    const {ResizeObserver:RO,setTimeout:after,clearTimeout:cancelAfter,setInterval:every,
      clearInterval:clear,requestAnimationFrame:request,cancelAnimationFrame:cancel}=window;
    const {addEventListener:add,removeEventListener:remove}=EventTarget.prototype;
    const watched=(target,event)=>target===document&&event==='visibilitychange'||
      target instanceof HTMLCanvasElement&&['keydown','pointerdown'].includes(event);
    EventTarget.prototype.addEventListener=function(event,cb,...args){
      if(watched(this,event))callbacks.add(cb);
      return add.call(this,event,cb,...args);
    };
    EventTarget.prototype.removeEventListener=function(event,cb,...args){
      if(watched(this,event))callbacks.delete(cb);
      return remove.call(this,event,cb,...args);
    };
    window.ResizeObserver=class extends RO{
      observe(...args){observers.add(this);return super.observe(...args);}
      disconnect(){observers.delete(this);super.disconnect();}
    };
    window.setInterval=(...args)=>{const id=every(...args);intervals.add(id);return id;};
    window.clearInterval=id=>{intervals.delete(id);clear(id);};
    window.setTimeout=(...args)=>{const id=after(...args);timeouts.add(id);return id;};
    window.clearTimeout=id=>{timeouts.delete(id);cancelAfter(id);};
    window.requestAnimationFrame=fn=>{const id=request(fn);rafs.add(id);return id;};
    window.cancelAnimationFrame=id=>{rafs.delete(id);cancel(id);};
    const counts=()=>({eventListeners:callbacks.size,observers:observers.size,raf:rafs.size,
      intervals:intervals.size,timeouts:timeouts.size});
    const rows=[];
    for(let i=0;i<30;i++){
      const sound=!!(i%2),mode=['normal','low','reduced'][i%3],before=audio.audioDiagnostics();
      const canvas=document.createElement('canvas');document.body.append(canvas);
      const v=new ArenaView(canvas,{sound,volume:.1,sfxVolume:.2,music:sound,low:mode==='low',reduced:mode==='reduced'});
      assert(callbacks.size===3&&observers.size===1&&rafs.size===1,'view instrumentation');
      cancelAnimationFrame(v.frameId);
      let peak=0;
      for(const f of frames){
        v.accept(f,f.tick*1000/60);
        const m=audio.audioDiagnostics();
        peak=Math.max(peak,m.sfxNodes);
        assert(m.voices<=4&&m.sfxNodes<=8,'voice budget');
        assert(!v.accept(f,f.tick*1000/60)&&audio.audioDiagnostics().played===m.played,'duplicate');
      }
      const played=audio.audioDiagnostics().played-before.played;
      assert(sound?played>0&&peak>0:!played&&!peak,'mute mismatch');
      v.update(frames.at(-1));
      Object.defineProperty(document,'hidden',{value:true,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
      const asleep=audio.audioDiagnostics();
      assert(!asleep.nodes&&!asleep.voices,'sound while hidden');
      delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
      v.frame(performance.now());
      assert(!v.fx.length&&audio.audioDiagnostics().played===asleep.played,'stale effects after resume');
      v.destroy();canvas.remove();
      const {nodes,voices,owners}=audio.audioDiagnostics();
      const residual={...counts(),nodes,voices,owners};
      assert(Object.values(residual).every(x=>x===0),'residual '+JSON.stringify(residual));
      rows.push({mode,sound,played,peak});
    }
    return {cycles:rows.length,hiddenResume:rows.length,frames:frames.length,rows,residual:counts(),audio:audio.audioDiagnostics()};
  },frames);
  await p.close();
  console.log('PASS 30 canvas closures, repeated snapshots, hidden resume, voice limits, mute');
}
async function testPractice(){
  const guide=await page();
  await guide.setViewportSize({width:1280,height:1080});
  await guide.locator('[data-open="art"]').click();
  for(const stage of [2,5,10,16,20]){
    await guide.locator('[data-stage="'+stage+'"]').click();
    const cards=guide.locator('.art-grid img');
    assert.equal(await cards.count(),12);
    await cards.evaluateAll(imgs=>Promise.all(imgs.map(i=>i.decode())));
    await guide.locator('.art-shelf').screenshot({path:out+'/roster-'+stage+'.png',animations:'disabled'});
  }
  await guide.locator('.sig-guide summary').click();
  const job=guide.locator('[aria-label="도감 직업"]'),level=guide.locator('[aria-label="도감 단계"]');
  assert.equal(await job.locator('option').count(),17);
  for(const c of Object.values(SIGNATURE_CLASSES).filter(c=>!c.hidden)){
    await job.selectOption(c.id);
    for(const n of AUGMENT_LEVELS){
      await level.selectOption(String(n));
      const lines=await guide.locator('.sg-info li').allInnerTexts();
      for(const [i,d] of [...'abc'].entries()){
        assert.ok(lines[i].includes(c.u[i][1+AUGMENT_LEVELS.indexOf(n)]));
        const alias=signatureStyle('v3:'+c.id+':'+n+':'+d).move;
        if(alias)assert.ok(lines[i].includes(alias));
      }
    }
    await level.selectOption('16');
    const domains=await guide.locator('.sg-info li').allInnerTexts();
    c.a.forEach(([name,summary],i)=>assert.ok(domains[i].includes(name)&&domains[i].includes(summary)));
    await level.selectOption('20');
    assert.ok((await guide.locator('.sg-info').innerText()).includes(c.u[2][7]));
  }
  await guideAudit(guide,[],report,'anonymous',out);
  for(const [width,height] of sizes){
    await guide.setViewportSize({width,height});
    await guide.locator('.art-rare').screenshot({path:out+'/locked-'+width+'.png',animations:'disabled'});
  }
  await guide.setViewportSize({width:390,height:844});
  await guide.locator('.sig-guide').screenshot({path:out+'/guide.png',animations:'disabled'});report.scenes.push('guide');
  report.guide={classes:17,unlocked:12,levels:[...AUGMENT_LEVELS,16],descriptions:252,domains:24};
  await guide.close();
  const local=await page();
  await local.clock.install();
  // Predictable local draws exercise a successful first upgrade, without
  // changing cryptographic identities or authority-side random decisions.
  await local.evaluate(()=>{Math.random=()=>.2;});
  await local.locator('[data-open=practice]').click();
  await act(local,'beginGrowth').click();
  await act(local,'growthAnswer').click();
  await local.clock.fastForward(60100);
  await act(local,'enhance').click();
  await act(local,'sigPreview','seed').tap();
  await act(local,'sigConfirm').click();
  await local.locator('.sig-current h3',{hasText:'씨앗볼'}).waitFor();
  await local.clock.fastForward(60500);
  await act(local,'growthBattle').click();
  await local.locator('.practice-broadcast canvas:visible').first().waitFor();
  await act(local,'growthTab','forge').click();
  await local.locator('.sig-bench',{hasText:'출전 중'}).waitFor();
  await local.close();
  const lab=await page();
  await lab.locator('[data-open=practice]').click();
  await act(lab,'openLab').click();
  await lab.locator('.lab-settings summary').click();
  const select=(key,val)=>lab.locator('[data-practice-setting="'+key+'"]').selectOption(val);
  for(const side of ['left','right']){
    await select(side+'Level','19');
    assert.equal(await lab.locator('[data-practice-setting="'+side+'"] option').count(),12);
    await select(side,side==='left'?'bolt':'seed');
    await select(side+'6','b');
    await select(side+'16',side==='left'?'a':'b');
    await select(side+'20','c');
  }
  await lab.setViewportSize({width:1440,height:1180});await snap(lab,'practice');
  await act(lab,'labBattle').click();
  await select('speed','4');
  await lab.locator('.practice-broadcast canvas:visible').first().waitFor();
  await lab.locator('.practice-result',{hasText:'Lv.20'}).waitFor({timeout:30000});
  await lab.close();
  report.practice={growth:true,lockedDuringBattle:true,mixedLab:true};
  console.log('PASS CPU classroom and lab');
}

async function testTournament(){
  host=await page();
  await host.locator('[data-open=create]').click();
  await host.locator('[name=password]').fill('local-only-ui-fixture');
  await host.locator('.entry-form [type=submit]').click();
  const code=(await host.locator('.sf-code').innerText()).replace(/\s/g,'');
  room=app.rooms.get(code);
  await host.locator('.sf-lobby-setup summary').click();
  await host.locator('select[name=mode]').selectOption('tournament');
  await host.locator('[data-form=settings] [type=submit]').click();
  await until(()=>room.settings.mode==='tournament','tournament settings');
  pupil=await join(code,'세아');
  const peer=await join(code,'솔이');
  student=[...room.students.values()][0];
  room.signatureDraw=()=>.1;
  await act(host,'start').click();
  await act(pupil,'rankAnswer').waitFor();
  await advance(host);
  await act(pupil,'enhance').click();
  await pupil.locator('[data-prep-clock]:not(:empty)').waitFor();
  await act(peer,'enhance').click();
  await act(peer,'sigPreview','bolt').click();await act(peer,'sigConfirm').click();
  await peer.locator('.sig-current h3',{hasText:'번개볼'}).waitFor();
  await act(pupil,'sigPreview','beam').click();
  await act(host,'pause').click();
  await until(()=>room.paused,'paused');
  await until(()=>act(pupil,'sigConfirm').isDisabled(),'pause disable');
  await pupil.reload();
  await pupil.locator('[data-decision=class]').waitFor();
  await act(host,'resumeGame').click();
  await until(()=>!room.paused,'resumed');
  await until(()=>act(pupil,'sigPreview','beam').isEnabled(),'resume');
  assert.ok(await act(pupil,'sigConfirm').isDisabled());
  await advance(host);
  await until(()=>room.phase==='LOCKED','lineup');
  assert.equal(student.inventory.slots[0].pendingChoice,'class');
  assert.equal(student.build.classId,'basic');
  assert.equal([...room.students.values()][1].build.classId,'bolt');
  await pupil.locator('.sf-lineup').waitFor();
  await snap(pupil,'tournament-lineup');
  await until(()=>room.phase==='BATTLE','tournament start');
  await pupil.locator('canvas:visible').first().waitFor();
  await host.locator('canvas:visible').first().waitFor();
  await snap(host,'tournament-host');
  report.tournament={pendingPreserved:true,basicFallback:true,pausedReconnect:true,live:true};
  await Promise.all([peer,pupil,host].map(p=>p.close()));
  console.log('PASS tournament pause, reload, fallback and live');
}
let pupil,host,room,student;
const spectators=[];
try{
  await verifyNames(page,report,out);
  await testLifecycle();
  await testPractice();
  await testTournament();
  host=await page();
  await host.locator('[data-open=create]').click();
  await host.locator('[name=password]').fill('local-only-ui-fixture');
  await host.locator('.entry-form [type=submit]').click();
  const code=(await host.locator('.sf-code').innerText()).replace(/\s/g,'');
  room=app.rooms.get(code);
  assert.equal(room.rulesetId,'signature-v3');
  pupil=await join(code,'나래');
  const peer=await join(code,'지후');
  const players=[...room.students.values()];
  student=players[0];const other=players[1];
  const extra=Number(process.env.SIGNATURE_SPECTATORS||0);
  for(let i=1;i<=extra;i++){
    const spectator=await TestPeer.connect(origin.replace('http','ws')+'/ws');
    spectators.push(spectator);
    await spectator.send('join',{...SIGNATURE_HANDSHAKE,code,name:'수강'+i});
    await spectator.until(p=>p.state);
  }
  assert.equal(room.students.size,2+extra);
  await guideAudit(host,[],report,'teacher',out);
  await guideAudit(pupil,[],report,'new',out);
  await act(host,'start').click();
  await act(pupil,'rankAnswer').waitFor();
  for(const [width,height] of sizes){
    await pupil.setViewportSize({width,height});
    await snap(pupil,'quiz-'+width);
    assert.match(await pupil.locator('[data-quiz-count]').innerText(),/\/ 50/);
    const visibleAnswers=await pupil.locator('.sf-quiz .sf-answer').evaluateAll(buttons=>
      buttons.map(b=>b.getBoundingClientRect()).filter(r=>r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth&&r.height>=44).length);
    (report.quiz??=[]).push({width,height,visibleAnswers});
    assert.equal(visibleAnswers,4,'answer visibility at '+width);
  }
  await act(pupil,'rankAnswer',student.rankingQuestion.correctAnswer.id).click();
  await until(()=>student.inventory.tickets===12,'correct award');
  await advance(host);
  await act(pupil,'enhance').waitFor();
  const slot=()=>student.inventory.slots[0];
  const pub=()=>pupil.state?.me?.inventory?.slots?.[0];
  const settle=async()=>until(()=>pub()?.revision===slot().revision,'revision');
  room.signatureDraw=()=>.1;
  for(let lv=2;lv<=20;lv++){
    if(lv===10){
      const bench=pupil.locator('.sig-bench');
      await bench.getByText(/안전장치/).waitFor();
      await bench.screenshot({path:out+'/safeguard.png',animations:'disabled'});report.scenes.push('safeguard');
    }
    if(lv===5||lv===17){
      const rng=[.1,0,.61];room.signatureDraw=()=>rng.shift()??(lv===17 ? .01:.1);
    }
    const sizeIndex={5:0,9:4,10:2,16:3,20:1}[lv];
    if(sizeIndex!==undefined){
      const [width,height]=sizes[sizeIndex];
      await pupil.setViewportSize({width,height});
    }
    await act(pupil,'enhance').click();
    await until(()=>slot().level===lv-1,'Lv.'+lv);
    if(lv===9){
      await pupil.locator('.sig-receipt').waitFor();
      await snap(pupil,'receipt-9');
    }
    if([5,10,16,20].includes(lv))await receiptCapture(pupil,lv,slot(),report,out);
    await until(()=>slot().lastForge.acknowledged,'receipt '+lv);
    await settle();
    if(lv===2){
      await capture(pupil,'class',12);
      assert.ok(await act(pupil,'sigConfirm').isDisabled());
      await act(pupil,'sigPreview','mace').tap();
      assert.equal(slot().classLocked,false);
      await pupil.reload();
      await pupil.locator('[data-decision=class]').waitFor();
      assert.ok(await act(pupil,'sigConfirm').isDisabled());
      await act(pupil,'sigPreview','mace').focus();
      await pupil.keyboard.press('Enter');
      await pupil.locator('[data-decision=class]').screenshot({path:out+'/preview.png',animations:'disabled'});report.scenes.push('preview');
      await act(pupil,'sigConfirm').click();
      await until(()=>slot().classId==='mace','class confirm');
    }else if(lv===5){
      await act(pupil,'hidden','no').click();
      await until(()=>!slot().hiddenOffer,'refusal');
      await guideAudit(pupil,[],report,'declined',out);
    }else if(lv===17){
      await capture(pupil,'hidden-offer',0);
      const offer=slot().hiddenOffer;
      assert.equal(offer.classId,'gomu_pirate');
      await pupil.reload();
      await pupil.locator('.rank-tabs').waitFor();
      await act(pupil,'rankTab','forge').click();
      await act(pupil,'hidden','yes').waitFor();
      assert.equal(slot().hiddenOffer.offerId,offer.offerId);
      await act(pupil,'hidden','yes').tap();
      await until(()=>slot().classId===offer.classId,'hidden transfer');
      assert.equal(slot().awakeningPick,'b');
      assert.equal(student.inventory.changePasses,undefined);
      await until(()=>pupil.state.me.achievements?.discovered.includes('gomu_pirate'),'confirmed discovery');
      await guideAudit(pupil,['gomu_pirate'],report,'accepted',out);
      await guideAudit(peer,[],report,'other',out);
      await pupil.reload();await pupil.locator('.rank-tabs').waitFor();
      await guideAudit(pupil,['gomu_pirate'],report,'resume',out);
      await act(pupil,'rankTab','forge').click();
    }else if(lv===16||AUGMENT_LEVELS.includes(lv)){
      if(lv===3){
        await capture(pupil,'augment',3);
        // Teacher advances while this slot still needs a decision.
        await advance(host);
        await pupil.locator('.rank-tabs').waitFor();
        await pupil.locator('[data-decision=augment]').waitFor();
        student.inventory.tickets=90;room.ranking.version++;
      }
      if(lv===9||lv===15)await capture(pupil,'augment',3,'augment-'+lv);
      if(lv===16)await capture(pupil,'awakening',2);
      if(lv===20)await capture(pupil,'finisher',3);
      const pick=lv===16?'b':'abc'[AUGMENT_LEVELS.indexOf(lv)%3];
      await act(pupil,'sigPreview',pick).tap();
      assert.equal(await pupil.locator('.sig-card[aria-pressed=true]').count(),1);
      await act(pupil,'sigConfirm').click();
      await until(()=>!slot().pendingChoice,'pick '+lv);
      assert.equal(lv===16?slot().awakeningPick:slot().augmentPicks[lv],pick);
    }
    await settle();
    assert.equal(slot().pendingChoice,null);
    report.levels.push({level:lv,classId:slot().classId,name:slot().ballName,picks:slot().augmentPicks,awakening:slot().awakeningPick});
    console.log('PASS Lv.'+lv,slot().classId);
  }
  assert.equal(await act(pupil,'enhance').count(),0);
  await act(pupil,'createBall','1').click();
  await until(()=>student.inventory.growSlotId===1,'second slot');
  const two=student.inventory.slots[1];
  assert.equal(two.classId,'basic');assert.equal(student.inventory.battleSlotId,0);
  Object.assign(other.inventory.slots[0],signaturePreset('blade',18,'bca','a'));
  other.inventory.slots[0].revision++;
  other.inventory.tickets=50;
  room.ranking.version++;
  await until(()=>peer.state?.me?.inventory?.slots[0]?.level===18,'opponent preset');
  await act(peer,'rankTab','forge').click();
  const opponent=()=>other.inventory.slots[0],draws=[0,0,.9];
  room.signatureDraw=()=>draws.shift()??.1;
  await act(peer,'enhance').click();
  await act(peer,'hidden','yes').waitFor();
  assert.equal(opponent().hiddenOffer.classId,'muhahan');
  await snap(peer,'second-offer');
  await act(peer,'hidden','yes').click();
  await act(peer,'sigPreview','b').click();
  await act(peer,'sigConfirm').click();
  await until(()=>opponent().classId==='muhahan'&&!opponent().pendingChoice,'second hidden transfer');
  assert.equal(opponent().augmentPicks[20],'b');
  assert.equal(opponent().awakeningPick,'a');
  report.transfers=[slot(),opponent()].map(b=>({classId:b.classId,level:b.level+1,domain:b.awakeningPick,finisher:b.augmentPicks[20]}));
  for(const p of [pupil,peer]){await act(p,'rankTab','live').click();await act(p,'queue').click();}
  await until(()=>student.currentMatch,'live');
  await act(host,'rankWatch').click();
  await host.locator('.rank-canvas:visible').waitFor();
  await pupil.locator('.rank-canvas:visible').waitFor();
  await pupil.waitForTimeout(1250);
  report.observer={students:room.students.size,browserStudents:2,socketStudents:spectators.length,teacher:1,liveMatches:1};
  assert.equal(report.observer.students,2+extra);
  await snap(host,'teacher');
  await pupil.setViewportSize({width:390,height:844});await snap(pupil,'student');
  await pupil.reload();
  await pupil.locator('.rank-canvas:visible').waitFor();
  await until(()=>!student.currentMatch,'settlement',75000);
  assert.equal(student.inventory.changePasses,undefined);assert.equal(other.inventory.changePasses,undefined);
  const before={tickets:student.inventory.tickets,rating:student.rating};
  await guideAudit(pupil,['gomu_pirate'],report,'after-match',out);
  await guideAudit(peer,['muhahan'],report,'second-owner',out);
  await act(pupil,'rankTab','history').click();
  await act(pupil,'replay').waitFor();
  const result=await pupil.locator('.rank-history img').first().getAttribute('src');
  assert.match(result,/transcend_icon/);
  const top=await host.locator('.rank-board .rank-badge img').evaluateAll(imgs=>imgs.map(i=>i.src));
  assert.equal(new Set(top.filter(path=>path.includes('transcend_icon'))).size,2);
  report.results={transcendedOpponent:true,rankedImages:2};
  await snap(pupil,'history');
  await pupil.evaluate(()=>{
    const draw=CanvasRenderingContext2D.prototype.fillText;
    const labels=window.replayLabels=new Set();
    CanvasRenderingContext2D.prototype.fillText=function(value,...args){
      if(this.canvas.closest('dialog')&&/^(하늘을 두드리는 거인|경계 너머의 무한|15[ABC] )/.test(value))labels.add(value);
      return draw.call(this,value,...args);
    };
    window.restoreDraw=()=>{CanvasRenderingContext2D.prototype.fillText=draw;};
  });
  await act(pupil,'replay').click();
  await pupil.locator('dialog[open] canvas:visible').waitFor();
  await pupil.waitForTimeout(1400);
  await snap(pupil,'replay');
  report.replayLabels=await pupil.evaluate(()=>{window.restoreDraw();return [...window.replayLabels];});
  for(const b of [slot(),opponent()])assert.ok(report.replayLabels.includes(b.ballName),JSON.stringify(report.replayLabels));
  assert.ok(report.replayLabels.some(s=>/^15B 영역B 초월A$/.test(s)));
  assert.ok(report.replayLabels.some(s=>/^15[ABC] 영역A 초월B$/.test(s)));
  await pupil.locator('dialog[open] [value=close]').click();
  assert.deepEqual({tickets:student.inventory.tickets,rating:student.rating},before);
  await act(pupil,'rankTab','forge').click();await act(pupil,'selectSlot','0').click();
  await act(pupil,'sigChange').click();
  await act(pupil,'sigPreview','seed').click();
  await pupil.locator('.sig-compare').waitFor();
  await pupil.locator('.sig-compare').screenshot({path:out+'/compare.png',animations:'disabled'});report.scenes.push('compare');
  assert.ok(slot().hidden);
  const picks=slot().augmentPicks;
  await act(pupil,'sigConfirm').click();
  await until(()=>slot().classId==='seed','class change');
  assert.deepEqual(slot().augmentPicks,picks);assert.equal(slot().awakeningPick,'b');
  assert.equal(student.inventory.changePasses,undefined);
  assert.equal(student.inventory.tickets,before.tickets);
  report.rank={reconnected:true,transfer:true,noReplayRewards:true,secondSlotUnaffected:student.inventory.slots[1].classId==='basic'};
  assert.ok(report.rank.secondSlotUnaffected);
  await guideAudit(pupil,['gomu_pirate'],report,'changed',out);
  assert.deepEqual(report.errors,[]);
  report.status='PASS';
  console.log('PASS',report.geometry.length,'viewports, ranking, replay & class change');
}catch(error){
  report.status='FAIL';
  await pupil?.screenshot({path:out+'/error.png'}).catch(()=>{});
  console.error('State:',room?.phase,student?.inventory?.slots?.[0]?.pendingChoice,report.errors,report.geometry.at(-1));
  throw error;
}finally{
  spectators.forEach(p=>p.disconnect());
  await browser.close();await app.close();
  await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
}
