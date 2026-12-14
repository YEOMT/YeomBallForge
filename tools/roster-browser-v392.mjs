// Offline browser checks. Render the shipped client using live engine frames,
// local practice fixtures and synthetic student identifiers only.
import {pathToFileURL} from 'node:url';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';

const engine=process.argv[2]||'chromium',out=process.argv[3]||'docs/evidence-v3.9.2/tests/browser';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const origin='http://127.0.0.1/YeomBallForge/';
const jobs=['sig_pure_basic','sig_golden_spin','sig_vampire'];
const files=JSON.parse(await readFile('public/assets/ball-v32/manifest-v392.json','utf8')).files;
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
const report={engine,version:browser.version(),screens:[],errors:[]};
await mkdir(out,{recursive:true});
async function open(width,height,fail=false){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:width<=844?2:1,
    hasTouch:width<=1024,isMobile:width<=844,serviceWorkers:'block'});
  p.setDefaultTimeout(30000);
  p.on('pageerror',e=>report.errors.push(e.message));
  await p.route('**/*',async route=>{
    const url=route.request().url();
    if(!url.startsWith(origin))return route.abort();
    const file=decodeURIComponent(new URL(url).pathname.slice('/YeomBallForge/'.length))||'index.html';
    if(!/^[a-zA-Z0-9_.\/-]+$/.test(file)||file.includes('..'))return route.abort();
    if(file==='config.js')return route.fulfill({contentType:'text/javascript',body:'window.BALLFORGE_CONFIG={version:"3.9.2",wsUrl:"",requiresBackend:true}'});
    if(fail&&file.endsWith('_awaken_core.png'))return route.fulfill({status:404,body:''});
    try{await route.fulfill({path:file.startsWith('packages/')?file:'public/'+file});}
    catch{await route.abort();}
  });
  await p.goto(origin);
  return p;
}
function frames(classId){
  const builds=[classId,jobs[0]].map((id,i)=>({...signaturePreset(id,19,'abc','a'),id:String(i),name:i?'연습 상대':'연습 공'}));
  const a=createArena(builds,{seed:39251,id:classId}),list=[];
  const need=classId===jobs[1]?'steelball-impact':'vampire-heal';
  let event;
  while(!a.done&&a.tick<2400){
    stepArena(a);
    if(a.tick%3&&!a.done)continue;
    const f=arenaSnapshot(a);
    f.events=f.events.filter(e=>e.tick>f.tick-3);
    list.push(f);
    event??=f.events.find(e=>e.kind===need);
    if(event&&f.tick>=event.tick+32)break;
  }
  assert.ok(event,need);
  return list.filter(f=>f.tick>event.tick-72||classId===jobs[1]&&f.tick<=68);
}

async function gallery(p,row){
  await p.click('[data-open="art"]');
  await p.click('[data-stage="20"]');
  row.normal=await p.locator('.art-grid:not(.art-rare) .sg-card').count();
  row.locked=await p.locator('.art-rare .sg-card.is-secret').count();
  assert.equal(row.normal,16);assert.equal(row.locked,10);
  assert.equal(await p.locator('[data-guide-job="sig_bomb"]').count(),0);
  await p.click('.sg-archive summary');
  await p.locator('.sg-archive img').evaluateAll(imgs=>Promise.all(imgs.map(i=>{i.loading='eager';return i.decode();})));
  row.cards=await p.evaluate(async ids=>{
    const {guideMarkup,bindGuide}=await import('./signature-guide.js');
    const {signaturePick}=await import('./packages/content/signature-v3.js');
    const root=document.querySelector('#dialog-content');
    root.innerHTML=guideMarkup(ids);bindGuide(root,ids);
    const panel=root.querySelector('.sig-guide .sg-info');
    const select=root.querySelector('.sg-pick select:last-child');
    const names=[];
    for(const id of ids){
      root.querySelector('[data-guide-job="'+id+'"]').click();
      for(const n of [3,6,9,12,15,16,18,20]){
        select.value=String(n);select.dispatchEvent(new Event('change'));
        for(const d of n===16?'ab':'abc'){
          const card=signaturePick(id,n===16?'domain':n,d);
          if(!panel.textContent.includes(card.name))throw Error('missing '+card.id);
          names.push(card.id);
        }
      }
    }
    return new Set(names).size;
  },jobs);
  assert.equal(row.cards,69);
  await p.click('#dismiss');
}

