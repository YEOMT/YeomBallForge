// Local browser fixtures. See docs/v3.16.1.md for the full WebSocket rehearsal.
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createGameServer} from '../apps/server/index.js';

const output=process.argv[2]||'artifacts/classroom3161';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const server=createGameServer({production:false,origins:[]});
await mkdir(output,{recursive:true});
server.server.listen(0,'127.0.0.1');await once(server.server,'listening');
const base='http://127.0.0.1:'+server.server.address().port+'/';
const errors=[],results=[];
try{
  for(const [width,height] of [[390,844],[360,800],[768,1024],[1024,768],[1280,800],[1366,768],[844,390]]){
    const p=await browser.newPage({viewport:{width,height},hasTouch:true});
    p.setDefaultTimeout(4800);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,160));});
    await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
    await p.goto(base);
    const shot=name=>p.screenshot({path:output+'/'+name+'-'+width+'.png',animations:'disabled'});
    await p.evaluate(async()=>{
      const {SessionUI}=await import('./session.js');
      const {signaturePreset}=await import('./packages/content/signature-build.js');
      const mount=document.querySelector('#session');
      document.querySelector('#home').hidden=true;mount.hidden=false;
      const ui=window.ui=new SessionUI({mount,wsUrl:'ws://127.0.0.1'});
      const b={...signaturePreset('sig_pure_basic',1),slotId:0,instanceId:'s0',generation:1};
      const players=Array.from({length:30},(_,i)=>({id:'p'+i,name:i>=28?'달빛':'학생'+(i+1),connected:true,
        rank:i+1,leagueScore:1210-i*4,rating:1200-i*4,activityPoints:10,
        status:'ready',challengeable:i!==0,entryBall:{classId:i%2?'crimson':'sig_pure_basic',ballName:i%2?'불꽃볼':'기본볼',level:1}}));
      ui.serverOffset=0;ui.connection={ready:true};ui.teacher=false;ui.options.reduced=true;
      ui.room={phase:'QUIZ',runId:'run',phaseRevision:1,settings:{mode:'ranking',partyMode:'solo'},
        code:'101010',players,serverTime:Date.now(),deadline:Date.now()+35000,remainingMs:35000,announcements:[],ranking:{standings:players.slice()}};
      ui.me={...players[0],role:'student',inventory:{tickets:99,slots:[b,null],growSlotId:0,battleSlotId:0},
        initialRank:1,initialRating:1200,initialQuestionCount:50,quizStreak:9,
        question:{id:'quiz',attemptId:'q1',text:'What does “discovery” mean?',
          answers:['기억','이동','발견','자연'].map((text,i)=>({text,id:String(i+1)}))}};
      window.commands=[];
      ui.cmd=async(type,fields)=>{commands.push({type,...fields});};
      ui.attach();
      window.announce=number=>{
        ui.room.announcements=Array.from({length:number},(_,i)=>({id:'n'+i,name:'달빛'+i,kind:'hidden',tier:14,ballName:'슬롯볼'}));
        ui.render();
      };
      await document.fonts.ready;
    });
    const answer=p.locator('[data-action=rankAnswer][data-value="3"]');
    async function during(el,change){
      await el.scrollIntoViewIfNeeded();
      const b=await el.boundingBox();
      await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await p.mouse.down();
      await p.evaluate(change);
      const a=await el.boundingBox();
      await p.mouse.up();
      return Math.max(...Object.keys(b).map(k=>Math.abs(b[k]-a[k])));
    }
    await shot('quiz');
    const shift=await during(answer,()=>{ui.me.inventory.tickets=100;announce(3);});
    await shot('news');
    assert.ok(shift<=1,'answer moved '+shift);
    assert.deepEqual(await p.evaluate(()=>commands.map(c=>c.answerId)),['3']);
    await during(answer,()=>{ui.me.question={...ui.me.question,attemptId:'q2'};ui.render();});
    await during(answer,()=>{ui.room.paused=true;ui.render();ui.room.paused=false;ui.render();});
    assert.equal(await p.evaluate(()=>commands.length),1);
    await answer.focus();await p.keyboard.press('Space');
    assert.equal(await p.evaluate(()=>commands.at(-1).attemptId),'q2');
    await p.evaluate(()=>{
      announce(13);ui.me.question.text='This is a long paragraph with several sentences. '.repeat(24);
      ui.me.question.attemptId='q3';
      ui.me.question.answers.forEach(a=>a.text='매우 긴 선택지의 마지막 단어까지 확인 '.repeat(5)+a.id);
      ui.render();
    });
    assert.equal(await p.locator('[data-action=classNews] b').textContent(),'9+');
    const fourth=p.locator('[data-action=rankAnswer]').last();
    await fourth.scrollIntoViewIfNeeded();
    await fourth.tap();
    assert.equal(await p.evaluate(()=>commands.at(-1).answerId),'4');
    await p.evaluate(()=>{
      ui.room.phase='ACTIVE';ui.room.phaseRevision++;ui.render();
      ui.ranking.tab='forge';ui.render();
      ui.ranking.initialAnnouncementUntil=Date.now()+5000;ui.render();
    });
    const forge=p.locator('[data-action=enhance]');
    const forgeShift=await during(forge,()=>{ui.ranking.initialAnnouncementUntil=0;ui.me.inventory.tickets=9;announce(16);});
    assert.ok(forgeShift<=1,'forge moved '+forgeShift);
    assert.equal(await p.evaluate(()=>commands.filter(c=>c.type==='enhance').length),1);
    await p.evaluate(()=>{
      ui.room.settings.partyMode='duo';
      ui.room.duo={duos:[{id:'1',seats:[ui.me,{id:'p1',name:'짝',level:1,ready:true,online:true,ballName:'기본볼'}]}]};ui.render();
    });
    const partnerShift=await during(forge,()=>{
      Object.assign(ui.room.duo.duos[0].seats[1],{level:19,ballName:'황금회전볼',name:'아주긴이름의파트너'});
      ui.render();
    });
    assert.ok(partnerShift<=1);
    await p.evaluate(()=>{
      ui.room.settings.partyMode='solo';delete ui.room.duo;
      const b=ui.me.inventory.slots[0];window.saved=structuredClone(b);
      Object.assign(b,{level:2,pendingChoice:'augment',revision:b.revision+1});
      ui.render();
    });
    const pick=p.locator('[data-action=sigPreview][data-value=a]');
    await pick.tap();
    const confirm=p.locator('[data-action=sigConfirm]');
    const confirmShift=await during(confirm,()=>announce(17));
    assert.ok(confirmShift<=1);
    assert.equal(await p.evaluate(()=>commands.filter(c=>c.type==='chooseAugment'&&c.pick==='a').length),1);
    await p.evaluate(()=>{
      const b=ui.me.inventory.slots[0];
      Object.assign(b,{level:6,pendingChoice:'hidden-offer',revision:b.revision+1,
        hiddenOffer:{offerId:'h1',candidates:['sig_slot','sig_golden','sig_eclosion'],expiresAt:Date.now()+30000}});
      ui.render();
    });
    const keep=p.locator('[data-action=hidden][data-value=no]');
    await keep.scrollIntoViewIfNeeded();
    // A previous payment hit box is protected for 450 + 400 ms.
    await p.waitForTimeout(900);
    const keepShift=await during(keep,()=>announce(18));
    assert.ok(keepShift<=1);
    assert.equal(await p.evaluate(()=>commands.filter(c=>c.type==='hidden'&&!c.accept&&c.offerId==='h1').length),1);
    await p.evaluate(()=>{ui.me.inventory.slots[0]=saved;ui.render();});

    await p.locator('[data-action=rankTab][data-value=live]').first().tap();
    await shot('ranking');
    const board=p.locator('.challenge-board ol'),last=board.locator('[data-value=p29]');
    await last.scrollIntoViewIfNeeded();
    const top=await board.evaluate(el=>el.scrollTop);
    assert.ok(top>0);
    await p.evaluate(()=>{
      const row=document.querySelector('[data-player=p29]');
      for(let i=0;i<20;i++){
        const list=ui.room.ranking.standings;
        const target=list.find(x=>x.id==='p28');
        target.challengeable=i%2===0;target.status=target.challengeable?'ready':'playing';
        list.unshift(list.pop());list.forEach((p,j)=>{p.rank=j+1;p.leagueScore=1400-j;});
        ui.render();
      }
      if(document.querySelector('[data-player=p29]')!==row)throw Error('row was replaced');
    });
    assert.equal(await board.evaluate(el=>el.scrollTop),top);
    assert.equal(await board.locator('li:last-child>span').textContent(),'30');
    assert.equal(await board.locator('[data-value=p28]').isDisabled(),true);
    await shot('last');
    await last.tap();
    assert.deepEqual(await p.evaluate(()=>commands.filter(c=>c.type==='challenge').map(c=>c.targetId)),['p29']);
    await p.locator('[data-action=rankTab][data-value=quiz]').first().tap();
    await p.locator('[data-action=rankTab][data-value=live]').first().tap();
    assert.equal(await board.evaluate(el=>el.scrollTop),top);
    await p.locator('.challenge-board [type=search]').fill('달빛');
    assert.equal(await board.locator('li').count(),2);
    await p.locator('.challenge-board [type=checkbox]').check();
    assert.equal(await board.locator('li').count(),1);
    await p.locator('[data-action=fieldGuide]').tap();
    const guide=p.locator('#session .art-shelf');
    assert.equal(await guide.locator('.is-secret').count(),10);
    await guide.locator('[data-element=nature]').tap();
    assert.equal(await guide.locator('.is-secret').count(),0);
    assert.equal(await guide.locator('[data-guide-job=sig_eclosion]').count(),0);
    await guide.locator('[data-stage="20"]').tap();
    await guide.locator('.art-grid img').evaluateAll(images=>Promise.all(images.map(img=>{img.loading='eager';return img.decode();})));
    await shot('guide');
    await guide.locator('[data-guide-job=seed]').tap();
    await p.keyboard.press('Escape');
    assert.ok(await guide.isVisible());
    await p.keyboard.press('Escape');
    await p.locator('[data-action=classNews]').tap();
    assert.equal(await p.locator('.class-news-list li').count(),18);
    assert.equal(await p.locator('[data-action=classNews] b').textContent(),'');
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(width===390&&process.env.PREVIOUS_REPLAY){
      const record=JSON.parse(await readFile(process.env.PREVIOUS_REPLAY,'utf8'));
      assert.equal(record.snapshot.combatVersion,process.env.ARCHIVE_VERSION??'3.16.0');
      await p.keyboard.press('Escape');
      await p.evaluate(async record=>{
        const {openReplay}=await import('./replay-lab.js');
        const d=document.querySelector('#session dialog');
        await openReplay(d,record,{reduced:true});
        if(!d.open||d.querySelector('canvas')?.hidden||d.textContent.includes('재생 불가'))throw Error('old replay');
      },record);
      await shot('v'+record.snapshot.combatVersion.replaceAll('.','')+'-replay');
    }
    const result={width,height,shift,forgeShift,partnerShift,confirmShift,keepShift,top};
    console.log(result);results.push(result);
    await p.close();
  }
  assert.deepEqual(errors,[]);
  await writeFile(output+'/checks.json',JSON.stringify(results,null,2));
}finally{
  if(errors.length)console.error(errors);
  await server.close();await browser.close();
}
