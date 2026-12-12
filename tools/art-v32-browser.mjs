// Offline Chromium smoke checks. All URLs are intercepted, including modules
// under the same project prefix used by a Pages build. No server is started.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const origin='https://ballforge.invalid/YeomBallForge/',out='docs/evidence-v3.2/';
const manifest=JSON.parse(await readFile('public/assets/ball-v32/manifest.json'));
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||undefined});
const audit={browser:browser.version(),errors:[]};
async function open(missing=false){
  const p=await browser.newPage({viewport:{width:1320,height:1200},deviceScaleFactor:1});
  p.on('pageerror',e=>audit.errors.push(e.message));
  await p.route('**/*',async route=>{
    const url=route.request().url();
    if(!url.startsWith(origin))return route.abort();
    const path=url.slice(origin.length);
    if(!path)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body></body>'});
    if(!/^[a-zA-Z0-9_/-]+\.(?:js|png|svg)$/.test(path))return route.abort();
    if(missing&&/muhahan_transcend_(core|card)|gomu_pirate_awaken_/.test(path))return route.fulfill({status:404,body:''});
    const file=path.startsWith('packages/')?path:'public/'+path;
    try{await route.fulfill({path:file});}
    catch(e){audit.errors.push(file+' '+e.message);await route.abort();}
  });
  await p.goto(origin);
  await p.evaluate(async()=>{
    const [assets,ui,art,paint]=await Promise.all(['visual-assets','ball-ui','visual-map-v32','painted-core'].map(k=>import('./'+k+'.js')));
    window.qa={...assets,...ui,...art,...paint};
  });
  return p;
}
try{
  await mkdir(out,{recursive:true});
  // Same 15 classes, two simultaneous fighters and 30 displayed entries.
  // This isolates the browser image work from network/server measurements.
  audit.comparison=[];
  for(const revision of [2,3]){
    const p=await open();
    const result=await p.evaluate(async abilityRevision=>{
      const rows=Array.from({length:30},(_,i)=>({classId:qa.roster[i%15].classId,level:19,abilityRevision}));
      const start=performance.now(),deltas=[];
      let last=start,raf;
      const sample=now=>{deltas.push(now-last);last=now;raf=requestAnimationFrame(sample);};
      raf=requestAnimationFrame(sample);
      document.body.innerHTML=rows.map(b=>qa.portrait(b)).join('');
      const icons=[...document.images];
      for(const img of icons)img.loading='eager';
      await Promise.all([qa.preloadVisuals(rows.slice(0,2)),...icons.map(img=>img.decode())]);
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      cancelAnimationFrame(raf);
      const unique=new Set(icons.map(img=>img.src));
      return {abilityRevision,iconCount:icons.length,uniqueIcons:unique.size,iconBytes:unique.size*128*128*4,
        ...qa.assetLoadStats(),elapsedMs:Math.round(performance.now()-start),rafSamples:deltas.length,maxGapMs:Math.round(Math.max(...deltas))};
    },revision);
    assert.equal(result.uniqueIcons,15);assert.equal(result.failed,0);assert.equal(result.loaded,revision===2?2:10);
    audit.comparison.push(result);
    await p.close();
  }

  const p=await open();
  audit.pngCount=await p.evaluate(async files=>{
    for(let i=0;i<files.length;i+=8){
      await Promise.all(files.slice(i,i+8).map(async f=>{
        const img=new Image();img.src='./assets/ball-v32/'+f.path;await img.decode();
        if(img.naturalWidth!==f.width||img.naturalHeight!==f.height)throw Error(f.path);
      }));
    }
    return files.length;
  },manifest.files);
  audit.variants=await p.evaluate(async()=>{
    document.body.style.cssText='margin:0;background:#0b1322;color:#ecf6ff;font:600 18px "Malgun Gothic",system-ui;padding:32px';
    document.body.innerHTML='<style>section{display:grid;grid-template-columns:repeat(2,1fr);gap:6px 22px}article{border:1px solid #223450;background:#14223b;border-radius:11px;display:grid;align-items:center;grid-template-columns:160px repeat(3,1fr);text-align:center;height:107px}small{font-size:13px;display:block;font-family:Consolas,monospace;margin-top:5px}header{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:20px;font-size:25px}header strong{color:#bded6b;font-size:16px}figure{display:flex;align-items:center;justify-content:center;gap:2px;margin:0}img{width:32px;height:32px}</style>'+
      '<header>BALL FORGE　/　각성 · 초월 <strong>전투 본체와 슬롯 아이콘　　 Lv.15　→　Lv.16　→　Lv.20</strong></header><section></section>';
    let count=0;
    for(const {classId,visualId,name,accent} of qa.roster){
      const row=document.createElement('article');
      row.innerHTML='<div>'+name+'<small style="color:'+accent+'">'+visualId+'</small></div>';
      document.querySelector('section').append(row);
      for(const level of [14,15,19]){
        const b=qa.ballOf({classId,level,rulesetId:'signature-v3',abilityRevision:3});
        const box=document.createElement('figure');
        box.innerHTML='<canvas width="94" height="94"></canvas>'+qa.portrait(b);
        row.append(box);
        const img=box.querySelector('img');
        img.loading='eager';
        const src=qa.resolveBallVisual(b);
        if(qa.portraitUrl(b,true)!==src.cardUrl||img.src!==src.iconUrl)throw Error('wrong portrait '+classId);
        await Promise.all([qa.preloadVisuals([b]),img.decode()]);
        const c=box.firstChild.getContext('2d');
        const aura=qa.effectImage(b,'aura');
        if(aura){c.globalAlpha=.73;c.drawImage(aura,0,0,94,94);c.globalAlpha=1;}
        if(!qa.paintCore(c,b,47,47,27))throw Error('unpainted '+classId);
        count++;
      }
    }
    return count;
  });
  assert.equal(audit.variants,51);
  await p.screenshot({path:out+'art-stages.jpg',type:'jpeg',quality:93,fullPage:true});
  await p.close();

  const broken=await open(true);
  await broken.evaluate(async()=>{
    const pair=[{classId:'muhahan',level:19},{classId:'gomu_pirate',level:15}];
    document.body.innerHTML=pair.map(b=>qa.portrait(b,'ball-portrait-hero')).join('');
    await qa.preloadVisuals(pair);
    qa.pair=pair;
  });
  await broken.waitForFunction(()=>[...document.images].every(img=>img.complete&&img.naturalWidth>0),null,{timeout:8000});
  audit.fallback=await broken.evaluate(()=>({
    cards:[...document.images].map(img=>img.src.split('/').at(-1)),
    bodies:qa.pair.map(b=>qa.coreImage(b)?.src.split('/').at(-1)),
    pending:qa.assetLoadStats().pending
  }));
  assert.deepEqual(audit.fallback,{
    cards:['ball_muhahan_transcend_icon.png','ball_gomu_pirate_card.png'],
    bodies:['ball_muhahan_transcend_icon.png','ball_gomu_pirate_core.png'],pending:0
  });
  assert.deepEqual(audit.errors,[]);
  await writeFile(out+'art-browser.json',JSON.stringify(audit,null,2)+'\n');
  console.log(audit);
}finally{await browser.close();}
