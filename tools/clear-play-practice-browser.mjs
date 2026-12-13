// Reproduction: unpack an unmodified v3.3.0 into artifacts/v331-base, then
// run once with --before and again without it from the repository root.
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
const before=process.argv.includes('--before');
const build=before?'before':'after';
const out='docs/evidence-v3.3.1/practice';
await mkdir(out,{recursive:true});
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const {createGameServer}=await import(before?'../artifacts/v331-base/apps/server/index.js':'../apps/server/index.js');
const browser=await chromium.launch();
const app=createGameServer({password:'local-ui-only',production:false,origins:[]});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const origin='http://127.0.0.1:'+app.server.address().port;
const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
p.setDefaultTimeout(12000);
const stats={build,browser:browser.version(),loopback:true,errors:[],fights:[],touch:[]};
const find=s=>p.locator(s).first();
const act=key=>find('#overlay [data-action="'+key+'"]');
const setting=key=>find('#overlay [data-practice-setting="'+key+'"]');
const snap=async name=>{
  await p.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('dialog[open] img')].filter(x=>x.getBoundingClientRect().height).map(x=>x.decode().catch(()=>{})));
  });
  await p.screenshot({path:out+'/'+build+'-'+name+'.png',animations:'disabled'});
};
p.on('pageerror',e=>{stats.errors.push(e.message);console.error(e.stack||e.message);});
p.on('response',r=>{if(/\.js\b/.test(r.url())&&r.status()>=400)console.error('module',r.status(),r.url());});
async function inspect(node,title,assertFit=true){
  await node.waitFor();
  const r=await node.evaluate(el=>{
    const {x,y,left,right,top,bottom,width,height}=el.getBoundingClientRect();
    const pts=[[x+width/2,y+height/2],[left+5,top+5],[left+5,bottom-5],[right-5,top+5],[right-5,bottom-5]];
    return {x:Math.round(x),y:Math.round(y),w:Math.round(width),h:Math.round(height),
      visible:left>=0&&right<=innerWidth&&top>=0&&bottom<=innerHeight,
      hits:pts.filter(([a,b])=>el.contains(document.elementFromPoint(a,b))).length};
  });
  stats.touch.push({title,wViewport:p.viewportSize().width,hViewport:p.viewportSize().height,...r});
  if(assertFit)assert(r.visible&&r.hits===5,title+' '+JSON.stringify(r));
  return r;
}
async function tap(node,title){
  await inspect(node,title);
  const count=await p.evaluate(()=>window.practiceClicks);
  await node.tap();
  assert.equal(await p.evaluate(()=>window.practiceClicks),count+1,title+' transmitted once');
}
async function start(){
  await find('[data-open=practice]:visible').tap();
  await act('openLab').waitFor();
}
async function close(){
  await tap(find('#dismiss'),'exit');
  await p.waitForFunction(()=>!document.querySelector('dialog[open]'));
}
async function fight(action){
  await act(action).tap();
  await setting('speed').selectOption('4');
  await act('rematchPractice').waitFor({timeout:90000});
  const r=await p.locator('.practice-result').evaluate(el=>{
    const seedLabel=el.querySelector('[data-result-seed]');
    if(!seedLabel)return {text:el.innerText,rows:document.querySelector('.sf-table-wrap tbody').innerText};
    return {seed:+seedLabel.dataset.resultSeed,summary:el.querySelector('[data-verdict]').innerText,
      damage:el.querySelector('.practice-pair').innerText,move:el.querySelector('.practice-move')?.innerText,
      tick:+seedLabel.innerText.match(/(\d+)틱/)[1]};
  });
  console.log(action,r);
  stats.fights.push(r);
  return r;
}
async function reproduce(){
  await start();
  await act('beginGrowth').tap();
  await act('growthAnswer').waitFor();
  const quiz=await find('#dialog-content').innerText();
  stats.quizNoise=quiz.includes('첫 강화 중')&&quiz.includes('CPU');
  assert(stats.quizNoise);
  await snap('quiz');
  await find('#dismiss').tap();
  await start();
  await act('openLab').tap();
  const r=await inspect(act('labBattle'),'start',false);
  assert(!r.visible||r.hits<5);
  await snap('lab');
  for(const action of ['labBattle','rematchPractice','rematchPractice'])await fight(action);
  assert.deepEqual(stats.fights[0],stats.fights[1]);
  assert.deepEqual(stats.fights[0],stats.fights[2]);
  await snap('results');
}
async function verify(){
  await start();
  await act('openLab').tap();
  const sizes=[[390,844],[360,640],[360,740],[412,915],[844,390]];
  for(const [width,height] of sizes){
    await p.setViewportSize({width,height});
    await inspect(act('labBattle'),'lab');
    await inspect(find('#dismiss'),'lab exit');
    assert.equal(await act('labBattle').innerText(),'추천 조합으로 시작');
    assert.equal(await setting('left').isVisible(),false);
    if(width===390)await snap('lab');
  }
  await p.setViewportSize({width:390,height:844});
  const first=await fight('labBattle');
  await snap('results');
  await inspect(act('rematchPractice'),'rematch');
  const second=await fight('rematchPractice'),third=await fight('rematchPractice');
  assert.notEqual(second.seed,first.seed);
  assert.notEqual(third.seed,second.seed);
  for(const r of [first,second,third])assert(r.move&&!/기술 적중|기타 피해/.test(r.move));
  await act('openLab').tap();
  await tap(find('.lab-settings summary'),'advanced');
  assert(!await setting('useSeed').isChecked());
  await setting('useSeed').check();
  await setting('labSeed').fill(String(first.seed));
  const repeat=await fight('labBattle');
  assert.deepEqual(repeat,first);
  await act('openLab').tap();
  await find('.lab-settings summary').tap();
  const side=find('[data-side=left]');
  const beforeJob=await side.innerText();
  await setting('leftLevel').selectOption('19');
  await setting('left').selectOption('seed');
  await setting('left16').selectOption('b');
  await setting('left20').selectOption('c');
  const changed=await side.innerText();
  assert.notEqual(beforeJob,changed);
  assert(/Lv\.20/.test(changed)&&/C/.test(changed));
  await find('.lab-settings summary').tap();
  await snap('change');
  await act('labReplay').tap();
  const replay='dialog[open].sf-replay-dialog';
  const seek=find(replay+' [data-replay-seek]');
  await seek.waitFor();
  assert.equal(Number(await seek.getAttribute('max')),first.tick);
  assert((await find(replay+' .sf-note').innerText()).includes(String(first.seed)));
  assert(!/Lv\.20/.test(await find(replay+' .replay-lineup').innerText()));
  await seek.evaluate(el=>{el.value=el.max;el.dispatchEvent(new Event('input'));});
  await p.waitForTimeout(400);
  assert.equal(Number(await seek.inputValue()),first.tick);
  const detail=await find(replay+' [data-replay-events]').textContent();
  assert(!/기타 피해|기술 적중/.test(detail));
  assert(detail.includes(first.move.split(/ \d+회/)[0]));
  await snap('replay');
  await find(replay+' [value=close]').tap();
  await p.locator(replay).waitFor({state:'detached'});
  assert.equal(await side.innerText(),changed);
  stats.immutableReplay={seed:first.seed,ticks:first.tick,priorBuild:beforeJob,nextBuild:changed};
  await close();
  for(const [width,height] of sizes){
    await p.setViewportSize({width,height});
    await start();
    await act('beginGrowth').tap();
    await act('growthAnswer').waitFor();
    const quiz=await find('#dialog-content').innerText();
    assert(!/CPU|첫 강화|대결/.test(quiz));
    if(width===390)await snap('quiz');
    const answers=p.locator('#overlay .sf-answer');
    const key=()=>find('[data-question-key]').getAttribute('data-question-key');
    const correctIndex=()=>p.evaluate(async()=>{
      const {DEFAULT_PRACTICE_QUESTIONS}=await import('/packages/content/default-quiz.js');
      const q=DEFAULT_PRACTICE_QUESTIONS.find(q=>q[0]===document.querySelector('#overlay .quiz-word h3').textContent);
      return Array.from(document.querySelectorAll('#overlay .sf-answer')).findIndex(el=>el.children[1].textContent===q[1][q[2]]);
    });
    for(let i=0;i<4;i++)await inspect(answers.nth(i),'answer '+i);
    const i=await correctIndex();
    assert(i>=0);
    const current=await key();
    await tap(answers.nth((i+1)%4),'wrong');
    await p.waitForTimeout(575);
    assert.equal(await key(),current);
    await tap(act('growthQuestion'),'next');
    const next=await key();
    assert.notEqual(next,current);
    await tap(answers.nth(await correctIndex()),'correct');
    await p.waitForFunction(k=>document.querySelector('[data-question-key]')?.dataset.questionKey!==k,next);
    assert((await find('.clear-quiz header').innerText()).includes('강화권 12장'));
    await close();
  }
}
async function verifyClose(){
  await p.evaluate(async()=>{
    const timers=new Set(),frames=new Set(),timeouts=new Set();
    const {requestAnimationFrame:request,cancelAnimationFrame:cancel,
      setTimeout:after,clearTimeout:clear,setInterval:every,clearInterval:stop}=window;
    window.requestAnimationFrame=fn=>{const id=request(t=>{frames.delete(id);fn(t);});frames.add(id);return id;};
    window.cancelAnimationFrame=id=>{frames.delete(id);cancel(id);};
    window.setTimeout=(fn,ms,...args)=>{const id=after(()=>{timeouts.delete(id);fn(...args);},ms);timeouts.add(id);return id;};
    window.clearTimeout=id=>{timeouts.delete(id);clear(id);};
    window.setInterval=(...args)=>{const id=every(...args);timers.add(id);return id;};
    window.clearInterval=id=>{timers.delete(id);stop(id);};
    const audio=await import('/game-audio.js');
    window.resources=()=>({intervals:timers.size,frames:frames.size,timeouts:timeouts.size,voices:audio.audioDiagnostics().voices});
    localStorage.setItem('ballforge-prefs',JSON.stringify({sound:true}));
    // Deliberately collide consecutive seed draws. This separate test never
    // influences the three unmodified default fights.
    Math.random=()=>.25;
  });
  await start();
  await act('openLab').tap();
  await act('labBattle').tap();
  await setting('speed').selectOption('4');
  await act('rematchPractice').waitFor({timeout:90000});
  const fixedDraw=Number(await find('[data-result-seed]').getAttribute('data-result-seed'));
  await act('rematchPractice').tap();
  const next=await find('.practice-live-toolbar p').innerText();
  assert.notEqual(next,'시드 '+fixedDraw);
  await p.waitForTimeout(1200);
  const active=await p.evaluate(()=>window.resources());
  assert(active.intervals>=1&&active.frames>=1);
  await close();
  await p.waitForTimeout(500);
  const ended=await p.evaluate(()=>window.resources());
  stats.cleanup={active,ended,collision:{fixedDraw,next}};
  console.log('Disposal',stats.cleanup);
  assert.deepEqual(ended,{intervals:0,frames:0,timeouts:0,voices:0});
}
async function verifyGrowth(){
  await p.setViewportSize({width:360,height:640});
  await p.clock.install();
  await p.reload();
  await start();
  // Install the same lesson draw only for the first enhancement fixture.
  // Restore the browser RNG before generating a CPU opponent and duel seed.
  await p.evaluate(()=>{window.oldDraw=Math.random;Math.random=()=>.25;});
  await act('beginGrowth').tap();
  await p.evaluate(()=>{Math.random=window.oldDraw;delete window.oldDraw;});
  await act('growthAnswer').waitFor();
  await p.clock.fastForward(60500);
  await tap(act('enhance'),'first enhancement');
  const last=p.locator('#overlay [data-decision=class] [data-action=sigPreview]').last();
  await last.waitFor();
  await snap('choose');
  await tap(last,'last job');
  if(process.argv.includes('--choices')){
    for(const [width,height] of [[360,640],[360,740],[390,844],[412,915],[844,390]]){
      await p.setViewportSize({width,height});
      for(const node of [last,act('sigConfirm'),find('#dismiss')])await inspect(node,'job controls');
      if(width===844)await snap('choose-landscape');
    }
    await close();
    return;
  }
  await tap(act('sigConfirm'),'confirm choice');
  await find('#overlay .sig-current').waitFor();
  const name=await find('#overlay .sig-current h3').innerText();
  const wallet=await find('#overlay .sig-wallet').innerText();
  await snap('forge');
  await p.clock.fastForward(60500);
  await act('growthBattle').waitFor();
  assert((await find('#overlay .rank-entry h4').innerText()).includes(name));
  await tap(act('growthBattle'),'CPU duel');
  const canvas=find('.practice-broadcast canvas:visible');
  await canvas.waitFor();
  await find('[data-action=growthTab][data-value=forge]').tap();
  await find('.sig-bench').waitFor();
  assert.match(await find('.sig-bench').innerText(),/출전 중/);
  await find('[data-action=growthTab][data-value=battle]').tap();
  await canvas.waitFor();
  await find('#overlay [data-verdict]').waitFor({timeout:105000});
  await snap('cpu');
  const attack=await find('#overlay .practice-move').innerText();
  assert(attack&&!/기술 적중|기타 피해/.test(attack));
  await find('[data-action=growthTab][data-value=forge]').tap();
  assert.equal(await find('#overlay .sig-wallet').innerText(),wallet);
  assert.equal(await find('#overlay .sig-current h3').innerText(),name);
  stats.growth={name,wallet,attack};
  await close();
}

try{
  await p.addInitScript(()=>{
    window.practiceClicks=0;
    document.addEventListener('click',e=>{if(e.target.closest('dialog button,dialog summary'))window.practiceClicks++;},true);
  });
  await p.goto(origin);
  if(process.argv.includes('--choices'))await verifyGrowth();
  else if(before)await reproduce();
  else {await verify();await verifyClose();await verifyGrowth();}
  assert.deepEqual(stats.errors,[]);
  await writeFile(out+'/'+(process.argv.includes('--choices')?'choices':build)+'.json',JSON.stringify(stats,null,2)+'\n');
  console.log(build,'PASS',stats.touch.length);
}catch(e){
  console.error('Screen:',(await p.locator('body').innerText()).slice(-440));
  await p.screenshot({path:'artifacts/clear-play-practice-failure.png'});
  throw e;
}finally{await browser.close();await app.close();}
