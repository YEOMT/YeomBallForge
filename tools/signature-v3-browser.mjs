// Launch local ephemeral WebSocket authority. Inject successful RNG and a
// practice wallet only in this process. Every selection travels over the socket.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_CLASSES,AUGMENT_LEVELS} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const out=process.env.SIGNATURE_BROWSER_OUT||'docs/evidence-v3/classroom';
await mkdir(out,{recursive:true});
const app=createGameServer({password:'local-only-ui-fixture',production:false,origins:[]});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const origin='http://127.0.0.1:'+app.server.address().port;
const browser=await chromium.launch();
const sizes=[[360,800],[390,844],[844,390],[1920,1080],[1280,720]];
const report={browser:browser.version(),scope:'Loopback + headless viewport simulation. Injected successful draws, forced hidden offer, 90 tickets after prep, legal Lv.20 opponent. No production rooms or real devices.',geometry:[],scenes:[],errors:[],levels:[]};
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
  p.on('pageerror',e=>report.errors.push(e.message));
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
async function capture(p,mode,count){
  const panel=p.locator('[data-decision="'+mode+'"]');
  await panel.waitFor();
  assert.equal(await panel.locator('.sig-card').count(),count);
  for(const [width,height] of sizes){
    await p.setViewportSize({width,height});
    await panel.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    const geometry=await panel.evaluate(el=>{
      const cards=[...el.querySelectorAll('.sig-card')];
      const rects=cards.map(c=>c.getBoundingClientRect()),bounds=el.getBoundingClientRect();
      const buttons=[...el.querySelectorAll('button')];
      return {
        columns:rects.filter(b=>b.top===rects[0]?.top).length,
        overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth,el.scrollWidth-el.clientWidth),
        clipped:rects.filter(b=>b.left<bounds.left-1||b.right>bounds.right+1).length,
        minTarget:Math.min(...buttons.flatMap(b=>[b.offsetWidth,b.offsetHeight])),
        failed:cards.filter(c=>c.querySelector('img').complete&&!c.querySelector('img').naturalWidth).length
      };
    });
    report.geometry.push({mode,width,height,...geometry});
    assert.equal(geometry.overflow,0);assert.equal(geometry.clipped,0);assert.equal(geometry.failed,0);
    assert.ok(geometry.minTarget>=44);
    if(width>=1280&&count===12)assert.equal(geometry.columns,4);
    if(width===1280||width===390){
      const name=mode+'-'+width;
      await panel.screenshot({path:out+'/'+name+'.png',animations:'disabled'});
      report.scenes.push(name);
    }
  }
}
async function advance(host){
  await act(host,'advance').click();
  await host.locator('dialog[open] [value=ok]').click();
}
async function testPractice(){
  const guide=await page();
  await guide.locator('[data-open="art"]').click();
  await guide.locator('.sig-guide summary').click();
  const job=guide.locator('[aria-label="도감 직업"]'),level=guide.locator('[aria-label="도감 단계"]');
  assert.equal(await job.locator('option').count(),15);
  for(const c of Object.values(SIGNATURE_CLASSES)){
    await job.selectOption(c.id);
    await level.selectOption('16');
    assert.ok((await guide.locator('.sg-info').innerText()).includes(c.a[1][0]));
    await level.selectOption('20');
    assert.ok((await guide.locator('.sg-info').innerText()).includes(c.u[2][7]));
  }
  await guide.setViewportSize({width:390,height:844});
  await snap(guide,'guide');
  report.guide={classes:15,levels:[16,20]};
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
  await pupil.locator('.sig-deadline time:not(:empty)').waitFor();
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
try{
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
  await act(host,'start').click();
  await act(pupil,'rankAnswer').waitFor();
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
    if(lv===17){
      const rng=[.1,0,.01];room.signatureDraw=()=>rng.shift()??.01;
    }
    await act(pupil,'enhance').click();
    await until(()=>slot().level===lv-1,'Lv.'+lv);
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
    }else if(lv===17){
      await capture(pupil,'hidden-offer',0);
      const offer=slot().hiddenOffer;
      assert.ok(SIGNATURE_CLASSES[offer.classId].hidden);
      await pupil.reload();
      await pupil.locator('.rank-tabs').waitFor();
      await act(pupil,'rankTab','forge').click();
      await act(pupil,'hidden','yes').waitFor();
      assert.equal(slot().hiddenOffer.offerId,offer.offerId);
      await act(pupil,'hidden','yes').tap();
      await until(()=>slot().classId===offer.classId,'hidden transfer');
      assert.equal(slot().awakeningPick,'b');
      assert.equal(student.inventory.changePasses,0);
    }else if(lv===16||AUGMENT_LEVELS.includes(lv)){
      if(lv===3){
        await capture(pupil,'augment',3);
        // Teacher advances while this slot still needs a decision.
        await advance(host);
        await pupil.locator('[data-live-entry] [data-action=selectSlot]').click();
        student.inventory.tickets=90;room.ranking.version++;
      }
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
  Object.assign(other.inventory.slots[0],signaturePreset('blade',19,'bca','a'));
  other.inventory.slots[0].revision++;
  room.ranking.version++;
  await until(()=>peer.state?.me?.inventory?.slots[0]?.level===19,'opponent preset');
  for(const p of [pupil,peer]){await act(p,'rankTab','live').click();await act(p,'queue').click();}
  await until(()=>student.currentMatch,'live');
  await act(host,'rankWatch').click();
  await host.locator('.rank-canvas:visible').waitFor();
  await pupil.locator('.rank-canvas:visible').waitFor();
  await pupil.waitForTimeout(1250);
  await snap(host,'teacher');
  await pupil.setViewportSize({width:390,height:844});await snap(pupil,'student');
  await pupil.reload();
  await pupil.locator('.rank-canvas:visible').waitFor();
  await until(()=>!student.currentMatch,'settlement',46000);
  assert.equal(student.inventory.changePasses,1);assert.equal(other.inventory.changePasses,1);
  const before={tickets:student.inventory.tickets,rating:student.rating};
  await act(pupil,'rankTab','history').click();
  await act(pupil,'replay').click();
  await pupil.locator('dialog[open] canvas:visible').waitFor();
  await pupil.waitForTimeout(1400);
  await snap(pupil,'replay');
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
  assert.equal(student.inventory.changePasses,0);
  assert.equal(student.inventory.tickets,before.tickets);
  report.rank={reconnected:true,transfer:true,noReplayRewards:true,secondSlotUnaffected:student.inventory.slots[1].classId==='basic'};
  assert.ok(report.rank.secondSlotUnaffected);
  assert.deepEqual(report.errors,[]);
  report.status='PASS';
  console.log('PASS',report.geometry.length,'viewports, ranking, replay & class change');
}catch(error){
  report.status='FAIL';
  await pupil?.screenshot({path:'artifacts/v30-ui-error.png'}).catch(()=>{});
  console.error('State:',room?.phase,student?.inventory?.slots?.[0]?.pendingChoice,report.errors,report.geometry.at(-1));
  throw error;
}finally{
  await browser.close();await app.close();
  await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
}
