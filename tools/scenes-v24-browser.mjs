import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {sourceFingerprint} from './source-fingerprint.mjs';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),baselineRoot=path.resolve(process.env.V24_BASELINE_ROOT||'../ballforge-v24-baseline'),baseline=await import(pathToFileURL(path.join(baselineRoot,'apps/server/index.js')).href);
const out=process.env.SCENES_OUT||'docs/evidence-v2.4/combat-scenes';await fs.mkdir(out,{recursive:true});const browser=await chromium.launch({headless:true});
const profiles=['mace','blade','chronarch','room_surgeon','summoner','cannon','sand_regent','scrap_mech'];
const report={generatedAt:new Date().toISOString(),scope:'Actual shared simulator + Canvas renderer. Before/after natural Lv16 same legal traits, seeds and tick360. Prepared domains disclose time gauge, stationary target, positions and legal profile resources; no forced hits or replacement graphics. Missing warning/resolve is reported, never fabricated. Physical hardware, human game-feel and audio listening NOT RUN.',baselineCommit:'2d3c640a2b2ad08d519224a836a1db2c47db1edc',baselineSource:await sourceFingerprint(baselineRoot),sourceBefore:await sourceFingerprint('.'),node:process.version,browser:browser.version(),scenes:[],errors:[]};
try{for(const version of ['before','after']){
 const app=(version==='before'?baseline.createGameServer:createGameServer)({password:'local-v24-scenes',production:false});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 try{const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',e=>report.errors.push(e.stack));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});await page.goto('http://127.0.0.1:'+app.server.address().port);await page.evaluate(()=>document.fonts.ready);
  const cases=[{mode:'natural',level:16,phase:'tick360',skin:'hybrid'}];if(version==='after')for(const level of[18,19,20])for(const skin of['orb','portrait','hybrid'])for(const phase of['warning','resolve'])cases.push({mode:'prepared-domain',level,skin,phase});
  for(const scene of cases){const rows=await page.evaluate(async({version,scene,profiles})=>{
   window.sceneViews?.forEach(v=>v.destroy());const[{ArenaView},{createArena,stepArena,arenaSnapshot},{createDemoArena},{BALL_CATALOG},{compatibleTraits}]=await Promise.all([import('/arena.js'),import('/packages/sim/arena.js'),import('/packages/sim/demo.js'),import('/packages/content/balls.js'),import('/packages/content/traits.js')]);
   const natural=scene.mode==='natural';document.body.innerHTML='<main style="margin:auto;width:1400px;padding:18px;background:#12202a;color:#e2e9e8;font:13px Segoe UI,sans-serif"><h1 style="font-size:24px;margin:8px 0">'+(version==='before'?'v2.3 기준선':'v2.4')+' · Lv.'+scene.level+' · '+(natural?'같은 시드의 실제 6초 장면':scene.skin+' · 준비 영역 '+(scene.phase==='warning'?'예고':'해결'))+'</h1><p>'+(natural?'합법 특성 / 동일 빌드·상대·시드 / 게이지·체력·자원 준비 없음':'게이지·정지 표적·합법 자원을 준비. 상세 조건은 보고서에 기록. 영역 판정은 공통 엔진의 실제 사건. 관측되지 않은 효과는 별도 표기.')+'</p><section id="grid" style="display:grid;grid-template-columns:1fr 1fr;gap:18px"></section></main>';window.sceneViews=[];window.sceneCache??={};const rows=[];
   for(let i=0;i<profiles.length;i++){
    const id=profiles[i],key=scene.mode+':'+scene.level+':'+id;let data=window.sceneCache[key];
    if(!data){const form=BALL_CATALOG.find(b=>b.classId===id&&b.level===scene.level-1),other=profiles[(i+1)%profiles.length],enemy=BALL_CATALOG.find(b=>b.classId===other&&b.level===scene.level-1);const build=(f,key)=>({id:key,name:f.profileName||f.name,ballId:f.id,classId:f.classId,level:f.level,path:f.path,element:f.element,traitId:compatibleTraits(f.classId)[0]?.id??null});
     const arena=natural?createArena([build(form,'demo'),build(enemy,'dummy')],{id:'v24-comparison-'+id,seed:240200+i,mode:'duel',outcomePolicy:'ranking'}):createDemoArena(build(form,'demo'),{seed:240300+i,domain:true,level:scene.level,opponent:other});
     const stats={starts:0,warnings:0,resolves:0,affected:0,domainDamage:0,finisherReady:0,finisherActions:0},shots={};let previous=arenaSnapshot(arena),lastSeq=0;for(let n=0;n<(natural?360:600)&&!arena.done;n++){
      stepArena(arena);const current=arenaSnapshot(arena),events=arena.events.filter(e=>e.seq>lastSeq&&e.sourceId==='demo');lastSeq=arena.seq;
      for(const e of events){if(e.type==='domain-start')stats.starts++;if(e.type==='domain-action'&&e.action==='warning')stats.warnings++;if(e.type==='domain-action'&&e.action==='resolve'){stats.resolves++;stats.affected+=e.affected||0;}if(e.type==='hit'&&e.domainId)stats.domainDamage+=e.damage||0;if(e.type==='domain-finisher-ready')stats.finisherReady++;if(e.type==='domain-finisher')stats.finisherActions++;}
      if(!shots.active&&current.domain?.regions?.some(r=>r.ownerId==='demo'))shots.active={previous,current,observed:true};
      const active=current.domain?.regions?.some(r=>r.ownerId==='demo');
      const warning=events.some(e=>e.type==='domain-action'&&e.action==='warning')||active&&current.objects.some(o=>o.ownerId==='demo'&&o.kind==='hero-sand-hand'&&o.warning);
      const resolved=events.some(e=>e.type==='domain-action'&&e.action==='resolve'||e.type==='hit'&&e.domainId&&e.damage>0||e.type==='domain-part-return'||e.type==='domain-motion');
      if(!shots.warning&&warning)shots.warning={previous,current,observed:true};
      if(!shots.resolve&&resolved)shots.resolve={previous,current,observed:true};
      shots.last={previous,current,observed:true};previous=current;
     }
     data={id,other,seed:(natural?240200:240300)+i,ballId:form.id,traitId:arena.balls.find(b=>b.id==='demo')?.traitId??null,stats,shots,prepared:arena.demo?.setup||[]};window.sceneCache[key]=data;
    }
    const chosen=natural?data.shots.last:data.shots[scene.phase]||data.shots.active||data.shots.last,observed=natural||!!data.shots[scene.phase],current=chosen.current;
    const card=document.createElement('article');card.style='border:1px solid #385067;border-radius:10px;padding:12px;background:#172938';card.innerHTML='<h2 style="font-size:15px;margin:0 0 8px">'+id+' · Lv.'+scene.level+' · tick '+current.tick+'</h2><p style="font-size:11px;min-height:30px;margin:0 0 8px">seed '+data.seed+' / 상대 '+data.other+' / '+(natural?'자연 전투':observed?'실제 영역 '+scene.phase+' 사건':'해당 효과 관측 없음 · 실제 활성 상태')+'</p><canvas style="display:block;width:100%;height:420px"></canvas>';document.querySelector('#grid').append(card);
    const canvas=card.querySelector('canvas'),view=new ArenaView(canvas,{skin:scene.skin,sound:false,music:false,shake:false});view.observer.disconnect();view.bounds=canvas.getBoundingClientRect();cancelAnimationFrame(view.frameId);view.update(chosen.previous);view.frame(0);cancelAnimationFrame(view.frameId);view.update(current);view.frame(50);cancelAnimationFrame(view.frameId);view.frame(75);cancelAnimationFrame(view.frameId);window.sceneViews.push(view);
    rows.push({id,other:data.other,seed:data.seed,ballId:data.ballId,traitId:data.traitId,tick:current.tick,skin:scene.skin,phase:scene.phase,observed,stats:data.stats,prepared:data.prepared,owners:current.domain?.regions?.map(r=>({id:r.ownerId,domain:r.domainId,side:r.side,endsAt:r.endsAt}))??[],objects:current.objects.filter(o=>o.ownerId==='demo').map(o=>({kind:o.kind,domainId:o.domainId,warning:o.warning,shape:o.shape,r:o.r})),hp:current.balls.map(b=>b.hp)});
   }
   await new Promise(r=>setTimeout(r,120));for(const v of window.sceneViews){v.frame(75);cancelAnimationFrame(v.frameId);}return rows;
  },{version,scene,profiles});const file=version+'-'+scene.mode+'-lv'+scene.level+'-'+scene.skin+'-'+scene.phase+'.png';await page.screenshot({path:path.join(out,file),fullPage:true});report.scenes.push({version,...scene,file,rows});console.log(version,scene.mode,scene.level,scene.skin,scene.phase,rows.filter(r=>r.observed).length+'/8 observed');}
  await page.close();
 }finally{await app.close();}
}assert.deepEqual(report.errors,[]);}finally{await browser.close();report.sourceAfter=await sourceFingerprint('.');report.sourceStable=report.sourceBefore.sha256===report.sourceAfter.sha256;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));}
console.log(JSON.stringify({pages:report.scenes.length,paths:report.scenes.reduce((n,s)=>n+s.rows.length,0),sourceStable:report.sourceStable,errors:report.errors}));
assert.equal(report.sourceStable,true,'Runtime changed during scenes capture');
