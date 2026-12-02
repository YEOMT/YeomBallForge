import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {sourceFingerprint} from './source-fingerprint.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href:'playwright');
const base=await import(pathToFileURL(path.resolve(process.env.V23_BASELINE||'../ballforge-v23-baseline','apps/server/index.js')).href);
const out='docs/evidence-v2.3/visual';await fs.mkdir(out,{recursive:true});
const report={generatedAt:new Date().toISOString(),baselineSha:'628c81aad776c69754bfa90663edd43d8d1ef6e8',sourceBefore:await sourceFingerprint('.'),scenes:[],errors:[]};
const browser=await chromium.launch({headless:true});
const profiles=['mace','trinity','tide','beam','bolt','frost','summoner','star'];
const heroes=['one_punch','sand_regent','magnet_lord','symbiote','chronarch','room_surgeon','fuse_bomber','turret_engineer'];
try{for(const version of ['before','after']){
  const app=(version==='before'?base.createGameServer:createGameServer)({password:'scenes-only',production:false});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  try{const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',e=>report.errors.push(String(e.stack)));await page.goto('http://127.0.0.1:'+app.server.address().port);
    const cases=version==='before'?[{type:'natural',tick:360}]:[{type:'natural',tick:360},{type:'hero-demo',tier:10,awakening:false},{type:'hero-demo',tier:1,awakening:true}];
    for(const scene of cases){const rows=await page.evaluate(async({profiles,heroes,version,scene})=>{
      window.views?.forEach(v=>v.destroy());const [{ArenaView},{createArena,stepArena,arenaSnapshot},{createDemoArena},{BALL_CATALOG}]=await Promise.all([import('/arena.js'),import('/packages/sim/arena.js'),import('/packages/sim/demo.js'),import('/packages/content/balls.js')]);
      const natural=scene.type==='natural',ids=natural?profiles:heroes;document.body.innerHTML=`<main style="margin:auto;width:1400px;padding:18px;background:#12202a;color:#e2e9e8;font:13px Segoe UI,sans-serif"><h1 style="font-size:24px">${natural?'Same legal T5 / seeds / 6 seconds':'Prepared HERO ability scenes · T'+scene.tier} · ${version==='before'?'v2.2 baseline':'v2.3'}</h1><p>${natural?'Actual common simulator and renderer. No primed resources or forced hits.':'Prepared demo conditions shown for every scene. This is visual evidence, not natural activation or balance evidence.'}</p><section id="grid" style="display:grid;grid-template-columns:1fr 1fr;gap:18px"></section></main>`;window.views=[];const rows=[];
      for(let i=0;i<ids.length;i++){
        const id=ids[i],form=BALL_CATALOG.find(b=>b.classId===id&&b.tier===(natural?5:scene.tier)),other=natural?['trinity','tide','bolt','crimson','frost','mace','star','beam'][i]:null;
        const build=(form,key)=>({...form,id:key,name:key==='a'?'검증 선수 A':'검증 선수 B',ballId:form.id,level:form.level});
        const arena=natural?createArena([build(form,'a'),build(BALL_CATALOG.find(b=>b.classId===other&&b.tier===5),'b')],{id:'paired-'+id,seed:230200+i}):createDemoArena({...form,ballId:form.id,level:form.level},{seed:230300+i,awakening:scene.awakening});
        const frames=[arenaSnapshot(arena)];while(arena.tick<(scene.tick||360)&&!arena.done){stepArena(arena);if(arena.tick%3===0)frames.push(arenaSnapshot(arena));}
        let index=frames.length-1,selection=natural?'fixed tick':'prepared action';
        if(!natural){
          const owned=f=>f.objects.filter(o=>o.ownerId==='demo'),start=scene.awakening?frames.findIndex(f=>f.events.some(e=>e.type==='awakening-start'&&e.sourceId==='demo')):-1;
          if(start>=0){const wanted={one_punch:'hero-fist',sand_regent:'sand_regent',magnet_lord:'hero-metal',symbiote:'symbiote',room_surgeon:'hero-room-zone',fuse_bomber:'hero-bomb',turret_engineer:'hero-turret-shot'}[id],eventIndex=frames.findIndex((f,j)=>j>=start&&f.events.some(e=>e.tick>=frames[start].tick&&e.sourceId==='demo'&&(id==='chronarch'?e.type==='control-start':e.type==='hit'&&e.kind===wanted&&e.damage>0&&e.awakeningId)));index=Math.min((eventIndex>=0?eventIndex+1:start+3),frames.length-1);selection=eventIndex>=0?'actual awakening hit/control + 3 ticks':'actual awakening + 9 ticks (no awakened hit in prepared scene)';}
          else{let best=-1;for(let j=1;j<frames.length;j++){const f=frames[j],score=owned(f).length*2+f.events.filter(e=>e.type==='hit'&&e.sourceId==='demo'&&e.kind!=='body').length*3+(f.balls.find(b=>b.id==='demo')?.hero?.stage||0);if(score>best){best=score;index=j;}}}
        }
        index=Math.max(1,index);const current=frames[index],previous=frames[index-1],card=document.createElement('article');card.innerHTML=`<h2 style="font-size:15px;margin:0 0 6px">${form.name} · ${id} · tick ${current.tick}</h2><p style="font-size:11px;min-height:34px">${natural?'상대 '+other+' / seed '+(230200+i):arena.demo.setup.join(' · ')}</p><canvas style="width:100%;height:400px;display:block"></canvas>`;document.querySelector('#grid').append(card);
        const view=new ArenaView(card.querySelector('canvas'),{skin:'hybrid',sound:false});view.observer.disconnect();view.bounds=view.canvas.getBoundingClientRect();cancelAnimationFrame(view.frameId);view.update(frames[Math.max(0,index-2)]);view.frame(0);cancelAnimationFrame(view.frameId);view.update(previous);view.frame(50);cancelAnimationFrame(view.frameId);view.update(current);view.frame(100);cancelAnimationFrame(view.frameId);view.frame(200);cancelAnimationFrame(view.frameId);window.views.push(view);
        rows.push({id,other,selection,selectedTick:current.tick,hp:current.balls.map(b=>b.hp),objects:current.objects.map(o=>o.kind),prepared:arena.demo?.setup||[],awakeningStarted:frames.some(f=>f.events.some(e=>e.type==='awakening-start'&&e.sourceId==='demo')),peakGrowth:Math.max(0,...frames.map(f=>f.balls.find(b=>b.id==='demo')?.hero?.stage||0))});
      }
      await new Promise(r=>setTimeout(r,150));for(const view of window.views){view.frame(200);cancelAnimationFrame(view.frameId);}return rows;
    },{profiles,heroes,version,scene});const file=`${version}-${scene.type}${scene.tier?'-t'+scene.tier:''}.png`;await page.screenshot({path:path.join(out,file),fullPage:true});report.scenes.push({version,...scene,file,rows});}
    await page.close();
  }finally{await app.close();}
}assert.deepEqual(report.errors,[]);}finally{await browser.close();report.sourceAfter=await sourceFingerprint('.');report.sourceStable=report.sourceBefore.sha256===report.sourceAfter.sha256;await fs.writeFile(path.join(out,'scene-report.json'),JSON.stringify(report,null,2)+'\n');}
console.log(JSON.stringify({scenes:report.scenes.length,sourceStable:report.sourceStable,errors:report.errors}));
