// Render real 60 Hz duels at their 10 Hz network sampling cadence.
// Use the same file for both trees. See docs/evidence-v2.7/combat.md.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {sourceFingerprint} from './source-fingerprint.mjs';

const qualityOnly=process.argv[2]==='quality';
const phase=qualityOnly?'after':process.argv[2];
assert.ok(['before','after'].includes(phase),'Usage: node tools/overdrive-browser.mjs before|after|quality');
const updated=phase==='after',root=path.resolve(updated?'.':process.env.V27_BASE||'artifacts/v27-base');
const docs=path.resolve(process.env.V27_SHEETS_ONLY?'artifacts/overdrive-smoke':process.env.V27_OUTPUT||'docs/evidence-v2.7'),out=path.join(docs,phase);
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const save=(rel,obj)=>writeFile(path.join(docs,rel),JSON.stringify(obj,null,2)+'\n');
const load=p=>import(pathToFileURL(path.join(root,p)).href);
const [{createArena,stepArena,arenaSnapshot},{BALL_CATALOG},{compatibleTraits},{createGameServer},{chromium}]=await Promise.all([
  load('packages/sim/arena.js'),load('packages/content/balls.js'),load('packages/content/traits.js'),load('apps/server/index.js'),
  import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(path.resolve(process.env.PLAYWRIGHT_MODULE)).href:'playwright')
]);
const source=await sourceFingerprint(root);
const report={phase,source,node:process.version,errors:[],matches:[],sheets:[],benchmarks:[]};
const profiles=['crimson','frost','bolt','mace','seed','blade','portal','summoner','crystal','beam','cue_master','scrap_mech','prism','gravity','hourglass'];
const partKinds={mace:'mace',seed:'seed',cue_master:'hero-cue',scrap_mech:'hero-scrap-blade'};
const matches=new Map();
for(const [left,right,seed,level] of [
  ...profiles.map((p,i)=>[p,profiles[(i+5)%profiles.length],2700+i,16]),
  ['mace','seed',2721,20],['scrap_mech','blade',2745,20]
]){
  const builds=[left,right].map((classId,i)=>{
    const b=BALL_CATALOG.find(x=>x.classId===classId&&x.level===level-1);
    assert.ok(b);
    return {id:'p'+i,name:['하늘','유진'][i],ballId:b.id,classId,level:b.level,path:b.path,element:b.element,traitId:compatibleTraits(classId)[0]?.id??null};
  });
  const arena=createArena(builds,{id:'visual-'+seed,seed,mode:'duel',limitTicks:2400,outcomePolicy:'ranking'});
  const frames=[arenaSnapshot(arena)],events=[];
  while(!arena.done){
    stepArena(arena);
    events.push(...arena.tickEvents);
    if(!(arena.tick%6)||arena.done)frames.push(arenaSnapshot(arena));
  }
  const final=frames.at(-1);
  assert.ok(final.done&&final.outcome.winnerId);
  report.matches.push({seed,builds,frameCount:frames.length,eventCount:events.length,frameHash:sha(frames),
    eventHash:sha(events),outcomeHash:sha(final.outcome),tick:final.tick,winnerId:final.outcome.winnerId,
    reason:final.outcome.reason,finalHp:final.balls.map(b=>b.hp)});
  matches.set(seed,frames);
}

