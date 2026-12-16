// Render one recorded moment per returning class using the actual game renderer.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES as roster} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const samples=[],log={errors:[],cases:[]},dir='docs/evidence-v3.13.0/ui';
for(const [i,id] of Object.keys(roster).slice(0,32).entries()){
  const seed=3130000+i;
  const players=[id,'sig_pure_basic'].map((job,j)=>({
    ...signaturePreset(job,19,'abcabcb',i%2?'b':'a'),id:j?'b':'a',name:j?'가람':'해솔'}));
  const a=createArena(players,{id:'legacy-'+i,seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  let best=-1,chosen;
  const buf=[];
  while(!a.done&&a.tick<900){
    stepArena(a);
    if(a.done)break;
    if(a.tick%3)continue;
    const f=arenaSnapshot(a);
    buf.push(f);if(buf.length>4)buf.shift();
    if(f.tick<48)continue;
    const active=f.events.filter(e=>e.sourceId==='a'&&e.tick>f.tick-5);
    const score=active.filter(e=>e.type==='hit'&&e.kind!=='body').length*4+
      active.filter(e=>e.type==='skill'||e.type==='signature').length*2+
      Math.min(3,f.objects.filter(o=>o.ownerId==='a').length)+Number(f.balls[0].signature?.zone!=null);
    if(score>best){best=score;chosen=buf.slice();}
  }
  const f=chosen.at(-1);
  samples.push(chosen);log.cases.push({classId:id,seed,tick:f.tick,
    events:[...new Set(f.events.filter(e=>e.sourceId==='a').map(e=>e.kind))]});
}
assert.equal(samples.length,32);
const app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const base='http://127.0.0.1:'+app.server.address().port+'/';
const browser=await pw.chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
try{
  const page=await browser.newPage({viewport:{width:1552,height:960},serviceWorkers:'block'});
  page.on('pageerror',e=>log.errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)log.errors.push(new URL(r.url()).pathname);});
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await page.goto(base);
  await page.evaluate(async samples=>{
    const {ArenaView}=await import('./arena.js');
    const {preloadVisuals}=await import('./visual-assets.js');
    const {withArtRevision}=await import('./awakened-visuals.js');
    document.body.replaceChildren();
    document.body.style.cssText='margin:0;display:grid;grid-template-columns:repeat(4,1fr);gap:2px;height:auto;overflow:auto';
    for(const series of samples){
      const seq=series.map(withArtRevision),f=seq.at(-1);
      await preloadVisuals(f.balls);
      const canvas=document.createElement('canvas');
      canvas.style.cssText='display:block;width:100%;height:auto;aspect-ratio:1.36';document.body.append(canvas);
      const view=new ArenaView(canvas,{sound:false,replay:true,shake:false});
      cancelAnimationFrame(view.frameId);
      for(const s of seq)view.accept(s,1000+(s.tick-f.tick)*1000/60);
      view.paintSample({frame:f,next:f,tick:f.tick,effectTime:1030,alpha:0},1000);
      view.destroy();
      if(!canvas.width||!canvas.height)throw Error(f.id);
    }
  },samples);
  assert.deepEqual(log.errors,[]);
  await page.screenshot({path:dir+'/legacy-32.png',fullPage:true,scale:'css'});
  await writeFile(dir+'/legacy-32.json',JSON.stringify(log,null,2)+'\n');
  console.log('Rendered',samples.length,'returning classes');
}finally{
  await browser.close();app.server.closeAllConnections();await app.close();
}
