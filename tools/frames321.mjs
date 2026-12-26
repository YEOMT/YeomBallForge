// Chromium acceptance run. Usage and PNG generation are separate tests:
// replay each chosen frame without its neighbours, skip *one* sprite, and
// compare the finished canvas. A preloaded or fully covered asset scores 0.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {assets321,harvest321,createFight,scenes321} from './visual321.mjs';
import {stepArena,arenaSnapshot} from '../packages/sim/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const dir=process.argv[2]||'docs/evidence-v3.21.0/frames';
const baseline=resolve(process.env.BALLFORGE_BASELINE??'artifacts/v321/before');
const baseURL='http://localhost/YeomBallForge/';
const harness=baseURL+'capture.html';
const errors=[];
const sizes=[[390,844],[768,1024],[1366,768],[844,390]];
const variants=[
  {name:'normal'},{name:'low',low:true},{name:'reduced',reduced:true},{name:'off',effects:false}
];
await mkdir(dir,{recursive:true});
const data=process.argv[3]?JSON.parse(await readFile(process.argv[3],'utf8')):await harvest321();
const {frames,missing,missingScenes}=data;
assert.deepEqual([...missing,...missingScenes],[]);
// Independently reproduce the moments. Verify the complete snapshots,
// including the recent receipts carried alongside each compressed frame.
const checks=new Map();
for(const row of frames){
  const key=JSON.stringify(row.source);
  if(!checks.has(key))checks.set(key,[]);
  checks.get(key).push(row);
}
for(const rows of checks.values()){
  const arena=createFight(rows[0].source);
  for(const {frame} of rows.sort((a,b)=>a.frame.tick-b.frame.tick)){
    while(arena.tick<frame.tick&&!arena.done)stepArena(arena);
    assert.deepEqual(JSON.parse(JSON.stringify(arenaSnapshot(arena))),JSON.parse(JSON.stringify(frame)));
  }
}

