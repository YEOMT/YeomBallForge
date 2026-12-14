// Offline, event-indexed captures. Pull exact simulation frames through the
// game renderer and freeze only the presentation clock. No fixture hits.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {roster} from '../public/visual-map-v32.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const base=process.env.V38_ROOT||'artifacts/v390/base';
const out='docs/evidence-v3.9.0/art/';
const engine=process.argv[2]||'chromium';
const old=new Set(['portal','muhahan','gravity']);
const selected={
  portal:['portal',3],muhahan:['gap-crack',4],gravity:['gravity',15],
  sig_brawler:['brawler-fist',3],sig_taichi:['taichi-store',2],sig_rail:['rail-slide',4],
  sig_bomb:['bomb-retake',4],sig_one_punch:['punch-contact',3],
  sig_balloon:['balloon-contact',1],sig_warlord:['grab-start',4]
};
function record(classId,kind,offset,preset,arena){
  const opponent=classId==='prism'?'gomu_pirate':'prism';
  const fighters=[classId,opponent].map((job,i)=>({id:i?'b':'a',name:i?'블루':'레드',...preset(job,classId==='portal'?1:14,'a')}));
  const sim=arena.createArena(fighters,{seed:390});
  const frames=[arena.arenaSnapshot(sim)];
  let finish,trigger;
  while(!sim.done&&sim.tick<900){
    arena.stepArena(sim);
    if(!trigger){
      const found=sim.tickEvents.find(e=>e.sourceId==='a'&&(kind?e.kind===kind:e.type==='hit'&&e.damage>0));
      if(found){
        trigger={tick:found.tick,kind:found.kind,id:found.eventId,damage:found.damage};
        finish=found.tick+offset;
      }
    }
    frames.push(arena.arenaSnapshot(sim,{sinceTick:sim.tick-1}));
    if(frames.length>17)frames.shift();
    if(sim.tick===finish)break;
  }
  assert.ok(trigger,classId+' '+kind);
  return {classId,opponent,trigger,frames};
}
const prior=await import(pathToFileURL(base+'/packages/sim/arena.js').href);
const {signaturePreset:oldPreset}=await import(pathToFileURL(base+'/packages/content/signature-build.js').href);
const cases=roster.map(({classId})=>record(classId,...(selected[classId]??[null,2]),signaturePreset,{createArena,stepArena,arenaSnapshot}));
const comparisons=[...old].map(id=>record(id,...selected[id],oldPreset,prior));
for(const prev of comparisons){
  const after=cases.find(s=>s.classId===prev.classId);
  assert.deepEqual(after.trigger,prev.trigger);
  assert.equal(prev.frames.at(-1).tick,after.frames.at(-1).tick);
  assert.deepEqual(prev.frames.at(-1).balls.map(b=>[b.id,b.x,b.y,b.hp]),after.frames.at(-1).balls.map(b=>[b.id,b.x,b.y,b.hp]));
}
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
const audit={browser:browser.version(),seed:390,level:15,portalLevel:2,lane:'a',errors:[],modes:[]};
async function load(root){
  const p=await browser.newPage({viewport:{width:1344,height:562}});
  p.on('pageerror',e=>audit.errors.push(e.message));
  const origin='https://arena.invalid/';
  await p.route('**/*',async route=>{
    const u=route.request().url();
    if(u===origin)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body></body>'});
    const path=u.slice(origin.length);
    if(!u.startsWith(origin)||!/^[a-zA-Z0-9_/-]+\.(?:js|png|svg|webp|woff2)$/.test(path))return route.abort();
    try{await route.fulfill({path:root+'/'+(path.startsWith('packages/')?'':'public/')+path});}
    catch{audit.errors.push(path);await route.abort();}
  });
  await p.goto(origin);
  await p.evaluate(async()=>{
    const [{ArenaView},assets,{withArtRevision}]=await Promise.all(
      ['./arena.js','./visual-assets.js','./awakened-visuals.js'].map(file=>import(file)));
    Object.assign(window,{ArenaView,assets,withArtRevision});
    document.body.style.cssText='margin:0;padding:20px;background:#0e1627;display:grid;gap:16px;grid-template-columns:repeat(3,1fr);width:max-content;font:bold 18px "Malgun Gothic",sans-serif;color:#e4eeff';
  });
  return p;
}
async function paint(p,run,mode,label){
  const data=await p.evaluate(async({frames,label,mode})=>{
    const row=document.createElement('section');
    row.style.cssText='width:424px;display:grid;gap:7px';
    row.textContent=label;
    const canvas=row.appendChild(document.createElement('canvas'));
    canvas.style.cssText='width:424px;height:490px';
    document.body.append(row);
    const commits=frames.map(withArtRevision),frame=commits.at(-1);
    await assets.preloadVisuals(frame.balls);
    const view=new ArenaView(canvas,{replay:true,low:mode==='low',reduced:mode==='reduced',shake:false,sound:false});
    cancelAnimationFrame(view.frameId);
    const tick=frame.tick,effectTime=tick*1000/60;
    view.timeline.sample=()=>({tick,frame,next:frame,alpha:1,commits,effectTime});
    view.frame(effectTime);
    const report={tick,revision:frame.abilityRevision,fx:view.fx.length,unknown:[...view.readout.unknown],
      active:view.fx.map(e=>e.kind),targets:view.targets.length,failed:assets.assetLoadStats().failed};
    view.destroy();
    if(mode!=='normal')row.remove();
    return report;
  },{frames:run.frames,label,mode});
  assert.equal(data.failed,0);
  assert.deepEqual(data.unknown,[]);
  assert.ok(data.fx<=(mode==='low'?24:96));
  assert.equal(data.targets,2);
  return data;
}
try{
  await mkdir(out,{recursive:true});
  const current=await load('.');
  const get=id=>cases.find(s=>s.classId===id);
  for(const mode of ['normal','low','reduced']){
    const results=[];
    for(const run of cases){
      const row=roster.find(x=>x.classId===run.classId);
      const result=await paint(current,run,mode,row.name+'   /   '+run.trigger.kind);
      results.push({...result,classId:run.classId,opponent:run.opponent,trigger:run.trigger});
    }
    audit.modes.push({mode,results});
    await current.evaluate(()=>document.body.replaceChildren());
  }
  const previous=await load(base);
  for(const run of comparisons){
    const label=roster.find(x=>x.classId===run.classId).name+'  ·  '+run.trigger.kind;
    await paint(previous,run,'normal',label);
    await paint(current,get(run.classId),'normal',label);
  }
  if(engine==='chromium'){
    for(const [p,filename] of [[previous,'before'],[current,'after']]){
      await p.screenshot({path:out+filename+'.png',fullPage:true});
    }
  }
  await current.evaluate(()=>document.body.replaceChildren());
  const sheet=[
    ['sig_brawler','난투볼  ·  연타'],['sig_taichi','태극볼  ·  충격 저장'],['sig_rail','레일볼  ·  벽 질주'],
    ['sig_bomb','폭탄볼  ·  되치기'],['sig_one_punch','일격볼  ·  거대 주먹'],['sig_balloon','풍선볼  ·  복원'],
    ['sig_warlord','투신볼  ·  잡기'],['sig_warlord','투신볼  ·  던지기','grab-release'],['sig_warlord','투신볼  ·  벽 강타','wallslam']
  ];
  for(const [classId,label,kind] of sheet){
    const run=kind?record(classId,kind,2,signaturePreset,{createArena,stepArena,arenaSnapshot}):get(classId);
    await paint(current,run,'normal',label+'     #'+run.frames.at(-1).tick);
  }
  if(engine==='chromium')await current.screenshot({path:out+'contacts.png',fullPage:true});
  await previous.close();await current.close();
  assert.deepEqual(audit.errors,[]);
  await writeFile(out+engine+'-contact.json',JSON.stringify(audit,null,2)+'\n');
  console.log(engine,audit.modes.map(m=>[m.mode,m.results.length,m.results.flatMap(r=>r.unknown)]));
}finally{await browser.close();}
