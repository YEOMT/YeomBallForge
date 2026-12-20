// Render recorded authoritative scenes, verifying seeded reproduction before display.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {writeFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';
const dir=process.argv[2]||'docs/evidence-v3.16.0/combat',samples=[],log={errors:[],cases:[]};
await mkdir(dir,{recursive:true});
const source=[
  ['arms','전위볼 · 메테오볼 · 대송볼 · 골든볼','sig_potential sig_meteor sig_daesong sig_golden',100],
  ['quarters','동시 영역 전개','crimson frost bolt seed',a=>a.tick>=184&&a.balls.every(b=>b.alive&&b.sig.zone)],
  ['slot','슬롯 4인 동시 정지','sig_slot sig_slot sig_slot sig_slot',168],
  ['pantry','달동볼 재료 4세트','sig_daldong sig_daldong sig_daldong sig_daldong',73],
  ['shadows','쌍영볼과 소환볼','sig_twin_shadow sig_twin_shadow summoner summoner',168],
  ['stars','4 골든볼 · 세 번째 골','sig_golden sig_golden sig_golden sig_golden',a=>a.balls.some(b=>b.elimination==='golden_out'&&a.tick-b.elimTick===3),316002],
  ['survivor','탈락 후 짝 관전','sig_meteor sig_daesong sig_potential sig_slot',a=>a.balls.filter(b=>b.alive).length===3&&a.balls.some(b=>a.tick-b.elimTick===35)],
  ['finish','1대2 역전','sig_meteor sig_daesong sig_potential sig_slot',a=>a.done&&a.outcome.comeback]
];
for(const [key,label,jobs,condition,initial=316001] of source){
  let found=false;
  for(let seed=initial;!found&&seed<initial+40;seed++){
    const builds=jobs.split(' ').map((classId,i)=>({...signaturePreset(classId,19,'aabaabc','a'),id:'p'+i,name:['민준','서윤','진우','하늘이별바다구름'][i]}));
    const make=()=>createArena(structuredClone(builds),{mode:'duo',id:key,seed});
    const a=make();
    while(!a.done){
      stepArena(a);
      if(typeof condition==='number'?a.tick!==condition:!condition(a))continue;
      const r=make(),series=[];
      while(r.tick<a.tick){
        stepArena(r);
        if(r.tick<a.tick-8)continue;
        const {events,...frame}=arenaSnapshot(r);
        const restored=unpackFrame(packFrame({...frame,events:[]}));
        series.push({...restored,events:JSON.parse(JSON.stringify(events))});
      }
      const f=series.at(-1);
      assert.deepEqual(JSON.parse(JSON.stringify(arenaSnapshot(a))),f);
      assert.equal(f.mode,'duo');
      if(key==='quarters')assert.equal(f.balls.filter(b=>b.signature.zone).length,4);
      const viewer=key==='survivor'?f.balls.find(b=>!b.alive).id:builds[0].id;
      samples.push({series,key,name:label,viewer});
      log.cases.push({key,label,seed,tick:f.tick,viewer,balls:f.balls.map(b=>({id:b.id,slot:b.slot,name:b.name,classId:b.classId,level:b.level+1,zone:b.signature.zone,totalGoals:b.totalGoals,elimTick:b.elimTick,elimination:b.elimination,targetId:b.targetId})),outcome:f.outcome});
      found=true;
      break;
    }
  }
  assert.ok(found,key);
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

  for(const [key,width,columns,low] of [['battle',1440,2,false],['tablet',1024,2,false],['mobile',360,1,false],['low',840,2,true]]){
    await page.setViewportSize({width,height:860});
    const render=await page.evaluate(async({samples,low,columns})=>{
      const {ArenaView}=await import('./arena.js');
      const {preloadVisuals}=await import('./visual-assets.js');
      const {withArtRevision}=await import('./awakened-visuals.js');
      document.body.replaceChildren();
      document.body.style.cssText='margin:0;display:grid;grid-template-columns:repeat('+columns+',minmax(0,1fr));gap:2px;height:auto;overflow:auto;background:#080f20';
      const timing=[];
      for(const {series,name,viewer} of samples){
        const seq=series.map(withArtRevision),f=seq.at(-1);
        await preloadVisuals(f.balls);
        const canvas=document.createElement('canvas');
        canvas.style.cssText='display:block;width:100%;height:auto;aspect-ratio:1/1.13';
        const caption=document.createElement('div');
        caption.style.cssText='font:700 13px system-ui;color:#ffe9af;padding:5px 10px;background:#17233a';
        caption.textContent=name+' · '+f.tick+' t';
        const cell=document.createElement('section');
        cell.append(caption,canvas);document.body.append(cell);
        const view=new ArenaView(canvas,{sound:false,replay:true,shake:false,low,effects:!low,reduced:low,playerId:viewer});
        cancelAnimationFrame(view.frameId);
        for(const s of seq)view.accept(s,1000+(s.tick-f.tick)*1000/60);
        for(let i=0;i<16;i++){
          const t=performance.now();
          view.paintSample({frame:f,next:f,tick:f.tick,effectTime:1030,alpha:0},1000);
          if(i)timing.push(performance.now()-t);
        }
        view.destroy();
        if(!canvas.width||!canvas.height)throw Error(f.id);
      }
      timing.sort((a,b)=>a-b);
      const at=p=>Number(timing[Math.floor(timing.length*p)].toFixed(3));
      return {n:timing.length,p50:at(.5),p95:at(.95),p99:at(.99)};
    },{samples,low,columns});
    log[key]={width,columns,low,paintSubmissionMs:render};
    assert.deepEqual(log.errors,[]);
    await page.screenshot({path:dir+'/'+key+'.png',fullPage:true,scale:'css'});
  }
  console.log('Captured',samples.length,log.mobile,log.errors);
}finally{
  await browser.close();app.server.closeAllConnections();await app.close();
  await writeFile(dir+'/moments.json',JSON.stringify(log,null,2)+'\n');
}
