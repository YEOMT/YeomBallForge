// Render recorded authoritative scenes, verifying seeded reproduction before display.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {writeFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES as roster} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const dir='docs/evidence-v3.15.0/ui';
await mkdir(dir,{recursive:true});
const samples=[];
for(const lv of [10,16,20]){
  let complete=false;
  for(let seed=31501;seed<31601&&!complete;seed++){
    const pair=['sig_polarity','crimson'].map((id,i)=>({
      ...signaturePreset(id,lv-1,'abcabca','a'),id:i?'b':'a',name:roster[id].n[0]}));
    const a=createArena(pair,{id:'face-'+lv,seed,mode:'duel',outcomePolicy:'ranking'});
    const state=a.balls[0].sig.state.v314;
    let frames=[];
    while(!a.done){
      stepArena(a);
      if(a.done)break;
      if(a.tick===state.earned&&a.tick>25)frames=[arenaSnapshot(a)];
      if(!frames.length)continue;
      if(a.tick===state.earned+1)frames.push(arenaSnapshot(a));
      if(frames.length===2&&a.tick>state.earned+1&&a.tick<=state.earned+90&&!state.until)frames.push(arenaSnapshot(a));
      if(frames.length===3&&a.tick===state.earned+181){
        frames.push(arenaSnapshot(a));
        assert.deepEqual(frames.map(f=>f.balls[0].four.form),['defense','attack','attack','defense']);
        assert.deepEqual(frames.map(f=>f.balls[0].four.interlock),[true,true,false,false]);
        samples.push({lv,seed,frames});complete=true;break;
      }
    }
  }
  assert.ok(complete,'no complete attack window at '+lv);
}
const app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const base='http://127.0.0.1:'+app.server.address().port+'/';
const browser=await pw.chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
try{
  const page=await browser.newPage({viewport:{width:1100,height:850},serviceWorkers:'block'});
  const log={errors:[]};
  page.on('pageerror',e=>log.errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)log.errors.push(new URL(r.url()).pathname);});
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await page.goto(base);
  const proof=await page.evaluate(async samples=>{
    const {ArenaView}=await import('./arena.js');
    const {withArtRevision}=await import('./awakened-visuals.js');
    const {preloadVisuals}=await import('./visual-assets.js');
    document.body.replaceChildren();
    document.body.style.cssText='background:#091323;padding:24px 32px;margin:0;color:#e9f7ff;font:700 17px system-ui;height:auto;overflow:auto';
    const heading=document.createElement('div');
    heading.textContent='극성볼   /   방어폼과 공격폼     ·     BALL FORGE  3.15';
    heading.style.cssText='font-size:24px;color:#81ecdd;margin:0 0 22px';
    document.body.append(heading);
    const grid=document.createElement('div');
    grid.style.cssText='display:grid;grid-template-columns:repeat(4,1fr);gap:12px';
    document.body.append(grid);
    const results=[];
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    try{
      for(const {frames,lv,seed} of samples){
        await preloadVisuals(withArtRevision(frames[0]).balls);
        for(const [i,frame] of frames.entries()){
          const f=withArtRevision(frame),b=f.balls[0];
          const target=document.createElement('canvas');
          target.style.cssText='display:block;width:960px;height:740px;position:fixed;left:-2000px;top:0';
          document.body.append(target);
          const view=new ArenaView(target,{sound:false,replay:true,shake:false});
          cancelAnimationFrame(view.frameId);
          view.accept(f,1000);
          const calls=[];
          CanvasRenderingContext2D.prototype.drawImage=function(img,...args){
            if(this.canvas===target&&img.src?.includes('/classes/polarity/ball_polarity_')&&img.src.endsWith('_core.png')){
              const {a,b,c,d,e,f}=this.getTransform();
              calls.push({file:img.src.split('/').pop(),x:e,y:f,size:Math.hypot(a,b)*args[2]});
            }
            return draw.call(this,img,...args);
          };
          view.paintSample({frame:f,next:f,tick:f.tick,effectTime:1020,alpha:0},1000);
          CanvasRenderingContext2D.prototype.drawImage=draw;
          const attack=i===1||i===2;
          const expected='ball_polarity_'+(attack?'attack_':'')+(lv===20?'transcend_':lv===16?'awaken_':'')+'core.png';
          if(calls.length<2||calls.some(x=>x.file!==expected))throw Error(expected+' '+JSON.stringify(calls));
          const shot=calls.reduce((l,r)=>l.size>r.size?l:r);
          const item=document.createElement('section');
          const accent=attack?'#ffaf70':'#6fd9f8';
          item.style.cssText='background:#122237;border:1px solid #28415a;border-radius:14px;padding:14px;text-align:center';
          const title=document.createElement('div');
          title.style.cssText='color:'+accent+';margin-bottom:10px';
          title.textContent=['방어','공격 전환','첫 강타 후','방어 복귀'][i];
          const screen=document.createElement('canvas');
          screen.width=screen.height=164;
          const ctx=screen.getContext('2d'),w=shot.size*1.12;
          ctx.drawImage(target,shot.x-w/2,shot.y-w/2,w,w,0,0,164,164);
          screen.style.cssText='display:block;margin:auto;border-radius:12px';
          const note=document.createElement('div');
          note.textContent='Lv.'+lv+'   ·   '+f.tick+'틱';
          note.style.cssText='color:#a7bdd6;margin-top:8px;font-size:14px';
          item.append(title,screen,note);grid.append(item);
          results.push({lv,seed,tick:f.tick,form:b.four.form,remaining:b.four.formTicks,interlock:b.four.interlock,files:calls.map(x=>x.file)});
          view.destroy();target.remove();
        }
      }
    }finally{CanvasRenderingContext2D.prototype.drawImage=draw}
    return results;
  },samples);
  assert.deepEqual(log.errors,[]);
  await page.screenshot({path:dir+'/polarity.png',fullPage:true,scale:'css'});
  await writeFile(dir+'/polarity.json',JSON.stringify(proof,null,2)+'\n');
  console.log(proof.length,'transition frames, HUD and battle expressions match');
}finally{await browser.close();app.server.closeAllConnections();await app.close()}