// Use real Room dispatch, queue, recording and Elo settlement. Only the
// participants' IDs and newly allocated duel seed are fixed by the fixture.
async function rankingCheck(){
  const {Room}=await load('apps/server/room.js');
  const room=new Room('270027',0),players=['하늘','유진'].map((name,i)=>{
    const p=room.add(name);
    room.students.delete(p.id);p.id='p'+i;room.students.set(p.id,p);return p;
  });
  let serial=0;
  const op=(p,type,at,fields={})=>room.dispatch(p,{runId:room.runId,phase:room.phase,type,commandId:'qa'+(++serial),...fields},at);
  room.settings.mode='ranking';
  op(room.teacher,'start',0);
  const r=room.ranking,q=players[0].rankingQuestion;
  op(players[0],'answer',100,{questionId:q.id,attemptId:q.attemptId,answerId:q.correctAnswer.id});
  room.tick(60000);room.tick(120000);
  assert.equal(r.seededAt,120000);
  const before=r.standings();
  for(const p of players){
    const b=p.inventory.slots[0];
    op(p,'queue',120000,{slotId:0,instanceId:b.instanceId,buildRevision:b.revision});
  }
  const [m]=r.active.values();
  assert.equal(m.arena.tick,0);
  m.seed=27027;
  m.arena=createArena(m.builds,{id:m.id,seed:m.seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  m.frames=[];m.rawBytes=m.storageBytes=8192;m.maxDecodedFrameBytes=0;r.recordFrame(m);
  for(let t=120050;t<=162000&&r.active.size;t+=50)room.tick(t);
  assert.equal(m.status,'complete');
  const {reasonCode,winnerId,durationTicks}=m.summary;
  const after=r.standings(),tickets=players.map(p=>p.inventory.tickets);
  assert.ok(after[0].delta>0&&after[0].delta===-after[1].delta);
  assert.deepEqual(tickets,[12,10]);
  return {seed:m.seed,before,after,reasonCode,winnerId,durationTicks,tickets};
}
report.ranking=await rankingCheck();

const dist=(x,y)=>Math.hypot(x.x-y.x,x.y-y.y);
// Prefer uncluttered frames where both players and the live part are on screen.
function inPlay(classId,part){
  const seed=2700+profiles.indexOf(classId),frames=matches.get(seed);
  let score=-Infinity,selected;
  for(const frame of frames){
    if(frame.done||frame.tick<60)continue;
    const [a,b]=frame.balls;
    const objects=frame.objects.filter(o=>o.ownerId===a.id&&o.kind===part);
    if(part&&!objects.length)continue;
    const margin=o=>Math.min(o.x,o.y,frame.width-o.x,frame.height-o.y);
    const clarity=Math.min(margin(a),margin(b),dist(a,b)/2,65)+
      objects.reduce((s,o)=>s+Math.min(margin(o),dist(a,o)-16,dist(o,b)-16,35),0);
    if(clarity>score){score=clarity;selected=frame;}
  }
  assert.ok(selected,classId);
  return {label:part||classId,seed,frame:selected};
}
const contacts=[
  [2721,199,'mace'],[2721,207,'wallslam'],[2702,86,'dash'],
  [2705,93,'crescent'],[2708,290,'crystal'],[2709,288,'beam']
].map(([seed,tick,kind])=>{
  const frames=matches.get(seed),i=frames.findIndex(f=>f.events.some(e=>e.tick===tick&&e.kind===kind));
  assert.ok(i>0);
  return {label:kind,seed,frame:frames[i],previous:frames[i-1]};
});
const endings=[
  [2710,'불꽃','crimson'],[2721,'금속','mace'],[2703,'유리','crystal'],[2704,'자연','seed'],[2745,'시간 판정','blade']
].flatMap(([seed,label,loser])=>{
  const frames=matches.get(seed),frame=frames.at(-1),previous=frames.at(-2);
  assert.equal(frame.balls.find(b=>b.id!==frame.outcome.winnerId).classId,loser);
  assert.equal(frame.outcome.reason,seed===2745?'decision_time':'ko');
  return [200,475,2250].map(age=>({label:label+' · '+age+'ms',seed,frame,previous,age,loser}));
});
const benchFrames=matches.get(2721).filter(f=>f.tick>=96&&f.tick<=384);
assert.ok(benchFrames.some(f=>f.events.some(e=>e.kind==='wallslam'&&e.damage>0)));
const app=createGameServer({production:false,origins:[],password:'local-overdrive'});
await mkdir(out,{recursive:true});
let browser;
try{await run();}finally{
  await browser?.close();
  await app.close();
}
async function run(){
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+app.server.address().port;
  browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||undefined});
  report.browser=browser.version();
  async function open(width,height){
    const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
    p.on('pageerror',e=>report.errors.push(e.stack));
    p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+new URL(r.url()).pathname);});
    // Start from a same-origin document without the homepage's own artwork.
    await p.goto(origin+'/health');
    await p.evaluate(async updated=>{
      document.body.innerHTML='';
      document.body.style.cssText='margin:0;background:#101c2c;color:#f8faff;font:14px system-ui';
      performance.setResourceTimingBufferSize(1000);
      const [{ArenaView,renderDiagnostics},audio,assets]=await Promise.all([
        import('/arena.js'),import('/game-audio.js'),updated?import('/visual-assets.js'):null
      ]);
      window.qa={ArenaView,assets,renderDiagnostics,audio};
    },updated);
    return p;
  }

  async function sheet(name,items,columns,width,height){
    const page=await open((width+12)*columns+12,Math.ceil(items.length/columns)*(height+50)+12);
    await page.evaluate(async({items,columns,width,height})=>{
      document.body.style.cssText+=';display:grid;grid-template-columns:repeat('+columns+',1fr);padding:12px;gap:12px';
      qa.views=[];
      for(const item of items){
        const host=document.createElement('section'),label=document.createElement('div'),canvas=document.createElement('canvas');
        label.style.cssText='height:38px;line-height:38px;font-weight:700;color:#eef6ff';
        label.textContent=item.label+'    /    '+item.seed+' · '+item.frame.tick+'t';
        canvas.style.cssText='display:block;width:'+width+'px;height:'+height+'px';
        host.append(label,canvas);document.body.append(host);
        const v=new qa.ArenaView(canvas,{sound:false,low:item.mode==='low',reduced:item.mode==='reduced'});
        cancelAnimationFrame(v.frameId);
        const draw=ms=>{v.frame(ms);cancelAnimationFrame(v.frameId);};
        const now=performance.now();
        if(item.previous){v.update(item.previous);draw(now-100);}
        v.update(item.frame);
        const stamp=item.age?v.finish.start+item.age:now;
        draw(item.age?v.finish.start:stamp);
        qa.views.push({v,item,draw,stamp});
      }
      await document.fonts.ready;
    },{items,columns,width,height});
    await page.waitForLoadState('networkidle');
    if(updated){
      await page.waitForFunction(()=>qa.assets.assetLoadStats().pending===0);
      await page.evaluate(()=>qa.views.forEach(({v,draw,stamp,item})=>draw(item.age?v.finish.start:stamp)));
      await page.waitForFunction(()=>qa.assets.assetLoadStats().pending===0);
    }
    const rows=await page.evaluate(()=>{
      const draws=new Map(),titles=new Set(),hp=[],proto=CanvasRenderingContext2D.prototype;
      const original=proto.drawImage,text=proto.fillText;
      proto.drawImage=function(img,...args){
        if(img.src?.includes('/assets/ball-v27/')){
          const file=img.src.split('/').at(-1);
          draws.set(file,(draws.get(file)||0)+1);
        }
        return original.call(this,img,...args);
      };
      proto.fillText=function(s,...args){if(/승리|판정승/.test(s))titles.add(s);if(/^\d+ \/ \d+$/.test(s))hp.push(s);return text.call(this,s,...args);};
      try{
        return qa.views.map(({v,item,draw,stamp})=>{
          draws.clear();titles.clear();hp.length=0;
          draw(stamp);
          if(v.current.tick!==item.frame.tick)throw Error('Unexpected rendered tick');
          const row={label:item.label,seed:item.seed,tick:v.current.tick,art:Object.fromEntries(draws),
            ...(v.finish?{shatter:v.finish.shatter,titles:[...titles]}:{})};
          if(item.mode){
            row.hp=[...hp];
            if(item.age===1500){
              row.holdSamples=1;
              for(let ms=100;ms<=3000;ms+=100){
                titles.clear();v.update(item.frame);draw(stamp+ms);
                if(titles.size===1&&titles.has(row.titles[0]))row.holdSamples++;
              }
            }
          }
          return row;
        });
      }finally{proto.drawImage=original;proto.fillText=text;}
    });
    await page.screenshot({path:path.join(out,name+'.png'),fullPage:true});
    await page.evaluate(()=>qa.views.forEach(({v})=>v.destroy()));
    await page.close();
    report.sheets.push({name,rows});
    console.log(phase,name,rows.length);
    return rows;
  }

  if(qualityOnly){
    const finish=endings.find(x=>x.seed===2721);
    const rows=['normal','low','reduced'].flatMap(mode=>[
      {...contacts[0],label:mode+' · mace',mode},
      {...finish,label:mode+' · KO',mode,age:475},
      {...finish,label:mode+' · 승리 4500ms',mode,age:1500}
    ]);
    const samples=await sheet('quality',rows,3,390,490);
    for(const [i,r] of samples.entries()){
      const {frame,age}=rows[i];
      assert.deepEqual(r.hp,frame.balls.map(b=>Math.ceil(Math.max(0,b.hp))+' / '+Math.ceil(b.maxHp)));
      if(!age){
        assert.ok(r.art['ball_mace_core.png']&&r.art['ball_seed_core.png']);
      }else if(age===1500){
        assert.deepEqual(r.titles,['유진 승리']);
        assert.equal(r.holdSamples,31);
        assert.ok(r.art['ball_seed_core.png']);
      }
    }
    assert.deepEqual(report.errors,[]);
    await save('after/quality.json',{source,browser:report.browser,fromMs:1500,toMs:4500,intervalMs:100,samples});
    return;
  }
  const roster=await sheet('fighters',profiles.map(p=>inPlay(p)),3,378,424);
  const parts=await sheet('parts',Object.entries(partKinds).map(([p,k])=>inPlay(p,k)),2,538,602);
  await sheet('contacts',contacts,3,435,485);
  const finish=await sheet('finish',endings,3,380,432);
  for(const [i,row] of finish.entries()){
    assert.equal(row.shatter,endings[i].seed!==2745);
    if(endings[i].age>1500)assert.equal(row.titles.length,1);
  }
  if(updated){
    assert.equal(new Set(roster.flatMap(row=>Object.keys(row.art).filter(key=>key.includes('_core.')))).size,15);
    for(const [i,key] of ['head','seed','cue_ball','armor'].entries()){
      assert.ok(Object.keys(parts[i].art).some(k=>k.includes('_'+key+'.')||key==='seed'&&k.includes('_bud.')),JSON.stringify(parts[i]));
    }
    for(const row of finish.filter(r=>r.label.includes('475ms'))){
      const counts=Object.entries(row.art).filter(([f])=>f.includes('_core.')).map(([,n])=>n);
      assert.equal(counts.length,2);
      if(row.shatter)assert.ok(Math.max(...counts)>=6);
      else assert.equal(Math.max(...counts),1);
    }
  }

  // Drive the real clock with virtual timestamps, including duplicate
  // deliveries. This deterministic check runs outside the RAF measurement.
  async function playback(){
    const p=await open(390,844);
    const result=await p.evaluate(async frames=>{
      const c=document.createElement('canvas');
      c.style.cssText='width:390px;height:490px';
      document.body.append(c);
      await qa.assets?.preloadVisuals(frames[0].balls);
      const before=JSON.stringify(frames);
      function run(replay){
        const v=new qa.ArenaView(c,{sound:false,replay,replayFrameLimit:2,playbackRate:replay ? .5 : 1});
        cancelAnimationFrame(v.frameId);
        const ticks=[],events=[],art=new Set(),draw=c.getContext('2d').drawImage;
        v.ctx.drawImage=function(image,...args){
          if(image.src?.includes('/assets/ball-v27/'))art.add(image.src.split('/').at(-1));
          return draw.call(this,image,...args);
        };
        let now=1000,framesDrawn=0;
        const paint=()=>{
          now+=1000/60;framesDrawn++;v.frame(now);cancelAnimationFrame(v.frameId);
          if(new Set(v.fx.map(f=>f.seq)).size!==v.fx.length)throw Error('Duplicate active effects');
        };
        const original=v.accept.bind(v);
        v.accept=(frame,t)=>{
          const last=v.seq??0,result=original(frame,t);
          ticks.push(frame.tick);
          for(const e of frame.events)if(e.seq>last&&e.seq<=v.seq)events.push(e.seq);
          return result;
        };
        for(const frame of frames){
          v.update(frame);v.update(frame);
          let n=0;
          do{paint();if(++n>30)throw Error('Stalled at '+frame.tick);}while(v.current?.tick!==frame.tick);
          if(replay&&!v.releaseReplayFrames())throw Error('Replay frames retained');
        }
        v.ctx.drawImage=draw;
        v.destroy();
        return {ticks,events,art:[...art].sort(),framesDrawn};
      }
      const live=run(false),half=run(true);
      const v=new qa.ArenaView(c,{sound:false});
      cancelAnimationFrame(v.frameId);
      const draw=t=>{v.frame(t);cancelAnimationFrame(v.frameId);};
      v.update(frames[0]);draw(1000);
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
      for(const frame of frames.slice(1))v.update(frame);
      draw(2000);
      const hiddenTick=v.current.tick;
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
      draw(11000);
      const resume={hiddenTick,visibleTick:v.current.tick,fx:v.fx.length,pulse:!!v.impactPulse};
      v.destroy();
      const {owners,nodes,voices}=qa.audio.audioDiagnostics();
      return {live,half,resume,audio:{owners,nodes,voices},immutable:before===JSON.stringify(frames)};
    },benchFrames);
    await p.close();
    const {live,half,resume,audio,immutable}=result;
    assert.deepEqual(live.ticks,benchFrames.map(f=>f.tick));
    assert.deepEqual(half.ticks,live.ticks);
    assert.deepEqual(half.events,live.events);
    assert.ok(live.events.length>0&&live.events.length===new Set(live.events).size&&immutable);
    assert.ok(half.framesDrawn>live.framesDrawn*1.6);
    if(updated){
      const cores=x=>x.art.filter(f=>f.includes('_core.'));
      assert.equal(cores(live).length,2);
      assert.deepEqual(cores(live),cores(half));
    }
    assert.deepEqual(resume,{hiddenTick:benchFrames[0].tick,visibleTick:benchFrames.at(-1).tick,fx:0,pulse:false});
    assert.deepEqual(audio,{owners:0,nodes:0,voices:0});
    return result;
  }
  report.playback=await playback();

  async function benchmark(width,height,quality){
    const p=await open(width,height),cdp=await p.context().newCDPSession(p);
    const heap=async()=>{
      await cdp.send('HeapProfiler.collectGarbage');
      const {usedSize}=await cdp.send('Runtime.getHeapUsage');
      const {nodes,jsEventListeners}=await cdp.send('Memory.getDOMCounters');
      return {usedSize,nodes,jsEventListeners};
    };
    await p.evaluate(({frames,quality})=>{
      qa.frames=frames;
      qa.setup=()=>{
        const c=document.createElement('canvas');
        c.style.cssText='display:block;width:100vw;height:min(100vh,100vw + 100px)';
        document.body.append(c);
        return new qa.ArenaView(c,{sound:false,low:quality==='low',reduced:quality==='reduced'});
      };
      qa.stop=v=>{v.destroy();v.canvas.remove();};
      qa.burst=n=>{
        for(let i=0;i<n;i++){
          const v=qa.setup();
          cancelAnimationFrame(v.frameId);
          v.update(qa.frames[0]);v.frame(performance.now());qa.stop(v);
        }
      };
      qa.burst(1);
    },{frames:benchFrames,quality});
    await p.waitForLoadState('networkidle');
    const warm=await heap();
    const stats=await p.evaluate(async()=>{
      const intervals=[],cpu=[];
      const v=qa.setup(),original=v.frame.bind(v);
      let first,last,next=0,maxEffects=0,maxHold=0,maxTrails=0,frames=0;
      await new Promise((resolve,reject)=>{
        v.frame=now=>{
          try{
            first??=now;
            while(next<qa.frames.length&&next*100<=now-first)v.update(qa.frames[next++]);
            const begin=performance.now();
            original(now);
            const ms=performance.now()-begin;
            if(frames++>=12){intervals.push(now-last);cpu.push(ms);}
            last=now;
            maxEffects=Math.max(maxEffects,v.fx.length);maxHold=Math.max(maxHold,v.timeline.hold);
            maxTrails=Math.max(maxTrails,...[...v.motionTrails.values()].map(x=>x.length));
            if(next===qa.frames.length&&v.current?.tick===qa.frames.at(-1).tick)resolve();
            if(now-first>9000)throw Error('Renderer did not catch up');
          }catch(e){reject(e);}
        };
      });
      const median=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.ceil(p*xs.length)-1];
      const fixed=v=>Number(v.toFixed(3));
      const canvasSize=[v.canvas.width,v.canvas.height];
      qa.stop(v);
      const frameCount=frames;
      await new Promise(r=>setTimeout(r,100));
      const resources=performance.getEntriesByType('resource');
      const sum=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
      return {canvasSize,samples:intervals.length,fps:fixed(1000*intervals.length/intervals.reduce((a,b)=>a+b,0)),
        rafP95Ms:fixed(median(intervals,.95)),drawCpuP95Ms:fixed(median(cpu,.95)),
        over50ms:intervals.filter(x=>x>50).length,transferBytes:sum(resources,'transferSize'),
        assetBytes:sum(resources.filter(x=>x.name.includes('/assets/')),'encodedBodySize'),
        maxEffects,maxHold,maxTrails,stopped:frameCount===frames,cache:qa.assets?.assetLoadStats()??qa.renderDiagnostics()};
    });
    const postMatch=await heap();
    const repeated=[];
    for(let i=1;i<=3;i++){
      await p.evaluate(()=>qa.burst(10));
      repeated.push({views:i*10,...await heap()});
    }
    const cacheAfter=await p.evaluate(()=>qa.assets?.assetLoadStats()??qa.renderDiagnostics());
    await p.close();
    assert.ok(stats.stopped&&stats.samples>50&&stats.maxEffects<=(quality==='low'?24:96));
    if(quality==='reduced')assert.deepEqual([stats.maxHold,stats.maxTrails],[0,0]);
    assert.ok(repeated.at(-1).jsEventListeners<=postMatch.jsEventListeners+1);
    if(updated){
      assert.equal(cacheAfter.failed,0);
      assert.equal(cacheAfter.requests,stats.cache.requests);
      assert.equal(cacheAfter.listeners,0);
    }
    const row={viewport:[width,height],quality,...stats,warm,postMatch,repeated,cacheAfter};
    report.benchmarks.push(row);
    console.log(phase,width,quality,row.rafP95Ms,row.drawCpuP95Ms,row.fps,row.over50ms,row.cache);
  }
  if(!process.env.V27_SHEETS_ONLY){
    for(const [width,height] of [[1280,720],[390,844]])for(const quality of ['normal','low','reduced']){
      await benchmark(width,height,quality);
    }
  }
  assert.deepEqual(report.errors,[]);
  if(process.env.V27_SHEETS_ONLY){console.log(report.playback);return;}
  assert.deepEqual(await sourceFingerprint(root),source,'Source changed mid-run');
  await save(phase+'/report.json',report);
  if(updated){
    const old=JSON.parse(await readFile(path.join(docs,'before/report.json'),'utf8'));
    assert.equal(old.browser,report.browser);
    assert.deepEqual(report.ranking,old.ranking,'Ranking rewards or settlement changed');
    assert.deepEqual(report.playback.live.events,old.playback.live.events,'Renderer event ordinals changed');
    assert.deepEqual(report.matches,old.matches,'Authoritative duel hash changed');
    await save('invariance.json',{baseline:'0fd08668fa01ae0c4a8340c85a3b08ac4be4d8cd',
      sameRankingAndRewards:true,ranking:report.ranking,sameBuildsFramesEventsAndOutcomes:true,matches:report.matches.length,
      snapshots:report.matches.reduce((n,m)=>n+m.frameCount,0),
      events:report.matches.reduce((n,m)=>n+m.eventCount,0),before:sha(old.matches),after:sha(report.matches)});
    if(report.benchmarks.length){
      const comparison=report.benchmarks.map((b,i)=>{
        const a=old.benchmarks[i],ratio=(x,y)=>Number((100*(y/x-1)).toFixed(2));
        assert.deepEqual(a.viewport,b.viewport);assert.equal(a.quality,b.quality);
        const rafP95ChangePct=ratio(a.rafP95Ms,b.rafP95Ms),retainedHeapChangePct=ratio(a.repeated.at(-1).usedSize,b.repeated.at(-1).usedSize);
        return {viewport:b.viewport,quality:b.quality,rafP95ChangePct,retainedHeapChangePct,
          reviewRequired:rafP95ChangePct>=15||retainedHeapChangePct>=15};
      });
      await save('performance.json',{browser:report.browser,seed:2721,ticks:[96,384],cadenceTicks:6,
        hash:sha(benchFrames),before:old.benchmarks,after:report.benchmarks,comparison});
      console.table(comparison);
    }
  }
}
