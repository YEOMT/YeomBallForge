// Render recorded authoritative scenes, verifying seeded reproduction before display.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {writeFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';
import {randomStream} from '../packages/sim/random.js';
const dir=process.argv[2]||'docs/evidence-v3.17.0/combat';
const samples=[],log={errors:[],cases:[]};
await mkdir(dir,{recursive:true});

// Use ordinary, unmodified builds. Find real committed moments, then replay
// with a fresh arena and pass frames through the server's actual frame codec.
const jobs=['pure_basic golden','golden golden_spin','daldong daldong','eclosion eclosion',
  'shooter shooter shooter shooter','dice dice','slot slot slot slot','golden daldong shooter pendulum',
  'slot dice','eclosion golden_spin shooter slot'];
function builds(k){
  return jobs[k].split(' ').map((id,m)=>({
    ...signaturePreset('sig_'+id,k===5||k===8?9:19,'aabaaaa','a'),
    id:'p'+m,name:['해솔','도윤','하린','민재'][m]
  }));
}
function make(k,seed){
  const specs=builds(k);
  return createArena(specs,{mode:specs.length===4?'duo':'duel',id:'visual'+k,seed});
}
async function moment(k,seed,title,choose,max=8){
  for(let j=0;j<max;j++){
    const a=make(k,seed+j),events=[];
    while(!a.done){
      stepArena(a);
      for(let n=a.events.length-1;n>=0&&a.events[n].tick===a.tick;n--){
        if(a.events[n].type==='skill')events.push(a.events[n]);
      }
    }
    const ticks=choose(events,a);
    if(!ticks?.length||ticks.some(([tick])=>!(tick>0&&tick<a.tick)))continue;
    const verify=make(k,seed+j),replay=make(k,seed+j);
    const series=new Map(),evidence={title,seed:a.seed,mode:jobs[k].split(' ').length===4?'duo':'duel',matchId:a.id,
      builds:builds(k).map(b=>({id:b.id,classId:b.classId,level:b.level+1,augmentPicks:b.augmentPicks,awakeningPick:b.awakeningPick})),
      frames:ticks.map(([tick,label])=>({label,tick}))};
    const last=Math.max(...ticks.map(([tick])=>tick));
    for(let t=1;t<=last;t++){
      stepArena(verify);stepArena(replay);
      if(!ticks.some(([tick])=>t<=tick&&tick-t<=19))continue;
      const {events:fx,...frame}=arenaSnapshot(replay);
      const restored={...unpackFrame(packFrame({...frame,events:[]})),events:JSON.parse(JSON.stringify(fx))};
      assert.deepEqual(JSON.parse(JSON.stringify(arenaSnapshot(verify))),restored);
      restored.events=restored.events.filter(e=>e.tick>t-2);
      series.set(t,restored);
    }
    for(const [tick,label] of ticks){
      const sequence=[...series.values()].filter(f=>f.tick<=tick&&tick-f.tick<=19);
      const f=sequence.at(-1);
      assert.equal(f.tick,tick);
      if(label.includes('영역 4'))assert.equal(f.balls.filter(b=>b.signature.zone).length,4);
      if(label==='13/14')assert.ok(f.balls.some(b=>b.four.pantry.count===13));
      if(label==='잭팟'||label==='꽝')assert.ok(f.balls.some(b=>b.four?.grade===(label==='잭팟'?'jackpot':'miss')));
      samples.push({series:sequence,name:title+' · '+label,viewer:f.balls[0].id});
    }
    console.log(title,evidence.seed,ticks.map(p=>p[0]).join(' '));
    log.cases.push(evidence);
    return;
  }
  throw Error('No matching seeded scene for '+title);
}
const find=(events,kind)=>events.find(e=>e.kind===kind)?.tick;
await moment(0,317000,'기본볼',()=>[[306,'보호 종료 임박'],[341,'빈틈'],[371,'보호 복귀']]);
await moment(2,317000,'달동볼',events=>{
  const t=find(events,'pantry-complete'),strike=find(events,'pantry-smash');
  return [[t-1,'13/14'],[t+4,'14/14'],[strike+4,'첫 강타']];
});
await moment(7,317003,'골든볼',events=>{
  const score=find(events,'golden-goal'),kick=events.filter(e=>e.tick<score&&e.kind==='golden-shot').at(-1)?.tick;
  return [[kick-2,'슈팅 준비'],[kick+3,'발등 타격'],[score+4,'골망 반응']];
});
await moment(0,317000,'골든볼',e=>[[find(e,'golden-touch')+1,'보호 상대 원터치']]);
await moment(7,317000,'골든볼',events=>{
  const miss=events.find(e=>e.kind==='golden-miss'&&e.cancelReason==='intercept')?.tick;
  return [[miss-4,'슛 궤적'],[miss+2,'가로채기']];
});
await moment(3,317002,'우화볼',events=>{
  const t=find(events,'eclosion-open'),s=events.find(e=>e.kind==='eclosion-graze'&&e.wing===2)?.tick;
  return [[t-8,'고치 균열'],[t+12,'만개'],[s+3,'날개 베기']];
});
await moment(1,317000,'황금회전볼',events=>{
  const t=find(events,'phi-complete'),hit=find(events,'phi-impact');
  return [[t-5,'네 번째 후보'],[t+2,'완성'],[hit+7,'회전 충돌']];
});
await moment(6,317002,'슬롯볼',events=>{
  const j=events.find(e=>e.grade==='jackpot')?.tick;
  return [[j-14,'세 번째 릴'],[j+4,'잭팟'],[j+88,'남은 시간']];
});
await moment(6,317000,'슬롯볼',()=>[[132,'첫 정지'],[149,'두 번째 정지'],[179,'영역 4개 · 릴 정산']]);
await moment(8,317000,'슬롯볼',events=>[[events.find(e=>e.grade==='miss')?.tick+3,'꽝']]);
// Find natural first and second rolls of six before creating the match.
let dice=317000;
while(![1,2].every(turn=>randomStream(dice+':dice:0:'+turn)()>=5/6))dice++;
await moment(5,dice,'주사볼',events=>{
  const t=find(events,'double-six');
  return [[t+3,'굴림'],[t+14,'쌍6'],[t+19,'낙하']];
});
await moment(4,317002,'사격볼',events=>{
  const hit=events.find(e=>e.kind==='scope-shot'&&e.bullseye)?.tick;
  return [[hit-15,'조준경'],[hit+1,'정조준'],[hit+7,'탄도 끝점']];
},40);
await moment(7,317000,'진자볼',events=>{
  const strike=find(events,'pendulum-smash');
  const max=events.filter(e=>e.kind==='pendulum-max'&&e.tick<=strike).at(-1)?.tick;
  return [[max-6,'세 번째 눈금'],[strike+3,'중앙 강타'],[max+151,'만료']];
},22);
const app=createGameServer({production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
const base='http://127.0.0.1:'+app.server.address().port+'/';
const browser=await pw.chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
try{
  const page=await browser.newPage({viewport:{width:1440,height:960},serviceWorkers:'block'});
  const throttle=Number(process.env.CPU_SLOWDOWN||1);
  if(throttle!==1){
    assert.ok(Number.isFinite(throttle)&&throttle>1);
    const client=await page.context().newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate',{rate:throttle});
    log.cpuSlowdown=throttle;
  }
  page.on('pageerror',e=>log.errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)log.errors.push(new URL(r.url()).pathname);});
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await page.goto(base);

  for(const [key,width,height,columns,low,reduced] of [
    ['pc',1320,800,3,false,false],['tablet',1024,768,3,true,false],
    ['portrait',390,844,1,false,false],['landscape',844,390,3,false,true]
  ]){
    await page.setViewportSize({width,height});
    const render=await page.evaluate(async({samples,low,columns,reduced})=>{
      const {ArenaView}=await import('./arena.js');
      const {preloadVisuals}=await import('./visual-assets.js');
      const {withArtRevision}=await import('./awakened-visuals.js');
      document.body.replaceChildren();
      document.body.style.cssText='margin:0;display:grid;grid-template-columns:repeat('+columns+',minmax(0,1fr));gap:2px;height:auto;overflow:auto;background:#080f20';
      const timing=[];
      for(const {series,name,viewer} of samples){
        const seq=series.map(withArtRevision),f=seq.at(-1);
        await preloadVisuals(f.balls);
        const canvas=document.createElement('canvas');
        canvas.style.cssText='display:block;width:100%;height:auto;aspect-ratio:1/1.13';
        const caption=document.createElement('div');
        caption.style.cssText='font:700 13px system-ui;color:#ffe9af;padding:5px 10px;background:#17233a';
        caption.textContent=name+' · '+f.tick+' t';
        const cell=document.createElement('section');
        cell.append(caption,canvas);document.body.append(cell);
        const view=new ArenaView(canvas,{sound:false,replay:true,shake:false,low,effects:!low,reduced,playerId:viewer});
        cancelAnimationFrame(view.frameId);
        const earliest=seq[0].tick;
        for(const s of seq){
          const time=1000+(s.tick-f.tick)*1000/60;
          view.accept(s,time);
          view.paintSample({frame:s,next:s,tick:s.tick,effectTime:time,alpha:0},time);
        }
        if(f.tick-earliest>19)throw Error('Unbounded history');
        for(let i=0;i<5;i++){
          const t=performance.now();
          view.paintSample({frame:f,next:f,tick:f.tick,effectTime:1030,alpha:0},1000);
          if(i)timing.push(performance.now()-t);
        }
        view.destroy();
        if(!canvas.width||!canvas.height)throw Error(f.id);
      }
      timing.sort((a,b)=>a-b);
      const at=p=>Number(timing[Math.floor(timing.length*p)].toFixed(3));
      return {n:timing.length,p50:at(.5),p95:at(.95),p99:at(.99)};
    },{samples,low,columns,reduced});
    log[key]={width,height,columns,low,reduced,paintSubmissionMs:render};
    assert.deepEqual(log.errors,[]);
    if(throttle===1)await page.screenshot({path:dir+'/'+key+'.jpg',quality:90,fullPage:true,scale:'css'});
  }
  console.log('Captured',samples.length,log.portrait,log.errors);
}finally{
  await browser.close();app.server.closeAllConnections();await app.close();
  await writeFile(dir+'/moments.json',JSON.stringify(log,null,2)+'\n');
}
