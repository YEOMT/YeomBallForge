// Reproduce the v3.1 comparison seed and playback in headless Chromium.
// Extract the v3.1 commit into artifacts/v32-base/ or specify V32_BASE.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

const out='docs/evidence-v3.2/',baseline=resolve(process.env.V32_BASE||'artifacts/v32-base');
const seed=31030,regular=['mace','crystal'],hidden=['gomu_pirate','muhahan'];
const load=(root,path)=>import(pathToFileURL(resolve(root,path)).href);
const sha=frames=>createHash('sha256').update(JSON.stringify(frames)).digest('hex');
async function generate(root,classes){
  const {signaturePreset}=await load(root,'packages/content/signature-build.js');
  const {createArena,stepArena,arenaSnapshot}=await load(root,'packages/sim/arena.js');
  const players=classes.map((id,i)=>({...signaturePreset(id,19,i?'bca':'a',i?'a':'b'),id:'s'+i,name:i?'여울':'하늘'}));
  const a=createArena(players,{id:'perf',seed,outcomePolicy:'ranking'});
  const frames=[arenaSnapshot(a)];let events=[];
  while(!a.done){
    stepArena(a);events.push(...a.tickEvents);
    if(a.tick%6===0||a.done){frames.push({...arenaSnapshot(a),events});events=[];}
  }
  assert.deepEqual(frames[0].balls.map(b=>b.classId),classes);
  return frames;
}
const before=await generate(baseline,regular),after=await generate('.',regular),expansion=await generate('.',hidden);
const reference=JSON.parse(await readFile('docs/evidence-v3.1/render-compare.json','utf8'));
assert.equal(sha(before),reference.afterHash,'v3.1 frame archive does not match the reviewed seed');
assert.equal(before[0].abilityRevision,2);
assert.equal(after[0].abilityRevision,3);
assert.equal(expansion[0].abilityRevision,3);
if(process.argv.includes('--check')){
  for(const data of [before,after,expansion])console.log(sha(data),data.length,data.at(-1).tick,data.at(-1).outcome);
  process.exit(0);
}

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||undefined});
const report={
  scope:'DPR 1, muted 640x720. Same seed, Lv.20, A vs BCA. Warm synchronous Canvas dispatch at simulated 60 Hz, snapshot indices 3–44. No screen capture, audio, network or GPU completion wait during timing.',
  seed,browser:browser.version(),cases:{},errors:[]
};
async function open(root,frames,label){
  const p=await browser.newPage({viewport:{width:640,height:720},deviceScaleFactor:1});
  p.on('pageerror',e=>report.errors.push(e.message));
  await p.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if(url.hostname!=='perf.invalid')return r.abort();
    if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0}</style><canvas style="width:640px;height:720px"></canvas>'});
    const file=resolve(root,url.pathname.startsWith('/packages/')?'.'+url.pathname:'public'+url.pathname);
    if(!file.startsWith(resolve(root)+sep))return r.abort();
    try{await r.fulfill({path:file});}catch{report.errors.push(url.pathname);await r.abort();}
  });
  await p.goto('https://perf.invalid/');
  const verified=await p.evaluate(async frames=>{
    const [{ArenaView},assets,fx]=await Promise.all([import('/arena.js'),import('/visual-assets.js'),import('/particle-sprites.js')]);
    const canvas=document.querySelector('canvas'),c=canvas.getContext('2d');
    const first=frames[0],last=frames.at(-1);
    // The revision lives on the frame, not a ball. Load the texture actually
    // used for this recording, even when playing old data in a newer build.
    const balls=first.balls.map(b=>({...b,abilityRevision:first.abilityRevision}));
    await Promise.all([assets.preloadVisuals(balls),fx.milestoneAssetsReady()]);
    function run(full){
      const v=new ArenaView(canvas,{sound:false,replay:true});
      cancelAnimationFrame(v.frameId);
      const draw=[],commits=[];
      if(full){
        const accept=v.accept.bind(v);
        v.accept=(f,now)=>{commits.push(f.tick);return accept(f,now);};
      }
      let now=10000;
      const step=()=>{v.frame(now);cancelAnimationFrame(v.frameId);now+=1000/60;};
      for(let i=0;i<frames.length&&(full||i<=44);i++){
        v.update(frames[i]);
        for(let j=0;j<6;j++){
          const start=performance.now();step();
          if(i>2&&i<=44)draw.push(performance.now()-start);
        }
      }
      if(full)for(let i=0;i<60&&!v.current?.done;i++)step();
      const end=v.current;
      const outcome={finalTick:end.tick,hp:end.balls.map(b=>b.hp),winner:end.outcome?.winnerId,reason:end.outcome?.reason,seq:v.seq};
      v.destroy();
      return {draw,outcome,commits};
    }
    // Instrument only the untimed full replay. Verify that both characters
    // really reached canvas.drawImage, instead of timing a placeholder orb.
    const seen=new Set(),drawImage=c.drawImage;
    c.drawImage=function(img,...rest){
      if(img.src?.endsWith('_core.png'))seen.add(new URL(img.src).pathname);
      return drawImage.call(this,img,...rest);
    };
    const {outcome,commits}=run(true);
    delete c.drawImage;
    if(JSON.stringify(commits)!==JSON.stringify(frames.map(f=>f.tick)))throw Error('Skipped recorded ticks');
    if(!last.done||last.tick!==outcome.finalTick||last.outcome.winnerId!==outcome.winner)throw Error('Playback did not reach the outcome');
    window.sample=()=>run(false).draw;
    window.assetStats=assets.assetLoadStats;
    return {outcome,seen:[...seen].sort()};
  },frames);
  const rev=frames[0].abilityRevision;
  const v32=rev===3;
  const expected=frames[0].balls.map(b=>v32?
    '/assets/ball-v32/classes/'+b.classId+'/ball_'+b.classId+'_transcend_core.png':
    '/assets/ball-v27/core/ball_'+b.classId+'_core.png').sort();
  assert.deepEqual(verified.seen,expected);
  assert.deepEqual(verified.outcome.hp,frames.at(-1).balls.map(b=>b.hp));
  await p.waitForFunction(()=>assetStats().pending===0);
  verified.assets=await p.evaluate(()=>assetStats());
  assert.equal(verified.assets.failed,0);
  report.cases[label]={hash:sha(frames),revision:rev,frames:frames.length,...verified,samples:[]};
  return p;
}
const quantile=(values,q)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*q)-1];
try{
  const pages=[];
  for(const [label,root,frames] of [
    ['v31',baseline,before],['v31ReplayOn32','.',before],['v32','.',after],['hidden32','.',expansion]
  ]){
    pages.push([label,await open(root,frames,label)]);
    console.log(label,report.cases[label].outcome);
  }
  const {v31,v31ReplayOn32,v32,hidden32}=report.cases;
  assert.deepEqual(v31.outcome,v31ReplayOn32.outcome);
  assert.deepEqual(v31.seen,v31ReplayOn32.seen);
  for(let i=0;i<3;i++){
    for(const [label,p] of i%2?[...pages].reverse():pages){
      const draw=await p.evaluate(()=>sample());
      assert.ok(draw.length>0);
      report.cases[label].samples.push({n:draw.length,p95ms:+quantile(draw,.95).toFixed(3),
        meanMs:+(draw.reduce((a,b)=>a+b,0)/draw.length).toFixed(3)});
    }
  }
  for(const c of Object.values(report.cases))c.p95MedianMs=quantile(c.samples.map(s=>s.p95ms),.5);
  const growth=c=>+((c.p95MedianMs/v31.p95MedianMs-1)*100).toFixed(2);
  report.sameFrameGrowthPct=growth(v31ReplayOn32);
  report.currentCombatGrowthPct=growth(v32);
  assert.deepEqual(report.errors,[]);
  await mkdir(out,{recursive:true});
  await writeFile(out+'render-compare.json',JSON.stringify(report,null,2)+'\n');
  console.log('p95 median ms',[v31,v31ReplayOn32,v32,hidden32].map(c=>c.p95MedianMs));
}finally{await browser.close();}
