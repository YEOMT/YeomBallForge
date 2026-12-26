// Run from the v3.23 tree with a separate v3.22 source directory.
// Same 4-player match, viewport, canvas and browser in each pair of samples.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const previous=process.argv[2];
assert.ok(previous,'node tools/perf323.mjs <v3.22.0 root>');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
const base='http://localhost/',issues=[],groups={};
const old=['iai','siege','angler','bido'];
const fresh=['stormcloud','blackfang','baseball','tagbomb'];
const report={browser:browser.version(),seed:32310,frames:80,previous:old,comparison:fresh,ms:{},median:{},issues};
async function open(root,roster){
  const load=path=>import(pathToFileURL(resolve(root,path)).href);
  const {signaturePreset}=await load('packages/content/signature-build.js');
  const {createArena,stepArena,arenaSnapshot}=await load('packages/sim/index.js');
  const builds=roster.map((key,i)=>({
    ...signaturePreset('sig_'+key,19,'abc'[i%3].repeat(7),'a'),id:'s'+i,name:'P'+i
  }));
  const a=createArena(builds,{seed:report.seed,id:'perf',mode:'duo',duoParty:true,outcomePolicy:'ranking',limitTicks:2400});
  const frames=[];
  while(!a.done&&a.tick<480){
    stepArena(a);
    if(a.tick%6===0)frames.push(arenaSnapshot(a));
  }
  assert.equal(frames.length,report.frames);
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
  page.on('pageerror',e=>issues.push(String(e)));
  await page.route('**/*',async route=>{
    const url=route.request().url();
    if(!url.startsWith(base))return route.abort();
    const file=url.slice(base.length).split('?')[0];
    if(file==='perf')return route.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0}</style><body>'});
    try{
      const body=await readFile(resolve(root,file.startsWith('packages/')?'.':'public',file));
      await route.fulfill({body,contentType:extname(file)==='.js'?'text/javascript':'image/png'});
    }catch{issues.push(file);await route.abort();}
  });
  await page.goto(base+'perf');
  await page.evaluate(async frames=>{
    const {ArenaView}=await import('./arena.js');
    const {preloadVisuals}=await import('./visual-assets.js');
    const {withArtRevision}=await import('./awakened-visuals.js');
    const all=frames.map(f=>withArtRevision(f));
    await preloadVisuals(all[0].balls);
    const canvas=document.createElement('canvas');
    canvas.style.cssText='display:block;width:360px;height:472px';
    document.body.replaceChildren(canvas);
    const views=[false,true].map(low=>{
      const view=new ArenaView(canvas,{sound:false,replay:true,low,shake:false});
      cancelAnimationFrame(view.frameId);
      view.accept(all[0],1000);
      return view;
    });
    const ctx=canvas.getContext('2d');
    window.run=index=>{
      const view=views[index],t=performance.now();
      for(const f of all){
        view.paintSample({frame:f,next:f,tick:f.tick,effectTime:f.tick*1000/60,alpha:0},1000+f.tick*1000/60,true);
        ctx.getImageData(0,0,1,1); // Flush pending canvas work before timing the next frame.
      }
      return [(performance.now()-t)/all.length,canvas.width,canvas.height];
    };
  },frames);
  return {page,hp:frames.map(f=>f.balls.map(b=>b.hp))};
}
try{
  groups.prev=await open(previous,old);
  groups.next=await open('.',old);
  assert.deepEqual(groups.prev.hp,groups.next.hp);
  groups.fresh=await open('.',fresh);
  for(let round=0;round<9;round++){
    const order=round%2?['prev','next','fresh']:['fresh','next','prev'];
    for(const index of [0,1])for(const name of order){
      const {page}=groups[name];
      await page.bringToFront();
      const [ms,w,h]=await page.evaluate(i=>window.run(i),index);
      assert.deepEqual([w,h],[360,472]);
      if(round>=2)(report.ms[name+(index?'Low':'Normal')]??=[]).push(ms);
    }
  }
  for(const [name,times] of Object.entries(report.ms)){
    report.median[name]=Number([...times].sort((a,b)=>a-b)[3].toFixed(3));
  }
  console.log(JSON.stringify(report,null,2));
  assert.deepEqual(issues,[]);
}finally{await browser.close();}
