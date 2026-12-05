import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {sourceFingerprint} from './source-fingerprint.mjs';
const baselineRoot=path.resolve(process.env.V25_BASELINE_ROOT||'../ballforge-v2.4'),baseline=await import(pathToFileURL(path.join(baselineRoot,'apps/server/index.js')).href);
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),out=process.env.VISUAL_OUT||'artifacts/v2.5-visual';await fs.mkdir(out,{recursive:true});
const profiles=['mace','blade','elastic','beam','summoner','chronarch','room_surgeon','one_punch'];
const report={sourceBefore:await sourceFingerprint('.'),baselineSource:await sourceFingerprint(baselineRoot),scope:'Actual canvas screenshots from naturally simulated legal Lv.18 duels. Before and after use identical builds, traits, seed and opponent. No prepared combat state is injected in natural cases. Selected impact tick is the first actual large/weapon hit, not necessarily the same time across versions. Separate prepared-domain fixture changes only awakening prerequisites. No human audio/game-feel or performance claim.',cases:[],screenshots:[],errors:[],notRun:['human audio listening','human game-feel comparison','physical device rendering']};
const browser=await chromium.launch({headless:true});
try{
 for(const version of ['before','after']){
  const app=(version==='before'?baseline.createGameServer:createGameServer)({password:'local-visual-check',production:false});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  try{
   const page=await browser.newPage({viewport:{width:1280,height:900}});page.on('pageerror',e=>report.errors.push(e.stack));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});await page.goto('http://127.0.0.1:'+app.server.address().port);
   for(const [index,profile]of profiles.entries()){
    const data=await page.evaluate(async({profile,index,version})=>{
     window.visualView?.destroy();
     const [{createArena,stepArena,arenaSnapshot},{BALL_CATALOG},{compatibleTraits},{ArenaView}]=await Promise.all([import('/packages/sim/arena.js'),import('/packages/content/balls.js'),import('/packages/content/traits.js'),import('/arena.js')]);
     const opponent=profile==='blade'?'mace':'blade',seed=250501+index,builds=[profile,opponent].map((classId,i)=>{const b=BALL_CATALOG.find(b=>b.classId===classId&&b.level===17);if(!b)throw Error('Missing legal form '+classId);return{id:'visual-'+i,name:i===0?'내 공':'상대 공',classId,ballId:b.id,level:17,path:b.path,element:b.element,traitId:compatibleTraits(classId)[0]?.id??null};});
     const arena=createArena(builds,{id:'natural-'+profile,seed,outcomePolicy:'ranking',limitTicks:2400}),frames=[arenaSnapshot(arena)],events=new Map();
     while(!arena.done&&arena.tick<2400){stepArena(arena);for(const e of arena.events)events.set(e.seq,structuredClone(e));if(arena.tick%6===0||arena.done)frames.push(arenaSnapshot(arena));}
     const hits=[...events.values()].filter(e=>e.type==='hit'&&e.damage>0),large=hits.find(e=>e.sourceId==='visual-0'&&(e.kind==='wallslam'||e.damage/(e.initialMaxHp||300)>=.08))||hits.find(e=>e.sourceId==='visual-0'&&e.kind!=='body')||hits[0];
     window.visualFrames=frames;window.visualArenaClass=ArenaView;
     const cryptoBytes=new TextEncoder().encode(JSON.stringify({builds,seed,frames,events:[...events.values()]}));
     const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',cryptoBytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
     return {version,profile,opponent,seed,builds,prepared:false,hash,finalTick:arena.tick,outcome:arena.outcome??{winnerId:arena.results?.[0]?.id,reason:arena.reason},pressureHits:hits.filter(e=>e.kind==='pressure').length,hostileDamage:hits.filter(e=>e.sourceId&&e.targetId!==e.sourceId).reduce((n,e)=>n+e.damage,0),wallHits:hits.filter(e=>e.kind==='wallslam').length,domainStarts:[...events.values()].filter(e=>e.type==='domain-start').length,large:large&&{tick:large.tick,kind:large.kind,damage:large.damage},checkpoints:[{name:'15s',tick:Math.min(900,arena.tick)},{name:'impact',tick:large?.tick??Math.min(900,arena.tick)},...(hits.some(e=>e.kind==='wallslam')?[{name:'wall',tick:hits.find(e=>e.kind==='wallslam').tick}]:[]),...(arena.tick>1830?[{name:'burning',tick:1830}]:[])]};
    },{profile,index,version});
    for(const point of data.checkpoints){
     await page.evaluate(async({tick,title})=>{
      window.visualView?.destroy();document.body.innerHTML='<main style="max-width:1120px;margin:20px auto;padding:20px;background:#101a22;border-radius:14px;color:#eef4f8"><h1 style="font:700 20px Segoe UI,Malgun Gothic,sans-serif;margin:0 0 12px"></h1><canvas style="display:block;width:100%;height:700px;border-radius:8px"></canvas></main>';document.querySelector('h1').textContent=title;
      const frames=window.visualFrames,end=frames.findIndex(f=>f.tick>=tick),i=end<0?frames.length-1:end;window.visualView=new window.visualArenaClass(document.querySelector('canvas'),{sound:false,music:false,skin:'hybrid',shake:false});
      for(const f of frames.slice(Math.max(0,i-4),i+1)){window.visualView.update(f);await new Promise(r=>setTimeout(r,105));}
     },{tick:point.tick,title:`${version==='before'?'v2.4 기준':'v2.5 변경'} · ${profile} vs ${data.opponent} · Lv.18 · seed ${data.seed} · 자연 경기 ${(point.tick/60).toFixed(2)}초`});
     const file=`${version}-${profile}-${point.name}.png`;await page.screenshot({path:path.join(out,file)});report.screenshots.push(file);point.screenshot=file;
    }
    report.cases.push(data);console.log(`${version} ${profile}: ${data.finalTick} ticks, ${data.wallHits} wall hits`);
   }
   if(version==='after'){
    report.warningCases=[];
    for(const profile of ['blade','flash_draw']){
     const data=await page.evaluate(async profile=>{
      window.visualView?.destroy();const [{createArena,stepArena,arenaSnapshot},{BALL_CATALOG},{compatibleTraits},{ArenaView}]=await Promise.all([import('/packages/sim/arena.js'),import('/packages/content/balls.js'),import('/packages/content/traits.js'),import('/arena.js')]);
      const seed=profile==='blade'?250597:250598,builds=[profile,'mace'].map((classId,i)=>{const b=BALL_CATALOG.find(b=>b.classId===classId&&b.level===17);return{id:'warning-'+i,name:i?'상대 공':'내 공',classId,ballId:b.id,level:17,path:b.path,element:b.element,traitId:compatibleTraits(classId)[0]?.id??null};}),a=createArena(builds,{id:'natural-warning-'+profile,seed,limitTicks:2400}),recent=[],points=[];let warning,cleared=false,active;
      while(!a.done&&a.tick<600){stepArena(a);const f=arenaSnapshot(a);if(a.tick%6===0)recent.push(f);if(recent.length>6)recent.shift();const w=f.objects.find(o=>o.ownerId==='warning-0'&&(profile==='blade'?o.kind==='blade-warning':o.kind==='hero-path'&&o.warning));
       if(w&&!warning){warning=w;points.push({name:'warning',tick:a.tick,geometry:structuredClone(w),frames:[...recent,f]});}
       if(w&&warning&&a.tick<warning.expires&&Math.abs(w.angle-warning.angle)>.0001)throw Error(profile+' warning changed its locked heading');
       if(warning&&!w&&a.tick>=warning.expires)cleared=true;
       const hitPath=f.objects.find(o=>o.ownerId==='warning-0'&&o.kind==='hero-draw-path');if(profile==='flash_draw'&&hitPath&&!active){active=hitPath;points.push({name:'active',tick:a.tick,geometry:structuredClone(hitPath),frames:[...recent,f]});}
       if(cleared&&(profile==='blade'||active))break;
      }
      if(!warning||!cleared||profile==='flash_draw'&&(!active||!(warning.tipReach>0)))throw Error(profile+' missing natural warning/active contract');window.warningPoints=points;window.visualArenaClass=ArenaView;return{profile,seed,builds,prepared:false,lockedHeading:true,warningClearedAtRelease:cleared,points:points.map(({frames,...p})=>p)};
     },profile);
     for(const [i,point]of data.points.entries()){
      await page.evaluate(async({i,title})=>{window.visualView?.destroy();document.body.innerHTML='<main style="max-width:1120px;margin:20px auto;padding:20px;background:#101a22;border-radius:14px;color:#eef4f8"><h1 style="font:700 20px Segoe UI,Malgun Gothic,sans-serif;margin:0 0 12px"></h1><canvas style="display:block;width:100%;height:700px;border-radius:8px"></canvas></main>';document.querySelector('h1').textContent=title;window.visualView=new window.visualArenaClass(document.querySelector('canvas'),{sound:false,music:false,shake:false});for(const f of window.warningPoints[i].frames){window.visualView.update(f);await new Promise(r=>setTimeout(r,105));}},{i,title:`v2.5 · ${profile} · 자연 경기 ${point.name==='warning'?'고정 방향 예고':'실제 전진 칼날'} · ${(point.tick/60).toFixed(2)}초`});
      point.screenshot=`after-${profile}-${point.name}.png`;await page.screenshot({path:path.join(out,point.screenshot)});report.screenshots.push(point.screenshot);
     }report.warningCases.push(data);
    }
    const fixture=await page.evaluate(async()=>{
     window.visualView?.destroy();const [{createArena,stepArena,arenaSnapshot},{prepareDomainDemo},{BALL_CATALOG},{ArenaView}]=await Promise.all([import('/packages/sim/arena.js'),import('/packages/sim/domains.js'),import('/packages/content/balls.js'),import('/arena.js')]);
     const builds=['mace','blade'].map((classId,i)=>{const b=BALL_CATALOG.find(b=>b.classId===classId&&b.level===17);return{id:'fixture-'+i,name:i?'상대 공':'내 공',classId,ballId:b.id,level:17,path:b.path,element:b.element,traitId:null};});const a=createArena(builds,{id:'prepared-domain-fixture',seed:250599,limitTicks:2400});prepareDomainDemo(a,{both:true});const frames=[];while(a.tick<220&&!a.done){stepArena(a);if(a.tick%6===0)frames.push(arenaSnapshot(a));}
     document.body.innerHTML='<main style="max-width:1120px;margin:20px auto;padding:20px;background:#101a22;border-radius:14px;color:#eef4f8"><h1 style="font:700 20px Segoe UI,Malgun Gothic,sans-serif">준비된 각성 fixture · 충전 조건 주입 · 자연 경기 증거와 별도</h1><canvas style="display:block;width:100%;height:700px"></canvas></main>';window.visualView=new ArenaView(document.querySelector('canvas'),{sound:false,music:false,shake:false});for(const f of frames.slice(-6)){window.visualView.update(f);await new Promise(r=>setTimeout(r,105));}return {prepared:true,seed:250599,builds,tick:a.tick,domain:arenaSnapshot(a).domain};
    });const file='after-prepared-domain-fixture.png';await page.screenshot({path:path.join(out,file)});report.preparedFixture={...fixture,screenshot:file};report.screenshots.push(file);
   }
   await page.close();
  }finally{app.server.closeAllConnections();await app.close();}
 }
 report.complete=report.cases.length===16&&report.errors.length===0;
}catch(e){report.failure=e.stack;console.error(e.stack);}
finally{await browser.close();report.sourceAfter=await sourceFingerprint('.');report.sourceStable=report.sourceBefore.sha256===report.sourceAfter.sha256;report.status=report.complete&&!report.failure?(report.sourceStable?'PASS':'SOURCE_CHANGED'):'FAIL';await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,cases:report.cases.length,screenshots:report.screenshots.length,sourceStable:report.sourceStable,out}));if(report.status!=='PASS')process.exitCode=1;}
