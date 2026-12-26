// Offline browser review of actual loader URLs + face masks. Playwright is
// a workstation dependency, not shipped in the client.
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve,sep} from 'node:path';
const engine=process.env.ART_BROWSER||'webkit';
const runner=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await runner[engine].launch({executablePath:process.env.CHROME_PATH});
const out='docs/evidence-v3.23.0/';
mkdirSync(out,{recursive:true});
try{
  const page=await browser.newPage({viewport:{width:1500,height:500}});
  const local=resolve('public')+sep;
  const failures=[],loaded=new Set();
  page.on('response',res=>{
    if(res.ok())loaded.add(new URL(res.url()).pathname);
    else failures.push(res.url());
  });
  page.on('pageerror',e=>failures.push(String(e)));
  await page.route('**/*',route=>{
    const {pathname}=new URL(route.request().url());
    if(pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><main></main>'});
    const pkg=pathname.startsWith('/packages/'),path=resolve(pkg?'.':'public',pathname.slice(1));
    if(!path.startsWith(pkg?resolve('packages')+sep:local)||!(/\.(js|png)$/).test(path))return route.abort();
    return route.fulfill({path});
  });
  await page.goto('http://art.local/');
  const {records,portraits}=await page.evaluate(async()=>{
    const {four323}=await import('/visual-map-v323.js');
    const {portrait}=await import('/ball-ui.js');
    const {coreImage,preloadVisuals,resolveBallVisual}=await import('/visual-assets.js');
    const {face323}=await import('/face323.js');
    const root=document.querySelector('main');
    const section=(id,title,cols)=>{
      const h=document.createElement('section');
      h.id=id;h.innerHTML='<h2>'+title+'</h2><div></div>';root.append(h);
      const grid=h.lastChild;grid.style.gridTemplateColumns='repeat('+cols+',1fr)';
      return grid;
    };
    const sheet=section('sprites','01   /   RUNTIME PNG     ·     101',6);
    const sizes=section('sizes','02   /   CORE      128 px     +     32 px',4);
    const faces=section('faces','03   /   STATE LAYERS     ·     24',6);
    const cell=(grid,label)=>{
      const figure=document.createElement('figure'),text=document.createElement('figcaption');
      text.textContent=label;figure.append(text);grid.append(figure);
      return figure;
    };
    const addImage=(figure,src,n)=>{
      const im=new Image(n,n);im.src=src;figure.prepend(im);return im;
    };
    const icons=section('portraits','04   /   CARD + ICON     ·     24',4);
    const records=[],portraits=[];
    for(const [i,stage]of ['base','awaken','transcend'].entries()){
      for(const {classId,visualId}of four323){
        const b={classId,targetDisplayLevel:[10,16,20][i],abilityRevision:30};
        const f=cell(icons,visualId+' / '+stage);
        f.insertAdjacentHTML('afterbegin',portrait(b,'art-card')+portrait(b));
        if(f.querySelectorAll('img').length!==2)throw Error('Unexpected attachment '+classId);
        for(const image of f.querySelectorAll('img')){
          image.loading='eager';
          await image.decode();
          const kind=image.dataset.ballKind;
          const path=new URL(image.currentSrc).pathname;
          if(image.dataset.ballStage!==stage||image.naturalWidth!==(kind==='card'?512:128)||
              image.currentSrc!==resolveBallVisual(b)[kind+'Url'])throw Error('Wrong form '+path);
          portraits.push([classId,stage,kind,image.naturalWidth,path]);
        }
      }
    }
    for(const row of four323){
      for(const set of [row.images,row.parts,row.effects])for(const path of Object.values(set)){
        const file=path.split('/').at(-1),src='/assets/ball-v32/'+path;
        const image=addImage(cell(sheet,file),src,116);
        await image.decode();
        records.push([file,image.naturalWidth,image.naturalHeight,src]);
      }
    }
    for(const [i,stage]of ['base','awaken','transcend'].entries()){
      for(const {classId,visualId,parts}of four323){
        const b={classId,targetDisplayLevel:[10,16,20][i],abilityRevision:30};
        await preloadVisuals([b]);
        const v=resolveBallVisual(b), f=cell(sizes,visualId+' / '+stage);
        addImage(f,v.coreUrl,32);addImage(f,v.coreUrl,128);
        for(const key of Object.keys(parts).filter(k=>/_(panic|tease|dismay|horror|soot|ready|miss|out)$/.test(k))){
          const canvas=document.createElement('canvas');canvas.width=canvas.height=216;
          const c=canvas.getContext('2d');c.translate(108,108);c.scale(216/256,216/256);
          c.drawImage(coreImage(b),-128,-128,256,256);
          if(!face323(c,b,key,92))throw Error('Missing expression '+key);
          cell(faces,stage+' / '+key).prepend(canvas);
        }
      }
    }
    await Promise.all([...document.images].map(im=>im.decode()));
    return {records,portraits};
  });
  await page.addStyleTag({content:`
    *{box-sizing:border-box}body{background:#101d32;color:#e2edff;margin:0;font:12px monospace}
    section{padding:18px}h2{font:bold 20px sans-serif;letter-spacing:2px;color:#8cdde6;margin:5px 0 18px}
    section>div{display:grid;gap:6px}figure{margin:0;display:flex;align-items:center;justify-content:center;
    flex-wrap:wrap;border-radius:5px;background:#273854;padding:2px 0 9px}
    figure:nth-child(3n+2){background:#425575}figcaption{width:100%;font:10px monospace;text-align:center}
    #faces figure{background:#e4eaf0;color:#1f3240}#faces figcaption,#sizes figcaption{font:14px monospace}
    #portraits img{width:70px}#portraits .art-card img{width:206px}#portraits figcaption{font:14px monospace}
  `});
  if(failures.length||new Set(records.map(r=>r[3])).size!==101)throw Error('Decode failure '+failures);
  if(portraits.length!==24||portraits.some(row=>!loaded.has(row[4])))throw Error('Missing portrait response');
  for(const id of ['sprites','sizes','faces','portraits'])await page.locator('#'+id).screenshot({path:out+'art-'+id+'.jpg',quality:93});
  writeFileSync(out+'art-browser.csv',['file,width,height,url',...records.map(row=>row.join(','))].join('\n')+'\n');
  writeFileSync(out+'art-portraits.csv',['class,stage,kind,width,url',...portraits.map(row=>row.join(','))].join('\n')+'\n');
  console.log(engine+' '+browser.version()+': '+records.length+' sprites, 12 stages, 24 expressions');
}finally{await browser.close()}