async function growth(p,row,save){
  await p.evaluate(async()=>{
    const {signaturePreset,initialSignature,signatureAction,signatureRef}=await import('./packages/content/signature-build.js');
    const {signatureQuote}=await import('./packages/content/signature-economy.js');
    const {signatureForge,refreshOfferClock,signatureDraft}=await import('./signature-forge.js');
    const {drawEmblem}=await import('./arena.js');
    const {preloadVisuals,resolveBallVisual}=await import('./visual-assets.js');
    const root=document.querySelector('#dialog-content');
    document.querySelector('#dialog-title').textContent='강화';
    document.querySelector('#overlay').showModal();
    const prep=b=>Object.assign(b,{instanceId:'demo',generation:1,slotId:0,tickets:30});
    function upgrade(me,draws){
      const receipt=signatureAction(me,{type:'enhance',commandId:'enhance',protect:false,quote:signatureQuote(me),...signatureRef(me)},0,{draw:()=>draws.shift()});
      signatureAction(me,{type:'ackForge',resultId:receipt.resultId,...signatureRef(me)},1000);
    }
    window.check=async({id,n})=>{
      let me,draft;
      if(n==='roster'){
        me=prep(initialSignature());upgrade(me,[0]);draft=signatureDraft(me,'sigPreview','sig_pure_basic');
      }else if(n==='offer'){
        me=prep(signaturePreset('sig_pure_basic',19,'abc','a',1));
        upgrade(me,[0,0,id==='sig_vampire'?.99:.89]);
        if(me.hiddenOffer?.classId!==id)throw Error('offer '+JSON.stringify(me.hiddenOffer));
      }else if(n===16||n===20){
        me=prep(signaturePreset(id,n-2));upgrade(me,[0,.9]);
      }else me=prep(signaturePreset(id,Math.min(19,n-1),'abc','a',Math.max(0,n-20)));
      await preloadVisuals([me]);
      root.innerHTML=signatureForge({me,draft,room:{phase:'ACTIVE'},options:{},busy:false,receiptReady:true});
      refreshOfferClock(root,1000);drawEmblem(root.querySelector('[data-emblem]'),me);
      await Promise.all([...root.querySelectorAll('img')].map(img=>{img.loading='eager';return img.decode();}));
      const buttons=[...root.querySelectorAll('button')];
      const bad=buttons.filter(btn=>{
        btn.scrollIntoView({block:'nearest',behavior:'instant'});
        const r=btn.getBoundingClientRect();
        return !r.width||r.left<0||r.right>innerWidth+1||r.bottom>innerHeight+1||r.top<0||btn.scrollWidth>btn.clientWidth+2;
      }).map(b=>b.textContent.slice(0,32));
      root.scrollTop=0;root.closest('dialog').scrollTop=0;
      const v=resolveBallVisual(me);
      return {buttons:buttons.length,bad,overflow:root.scrollWidth-root.clientWidth,text:root.innerText,
        stage:v.stage,visual:v.visualId,actual:v.classId};
    };
  });
  row.growth=[];
  for(const id of jobs)for(const n of id===jobs[0]?[1,'roster',2,16,20,21,22]:['offer',2,16,20,21,22]){
    const {text,...result}=await p.evaluate(arg=>window.check(arg),{id,n});
    row.growth.push({id,n,...result});
    if(n===1)assert.equal(result.actual,'basic');
    else if(n==='roster')assert.equal(result.buttons,17);
    else if(n==='offer')assert.match(text,/Lv.2로 전직/);
    else{
      assert.equal(result.actual,id);
      assert.equal(result.stage,n>=20?'transcend':n>=16?'awaken':'base');
      if(n===22)assert.match(text,/최고 레벨/);
      if((n===16||n===20)&&id===jobs[0])assert.ok(text.includes('(상시)'));
    }
    if(result.bad.length||result.overflow>1||save&&(n===16||n==='offer'||n==='roster'))
      await p.screenshot({path:out+'/'+engine+'-'+row.width+'-'+id+'-'+n+'.png',scale:'css',animations:'disabled'});
  }
  await p.click('#dismiss');
}

