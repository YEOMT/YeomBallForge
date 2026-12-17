// Render one recorded moment per returning class using the actual game renderer.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES as roster} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
import {PNG} from 'pngjs';
import {createHash} from 'node:crypto';
import {four314} from '../public/visual-map-v314-R2.js';
const dir='docs/evidence-v3.14.0/ui',samples=[],log={errors:[],cases:[]};
await mkdir(dir,{recursive:true});
const imgs=(await readFile(dir+'/../asset_import_85.csv','utf8')).trim().split('\n').slice(1);
const sources=[...new Set(four314.flatMap(r=>[r.images,r.parts,r.effects,...Object.values(r.forms||{})].flatMap(o=>Object.values(o))))].map(x=>'assets/ball-v32/'+x);
assert.equal(sources.length,85);
for(const row of imgs){
  const [,,,,target,,sha,w,h]=row.split(',');
  const path=target.slice('runtime/public/'.length);
  assert.ok(sources.includes(path),path);
  const bytes=await readFile('public/'+path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);
  assert.ok(bytes.equals(await readFile('dist/'+path)));
  const png=PNG.sync.read(bytes);
  assert.equal(png.width,+w);assert.equal(png.height,+h);
  assert.ok(png.data.some((v,i)=>i%4===3&&v===0)&&png.data.some((v,i)=>i%4===3&&v>225));
}
for(const [i,{classId:id}] of four314.entries()){
  const goals=[['fencing-touch','fencing-miss','fencing-touch'],['shell','wings','eclosion-graze'],
    ['polarity-switch','interlock','polarity-wave'],['strips','stamp','paint-pop']][i];
  for(let j=0;j<3;j++){
    const goal=goals[j],domain='aba'[j],ult='abc'[j];
    const pair=[id,['sig_paint','sig_fencing','crimson','sig_polarity'][i]].map((job,k)=>({
      ...signaturePreset(job,19,'abcabc'+ult,domain),id:k?'b':'a',name:k?'가람':'해솔'}));
    let scene;
    for(let n=0;n<40&&!scene;n++){
      const seed=31400+i*100+j*1000+n;
      const make=()=>createArena(structuredClone(pair),{id:'capture-'+i+'-'+j,seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
      const a=make();
      while(!a.done){
        stepArena(a);
        if(a.done||a.tick<175)continue;
        const s=a.balls[0].sig.state.v314;
        const ok=goal==='shell'?s.phase==='shell'&&s.end-a.tick>12:goal==='wings'?s.wings===2:
          goal==='interlock'?s.until>a.tick:goal==='strips'?s.original?.arm>a.tick:goal==='stamp'?s.stamp?.from<=a.tick&&s.original:
          a.tickEvents.some(e=>e.kind===goal&&e.sourceId==='a');
        if(!ok)continue;
        const r=make(),series=[];
        while(r.tick<a.tick){stepArena(r);if(r.tick>=a.tick-8)series.push(arenaSnapshot(r))}
        assert.deepEqual(arenaSnapshot(a),series.at(-1));
        scene={series,name:roster[id].n[0]+' · '+domain+'/'+ult+' · '+goal};
        log.cases.push({id,seed,goal,domain,ult,tick:r.tick,state:series.at(-1).balls[0].four});break;
      }
    }
    assert.ok(scene,id+' '+goal);
    samples[j*4+i]=scene;
  }
}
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
  log.assets=await page.evaluate(async paths=>{
    for(const path of paths){const image=new Image();image.src=path;await image.decode();if(!image.naturalWidth)throw Error(path)}
    return paths.length;
  },sources);
  for(const [key,list] of [['battle',samples],['low-mono',samples]]){
  await page.evaluate(async ({samples,low})=>{
    const {ArenaView}=await import('./arena.js');
    const {preloadVisuals}=await import('./visual-assets.js');
    const {withArtRevision}=await import('./awakened-visuals.js');
    document.body.replaceChildren();document.body.style.filter=low?'grayscale(1)':'none';
    document.body.style.cssText='margin:0;display:grid;grid-template-columns:repeat(4,1fr);gap:2px;height:auto;overflow:auto';
    document.body.style.background='#080f20';
    for(const {series,name} of samples){
      const seq=series.map(withArtRevision),f=seq.at(-1);
      await preloadVisuals(f.balls);
      const canvas=document.createElement('canvas');
      canvas.style.cssText='display:block;width:100%;height:auto;aspect-ratio:1.36';document.body.append(canvas);
      const label=document.createElement('div');
      label.style.cssText='font:700 13px system-ui;color:#ffe9af;padding:5px 10px;background:#17233a';
      label.textContent=name+'   ·   '+f.tick+' t';
      const cell=document.createElement('section');
      cell.append(label,canvas);document.body.append(cell);
      const view=new ArenaView(canvas,{sound:false,replay:true,shake:false,low,effects:!low,reduced:low});
      cancelAnimationFrame(view.frameId);
      for(const s of seq)view.accept(s,1000+(s.tick-f.tick)*1000/60);
      view.paintSample({frame:f,next:f,tick:f.tick,effectTime:1030,alpha:0},1000);
      view.destroy();
      if(!canvas.width||!canvas.height)throw Error(f.id);
    }
  },{samples:list,low:key!=='battle'});
  assert.deepEqual(log.errors,[]);
  await page.screenshot({path:dir+'/'+key+'.png',fullPage:true,scale:'css'});
  }
  await writeFile(dir+'/moments.json',JSON.stringify(log,null,2)+'\n');
  console.log(samples.length,log.assets,log.errors);
}finally{
  await browser.close();app.server.closeAllConnections();await app.close();
}
