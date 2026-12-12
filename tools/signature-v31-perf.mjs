import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const out='docs/evidence-v3.1/';
await mkdir(out+'before',{recursive:true});
const baseline=resolve(process.env.V31_BASE||'artifacts/v31-base');
const sha=frames=>createHash('sha256').update(JSON.stringify(frames)).digest('hex');
const load=(root,file)=>import(pathToFileURL(resolve(root,file)).href);
async function generate(root){
  const {signaturePreset}=await load(root,'packages/content/signature-build.js');
  const {createArena,stepArena,arenaSnapshot}=await load(root,'packages/sim/arena.js');
  const players=['mace','crystal'].map((id,i)=>({...signaturePreset(id,19,i?'bca':'a',i?'a':'b'),id:'s'+i,name:i?'여울':'하늘'}));
  const a=createArena(players,{id:'perf',seed:31030,outcomePolicy:'ranking'});
  const frames=[arenaSnapshot(a)];let events=[];
  while(!a.done){
    stepArena(a);events.push(...a.tickEvents);
    if(a.tick%6===0||a.done){frames.push({...arenaSnapshot(a),events});events=[];}
  }
  return frames;
}
const before=await generate(baseline),after=await generate('.');
const browser=await chromium.launch();
const errors=[];
async function open(root,frames){
  const p=await browser.newPage({viewport:{width:640,height:720},deviceScaleFactor:1});
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if(url.hostname!=='perf.invalid')return r.abort();
    if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0}</style><canvas style="width:640px;height:720px"></canvas>'});
    const f=resolve(root,url.pathname.startsWith('/packages/')?'.'+url.pathname:'public'+url.pathname);
    if(!f.startsWith(resolve(root)+sep))return r.abort();
    try{await r.fulfill({path:f});}catch{errors.push(url.pathname);await r.abort();}
  });
  await p.goto('https://perf.invalid/');
  await p.evaluate(async frames=>{
    const [{ArenaView},assets]=await Promise.all([import('/arena.js'),import('/visual-assets.js')]);
    const canvas=document.querySelector('canvas');
    await assets.preloadVisuals(frames[0].balls);
    window.run=(data=frames,sampleOnly=false)=>{
      const v=new ArenaView(canvas,{sound:false});
      cancelAnimationFrame(v.frameId);
      const time=performance.now(),draw=[];
      // Timing ends at index 44. Replay correctness still uses the entire match.
      for(let i=0;i<data.length&&(!sampleOnly||i<=44);i++){
        const f=data[i];v.update(f);
        for(let j=0;j<6;j++){
          const start=performance.now();
          v.frame(f.done?v.finish.start+200:time+(i*6+j)*1000/60);
          cancelAnimationFrame(v.frameId);
          if(i>2&&i<=44)draw.push(performance.now()-start);
        }
      }
      const end=v.current;
      const result={draw,finalTick:end.tick,hp:end.balls.map(b=>b.hp),winner:end.outcome?.winnerId,seq:v.seq};
      v.destroy();return result;
    };
    window.sample=()=>run(frames,true).draw;
    run();
  },frames);
  await p.waitForLoadState('networkidle');
  return p;
}
try{
  const old=await open(baseline,before),current=await open('.',after);
  const report={scope:'DPR1 muted 640x720, same machine/Chromium, seed 31030, Lv.20 mace A vs crystal BCA. Costs are synchronous Canvas dispatch times at simulated 60Hz; no screen capture or GPU completion wait during measurement.',browser:browser.version(),seed:31030,
    beforeHash:sha(before),afterHash:sha(after),samples:[],errors};
  const oldEnd=await old.evaluate(()=>run());
  const replay=await current.evaluate(f=>run(f),before);
  const strip=({draw,...outcome})=>outcome;
  assert.deepEqual(strip(oldEnd),strip(replay));
  assert.equal(replay.winner,before.at(-1).outcome.winnerId);
  report.v30Replay=strip(replay);
  // Decouple changes in what happened from changes in drawing the same
  // objects. Feed both renderers a byte-identical v3.1 recording too.
  for(const p of [old,current])await p.evaluate(data=>{
    window.exact=()=>run(data,true);exact();
  },after);
  const quantile=(array,q)=>[...array].sort((a,b)=>a-b)[Math.ceil(array.length*q)-1];
  for(let k=0;k<3;k++){
    const row={};
    for(const [label,p] of (k%2?[['after',current],['before',old]]:[['before',old],['after',current]])){
      const result=await p.evaluate(()=>[...sample(),...sample(),...sample()]);
      row[label]={p95:+quantile(result,.95).toFixed(3),mean:+(result.reduce((a,b)=>a+b,0)/result.length).toFixed(3),n:result.length};
    }
    report.samples.push(row);
  }
  report.identicalFrames=[];
  for(let k=0;k<3;k++){
    const row={};
    for(const [label,p] of (k%2?[['after',current],['before',old]]:[['before',old],['after',current]])){
      const costs=await p.evaluate(()=>[...exact().draw,...exact().draw,...exact().draw]);
      row[label]=+quantile(costs,.95).toFixed(3);
    }
    report.identicalFrames.push(row);
  }
  const median=key=>quantile(report.identicalFrames.map(s=>s[key]),.5);
  report.sameFrameGrowthPct=+((median('after')/median('before')-1)*100).toFixed(2);
  for(const key of ['before','after'])report[key]=quantile(report.samples.map(s=>s[key].p95),.5);
  report.growthPct=+((report.after/report.before-1)*100).toFixed(2);
  assert.equal(errors.length,0);
  await writeFile(out+'render-compare.json',JSON.stringify(report,null,2)+'\n');
  console.log('p95',report.before,report.after,'change %',report.growthPct,'v3.0 playback',report.v30Replay);
}finally{await browser.close()}
