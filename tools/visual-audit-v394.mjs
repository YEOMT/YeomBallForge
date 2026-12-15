// Audit original sources. This tool only reads PNGs, it does not edit them.
import {PNG} from 'pngjs';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
import {once} from 'node:events';
import {relative,sep} from 'node:path';
import assert from 'node:assert/strict';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_CLASSES,SIGNATURE_META} from '../packages/content/signature-v3.js';
import {resolveBallVisual,getCoreVariant} from '../public/visual-assets.js';

const out='docs/evidence-v3.9.4/';
const rows=[],stages=['base','awaken','transcend'];
for(const job of Object.values(SIGNATURE_CLASSES)){
  const classId=job.id;
  for(let lv=2;lv<=22;lv++){
    const b={classId,level:Math.min(lv,20)-1,prestige:Math.max(0,lv-20),abilityRevision:SIGNATURE_META.abilityRevision};
    const art=resolveBallVisual(b);
    assert.equal(art.classId,classId);
    assert.equal(art.stage,stages[lv>=20?2:lv>=16?1:0]);
    assert.equal(art.coreUrl,getCoreVariant(art.visualId,b));
    if(![2,16,20].includes(lv))continue;
    for(const [role,d] of Object.entries({icon:128,core:256,card:512})){
      const path=fileURLToPath(art[role+'Url']),src=relative('public',path).split(sep).join('/');
      assert.ok(src.startsWith('assets/ball-v32/')&&src.endsWith('.png'),src);
      const bytes=readFileSync(path),sha256=createHash('sha256').update(bytes).digest('hex');
      const {width,height,data}=PNG.sync.read(bytes);
      assert.equal(width,d,src);assert.equal(width,height,src);
      let transparent=0,opaque=0,left=d,top=d,right=-1,bottom=-1;
      for(let i=0;i<d*d;i++){
        const a=data[i*4+3];
        transparent+=+(a===0);opaque+=+(a===255);
        if(a<128)continue;
        const x=i%d,y=Math.floor(i/d);
        left=Math.min(left,x);right=Math.max(right,x);
        top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
      assert.ok(transparent>0&&opaque>0,src);
      const xOffset=(left+right+1-d)/2,yOffset=(top+bottom+1-d)/2;
      rows.push({classId,visualId:art.visualId,stage:art.stage,role,src,width,transparent,opaque,left,top,right,bottom,xOffset,yOffset,
        offsetPct:+(100*Math.max(Math.abs(xOffset),Math.abs(yOffset))/width).toFixed(3),sha256});
    }
  }
}
assert.equal(rows.length,234);assert.equal(new Set(rows.map(r=>r.src)).size,234);
writeFileSync(out+'assets.csv',[Object.keys(rows[0]),...rows.map(r=>Object.values(r))].map(r=>r.join(',')).join('\n')+'\n');
console.log('PNG',rows.length,'unique digests',new Set(rows.map(r=>r.sha256)).size,'max AABB center offset %',Math.max(...rows.map(r=>r.offsetPct)));
console.log('center outliers',rows.filter(r=>r.offsetPct>4).map(r=>r.src));
if(process.argv[2]){
  const engine=process.argv[2];
  const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
  const app=createGameServer({password:crypto.randomUUID(),origins:[],production:false});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:960}});
    const base='http://127.0.0.1:'+app.server.address().port+'/';
    const requests=new Map(),errors=[];
    page.on('request',req=>requests.set(req.url(),(requests.get(req.url())??0)+1));
    page.on('response',r=>{if(!r.ok()||!r.headers()['content-type']?.includes('image/png'))errors.push(r.url());});
    page.on('requestfailed',r=>errors.push(r.url()));
    await page.setContent('<base href="'+base+'"><style>body{margin:0;padding:16px;background:#0a111d;color:white;font:bold 17px sans-serif}main{display:grid;grid-template-columns:1fr 1fr;gap:6px 16px}section{background:#152535;padding:2px 20px;display:flex;align-items:center;justify-content:space-between;border-radius:8px}b{width:150px}span{height:72px;width:96px;display:grid;place-items:center}</style><main>'+
      [0,1].map(()=>'<section><b>DS BALL FORGE</b><span>Lv.2–15</span><span>Lv.16–19</span><span>Lv.20–22</span></section>').join('')+
      Object.values(SIGNATURE_CLASSES).map(j=>'<section><b>'+j.n[0]+'</b>'+rows.filter(r=>r.classId===j.id&&r.role==='core').map(r=>'<span><img height="72" src="'+r.src+'"></span>').join('')+'</section>').join('')+'</main>');
    await page.evaluate(()=>Promise.all(Array.from(document.images,i=>i.decode())));
    await page.screenshot({path:out+'art-check-'+engine+'.png',fullPage:true});
    const decoded=await page.evaluate(async rows=>{
      let count=0;
      for(let i=0;i<rows.length;i+=12)await Promise.all(rows.slice(i,i+12).map(async r=>{
        const image=new Image();image.src=r.src;await image.decode();
        if(image.naturalWidth===r.width&&image.naturalHeight===r.width)count++;
      }));
      return count;
    },rows);
    assert.deepEqual(errors,[]);assert.equal(decoded,rows.length);
    const result={engine,version:browser.version(),decoded,uniqueRequests:requests.size,errors};
    console.log(result);
    writeFileSync(out+'art-check-'+engine+'.json',JSON.stringify(result,null,2)+'\n');
  }finally{await browser.close();await app.close();}
}
