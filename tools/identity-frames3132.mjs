// Render one recorded moment per returning class using the actual game renderer.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {writeFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES as roster} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const samples=[],strips=[],log={errors:[],cases:[],sequences:[]},dir='docs/evidence-v3.13.2/ui';
await mkdir(dir,{recursive:true});
const focus={
  sig_one_punch:['punch-contact','wallslam'],
  sig_balloon:['balloon-contact','balloon-bounce'],
  sig_warlord:['grab-start','grab-release','wallslam'],
  sig_golden_spin:['phi-complete','phi-impact'],
  sig_bomb_reborn:['bomb311-attach','bomb311-fused']
};
const subjects=['blaze','icewave','dash','mace','bloom','crescent','portal','shadow','shard','beam','cue-bank','scrap_mech',
  'white-light','collapse','time-rewind','signature-knuckle','gap-crack','brawler-fist','taichi-counter','rail-ram','body',
  'punch-contact','balloon-contact','grab-release','phi-complete','fang-impact','bomb311-fused','current311-whirl','dice311-roll',
  'mason311-wall','pendulum311-apex','spore311-dot','shadow-guard','ingredient','shoot','heat-release'];
for(const [i,id] of Object.keys(roster).entries()){
  let best=-1,chosen,strip;
  for(let j=0;j<(focus[id]?96:3);j++){
    const n=313200+i+100*j;
    const pair=[id,i===20?'sig_brawler':i===23?'sig_rebound':i===16?'prism':'sig_pure_basic'].map((job,z)=>({
      ...signaturePreset(job,19,j%2?'bcabcba':'abcabcb',j%2?'b':'a'),id:z?'b':'a',name:z?'가람':'해솔'}));
    const a=createArena(pair,{id:'view-'+i,seed:n,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
    let sequence=[],ticks=[];
    while(!a.done){
      stepArena(a);
      if(a.done)break;
      const events=a.tickEvents.filter(e=>e.sourceId==='a');
      if(focus[id]){
        const kinds=focus[id];
        for(const e of events){
          if(e.kind===kinds[0]&&e.type==='skill'&&a.tick>12)sequence=[e];
          if(sequence.length&&e.kind===kinds[sequence.length]&&(e.kind!=='wallslam'||e.rootAttackId===sequence[0].rootAttackId)){
            sequence.push(e);
            if(sequence.length===kinds.length)break;
          }
        }
        if(sequence.length===kinds.length){
          const first=sequence[0].tick,last=sequence.at(-1).tick;
          ticks=id==='sig_warlord'?[first-3,first+3,sequence[1].tick,last]:
            id==='sig_bomb_reborn'?[first-4,first+2,last-2,last+2]:
            id==='sig_golden_spin'?[first-6,first+1,last,last+4]:[first-4,first,last>first+6?first+5:first+2,last+2];
          if(last-first<2){sequence=[];ticks=[];continue}
          break;
        }
      }
      if(!events.length)continue;
      const score=events.reduce((s,e)=>s+(e.kind===subjects[i]?100:0)+(e.type==='hit'&&e.kind!=='body'?6:e.type==='skill'?3:0),0)
        +Math.min(4,a.objects.filter(o=>o.owner.id==='a').length)+Number(!!a.balls[0].sig.zone);
      if(score>best&&a.tick>20){best=score;chosen={n,pair,tick:a.tick}}
    }
    if(ticks.length){
      if(id==='sig_balloon')ticks=[ticks[0],ticks[1],ticks[1]+8,ticks[3]];
      strip={n,pair,ticks,sequence:sequence.map(e=>[e.kind,e.tick])};
      chosen={n,pair,tick:ticks[id==='sig_golden_spin'?1:2]};
      break;
    }
    if(!focus[id]&&best>=100)break;
  }
  if(focus[id])assert.ok(strip,id);
  const {n,pair,tick}=chosen;
  const a=createArena(pair,{id:'view-'+i,seed:n,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  const frames=[],targets=[tick,...(strip?.ticks??[])];
  const limit=Math.max(...targets);
  const capture=new Map();
  while(!a.done&&a.tick<limit){
    stepArena(a);
    if(a.done)break;
    if(!targets.some(t=>t>=a.tick&&t-a.tick<=12))continue;
    const f=arenaSnapshot(a);
    frames.push(f);
    if(frames.length>13)frames.shift();
    if(targets.includes(a.tick))capture.set(a.tick,frames.slice(-12));
  }
  const scene=t=>capture.get(t)??frames.slice(-12);
  const name=roster[id].n[0];
  const add=(array,t)=>array.push({name,series:scene(t).filter((f,i,seq)=>i%4===0||i===seq.length-1)});
  add(samples,tick);
  const f=scene(tick).at(-1);
  log.cases.push({classId:id,seed:n,tick:f.tick,events:[...new Set(f.events.filter(e=>e.sourceId==='a').map(e=>e.kind))]});
  if(strip){
    for(const t of strip.ticks)add(strips,t);
    log.sequences.push({classId:id,seed:n,ticks:strip.ticks.map(t=>scene(t).at(-1).tick),events:strip.sequence});
  }
}
assert.equal(samples.length,36);assert.equal(strips.length,20);
const app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const base='http://127.0.0.1:'+app.server.address().port+'/';
const browser=await pw.chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
try{
  const page=await browser.newPage({viewport:{width:1552,height:960},serviceWorkers:'block'});
  page.on('pageerror',e=>log.errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)log.errors.push(new URL(r.url()).pathname);});
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await page.goto(base);
  for(const [key,list] of [['signature-36',samples],['contact-phases',strips]]){
  await page.evaluate(async samples=>{
    const {ArenaView}=await import('./arena.js');
    const {preloadVisuals}=await import('./visual-assets.js');
    const {withArtRevision}=await import('./awakened-visuals.js');
    document.body.replaceChildren();
    document.body.style.cssText='margin:0;display:grid;grid-template-columns:repeat(4,1fr);gap:2px;height:auto;overflow:auto';
    document.body.style.background='#080f20';
    for(const {series,name} of samples){
      const seq=series.map(withArtRevision),f=seq.at(-1);
      await preloadVisuals(f.balls);
      const canvas=document.createElement('canvas');
      canvas.style.cssText='display:block;width:100%;height:auto;aspect-ratio:1.36';document.body.append(canvas);
      const label=document.createElement('div');
      label.style.cssText='font:700 13px system-ui;color:#ffe9af;padding:5px 10px;background:#17233a';
      label.textContent=name+'   ·   '+f.tick+' t';
      const cell=document.createElement('section');
      cell.append(label,canvas);document.body.append(cell);
      const view=new ArenaView(canvas,{sound:false,replay:true,shake:false});
      cancelAnimationFrame(view.frameId);
      for(const s of seq)view.accept(s,1000+(s.tick-f.tick)*1000/60);
      view.paintSample({frame:f,next:f,tick:f.tick,effectTime:1030,alpha:0},1000);
      view.destroy();
      if(!canvas.width||!canvas.height)throw Error(f.id);
    }
  },list);
  assert.deepEqual(log.errors,[]);
  await page.screenshot({path:dir+'/'+key+'.png',fullPage:true,scale:'css'});
  }
  await writeFile(dir+'/moments.json',JSON.stringify(log,null,2)+'\n');
  console.log(samples.length,strips.length,log.sequences);
}finally{
  await browser.close();app.server.closeAllConnections();await app.close();
}
