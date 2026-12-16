// Local render audit. Use a git archive of e03c01f at artifacts/v313/base for "before".
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const engine=process.argv[2]||'chromium',before=process.argv.includes('--before');
const dir='docs/evidence-v3.13.0/ui',prefix=before?'before':engine;
await mkdir(dir,{recursive:true});
const root=before?'../artifacts/v313/base/':'../';
const {createGameServer}=await import(root+'apps/server/index.js');
const {signaturePreset}=await import(root+'packages/content/signature-build.js');
const {createArena,stepArena,arenaSnapshot}=await import(root+'packages/sim/arena.js');
const frames={},log={errors:[],views:[],cases:[]};
function pair(id,l,r,seed,check,level=19){
  const a=createArena([{...signaturePreset(l,level,'bbbbbbb','b',level===19?3:0,level===19?'b':null),id:'a',name:'해솔'},
    {...signaturePreset(r,18,'abc','a'),id:'b',name:'가람'}],{id,seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  const recent=[];
  do{
    stepArena(a);
    recent.push(arenaSnapshot(a));
    if(recent.length>4)recent.shift();
    for(const [name,fn] of Object.entries(check))if(!frames[name]&&fn(a,recent.at(-1))){
      frames[name]=recent.slice();log.cases.push({id,name,seed,tick:a.tick,l,r,level});
    }
    if(Object.keys(check).every(k=>frames[k]))return;
  }while(!a.done);
}
const paid=kind=>a=>a.tickEvents.some(e=>e.kind===kind&&e.type==='hit'&&e.damage>0);
pair('terminal-audit','sig_bomb_reborn','sig_pure_basic',3,{
  fuse:(_,f)=>!!f.balls[0].six?.attached&&f.tick>5,
  terminal:a=>a.done&&paid('bomb311-blast')(a)
});
for(let seed=1;seed<=10&&(!frames.elastic||!frames.dot);seed++)
  pair('clarity','sig_balloon','sig_sporearmor',seed,{elastic:a=>a.tickEvents.some(e=>e.kind==='balloon-contact'),dot:paid('spore311-dot')});
if(!before){
  pair('reunion','sig_twin_shadow','sig_shooter',8,{
    scope:(_,f)=>f.tick>=29&&f.balls[0].four.shadow.state==='guard'&&!!f.balls[1].four.scope.circles.length,
    strike:(_,f)=>f.balls[1].four.scope.trace?.tick===f.tick,
    fusion:(_,f)=>f.balls[0].four.shadow.state==='fusion'
  });
  for(let seed=1;seed<=15&&!frames.complete;seed++)
    pair('collect','sig_daldong','sig_rebound',seed,{
      ingredients:a=>a.tick===12,heat:(_,f)=>f.balls[1].four.heat===5,complete:(_,f)=>f.tick===f.balls[0].four.pantry.completed+3});
}
console.log(log.cases.map(x=>x.name+'@'+x.tick));
assert.equal(Object.keys(frames).length,before?4:10);
const app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const base='http://127.0.0.1:'+app.server.address().port+'/';
const browser=await pw[engine].launch({headless:true,executablePath:engine==='chromium'?process.env.CHROME_PATH:undefined});
log.version=browser.version();
try{
  const p=await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block'});
  p.on('pageerror',e=>log.errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)log.errors.push(new URL(r.url()).pathname);});
  await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await p.goto(base);
  const shot=async label=>p.screenshot({path:dir+'/'+prefix+'-'+label+'.png',scale:'css',animations:'disabled'});
  if(!before){
    log.decoded=await p.evaluate(async()=>{
      const {four}=await import('./visual-map-v313.js');
      const paths=[...new Set(four.flatMap(r=>[...Object.values(r.images),...Object.values(r.parts),...Object.values(r.effects)]))];
      const images=new Map(),start=performance.now();
      for(const path of paths){
        const img=new Image();img.src='./assets/ball-v32/'+path;await img.decode();
        const can=document.createElement('canvas');can.width=can.height=img.width;
        const c=can.getContext('2d');c.drawImage(img,0,0);
        const pixels=c.getImageData(0,0,img.width,img.height).data;
        if(img.width!==img.height||pixels[3]!==0||!pixels.some((v,i)=>i%4===3&&v>128))throw Error(path);
        images.set(path,img);
      }
      const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=630;const c=canvas.getContext('2d');
      document.body.replaceChildren(canvas);document.body.style.cssText='margin:0;display:grid;place-items:center';
      for(let i=0;i<2;i++){
        c.fillStyle=i?'#e1eaf5':'#111e32';c.fillRect(0,315*i,1080,315);
        for(const [j,row] of four.entries()){
          c.fillStyle=i?'#10263c':'#dbf5ff';c.font='bold 18px system-ui';
          c.fillText(row.name,j*270+102,i*315+40);
          for(const [k,stem] of ['','awaken_','transcend_'].entries()){
            for(const [m,w] of [16,24,32,48].entries()){
              c.drawImage(images.get(row.images[stem+'icon']),j*270+30+m*60-w/2,i*315+92+k*83-w/2,w,w);
            }
          }
        }
      }
      return {count:images.size,decodeAndReadbackMs:performance.now()-start};
    });
    assert.equal(log.decoded.count,56);await shot('icons');
  }
  const widths=before?[[1366,768]]:[[1366,768],[768,1024],[390,844],[360,740],[844,390]];
  for(const [width,height] of widths){
    await p.setViewportSize({width,height});
    await p.evaluate(async({frames,width,height})=>{
      const {ArenaView}=await import('./arena.js');
      const {preloadVisuals}=await import('./visual-assets.js');
      const {withArtRevision}=await import('./awakened-visuals.js');
      const small=width<=390;
      document.body.replaceChildren();
      document.body.style.cssText='display:block;overflow:auto;margin:0;padding:0;height:auto';
      const panels=document.createElement('main');
      panels.style.cssText='width:100%;display:grid;grid-template-columns:repeat('+(width>700?2:1)+',minmax(0,1fr));gap:3px';
      document.body.appendChild(panels);
      for(const [name,series] of Object.entries(frames)){
        const canvas=document.createElement('canvas');canvas.dataset.name=name;
        canvas.style.cssText='display:block;width:100%;height:auto;aspect-ratio:1.55';
        panels.appendChild(canvas);
        const seq=series.map(withArtRevision),frame=seq.at(-1);
        await preloadVisuals(frame.balls);
        const view=new ArenaView(canvas,{sound:false,shake:false,reduced:small,low:small,replay:true});
        cancelAnimationFrame(view.frameId);
        for(const f of seq)view.accept(f,1000+(f.tick-frame.tick)*1000/60);
        const sample={frame,next:frame,tick:frame.tick,effectTime:1026,alpha:0};
        view.paintSample(sample,1000);
        if(frame.done)view.paintSample(sample,1080);
        view.destroy();
      }
      if(document.documentElement.scrollWidth>width+2)throw Error('overflow');
    },{frames,width,height});
    if(!before){
      const ui=await p.evaluate(async()=>{
        const {cupControls}=await import('./cup-bracket.js');
        const cp={stage:'round-live',selectedMatchId:'m',canSkip:true,roundSize:4};
        const host={teacher:true,room:{paused:false}};
        const box=document.createElement('aside');box.className='cup-panel';
        box.innerHTML='<div data-cup-actions>'+cupControls(host,cp)+'</div>';
        document.body.prepend(box);
        const button=box.querySelectorAll('[data-action=cupSkipResult]');
        const size=button[0]?.getBoundingClientRect();
        const res={buttons:button.length,visible:size?.height>=30&&size.x>=0&&size.right<=innerWidth+1,
          students:cupControls({...host,teacher:false},cp).length,
          pending:(cupControls(host,{...cp,skipping:true,canSkip:false}).match(/role="status"/g)??[]).length};
        return res;
      });
      assert.deepEqual(ui,{buttons:1,visible:true,students:0,pending:1});
      (log.cupControls??=[]).push({width,...ui});
      if([360,1366].includes(width))await p.locator('aside').first().screenshot({path:dir+'/'+prefix+'-cup-'+width+'.png'});
      await p.locator('aside').first().evaluate(el=>el.remove());
    }
    const sizes=await p.locator('canvas').evaluateAll(nodes=>nodes.map(n=>[n.dataset.name,n.width,n.height]));
    assert.ok(sizes.every(([,w,h])=>w>=310&&h>=190));log.views.push({width,height,sizes});
    if(before||[1366,390,844].includes(width)){
      await p.screenshot({path:dir+'/'+prefix+'-battles-'+width+'.png',fullPage:true,scale:'css'});
    }
  }
  assert.deepEqual(log.errors,[]);
}finally{
  await browser.close();app.server.closeAllConnections();await app.close();
  await writeFile(dir+'/'+prefix+'-canvas.json',JSON.stringify(log,null,2)+'\n');
}
