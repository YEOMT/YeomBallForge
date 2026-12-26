// Verify rendered, packed server snapshots with a cold ArenaView per seek.
// npm run build, then CHROME_PATH=... PLAYWRIGHT_MODULE=... node tools/frames323.mjs
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve,extname} from 'node:path';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';
import {four323 as art} from '../public/visual-map-v323.js';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const out=process.argv[2]||'docs/evidence-v3.23.0/arena';
await mkdir(out,{recursive:true});
const palette=['stormcloud','blackfang','baseball','tagbomb'];
const sources=new Map();
const scenes=['duo','triangle','warning','hunt','pass','stack','fuse','homer','out','score','hidden','duel'];
function build(roster,lv,k,seed,ids=roster.map(id=>'sig_'+id)){
  const builds=roster.map((id,i)=>({
    ...signaturePreset(ids[i],lv-1,'abc'[(k+i)%3].repeat(7),'ab'[k%2]),id:'s'+i,
    name:['최준','이수현','윤성재','정효원'][i]
  }));
  return createArena(builds,{seed,id:'capture',mode:roster.length===4?'duo':'duel',duoParty:roster.length===4,outcomePolicy:'ranking',limitTicks:2400});
}
function collect(params){
  const a=build(...params);
  while(!a.done){
    stepArena(a);
    if(a.tick%3||a.done)continue;
    const live=a.balls.filter(b=>b.alive);
    const picks=[],marks=new Map();
    for(const b of a.balls){
      const s=b.sig.state.v323,n=s.name;
      if(b.alive){
        const key=n+params[1];
        if(s.phase!=='hide'&&s.phase!=='warning')picks.push(key);
        if(b.sig.public?.zone||b.sig.zone)picks.push(n+'-zone-'+params[2]%2);
        if(s.impact&&a.tick-s.impact.tick<6)picks.push(s.impact.kind+'-'+s.impact.ult);
        if(n==='stormcloud'){
          if(s.pins.length)picks.push('rod'+s.pins.length);
          if(s.charge)picks.push('charges'+s.charge);
          if(s.cast){
            picks.push((a.tick<s.cast.at?'tele-':'bolt-')+s.cast.ult+s.cast.surge);
            if(a.tick<s.cast.at&&live.length===4)picks.push('triangle');
          }
        }
        if(n==='blackfang'){
          picks.push(s.phase+'-'+s.devour+'-'+s.charge);
          if(s.shield)picks.push('shield');
          if(s.phase==='lunge')picks.push('hunt');
          if(s.phase==='warning')picks.push('warning');
          if(s.phase==='hide'&&live.length===4&&a.tick>100)picks.push('hidden');
        }
        if(n==='tagbomb'){
          const q=s.bomb;
          if(q){
            marks.set(q.holderId,(marks.get(q.holderId)||0)+1);
            const t=a.index.get(q.holderId);
            picks.push('carrier'+(b===t?(q.passes?'again':'start'):t.teamId===b.teamId?'friend':'enemy')+q.skull);
            if(q.end-a.tick<55&&q.end>a.tick)picks.push('fuse');
            if(q.passes&&a.tick-q.lastPass<6)picks.push('pass','transfer'+q.ult);
            if(q.skull&&a.tick-q.start<18)picks.push('skull');
          }
          if(s.last&&a.tick-s.last.tick<9)picks.push('burst'+s.last.friendly+s.last.clutch);
        }
        if(n==='baseball'){
          if(s.fence&&a.tick-s.fence.tick<6)picks.push('wall-contact');
          if(s.ready)picks.push('sweet'+params[1]);
          if(s.seq&&a.tick-s.at<9)picks.push('swing'+s.last+s.struck);
          if(s.last==='홈런'&&a.tick-s.at<6)picks.push('homer');
          if(live.length===4&&params[0].every(id=>id===n)&&a.tick>230)picks.push('score');
        }
      }
      if(s.o===3)picks.push('out');
    }
    if(Math.max(0,...marks.values())>=2)picks.push('stack');
    if(a.tick===180)picks.push(live.length===4?'duo':'duel');
    if(a.tick===450||a.tick===600||a.tick===720||a.tick===900)
      picks.push('zone-'+params[0][0]+'-'+params[2]+'-'+a.tick);
    const fresh=picks.filter(n=>!sources.has(n));
    if(fresh.length){
      const snap=arenaSnapshot(a),frame=unpackFrame(packFrame({...snap,events:[]})); frame.events=JSON.parse(JSON.stringify(snap.events));
      assert.deepEqual(frame,JSON.parse(JSON.stringify(snap)));
      const row={params,frame,names:fresh};
      fresh.forEach(n=>sources.set(n,row));
    }
  }
}
for(const lv of [20,16,10])for(let i=0;i<6;i++)collect([palette,lv,i,32310+i]);
for(const id of palette)for(let i=0;i<6;i++)collect([Array(4).fill(id),20,i,32363+i]);
for(let i=0;i<12;i++)collect([[palette[i%4],palette[(i+1)%4]],20,i,32600+i]);
const rows=Array.from(new Set(sources.values()));
console.log(rows.length,'independent replay frames',scenes.filter(n=>!sources.has(n)));
// Exercise raw practice snapshots too. JSON strips undefined fields on network replay.
const existing=Object.keys(SIGNATURE_CLASSES).filter(id=>!palette.includes(id.slice(4)));
assert.equal(existing.length,50);
const mixed=existing.map((id,i)=>{
  const ids=[id,'sig_'+palette[i%4]];
  const params=[ids,20,i%6,32380+i];
  const a=build(...params,ids);
  while(!a.done&&a.tick<180)stepArena(a);
  return {params,frame:arenaSnapshot(a)};
});
const issues=[];
const browser=await pw.chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
const sizes=[[390,844],[844,390],[1024,768],[1366,768]];
const report={browser:browser.version(),emulation:true,sizes,issues,existing:[...existing],uses:{},screens:{},frames:0};
try{
  for(const root of ['dist','public']){
    const page=await browser.newPage({viewport:{width:820,height:760},deviceScaleFactor:1});
    const base='http://localhost/'+(root==='dist'?'YeomBallForge/':'');
    page.on('pageerror',e=>issues.push(String(e)));
    await page.route('**/*',async route=>{
      const url=route.request().url();
      if(!url.startsWith(base))return route.abort();
      const file=url.slice(base.length).split('?')[0];
      if(file==='capture')return route.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0;background:#06142c}</style><body>'});
      try{
        const body=await readFile(resolve(root==='public'&&file.startsWith('packages/')?'.':root,file));
        await route.fulfill({body,contentType:extname(file)==='.js'?'text/javascript':'image/png'});
      }catch{issues.push(file);await route.abort();}
    });
    await page.goto(base+'capture');
    await page.evaluate(async()=>{
      const {ArenaView}=await import('./arena.js');
      const {preloadVisuals}=await import('./visual-assets.js');
      const {withArtRevision}=await import('./awakened-visuals.js');
      const p=CanvasRenderingContext2D.prototype,draw=p.drawImage,txt=p.fillText;
      let paths,labels;
      p.drawImage=function(image,...rest){
        if(paths&&image.src)paths.add(image.src.split('/').at(-1));
        return draw.call(this,image,...rest);
      };
      p.fillText=function(label,...args){
        if(labels)labels.push(String(label));
        return txt.call(this,label,...args);
      };
      window.render=async({frame,o})=>{
        const f=withArtRevision(frame);
        await preloadVisuals(f.balls);
        const canvas=document.createElement('canvas');
        canvas.style.cssText='display:block;width:100vw;height:100vh';
        document.body.replaceChildren(canvas);
        const view=new ArenaView(canvas,{sound:false,replay:true,shake:false,...o});
        cancelAnimationFrame(view.frameId);view.accept(f,1000);
        paths=new Set();labels=[];
        view.paintSample({frame:f,next:f,tick:f.tick,effectTime:f.tick*1000/60,alpha:0},1000,true);
        const data={files:[...paths],labels};
        paths=labels=undefined;
        view.destroy();return data;
      };
    });
    const render=async(row,o={})=>{
      const {frame,params}=row;
      const info=await page.evaluate(async input=>window.render(input),{frame,o});
      const n=frame.balls.filter(b=>b.four?.baseball).length;
      assert.equal(info.labels.filter(v=>/^O[0-3]$/.test(v)).length,n);
      for(const b of frame.balls){
        const a=b.four?.baseball;
        if(a?.last)assert(info.labels.includes(a.last));
        if(a?.o===3)assert(info.labels.includes('3아웃 · 탈락'));
      }
      if(o.low){
        for(const b of frame.balls){
          const fang=b.four?.blackfang;
          if(b.alive&&['hide','warning'].includes(fang?.phase))
            assert(info.files.includes('blackfang_blink.png'));
          const tag=b.four?.tagbomb?.bomb;
          if(tag&&tag.end>frame.tick){
            const s=(tag.end-frame.tick)/60;
            assert(info.labels.includes(s<=1?(Math.ceil(s*10)/10).toFixed(1):String(Math.ceil(s))));
          }
        }
      }
      for(const file of info.files)report.uses[file]??={params,tick:frame.tick};
      report.frames++;
    };
    for(const row of mixed)await render(row,{low:root==='public'});
    if(root==='public'){
      for(const row of rows)await render(row);
    }
    const shots=root==='dist'?scenes:['duo','homer','triangle','stack','out','hidden','fuse','score'];
    for(const [i,name] of shots.entries()){
      if(!sources.has(name)){issues.push(name);continue;}
      const [width,height]=sizes[i%4];
      await page.setViewportSize({width,height});
      const row=sources.get(name);
      const o=root==='dist'?{}:{effects:false,reduced:true,low:true};
      await render(row,o);
      const key=root+'-'+name;
      report.screens[key]={params:row.params,tick:row.frame.tick,width,height,o};
      await page.screenshot({path:out+'/'+key+'.jpg',quality:89});
    }
    await page.close();
  }
}finally{await browser.close();}
const expected=art.flatMap(b=>[...Object.values(b.parts),...Object.values(b.effects),...Object.entries(b.images).filter(([k])=>k.endsWith('core')).map(([,v])=>v)]).map(p=>p.split('/').at(-1));
report.missing=expected.filter(name=>!report.uses[name]);
await writeFile(out+'/render.json',JSON.stringify(report,null,2)+'\n');
console.log(report.frames,'frames',expected.length,'expected',report.missing,issues);
assert.deepEqual(issues,[]);
assert.deepEqual(report.missing,[]);
