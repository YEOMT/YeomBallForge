// Network isolated. Measure the runtime loader separately from the art inventory.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const engine=process.argv[2]||'chromium';
const playwright=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const origin='https://ballforge.invalid/YeomBallForge/',out='docs/evidence-v3.9.0/art/';
const manifest=JSON.parse(await readFile('public/assets/ball-v32/manifest.json'));
const browser=await playwright[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
const audit={browser:browser.version(),errors:[]};
async function open(missing=false){
  const p=await browser.newPage({viewport:{width:1240,height:846},deviceScaleFactor:1});
  p.on('pageerror',e=>audit.errors.push(e.message));
  await p.route('**/*',async route=>{
    const url=route.request().url();
    if(!url.startsWith(origin))return route.abort();
    const path=url.slice(origin.length);
    if(!path)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body></body>'});
    if(!/^[a-zA-Z0-9_/-]+\.(?:js|png|svg)$/.test(path))return route.abort();
    if(missing&&/ball_brawler_awaken_core/.test(path))return route.fulfill({status:404,body:''});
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
  const pair=await open();
  const paths=new Set();
  pair.on('request',request=>{
    const url=request.url().slice(origin.length);
    if(url.endsWith('.png'))paths.add(url.slice('assets/ball-v32/'.length));
  });
  audit.firstDuel=await pair.evaluate(async()=>{
    const fighters=['sig_brawler','sig_warlord'].map(classId=>({classId,level:19,abilityRevision:9}));
    const start=performance.now();
    await qa.preloadVisuals(fighters);
    const elapsedMs=performance.now()-start;
    return {...qa.assetLoadStats(),elapsedMs:Number(elapsedMs.toFixed(2))};
  });
  assert.equal(paths.size,5);
  assert.equal(audit.firstDuel.failed,0);
  assert.equal(audit.firstDuel.decodedBytes,5*256*256*4);
  audit.firstDuel.encodedBytes=[...paths].reduce((acc,p)=>acc+manifest.files.find(f=>f.path===p).bytes,0);
  await pair.close();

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
  assert.equal(audit.pngCount,304);
  audit.variants=await p.evaluate(async()=>{
    const canvas=document.createElement('canvas');
    canvas.width=1240;canvas.height=846;
    document.body.style.margin='0';
    document.body.append(canvas);
    const c=canvas.getContext('2d');
    c.fillStyle='#0d1425';c.fillRect(0,0,1240,846);
    c.fillStyle='#edff8a';c.font='bold 18px "Malgun Gothic",sans-serif';
    c.fillText('BALL FORGE   3.9',24,42);
    c.font='bold 17px "Malgun Gothic",sans-serif';c.fillStyle='#f1f4ff';
    ['Lv.2 – 15','Lv.16 – 19','Lv.20 – 22'].forEach((s,i)=>c.fillText(s+'      32   48   64px',230+i*336,42));
    let count=0;
    for(const [i,row] of qa.roster.slice(17).entries()){
      const {classId,visualId,name,accent}=row,y=68+i*100;
      c.fillStyle='#171f36';c.fillRect(12,y,1190,92);
      c.fillStyle=accent;c.font='bold 20px "Malgun Gothic",sans-serif';c.fillText(name,28,y+40);
      c.font='14px monospace';c.fillText(visualId,28,y+62);
      for(const [j,level] of [1,15,19].entries()){
        const b=qa.ballOf({classId,level,rulesetId:'signature-v3',abilityRevision:9});
        const src=qa.resolveBallVisual(b);
        if(qa.portraitUrl(b,true)!==src.cardUrl||qa.portraitUrl(b,false)!==src.iconUrl)throw Error(classId);
        await qa.preloadVisuals([b]);
        const x=181+j*336;
        c.fillStyle='#dee8f0';c.fillRect(x+162,y,152,92);
        for(const offset of [0,162]){
          for(const [k,r] of [16,24,32].entries()){
            if(!qa.paintCore(c,b,x+offset+[20,63,122][k],y+46,r))throw Error('missing '+classId);
          }
        }
        count++;
      }
    }
    c.fillStyle='#f1f4ff';c.fillText('PARTS',30,808);
    let n=0;
    for(const row of qa.roster.slice(17)){
      for(const key of Object.keys(row.parts)){
        const im=qa.partImage({classId:row.classId,level:1},key);
        if(!im)throw Error('part '+key);
        for(const [i,size] of [32,48,64].entries())c.drawImage(im,166+150*n+[0,34,84][i],800-size/2,size,size);
        n++;
      }
    }
    return {count,n};
  });
  assert.deepEqual(audit.variants,{count:21,n:7});
  if(engine==='chromium')await p.screenshot({path:out+'stages.png'});
  await p.close();
  const missing=await open(true);
  audit.fallback=await missing.evaluate(async()=>{
    const b={classId:'sig_brawler',level:15};
    await qa.preloadVisuals([b]);
    return qa.coreImage(b)?.src.split('/').at(-1);
  });
  assert.equal(audit.fallback,'ball_brawler_awaken_card.png');
  assert.deepEqual(audit.errors,[]);
  await writeFile(out+engine+'.json',JSON.stringify(audit,null,2)+'\n');
  console.log(audit);
}finally{await browser.close();}
