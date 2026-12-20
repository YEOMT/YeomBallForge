// Render recorded authoritative scenes, verifying seeded reproduction before display.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES as roster} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';
const dir=process.argv[2]||'docs/evidence-v3.15.0/ui',samples=[],log={errors:[],cases:[]};
await mkdir(dir,{recursive:true});
const {five315}=await import('../public/visual-map-v315-R2.js');
const sources=five315.flatMap(c=>[c.images,c.parts,c.effects].flatMap(x=>Object.values(x))).map(x=>'assets/ball-v32/'+x);
assert.equal(new Set(sources).size,115);
const tests=[
 ['slot','첫 릴 정지',(_,f,a)=>f.start&&a.tick===f.start+39,'bbbbbbb'],
 ['slot','두 릴 정지',(_,f,a)=>f.start&&a.tick===f.start+66,'bbbbbbb'],
 ['slot','보상 확정',(_,f,a)=>f.start&&a.tick===f.start+88,'bbbbbbb'],
 ['potential','방전 예고',(_,f,a)=>f.warnUntil===a.tick+4],
 ['potential','전위차',(_,f,a)=>f.flashUntil>a.tick],
 ['meteor','유성 분사',(_,f,a)=>f.phase==='burst'&&a.tick===207,'bbbbbbb'],
 ['daesong','일심 · 정권',(_,f,a)=>f.heavyAt===a.tick&&a.tickEvents.some(e=>e.kind==='daesong-heavy'),'aaaaaaa'],
 ['daesong','송풍권 · 연타',(_,f,a)=>f.jabIndex>=2&&f.jabAt===a.tick,'bbbbbbb'],
 ['golden','슈팅',(_,f,a)=>f.shot&&f.shot.at===a.tick-5,'bbbbbbc','sig_rebound'],
 ['golden','골망 흔들림',(b,f,a)=>a.tickEvents.some(e=>e.kind==='golden-goal'),'bbbbbbc','sig_rebound'],
 ['golden','3골 승리',(_,f,a)=>a.done&&a.outcome.reason==='golden_goal'&&a.outcome.winnerId==='a','bbbbbbc','sig_golden',63],
 ['polarity','주먹 · 방어폼',(_,f)=>f.form==='defense'],
 ['polarity','강타 뒤 공격폼',(_,f,a)=>f.form==='attack'&&!f.interlock&&f.formTicks>100&&a.tick>f.earned+18&&a.events.some(e=>e.kind==='polarity-wave')],
 ['daldong','열네 가지 손맛',(_,f,a)=>f.pantry.completed===a.tick-5,'bbbbbba','sig_daldong'],
 ['daldong','양쪽 완성',(_,f,a)=>f.pantry.completed&&a.balls[1].sig.state.pantry.completed,'bbbbbba','sig_daldong'],
 ...[2,1,0].map(n=>['eclosion','완전 우화 · '+n+'회 남음',(_,f)=>f.phase==='adult'&&f.wings===n,'bbbbbba'])
];
for(const [job,goal,condition,picks='abcabca',opponent='crimson',from=31501] of tests){
 const id='sig_'+job;
 const pair=[id,opponent].map((cls,i)=>({...signaturePreset(cls,19,picks,'a'),id:i?'b':'a',name:roster[cls].n[0]}));
 const make=seed=>createArena(structuredClone(pair),{id:'capture',seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
 let found=false;
 for(let seed=from;seed<from+60&&!found;seed++){
   const a=make(seed);
   while(!a.done){
     stepArena(a);
     if(a.tick<100)continue;
     const b=a.balls[0],state=b.sig.state;
     const d=state.v315??(state.pantry?state:state.v314);
     const f=job==='polarity'?{...d,formTicks:d.formEnd-a.tick,interlock:d.until>=a.tick}:d;
     if(!condition(b,f,a))continue;
     const r=make(seed),series=[];
     while(r.tick<a.tick){
       stepArena(r);
       if(r.tick>=a.tick-8){
         const {events,...frame}=arenaSnapshot(r);
         series.push({...unpackFrame(packFrame({...frame,events:[]})),events:JSON.parse(JSON.stringify(events))});
       }
     }
     assert.deepEqual(JSON.parse(JSON.stringify(arenaSnapshot(a))),series.at(-1));
     const last=series.at(-1);
     samples.push({series,name:roster[id].n[0]+' · '+goal});
     log.cases.push({id,opponent,seed,picks,goal,tick:r.tick,state:last.balls[0].four,...(r.done?{outcome:r.outcome}:{})});
     found=true;break;
   }
 }
 assert.ok(found,job+' '+goal);
}
const app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const base='http://127.0.0.1:'+app.server.address().port+'/';
const browser=await pw.chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
try{
  const page=await browser.newPage({viewport:{width:1440,height:960},serviceWorkers:'block'});
  page.on('pageerror',e=>log.errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)log.errors.push(new URL(r.url()).pathname);});
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await page.goto(base);
  log.assets=await page.evaluate(async paths=>{
    for(const path of paths){const image=new Image();image.src=path;await image.decode();if(!image.naturalWidth)throw Error(path)}
    return paths.length;
  },sources);
  for(const [key,width,columns,low] of [['battle',1440,3,false],['tablet',1024,2,false],['mobile',360,1,false],['low',1080,3,true]]){
   await page.setViewportSize({width,height:860});
  await page.evaluate(async ({samples,low,columns})=>{
    const {ArenaView}=await import('./arena.js');
    const {preloadVisuals}=await import('./visual-assets.js');
    const {withArtRevision}=await import('./awakened-visuals.js');
    document.body.replaceChildren();
    document.body.style.cssText='margin:0;display:grid;grid-template-columns:repeat('+columns+',1fr);gap:2px;height:auto;overflow:auto';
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
      if(f.done)view.paintSample({frame:f,next:f,tick:f.tick,effectTime:2930,alpha:0},2900);
      view.destroy();
      if(!canvas.width||!canvas.height)throw Error(f.id);
    }
  },{samples,low,columns});
  assert.deepEqual(log.errors,[]);
  await page.screenshot({path:dir+'/'+key+'.png',fullPage:true,scale:'css'});
  }
  await writeFile(dir+'/moments.json',JSON.stringify(log,null,2)+'\n');
  console.log(samples.length,log.assets,log.errors);
}finally{
  await browser.close();app.server.closeAllConnections();await app.close();
}