async function battle(p,row,duel,mode,save){
  const {shots,...evidence}=await p.evaluate(async({duel,mode,save})=>{
    const {ArenaView}=await import('./arena.js');
    const {preloadVisuals,assetLoadStats}=await import('./visual-assets.js');
    await preloadVisuals(duel[0].balls.map(b=>({...b,abilityRevision:duel[0].abilityRevision})));
    const canvas=document.createElement('canvas');
    document.body.replaceChildren(canvas);
    const w=Math.min(innerWidth-12,innerHeight-90,680);
    canvas.style.cssText='display:block;width:'+w+'px;height:'+Math.min(innerHeight-12,w+108)+'px';
    const v=new ArenaView(canvas,{sound:false,replay:true,low:mode==='low',reduced:mode==='reduced'});
    cancelAnimationFrame(v.frameId);
    const source=duel[0].balls[0],classId=source.classId;
    const ctx=v.ctx,seen=new Set(),notes=new Set(),parts=new Set(),shots={};
    const paint=ctx.drawImage.bind(ctx);
    ctx.drawImage=(img,...args)=>{
      const match=img?.src?.match(/_part_(\w+)\.png$/);
      if(match){parts.add(match[1]);seen.add(match[1]);}
      return paint(img,...args);
    };
    let peak=0,paid=false,heal=false;
    const take=key=>{if(save&&!shots[key])shots[key]=canvas.toDataURL().split(',')[1];};
    let i=0;
    for(const frame of duel){
      parts.clear();
      v.update(frame);v.frame(1000+i++*50);cancelAnimationFrame(v.frameId);
      peak=Math.max(peak,v.fx.length);
      if(parts.has('golden_ratio')&&v.current.balls[0].signature.spinAim)take('warning');
      if(v.current.balls[0].signature.fangAim)take('warning');
      const shot=v.current.objects.find(o=>o.kind==='steelball');
      if(shot&&Math.hypot(shot.x-v.current.balls[0].x,shot.y-v.current.balls[0].y)>52)take('flight');
      for(const e of v.fx){
        if(e.sourceId!==source.id)continue;
        notes.add(e.kind);
        if(e.type==='hit'&&e.damage>0&&['fang-impact','steelball-impact'].includes(e.kind)){
          paid=true;if(v.timeline.tick>=e.tick+2)take('impact');
        }
      }
      if(parts.has('bat_open')||parts.has('bat_closed')){
        heal||=v.readout.support.has(source.id+'/heal');
        if(parts.has('bat_closed')||mode!=='normal')take('return');
      }
    }
    const result={classId,mode,fromTick:duel[0].tick,toTick:duel.at(-1).tick,frames:duel.length,
      peak,paid,heal,parts:[...seen],notes:[...notes],failed:assetLoadStats().failed,
      unknown:[...v.readout.unknown],size:[canvas.width,canvas.height],shots};
    v.destroy();
    return result;
  },{duel,mode,save});
  row.duels.push(evidence);
  for(const [key,data] of Object.entries(shots))
    await writeFile(out+'/'+engine+'-'+row.width+'-'+evidence.classId+'-'+mode+'-'+key+'.png',Buffer.from(data,'base64'));
  assert.ok(!evidence.failed&&evidence.paid);
  assert.deepEqual(evidence.unknown,[]);
  assert.ok(evidence.peak<=(mode==='low'?24:96));
  if(evidence.classId===jobs[1]){
    assert.ok(evidence.parts.includes('golden_ratio'));
    assert.ok(evidence.parts.includes('steelball')||evidence.parts.includes('steelball_transcend'));
  }else{
    assert.ok(evidence.heal&&evidence.parts.includes('bat_open'));
    assert.equal(evidence.parts.includes('bat_closed'),mode==='normal');
  }
}

async function images(){
  const p=await open(390,844,true);
  const fallback=await p.evaluate(async ids=>{
    const v=await import('./visual-assets.js');
    const balls=ids.map(classId=>({classId,level:15}));
    await v.preloadVisuals(balls);
    return {failed:v.assetLoadStats().failed,found:balls.map(b=>v.coreImage(b)?.src.split('/').at(-1))};
  },jobs);
  report.fallback=fallback;
  assert.equal(fallback.failed,3);
  for(const [index,name] of fallback.found.entries())assert.equal(name,'ball_'+jobs[index].slice(4)+'_awaken_card.png');
  await p.close();
  const q=await open(390,844);
  report.alpha=await q.evaluate(async files=>{
    const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});
    for(const f of files){
      const img=new Image();img.src='./assets/ball-v32/'+f.path;await img.decode();
      if(img.naturalWidth!==f.width||img.naturalHeight!==f.height)throw Error(f.path);
      c.width=f.width;c.height=f.height;ctx.drawImage(img,0,0);
      const d=ctx.getImageData(0,0,c.width,c.height).data;
      if(d[3]||d.at(-1)||!d.some((x,i)=>i%4===3&&x>128))throw Error('alpha: '+f.path);
    }
    return files.length;
  },files);
  assert.equal(report.alpha,32);await q.close();
}