const browser=await pw.chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
const report={chromium:browser.version(),emulation:true,errors,sizes:[],images:{},moments:[],timings:{}};
async function open(root){
  const page=await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block'});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  const imageBytes=new Map();
  await page.route('**/*',async route=>{
    const url=route.request().url();
    if(!url.startsWith(baseURL))return route.abort();
    if(url===harness)return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ko"><meta charset="utf-8"><body style="margin:0;background:#09111d"></body></html>'});
    const path=decodeURIComponent(new URL(url).pathname.slice(new URL(baseURL).pathname.length))||'index.html';
    const target=resolve(root,path.startsWith('packages/')?'':'public',path);
    if(!target.startsWith(root+sep))return route.abort();
    try{
      const body=await readFile(target);
      if(route.request().resourceType()==='image')imageBytes.set(path,body.length);
      return route.fulfill({body,contentType:({
        '.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json',
        '.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'
      })[extname(path)]||'application/octet-stream'});
    }catch{
      errors.push(path);
      return route.fulfill({status:404});
    }
  });
  await page.goto(baseURL,{waitUntil:'networkidle'});
  const firstPage={files:imageBytes.size,bytes:[...imageBytes.values()].reduce((a,b)=>a+b,0),
    newImages:[...imageBytes.keys()].filter(k=>/classes\/(iai|siege|angler|bido|judge)\//.test(k))};
  await page.goto(harness);
  await page.evaluate(async()=>{
    const {ArenaView}=await import('./arena.js');
    const {preloadVisuals,assetLoadStats}=await import('./visual-assets.js');
    const {withArtRevision}=await import('./awakened-visuals.js');
    window.prepare=async(frame,options={})=>{
      const f=withArtRevision(frame);
      await preloadVisuals(f.balls);
      const canvas=document.createElement('canvas');
      canvas.style.cssText='display:block;width:100vw;height:100vh';
      document.body.replaceChildren(canvas);
      const view=new ArenaView(canvas,{sound:false,replay:true,shake:false,...options});
      cancelAnimationFrame(view.frameId);
      view.accept(f,1000);
      function draw(){
        view.paintSample({frame:f,next:f,tick:f.tick,effectTime:1030,alpha:0},1000,true);
      }
      return {view,draw,c:view.ctx,canvas,stats:assetLoadStats};
    };
  });
  return {page,firstPage};
}

async function inspect(page,frame,options,needed,snapshot=false){
  return page.evaluate(async({frame,options,needed,snapshot})=>{
    const seen=new Map(),changed={};
    const crops={};
    let png=null,failed=0;
    let original;
    async function render(skip){
      const {view,draw,c,canvas,stats}=await window.prepare(frame,options);
      const drawImage=c.drawImage;
      c.drawImage=function(img,...args){
        const file=img.currentSrc||img.src;
        if(file&&this.globalAlpha>.01){
          const stem=file.split('/').at(-1).replace(/\.png$/,'');
          if(!args.every(Number.isFinite))throw Error('Invalid canvas coordinates for '+stem);
          if(skip===stem)return;
          seen.set(stem,new URL(file).pathname.split('/assets/ball-v32/').at(-1));
        }
        return drawImage.call(this,img,...args);
      };
      draw();
      if(needed.length&&!original)original=canvas;
      if(snapshot)png=canvas.toDataURL();
      const pixels=needed.length?new Uint32Array(c.getImageData(0,0,canvas.width,canvas.height).data.buffer):null;
      failed=stats().failed;
      view.destroy();
      return pixels;
    }
    const base=await render();
    if(needed.length){
      for(const key of needed){
        if(!seen.has(key))continue;
        const altered=await render(key);
        let n=0,left=original.width,top=original.height,right=0,bottom=0;
        for(let i=0;i<base.length;i++)if(altered[i]!==base[i]){
          const x=i%original.width,y=Math.floor(i/original.width);
          left=Math.min(x,left);top=Math.min(y,top);right=Math.max(x,right);bottom=Math.max(y,bottom);
          n++;
        }
        if(!n)continue;
        changed[key]={pixels:n,path:seen.get(key),bounds:[left,top,right,bottom]};
        // Extract a context crop of the unmodified, composited replay.
        // Distributed effects keep all occurrences in a single crop.
        if(key.startsWith('ball_'))continue;
        const extent=Math.max(right-left,bottom-top,68);
        const side=Math.min(original.height,Math.round(extent*1.45));
        const x=Math.min(original.width-side,Math.max(0,Math.round((left+right-side)/2)));
        const y=Math.min(original.height-side,Math.max(0,Math.round((top+bottom-side)/2)));
        const tile=document.createElement('canvas');
        tile.width=tile.height=176;
        tile.getContext('2d').drawImage(original,x,y,side,side,0,0,176,176);
        crops[key]=tile.toDataURL();
      }
      const control=await render();
      if(!base.every((p,i)=>p===control[i]))throw Error('A second draw changed pixels at tick '+frame.tick);
    }
    return {changed,png,seen:[...seen.keys()],failed,crops};
  },{frame,options,needed,snapshot});
}
async function measure(page,f,seed){
  await page.setViewportSize({width:900,height:720});
  return page.evaluate(async ({f,seed})=>{
    const {view,draw,stats}=await window.prepare(f);
    const original=view.ctx.drawImage;
    let spriteCalls=0;
    view.ctx.drawImage=function(img,...args){
      if(img.src?.includes('/ball-v32/'))spriteCalls++;
      return original.call(this,img,...args);
    };
    draw();
    view.ctx.drawImage=original;
    for(let i=0;i<15;i++)draw();
    const times=[];
    for(let i=0;i<100;i++){
      if(i%5===0)await new Promise(resolve=>requestAnimationFrame(resolve));
      const start=performance.now();draw();times.push(performance.now()-start);
    }
    times.sort((a,b)=>a-b);
    view.destroy();
    const at=p=>+times[Math.ceil(p*times.length)-1].toFixed(3);
    return {unit:'ms',samples:times.length,median:at(.5),p95:at(.95),tick:f.tick,seed,spriteCalls,
      knives:f.balls.reduce((n,b)=>n+(b.four?.knives?.length??0),0),
      classes:f.balls.map(b=>b.classId),decodeFailures:stats().failed};
  },{f,seed});
}
// Peak concurrent objects, found by stepping the real match. No injection
// of reel stops, domain switches or extra knives into the comparison.
function busyDuo(cls){
  const players=[0,1,2,3].map(i=>({
    ...signaturePreset(cls,19,'aaaaaaa','a'),id:'p'+i,name:'선수 '+(i+1)
  }));
  const a=createFight({seed:32140,players});
  let best=-1,frame;
  while(a.tick<720&&!a.done){
    stepArena(a);
    const n=a.balls.reduce((sum,b)=>{
      if(cls==='sig_slot'){
        const {start}=b.sig.state.v315;
        return sum+Number(start>0&&a.tick>=start+54&&a.tick<start+84);
      }
      const d=b.sig.state.v321;
      return sum+d.knives.length+Number(!!d.home)*.1;
    },0);
    if(n>best){best=n;frame=arenaSnapshot(a);}
  }
  return frame;
}

const scenes=Object.fromEntries(frames.filter(r=>r.scenes).map(row=>[row.scenes[0],row]));
const labels={
  'iai-ready':'검기 세 칸','iai-warning':'절공일섬 예고','iai-hit':'일섬 적중',
  'siege-ready':'지지대 전개','siege-warning':'착탄 예고','siege-hit':'포격 적중',
  'angler-ready':'바늘 투척','angler-warning':'장력 상승','angler-hit':'감기 후 충돌',
  'bido-ready':'벽에 설치','bido-warning':'귀환점 고정','bido-hit':'비도 회수',
  'judge-ready':'증거 수집','judge-warning':'재판 개시','judge-hit':'유죄',
  'iai-block':'정면 충돌','siege-blind':'최소 사거리 안','angler-reverse':'전개된 공성볼에 감기',
  'bido-dodge':'비도 회수 회피','judge-objection':'이의 있음!','duo-low':'듀오 · 저사양'
};
async function gallery(page,cards){
  await page.setViewportSize({width:1500,height:900});
  await page.evaluate(cards=>{
    document.body.replaceChildren();
    document.body.style.cssText='margin:0;display:grid;grid-template-columns:repeat(3,1fr);gap:4px;background:#070a11';
    for(const {title,png} of cards){
      const tile=document.createElement('section');
      tile.style.cssText='min-width:0;background:#152438;color:#ffdf98;font:700 15px system-ui';
      const label=document.createElement('div');label.textContent=title;label.style.padding='8px 14px';
      const img=document.createElement('img');img.src=png;img.style.cssText='display:block;width:100%';
      tile.append(label,img);document.body.append(tile);
    }
  },cards);
  await page.screenshot({path:dir+'/combat.png',fullPage:true});
}
async function evidenceSheet(page,crops,kind,columns){
  const width=184*columns;
  const cells=assets321.filter(key=>report.images[key]?.path.includes('/'+kind+'/')).map(key=>({
    title:key,png:crops[key],tick:report.images[key].tick
  }));
  if(!cells.length)return;
  await page.setViewportSize({width,height:500});
  await page.evaluate(async({cells,columns})=>{
    document.body.style.cssText='margin:0;display:grid;background:#080f19;grid-template-columns:repeat('+columns+',1fr)';
    document.body.replaceChildren();
    for(const {title,png,tick} of cells){
      const tile=document.createElement('section');
      tile.style.cssText='margin:4px;background:#17253a;color:#f7e4ac;font:700 12px system-ui;text-align:center;line-height:24px';
      const img=document.createElement('img');img.src=png;img.style.cssText='display:block';
      await img.decode();
      tile.append(img,title+' · '+(tick/60).toFixed(2)+'s');document.body.append(tile);
    }
  },{cells,columns});
  await page.screenshot({path:dir+'/'+kind+'.png',fullPage:true});
}
try{
  const original=busyDuo('sig_slot');
  if(await stat(baseline).catch(()=>null)){
    const {page,firstPage}=await open(baseline);
    report.timings.baseline={firstPage,existing:await measure(page,original,32140)};
    await page.close();
  }
  const {page,firstPage}=await open(resolve('.'));
  report.timings.after={firstPage,existing:await measure(page,original,32140),
    newDuo:await measure(page,scenes['duo-low'].frame,scenes['duo-low'].source.seed),
    knives:await measure(page,busyDuo('sig_bido'),32140)};
  await page.setViewportSize({width:640,height:512});
  const crops={};
  for(const {frame,expected,source} of frames){
    const needed=expected.filter(key=>assets321.includes(key)&&!report.images[key]);
    if(!needed.length)continue;
    const {changed,crops:tiles}=await inspect(page,frame,{},needed);
    Object.assign(crops,tiles);
    for(const [key,val] of Object.entries(changed)){
      if(val.pixels>0)report.images[key]={...val,seed:source.seed,tick:frame.tick,
        players:source.players.map(({classId,level,augmentPicks,awakeningPick})=>({classId,level,augmentPicks,awakeningPick}))};
    }
  }
  const cards=[];
  await page.setViewportSize({width:496,height:441});
  for(const key of scenes321){
    const {frame,source,confirmedAt}=scenes[key];
    const {png}=await inspect(page,frame,key==='duo-low'?{low:true,reduced:true,effects:false}:{},[],true);
    cards.push({png,title:labels[key]+'   ·   '+(frame.tick/60).toFixed(2)+'초'});
    report.moments.push({scene:key,title:labels[key],seed:source.seed,tick:frame.tick,confirmedAt,
      players:source.players,state:frame.balls.map(b=>b.four)});
  }
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    for(const options of variants){
      const keys=['iai-warning','siege-warning','angler-warning','bido-warning','judge-warning','duo-low'];
      let calls=0;
      for(const key of keys){
        const {frame,expected}=scenes[key];
        const {seen,failed}=await inspect(page,frame,options,[]);
        const layers=expected.filter(name=>!name.endsWith('aura')&&!name.endsWith('ultimate_overlay'));
        const missing=layers.filter(name=>!seen.includes(name));
        if(missing.length)errors.push({width,height,mode:options.name,key,missing});
        if(failed)errors.push({width,height,mode:options.name,key,failed});
        calls+=seen.length;
      }
      report.sizes.push({width,height,mode:options.name,scenes:keys.length,calls});
      if(options.name==='off')await page.screenshot({path:dir+'/duo-'+width+'x'+height+'.png'});
    }
  }
  await gallery(page,cards);
  await evidenceSheet(page,crops,'parts',5);
  await evidenceSheet(page,crops,'effects',4);
  report.missing=assets321.filter(key=>!report.images[key]);
  console.log({timings:report.timings,images:Object.keys(report.images).length,missing:report.missing,errors:errors.slice(0,5)});
  assert.deepEqual(report.missing,[]);assert.deepEqual(errors,[]);
}finally{
  await writeFile(dir+'/visible.json',JSON.stringify(report,null,2)+'\n');
  await browser.close();
}
