import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {sourceFingerprint} from './source-fingerprint.mjs';
const roots=[['before',path.resolve(process.env.V24_BASELINE??'../ballforge-v24-baseline')],['after',path.resolve('.')]];
const reports=[];
for(const [label,root] of roots){
  const {createArena,stepArena}=await import(pathToFileURL(path.join(root,'packages/sim/index.js')));
  const {BALL_CATALOG}=await import(pathToFileURL(path.join(root,'packages/content/balls.js')));
  const {COMBAT}=await import(pathToFileURL(path.join(root,'packages/content/classes.js')));
  const form=(id,profile)=>{const f=BALL_CATALOG.find(x=>x.classId===profile&&x.tier===5);return {id,name:id,classId:profile,level:15,ballId:f.id,element:f.element,path:f.path};};
  function scene({wall=false,control=false,traitId=null}={}){
    const a=createArena([form('A','mace'),{...form('B','tide'),traitId}],{seed:24,outcomePolicy:'ranking'}),[b,q]=a.balls;
    for(const p of a.balls){p.next=99999;p.cl.speed=0;p.vx=p.vy=p.kx=p.ky=0;p.evolution.ready=false;}
    Object.assign(b,{x:wall?222:80,y:100,px:wall?222:80,py:100,angle:0});
    Object.assign(q,{x:wall?270:128,y:100,px:wall?270:128,py:100});
    // Defender cannot activate a guard: measure the same unblocked legal weapon hit.
    q.blockedAt=99999;
    let impact;for(let i=0;i<60&&!impact;i++){stepArena(a);impact=a.tickEvents?.find(e=>e.type==='hit'&&e.kind==='mace'&&e.targetId==='B'&&e.damage>0);}
    assert.ok(impact,`${label} mace fixture must actually hit`);
    const start={x:q.x,y:q.y,tick:a.tick};
    if(control){q.kx=q.ky=0;q.wallHit=null;}
    // No second strike during the measured impulse tail. Physics stays active.
    b.x=b.px=30;b.y=b.py=30;b.cl.orbit=0;
    const points={},events=[];
    for(let t=1;t<=21;t++){stepArena(a);events.push(...(a.tickEvents??[]));if([6,12,21].includes(t))points[t]={x:q.x,y:q.y,displacement:Math.hypot(q.x-start.x,q.y-start.y),kx:q.kx,ky:q.ky};}
    return {start,impact,points,wallSlams:events.filter(e=>e.type==='hit'&&e.kind==='wallslam'),radius:q.r};
  }
  const hit=scene(),control=scene({control:true}),wall=scene({wall:true}),stable=scene({traitId:'stability'});
  const displacement=Object.fromEntries([6,12,21].map(t=>[`${Math.round(t/60*1000)}ms`,{total:hit.points[t].displacement,impulseOnly:Math.hypot(hit.points[t].x-control.points[t].x,hit.points[t].y-control.points[t].y)}]));
  const roster=Array.from({length:30},(_,i)=>form(String(i),'mace')),rumble=createArena(roster,{mode:'rumble',seed:112});
  let initialOverlaps=0,nonfinite=0,escaped=0,maxObjects=0,maxImpulse=0;
  for(let i=0;i<30;i++)for(let j=i+1;j<30;j++)if(Math.hypot(rumble.balls[i].x-rumble.balls[j].x,rumble.balls[i].y-rumble.balls[j].y)<rumble.balls[i].r+rumble.balls[j].r)initialOverlaps++;
  while(!rumble.done){stepArena(rumble);maxObjects=Math.max(maxObjects,rumble.objects.length);for(const b of rumble.balls.filter(b=>b.alive)){if(![b.x,b.y,b.vx,b.vy,b.kx,b.ky,b.r].every(Number.isFinite))nonfinite++;if(b.x<rumble.inset+b.r-1||b.x>rumble.width-rumble.inset-b.r+1||b.y<rumble.inset+b.r-1||b.y>rumble.height-rumble.inset-b.r+1)escaped++;maxImpulse=Math.max(maxImpulse,Math.hypot(b.kx,b.ky));}}
  reports.push({label,source:await sourceFingerprint(root,{directories:['packages'],excludeDirectories:['packages/replay']}),radius:COMBAT.radius,speedCap:COMBAT.speedCap,decay:.955,fixture:'Prepared identical unblocked mace contact; no domain, baseline locomotion zero, no further attack during 350ms tail. Distances are simulator units.',hit,control,displacement,wall,stable,rumble:{initialOverlaps,nonfinite,escaped,maxObjects,maxImpulse,ticks:rumble.tick}});
}
const before=reports[0].displacement['350ms'].impulseOnly,after=reports[1].displacement['350ms'].impulseOnly;
const result={status:'MEASURED',reports,strong350msChange:after/before-1,scope:'Actual shared-engine fixture and natural 30-orb rumble; not human feel/audio evaluation',humanEvaluation:'NOT RUN'};
await fs.mkdir('artifacts',{recursive:true});await fs.writeFile('artifacts/v24-physics.json',JSON.stringify(result,null,2));console.log(JSON.stringify({change:result.strong350msChange,reports:reports.map(r=>({label:r.label,displacement:r.displacement,wallSlams:r.wall.wallSlams.length,rumble:r.rumble}))},null,2));
