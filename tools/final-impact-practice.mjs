// Run against npm start -- --host 127.0.0.1 --port <PORT>. No external endpoint.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const url='http://127.0.0.1:'+Number(process.argv[2]||3000);
const out=process.env.PRACTICE_OUT||'artifacts/final-impact26-practice';
await mkdir(out,{recursive:true});
const report={errors:[],scenes:[]};
const browser=await chromium.launch({headless:true});
try{
  const health=await (await fetch(url+'/health')).json();
  assert.deepEqual(health,{ok:true,protocol:6});
  for(const reduced of [false,true]){
    const type=reduced?'reduced':'standard';
    const p=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:reduced?'reduce':'no-preference'});
    p.on('pageerror',e=>report.errors.push(e.message));
    p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
    p.setDefaultTimeout(15000);
    await p.goto(url);
    // Observe real end scenes and the text painted by the renderer. Do not
    // control the game's time, winner, damage or animation frames.
    await p.evaluate(async()=>{
      const {ArenaView}=await import('./arena.js');
      const update=ArenaView.prototype.update;
      ArenaView.prototype.update=function(frame){
        const result=update.call(this,frame);
        if(frame.done&&this.finish&&!window.endScene){
          window.endScene={start:this.finish.start,reason:frame.outcome.reason,tick:frame.tick,
            winner:this.finish.winner.name,shatter:this.finish.shatter,reduced:this.options.reduced};
        }
        return result;
      };
      const text=CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText=function(value,...rest){
        const end=window.endScene;
        if(end&&value===end.winner+' 승리')end.titleAt??=Math.round(performance.now()-end.start);
        return text.call(this,value,...rest);
      };
      new MutationObserver(()=>{
        const end=window.endScene;
        if(end&&document.querySelector('.practice-result'))end.releaseMs??=Math.round(performance.now()-end.start);
      }).observe(document.body,{subtree:true,childList:true});
    });
    await p.locator('[data-open=practice]').click();
    await p.locator('[data-action=openLab]').click();
    const field=k=>p.locator('[data-practice-setting="'+k+'"]');
    for(const [side,ball] of [['left','earth-3-mace'],['right','blade-3-blade']]){
      await field(side+'Tier').selectOption('3');
      await field(side).selectOption(ball);
      await field(side+'Trait').selectOption('');
    }
    assert.equal(await field('labSeed').inputValue(),'230001');
    await p.locator('[data-action=labBattle]').click();
    await field('speed').selectOption('4');
    const canvas=p.locator('.practice-broadcast .sf-arena canvas');
    await canvas.waitFor();
    for(const [width,height] of [[360,800],[844,390],[1024,768],[1280,900]]){
      await p.setViewportSize({width,height});
      await p.waitForTimeout(90);
      const clipped=await canvas.evaluate(el=>{
        const box=el.getBoundingClientRect(),d=el.closest('dialog').getBoundingClientRect();
        return box.top<d.top||box.bottom>d.bottom||box.left<d.left||box.right>d.right;
      });
      await p.screenshot({path:out+'/'+type+'-'+width+'.png'});
      assert.equal(clipped,false,'cropped practice stage at '+width);
    }
    await p.waitForTimeout(2000);
    await p.screenshot({path:out+'/'+type+'-live.png'});
    await p.waitForFunction(()=>window.endScene);
    for(const [name,ms] of [['crack',185],['split',485],['winner',1750]]){
      await p.waitForFunction(age=>performance.now()-window.endScene.start>=age,ms);
      await p.screenshot({path:out+'/'+type+'-'+name+'.png'});
    }
    await p.locator('.practice-result').waitFor();
    const scene=await p.evaluate(()=>window.endScene);
    console.log(type,scene);
    report.scenes.push(scene);
    assert.equal(scene.reduced,reduced);
    assert.equal(scene.reason,'ko');
    assert.equal(scene.winner,'내 공');
    assert.equal(scene.shatter,true);
    assert.equal(scene.tick,942);
    assert.ok(scene.titleAt>=1050&&scene.titleAt<1850);
    assert.ok(scene.releaseMs>=4450&&scene.releaseMs<5100);
    assert.match(await p.locator('.practice-result').innerText(),/내 공 우승/);
    await p.close();
  }
  assert.deepEqual(report.errors,[]);
  report.pass=true;
}finally{
  await browser.close();
  await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
}