async function scales(duels){
  const p=await open(820,520);
  const {png,...measure}=await p.evaluate(async duels=>{
    const {preloadVisuals}=await import('./visual-assets.js');
    const {paintCore}=await import('./painted-core.js');
    const {drawSpin,drawSteelball,drawSpinEvent,drawLeech}=await import('./roster-art-v392.js');
    const [gold,vamp]=duels;
    const warned=gold.find(f=>f.balls[0].signature.spinAim);
    const b={...warned.balls[0],abilityRevision:warned.abilityRevision,x:0,y:0};
    const v={...vamp[0].balls[0],abilityRevision:vamp[0].abilityRevision};
    const hit=gold.flatMap(f=>f.events).find(e=>e.kind==='steelball-impact');
    const heal=vamp.flatMap(f=>f.events).find(e=>e.kind==='vampire-heal');
    const shots=gold.flatMap(f=>f.objects).filter(o=>o.kind==='steelball'&&o.angle);
    await preloadVisuals([b,v]);
    const canvas=document.createElement('canvas'),c=canvas.getContext('2d',{willReadFrequently:true});
    canvas.width=820;canvas.height=520;
    c.fillStyle='#111E33';c.fillRect(0,0,820,520);
    c.fillStyle='#E7F5FF';c.font='bold 16px sans-serif';
    for(const [i,s] of ['본체','예고','철구','초월','실제 적중'].entries())c.fillText(s,140+i*141,36);
    const sizes=[32,48,64],bats=[12,18,24,32],diff=[];
    for(const [i,size] of sizes.entries()){
      const y=92+i*108;
      c.fillText(size+' px',24,y+6);
      for(let j=0;j<5;j++){
        c.save();c.translate(156+j*141,y);const scale=size/(2*b.r);c.scale(scale,scale);
        if(j<=1){
          if(j===1)c.rotate(drawSpin(c,b,warned.tick,{}));
          paintCore(c,b,0,0,b.r);
        }else if(j<=3){
          const o=shots.find(o=>o.upgraded===(j===3));
          drawSteelball(c,b,{...o,x:0,y:0},null,0,3,1,[],{});
        }else drawSpinEvent(c,{...hit,x:0,y:0},48,{});
        c.restore();
      }
    }
    c.fillText('확정 회복',20,409);c.fillText('펼친 날개',20,450);c.fillText('접은 날개',20,490);
    for(const [i,size] of bats.entries()){
      const x=168+i*183;
      c.fillText(size+' px',x-24,409);
      const samples=[];
      for(const [j,age] of [0,72].entries()){
        const y=445+j*40;
        c.save();c.translate(x,y);c.scale(size/24,size/24);
        drawLeech(c,{...heal,fromX:0,endX:0,fromY:0,endY:0},v,age,{});
        c.restore();
        samples.push(c.getImageData(x-size/2,y-size/2,size,size).data);
      }
      let count=0;
      for(let k=0;k<samples[0].length;k+=4)if(Math.abs(samples[0][k]-samples[1][k])>20)count++;
      diff.push(count);
    }
    return {sizes,bats,diff,png:canvas.toDataURL().split(',')[1]};
  },duels);
  assert.ok(measure.diff.every(n=>n>0));report.scales=measure;
  await writeFile(out+'/'+engine+'-scales.png',Buffer.from(png,'base64'));
  await p.close();
}
try{
  const duels=jobs.slice(1).map(frames);
  for(const [width,height] of [[360,800],[390,844],[844,390],[1024,768],[1366,768],[1920,1080]]){
    const row={width,height,duels:[]};
    report.screens.push(row);
    const p=await open(width,height);
    await gallery(p,row);
    const save=engine==='chromium'&&[360,1366].includes(width);
    await growth(p,row,save);
    for(const mode of ['normal','low','reduced'])for(const duel of duels)
      await battle(p,row,duel,mode,save&&mode==='normal');
    await p.close();
    console.log(engine,width,'checked');
  }
  await images();
  await scales(duels);
  assert.deepEqual(report.errors,[]);
  assert.ok(report.screens.every(s=>s.growth.every(r=>!r.bad.length&&r.overflow<=1)));
  report.result='PASS';
}catch(e){
  report.result='FAIL';report.failure=e.message;throw e;
}finally{
  await writeFile(out+'/'+engine+'.json',JSON.stringify(report,null,2)+'\n');
  await browser.close();
}
