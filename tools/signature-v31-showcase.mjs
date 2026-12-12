import {writeFile,mkdir} from 'node:fs/promises';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES,signaturePick} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signatureStyle} from '../public/signature-feedback.js';

const ids=Object.keys(SIGNATURE_CLASSES);
const first=['mace','seed','cue_master','scrap_mech'];
const order=[...first,...ids.filter(id=>!first.includes(id))];
const framesPerShot=32;
const out='docs/evidence-v3.1/';
const log=[];
export function shot(job,level,dir,mode='duel',opponent=ids[(ids.indexOf(job)+5)%ids.length],entries=log){
  const p=signaturePick(job,level===16?'domain':level,dir),profile=SIGNATURE_CLASSES[job];
  const i=ids.indexOf(job);
  const base=610000+level*1000+i*10;
  // The three paths share start conditions. If a conditional move never
  // fires, try a documented alternative seed. Never move or freeze a fighter.
  const build=(id,c,lv,pick,zone)=>({...signaturePreset(c,lv-1,pick,zone),id,name:id==='A'?'하늘':'여울'});
  const players=[build('A',job,level,level===16?'abc':dir,level===16?dir:'a'),build('B',opponent,mode==='solo'?15:level,'bca','b')];
  let best,attempts=0,seed;
  for(seed=base;seed<base+10&&!best;seed++){
    attempts++;
    const a=createArena(players,{id:'compare',seed,outcomePolicy:'ranking'});
    let firstAction=null,peak=-1;
    while(!a.done){
      stepArena(a);
      if(a.done)break;
      const events=a.tickEvents.filter(e=>e.sourceId==='A'&&e.abilityId===p.id);
      // A carrier (seed, detachable plate or spare ball) can spawn many
      // ticks before the move actually resolves. Only show confirmed casts.
      if(events.some(e=>['signature','domain-start'].includes(e.type)))firstAction??=a.tick;
      if(!firstAction)continue;
      for(const e of events){
        const weight=e.type==='hit'&&e.damage>0?8:e.type==='signature-spawn'?4:e.type==='signature'?2:1;
        if(weight>peak){
          best={seed,focus:a.tick,kind:e.kind,type:e.type,firstAction};peak=weight;
        }
      }
      if(best&&a.tick>best.focus+65)break;
    }
    // A KO between samples has no following live frame to show. Use the
    // next real match rather than presenting the pre-cast pose as proof.
    if(a.done&&best&&a.tick<=best.firstAction+6)best=null;
  }
  const found=!!best;
  if(!found)throw new Error('No live frame for '+p.id);
  const a=createArena(players,{id:'compare',seed:best.seed,outcomePolicy:'ranking'});
  let batch=[],score=-Infinity,frameIndex=1;
  const start=Math.max(0,Math.floor((best.focus-100)/6)*6);
  const frames=[];
  while(!a.done&&a.tick<start+framesPerShot*6){
    stepArena(a);batch.push(...a.tickEvents);
    if(a.tick%6!==0&&!a.done)continue;
    if(a.tick>=start&&!a.done){
      const f={...arenaSnapshot(a),events:batch};
      frames.push(f);
      const objects=f.objects.filter(o=>o.abilityId===p.id&&o.ownerId==='A');
      const rank=objects.length*6-Math.abs(f.tick-best.focus)/5+
        (batch.some(e=>e.abilityId===p.id&&e.damage>0)?4:0);
      if(frames.length>1&&f.tick>=best.firstAction&&rank>score){
        frameIndex=frames.length-1;score=rank;
      }
    }
    batch=[];
  }
  const frame=frames[frameIndex],prior=frames[frameIndex-1];
  const style=signatureStyle(p.id);
  const title=profile.n[0]+'   '+dir.toUpperCase()+'  ·  '+(style?.move||style?.contactLabel||p.name);
  entries.push({job,level,dir,mode,opponent,attempts,found,...best,frame:frame.tick,
    visibleObjects:frame.objects.filter(o=>o.abilityId===p.id).map(o=>o.kind)});
  return {frame,prior,label:title+'   /   '+frame.tick+'t',title,frames};
}
export async function record(page,segments,output=out){
  const p=await page(1140,514);
  const clip=await p.evaluate(async segments=>{
    const dest=document.createElement('canvas');dest.width=1140;dest.height=514;
    const g=dest.getContext('2d');
    for(const segment of segments)for(const tile of segment)await qa.assets.preloadVisuals(
      tile.frames[0].balls.map(b=>({...b,abilityRevision:tile.frames[0].abilityRevision})));
    const stream=dest.captureStream(30);
    const rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:3200000});
    const blobs=[];rec.ondataavailable=e=>blobs.push(e.data);
    const stopped=new Promise(resolve=>rec.onstop=resolve);
    rec.start();
    for(const row of segments){
      const views=row.map(item=>{
        const v=qa.setup(364,444);cancelAnimationFrame(v.frameId);
        return {v,item,next:0};
      });
      const start=performance.now();
      await new Promise((resolve,reject)=>{
        const draw=now=>{
          try{
            const elapsed=now-start;
            g.fillStyle='#101c2c';g.fillRect(0,0,1140,514);
            views.forEach(({v,item},i)=>{
              const step=views[i];
              while(step.next<item.frames.length&&step.next*100<=elapsed)v.update(item.frames[step.next++]);
              v.frame(now);cancelAnimationFrame(v.frameId);
              const x=12+i*376;
              g.font='bold 19px system-ui';g.fillStyle='#cefa65';g.fillText('Lv.'+item.level,x,36);
              g.fillStyle='#f4f7ff';g.fillText(item.title,x+70,36,292);
              if(v.canvas.width)g.drawImage(v.canvas,x,56,364,444);
            });
            if(elapsed>=3000)resolve();else requestAnimationFrame(draw);
          }catch(e){reject(e);}
        };
        requestAnimationFrame(draw);
      });
      views.forEach(({v})=>{v.destroy();v.canvas.parentNode.remove();});
    }
    rec.stop();await stopped;stream.getTracks().forEach(t=>t.stop());
    return await new Promise(resolve=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.readAsDataURL(new Blob(blobs,{type:'video/webm'}));
    });
  },segments);
  await writeFile(output+'combos.webm',Buffer.from(clip,'base64'));
  await p.close();
}
export async function showcase(page,capture){
  await mkdir(out+'gallery',{recursive:true});
  const segments=[];
  for(const level of [3,9,15,20]){
    for(let group=0;group<3;group++){
      const rows=[];
      for(const job of order.slice(group*5,group*5+5)){
        const items=Array.from('abc',d=>shot(job,level,d));
        for(const {frame,prior,label} of items)rows.push({frame,prior,label});
        if(first.includes(job)&&(level===9||level===15))
          segments.push(items.map(({title,frames})=>({level,title,frames})));
      }
      await capture('gallery/lv'+level+'-'+(group+1),rows,3,364,438);
      console.log('captured',level,group+1);
    }
  }
  const domains=['solo','duel'].flatMap(mode=>Array.from('ab',d=>shot('mace',16,d,mode)));
  await capture('gallery/domains',domains.map(({prior,frame,label})=>({prior,frame,label})),2,454,520);
  await writeFile(out+'gallery/manifest.json',JSON.stringify(log,null,2)+'\n');
  console.log('conditional examples without a matching event',log.filter(x=>!x.found).map(x=>[x.job,x.level,x.dir]));
  if(log.some(x=>!x.found||x.frame<x.firstAction))throw new Error('missing confirmed action');
  await record(page,segments);
}
