// Run on loopback only. Progression presets shorten the setup, while every
// attempt, reveal, choice, queue and result uses the normal WS command path.
import {randomUUID} from 'node:crypto';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_HIDDEN_CLASSES} from '../packages/content/signature-v3.js';
import {createGameServer} from '../apps/server/index.js';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const password=randomUUID();
const app=createGameServer({password,production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const url='http://127.0.0.1:'+app.server.address().port;
const browser=await chromium.launch();
const out='docs/evidence-v3.4/growth/';
await mkdir(out,{recursive:true});
const sizes=[[360,640],[360,740],[390,844],[412,915],[844,390]];
const report={browser:browser.version(),errors:[],buttons:[],sends:[]};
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
 await until(()=>p.packet?.me.name===name,'join '+name);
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
 assert.ok(record.inside&&record.min>=44&&record.hits.every(x=>x==='ok'),tag+' '+JSON.stringify(record));
}
async function advance(host){
 await act(host,'advance').click();await host.locator('dialog[open] [value=ok]').click();
}

const endingOnly=process.argv.includes('--ending');
let p,h,room;
const practiceOnly=process.argv.includes('--practice-slots');
async function practiceSlots(){
  p=await make({width:360,height:740});
  await p.clock.install();
  await p.reload();
  const touch=(action,value)=>act(p,action,value).tap();
  const picker=i=>p.locator('.rank-battle-picks [data-action=growthBattleSlot][data-value="'+i+'"]');
  await p.locator('[data-open=practice]:visible').first().tap();
  await touch('beginGrowth');
  await act(p,'growthAnswer').waitFor();
  await p.clock.fastForward(60500);
  await act(p,'enhance').waitFor();
  const wallet=await p.locator('.sig-wallet').innerText();
  assert.equal(await picker(0).count(),0);
  await p.locator('.entry-badge').waitFor();
  await p.locator('details.practice-details>summary').first().tap();
  await touch('growthCreate','1');
  await probe(p,picker(1),'practice-slot2');
  await picker(1).tap();
  const current=p.locator('.sig-current');
  await current.locator('.entry-badge').waitFor();
  assert.match(await current.innerText(),/슬롯 2/);
  assert.match(await picker(1).innerText(),/출전 중/);
  await p.locator('details.practice-details>summary').first().tap();
  await touch('growthSlot','0');
  assert.match(await current.innerText(),/슬롯 1/);
  assert.equal(await current.locator('.entry-badge').count(),0);
  assert.match(await picker(1).innerText(),/출전 중/);
  await probe(p,picker(0),'practice-slot1');
  await picker(0).tap();
  assert.match(await picker(0).innerText(),/출전 중/);
  await picker(1).tap();
  assert.match(await picker(1).innerText(),/출전 중/);
  assert.equal(await p.locator('.sig-wallet').innerText(),wallet);
  await shot(p,'practice-slots');
  await p.clock.fastForward(60500);
  await act(p,'growthBattle').waitFor();
  const entry=await p.locator('.rank-entry h4').innerText();
  assert.match(entry,/슬롯 2/);
  report.practice={wallet,growSlot:1,entry};
  await shot(p,'practice-entry');
  await p.locator('#dismiss').tap();
  await p.locator('#overlay').waitFor({state:'hidden'});
}

async function endings(code,other){
  // The second pair allows an actual cut between live matches. Neither focus
  // changes nor this client's overlays alter the two students' live arenas.
  const a=await join(code,'여울'),b=await join(code,'다온');
  await act(h,'start').click();await act(p,'rankAnswer').waitFor();
  await advance(h);await act(p,'enhance').waitFor();
  const classes=['gravity','muhahan','mace','blade'];
  const pages=[p,other,a,b];
  for(const [i,player] of [...room.students.values()].entries()){
    const ball=player.inventory.slots[0],revision=ball.revision+1;
    Object.assign(ball,signaturePreset(classes[i],i<2?15:14,'abc','a'),{revision});
  }
  room.ranking.version++;
  await advance(h);
  for(const page of pages)await act(page,'queue').tap();
  await until(()=>room.ranking.active.size===2,'two matches');
  const ids=[...room.ranking.active.keys()];
  report.broadcast=[];
  for(const [i,id] of ids.entries()){
    const width=i?1920:1280,height=i?1080:720;
    await h.setViewportSize({width,height});
    const button=h.locator('[data-live-selector] [data-value="'+id+'"]');
    await probe(h,button,'rank-watch');
    await button.click();
    await until(()=>room.teacher.focus===id,'manual switch');
    await h.locator('.ct-window canvas:visible').waitFor();
    await h.waitForTimeout(i?360:1350);
    assert.equal(room.teacher.focus,id);
    assert.equal(room.frame(room.teacher).arenas[0].id,id);
    for(const page of pages){
      const player=room.students.get(page.packet.me.id);
      assert.equal(room.frame(player).arenas[0].id,player.currentMatch);
    }
    const active=room.ranking.active.get(id);
    report.broadcast.push({width,height,classes:active.builds.map(x=>x.classId),tick:active.arena.tick});
    await shot(h,'teacher-cast-'+width);
  }
  await act(h,'endRanking').click();await h.locator('dialog[open] [value=ok]').click();
  await until(()=>room.phase==='RESULTS','complete both matches',76000);
  assert.equal(room.ranking.finalStandings.length,4);
  assert.equal(await act(p,'reviewHidden').count(),0);
  assert.equal(await act(other,'reviewHidden').count(),0);

  // This is a UI fixture, not part of a win-rate sample. Use the first
  // time decision in ascending seed order with the default Lv.1 pair.
  const {createCompetition,stepCompetition}=await import('../packages/sim/index.js');
  const builds=[{...signaturePreset('mace',0),id:'practice-me',name:'내 공'},
    {...signaturePreset('blade',0),id:'practice-cpu-1',name:'상대 공'}];
  let seed=1,outcome;
  for(;seed<=64;seed++){
    const competition=createCompetition(builds,'tournament',seed,'practice-'+seed);
    while(!competition.done)stepCompetition(competition);
    outcome=competition.active[0].outcome;
    if(outcome.reason==='decision_time')break;
  }
  assert.equal(outcome.reason,'decision_time');
  const lab=await make({width:390,height:844});
  await lab.locator('[data-open=practice]:visible').first().tap();
  await act(lab,'openLab').tap();
  const setting=key=>lab.locator('[data-practice-setting="'+key+'"]');
  await lab.locator('.lab-settings summary').tap();
  for(const side of ['left','right'])await setting(side+'Level').selectOption('0');
  await setting('useSeed').click();
  await setting('labSeed').fill(String(seed));await setting('labSeed').blur();
  await act(lab,'labBattle').tap();
  await setting('speed').selectOption('4');
  const verdict=lab.locator('[data-verdict]');
  await verdict.waitFor({timeout:85000});
  const title=await verdict.innerText(),scene=await lab.locator('[data-verdict]+p').innerText();
  assert.equal(title,'시간 판정 '+(outcome.winnerId==='practice-me'?'승리':'패배'));
  assert.match(scene,/우위|순서/);
  await lab.locator('[data-result-seed="'+seed+'"]').waitFor({state:'attached'});
  report.decision={seed,title,scene,rule:outcome.tieRule};
  await shot(lab,'decision');
  await lab.locator('.practice-result .clarity-log summary').tap();
  await shot(lab,'decision-details');
}

try{
 if(practiceOnly)await practiceSlots();
 else {
 h=await make({width:1280,height:720});
 await h.locator('[data-open=create]').click();await h.locator('[name=password]').fill(password);
 await h.locator('.entry-form [type=submit]').click();await until(()=>h.packet?.room.code,'created');
 const code=h.packet.room.code;room=app.rooms.get(code);

  p=await join(code,'나래');
  const other=await join(code,'하늘');
  if(endingOnly)await endings(code,other);
  else await growth(other);
  async function growth(other){
    const [student,peer]=room.students.values();
    const first=()=>student.inventory.slots[0];
    const sent=cmd=>p.sent.filter(x=>x===cmd).length;
    const tap=(cmd,v)=>act(p,cmd,v).tap();
    const study=async(key)=>{
      for(const [width,height] of [[1280,720],[1920,1080]]){
        await h.setViewportSize({width,height});
        await h.evaluate(()=>window.scrollTo(0,0));
        const action=key==='live'?'endRanking':key==='lobby'?'start':'advance';
        await probe(h,act(h,action),'teacher-'+key);
        await shot(h,'teacher-'+key+'-'+width);
      }
    };
    const fund=async(i,lv,tickets,safety=false,player=student,job='mace')=>{
      const {inventory:inv}=player,ball=inv.slots[i],revision=ball.revision+1;
      Object.assign(ball,signaturePreset(job,lv-1),{revision});
      inv.tickets=tickets;
      for(const x of inv.slots)if(x)x.safeguardUsed=safety;
      inv.safeguardUsed=safety;
      room.ranking.version++;
      const page=player===student?p:other;
      await until(()=>page.packet.me.inventory?.slots[i]?.revision===revision&&page.packet.me.inventory.tickets===tickets,'fresh view');
    };
    await study('lobby');
    await act(h,'start').click();await act(p,'rankAnswer').waitFor();
    const q=student.rankingQuestion;
    await tap('rankAnswer',q.answers.find(a=>a.id!==q.correctAnswer.id).id);
    await act(p,'rankNext').waitFor();
    for(const size of sizes){
      await resize(p,size);await p.evaluate(()=>window.scrollTo(0,0));
      await probe(p,act(p,'rankNext'),'wrong-next');
      assert.equal(await p.locator('.sf-answer b').count(),2);
      await shot(p,'quiz-'+size.join('x'));
    }
    await resize(p,sizes[1]);await tap('rankNext');
    for(const delay of [460,530]){
      const prior=student.rankingQuestion.attemptId,count=sent('answer');
      await tap('rankAnswer',student.rankingQuestion.correctAnswer.id);
      await act(p,'rankNext').waitFor();
      const box=await act(p,'rankNext').boundingBox();
      await p.waitForTimeout(delay);
      await p.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
      await p.waitForTimeout(420);
      const next=await p.locator('.clear-quiz').getAttribute('data-question-key');
      assert.notEqual(next,prior);
      assert.equal(next,student.rankingQuestion.attemptId);
      assert.equal(sent('answer'),count+1);
    }
    assert.equal(student.inventory.tickets,14);
    report.lateTaps={ms:[460,530],answerCount:sent('answer'),tickets:student.inventory.tickets};
    await advance(h);await act(p,'enhance').waitFor();
    assert.equal(await p.locator('.rank-battle-selection').count(),0);
    await p.locator('.entry-badge').waitFor();
    await shot(p,'one');
    room.signatureDraw=()=>.1;
    await tap('enhance');await p.locator('[data-decision=class]').waitFor();
    assert.equal(await p.locator('.entry-badge').count(),0);
    const jobs=p.locator('.sig-classes button');
    assert.equal(await jobs.count(),12);
    for(const size of sizes){
      await resize(p,size);await p.evaluate(()=>window.scrollTo(0,0));
      const grid=await jobs.evaluateAll(all=>['left','top'].map(key=>new Set(all.map(b=>Math.round(b.getBoundingClientRect()[key]))).size));
      assert.deepEqual(grid,[3,4]);
      for(let i=9;i<12;i++)await probe(p,jobs.nth(i),'row4-'+i);
      await probe(p,act(p,'sigConfirm'),'confirm');
      await shot(p,'class-'+size.join('x'));
    }
    await resize(p,sizes[0]);
    await tap('sigPreview','mace');await tap('sigConfirm');
    await until(()=>first().classLocked,'selected job');
    await fund(0,19,5,true);
    await act(p,'askRisk').waitFor();
    assert.match(await p.locator('.sig-short').textContent(),/정답 2개면 보호 가능[\s\S]*현재 공으로 출전 가능/);
    assert.equal(await act(p,'protectedEnhance').isDisabled(),true);
    await shot(p,'short');
    await tap('askRisk');
    await probe(p,act(p,'cancelRisk'),'cancel-risk');
    await probe(p,act(p,'riskPay'),'confirm-risk');
    assert.match(await act(p,'riskPay').innerText(),/3장/);
    await shot(p,'risk');
    await tap('cancelRisk');
    await tap('askRisk');
    await until(()=>p.locator('.sig-risk').isVisible(),'confirm');
    student.inventory.tickets=4;room.ranking.version++;
    await act(p,'askRisk').waitFor();
    assert.equal(sent('enhance'),1);
    await tap('askRisk');room.signatureDraw=()=>.99;
    await tap('riskPay');
    await until(()=>student.inventory.tickets===1&&first().level===1,'paid and dropped');
    await act(p,'enhance').waitFor();
    assert.equal(sent('enhance'),2);
    report.risk='cancel, stale wallet, confirm 3, Lv.19 → 2';
    await study('forge');
    await resize(p,sizes[1]);
    for(const lv of [16,20]){
      const slot=lv===16?0:1,job=lv===16?'gomu_pirate':'muhahan',cost=lv===16?5:8;
      if(slot){
        await tap('createBall',1);
        await until(()=>student.inventory.growSlotId===1,'second');
        await act(p,'selectBattleSlot','1').waitFor();
        await tap('selectBattleSlot','1');
        await until(()=>student.inventory.battleSlotId===1,'switch');
        await tap('selectSlot','0');await until(()=>student.inventory.growSlotId===0,'independent');
        assert.equal(student.inventory.battleSlotId,1);
        await tap('selectSlot','1');await until(()=>student.inventory.growSlotId===1,'grow second');
      }
      await fund(slot,lv-1,10,true);
      const draws=[0,.029999,lv===16 ? .6 : .8];
      room.signatureDraw=()=>draws.shift();
      const safe=act(p,'protectedEnhance');
      await safe.waitFor();
      assert.match(await safe.innerText(),new RegExp(cost+'장'));
      await probe(p,safe,'protect-'+lv);
      await p.evaluate(()=>{
        Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await safe.tap();
      const receipt=p.locator('[data-result-id]');
      await receipt.waitFor();
      assert.match(await receipt.innerText(),/강화 성공/);
      assert.equal(p.packet.me.inventory.slots[slot].hiddenOffer,null);
      await shot(p,'lv'+lv+'-receipt');
      await p.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
      const then=Date.now();
      await p.locator('[data-decision="hidden-offer"]').waitFor();
      assert.ok(Date.now()-then>=700);
      assert.equal(p.packet.me.inventory.slots[slot].hiddenOffer.classId,job);
      await probe(p,act(p,'hidden','yes'),'accept-'+lv);
      await shot(p,'lv'+lv+'-hidden');
      if(lv===16){
        const offer=p.packet.me.inventory.slots[slot].hiddenOffer.offerId;
        await p.reload();await act(p,'hidden','yes').waitFor();
        assert.equal(p.packet.me.inventory.slots[slot].hiddenOffer.offerId,offer);
        assert.equal(p.packet.me.inventory.slots[slot].hiddenOffer.classId,job);
      }
      await tap('hidden','yes');
      const mode=lv===16?'awakening':'finisher';
      await p.locator('[data-decision='+mode+']').waitFor();
      assert.equal(await p.locator('[data-action=sigPreview]').count(),lv===16?2:3);
      await tap('sigPreview','b');
      await probe(p,act(p,'sigConfirm'),'confirm-'+lv);
      await shot(p,'lv'+lv+'-'+mode);
      await tap('sigConfirm');
      await until(()=>!student.inventory.slots[slot].pendingChoice,'choice '+lv);
      assert.equal(student.inventory.slots[slot].classId,job);
      assert.equal(student.inventory.tickets,10-cost);
      report['level'+lv]={job,cost,mode};
    }
    await shot(p,'two');
    await fund(0,20,10,false,peer,'blade');
    await advance(h);
    await act(p,'queue').waitFor();
    assert.match(await act(p,'standings').innerText(),/^배치 [12]위/);
    await shot(p,'placement');
    await study('live');
    await tap('rankTab','forge');await tap('selectSlot','0');
    await until(()=>student.inventory.growSlotId===0,'forge slot');
    const short=p.locator('.sig-short');
    await short.waitFor();
    assert.match(await short.textContent(),/정답 2개면 보호 가능/);
    assert.ok((await short.boundingBox()).y<(await act(p,'protectedEnhance').boundingBox()).y);
    await shot(p,'active-short');
    await short.locator('[data-action=rankTab]').tap();
    await act(p,'rankAnswer').waitFor();
    await tap('rankTab','live');
    await probe(p,act(p,'queue'),'queue');await tap('queue');
    await probe(p,act(p,'cancelQueue'),'cancel');await tap('cancelQueue');
    await act(p,'queue').waitFor();
    assert.equal(sent('cancelQueue'),1);
    assert.match(await act(p,'standings').innerText(),/^배치 /);
    await tap('queue');await act(p,'cancelQueue').waitFor();
    await tap('standings');
    const panel=p.locator('dialog[open] [data-mobile-standings]');
    await panel.waitFor();
    await act(other,'queue').tap();
    await panel.waitFor({state:'hidden'});
    await p.locator('.cp-fighting').waitFor();
    const match=[...room.ranking.active.values()][0],entry=match.builds.find(b=>b.id===student.id);
    assert.equal(entry.level,19);
    assert.equal(entry.classId,'muhahan');
    assert.equal(entry.slotId,1);
    report.entry=[entry.slotId,entry.classId,entry.level+1];
    await p.waitForTimeout(1100);await shot(p,'live');
    await p.locator('.cp-result').waitFor({timeout:75000});
    await other.locator('.cp-result').waitFor({timeout:75000});
    await shot(p,'match');
    assert.match(await act(p,'standings').innerText(),/^내 순위 [12]위/);
    const result=p.packet.me.recentMatches[0];
    report.match={reason:result.reasonCode,top:result.clarity.top.length,recent:result.clarity.recent.length};
    const loser=result.result==='loss'?p:other;
    await loser.locator('[data-live-entry] [data-action=rankTab][data-value=forge]').tap();
    await loser.locator('.sig-forge').waitFor();
    await act(loser,'rankTab','live').tap();
    await p.locator('.cp-result .clarity-log summary').tap();
    await shot(p,'details');
    await p.locator('.cp-result .clarity-log summary').tap();
    await probe(p,act(p,'retryMatch'),'retry');await tap('retryMatch');
    await act(p,'cancelQueue').waitFor();await tap('cancelQueue');
    await act(p,'retryMatch').waitFor();
    await tap('battlePicker');await tap('selectBattleSlot','0');
    await until(()=>student.inventory.battleSlotId===0,'different entry');
    await tap('rankTab','history');
    await tap('retryMatch');await p.locator('.rank-battle-picks').waitFor();
    assert.equal(sent('queue'),3);
    report.commands=Object.fromEntries(['answer','ackForge','enhance','hidden','chooseAwakening','chooseAugment','queue','cancelQueue'].map(k=>[k,sent(k)]));
    assert.deepEqual(Object.values(report.commands),[3,4,4,2,1,1,3,2]);
    await act(h,'endRanking').click();await h.locator('dialog[open] [value=ok]').click();
    await p.locator('.ct-results').waitFor();
    await p.reload();await p.locator('.ct-results').waitFor();
    assert.equal(await act(other,'reviewHidden').count(),0);
    assert.equal(await act(h,'reviewHidden').count(),0);
    assert.deepEqual(p.packet.me.acceptedHidden.slice().sort(),['gomu_pirate','muhahan']);
    await probe(p,act(p,'reviewHidden'),'accepted-only');
    await shot(p,'final');
    const saved={tickets:student.inventory.tickets,rating:student.rating,builds:structuredClone(student.inventory.slots)};
    await tap('reviewHidden');
    const setting=p.locator('[data-practice-setting=left]');
    await setting.waitFor({state:'attached'});
    const options=await setting.locator('option').evaluateAll(rows=>rows.map(x=>x.value));
    report.review=options.filter(id=>SIGNATURE_HIDDEN_CLASSES.includes(id)).sort();
    assert.deepEqual(report.review,['gomu_pirate','muhahan']);
    await shot(p,'lab');
    await tap('labBattle');
    await p.locator('[data-practice-setting=speed]').selectOption('4');
    await p.locator('[data-verdict]').waitFor({timeout:80000});
    await p.locator('.practice-result .clarity-log summary').tap();
    await shot(p,'lab-end');
    assert.deepEqual({tickets:student.inventory.tickets,rating:student.rating,builds:student.inventory.slots},saved);
    await act(h,'rematch').click();
    await until(()=>p.packet.room.phase==='LOBBY','rematch');
    await p.locator('#overlay').waitFor({state:'hidden'});
    assert.equal(p.packet.me.acceptedHidden,undefined);
  }
 }
  assert.deepEqual(report.errors,[]);
  report.status='PASS';
  console.log(report.status,report.buttons.length,practiceOnly?report.practice:endingOnly?report.decision:{commands:report.commands,match:report.match,review:report.review});
}catch(error){
  report.status='FAIL';
  console.error(error.stack?.slice(0,840),p?.packet?.room?.phase,report.errors.slice(-5),h?.sent.slice(-6),p?.sent.slice(-8));
  await p?.screenshot({path:'artifacts/v34-results/growth-fail.png'}).catch(()=>{});
  await h?.screenshot({path:'artifacts/v34-results/growth-host.png'}).catch(()=>{});
  process.exitCode=1;
}finally{
  await writeFile(out+(practiceOnly?'practice.json':endingOnly?'ending.json':'report.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();await app.close();
}
