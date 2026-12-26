// Locate real image uses in reproducible fights. This pass chooses moments
// only. frames321.mjs independently checks the final pixels in Chromium.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';
import {preloadVisuals} from '../public/visual-assets.js';
import {five321} from '../public/visual-map-v321.js';
import {auraArt,zoneArt,withArtRevision} from '../public/awakened-visuals.js';
import {paintCore} from '../public/painted-core.js';
import {court321,weapons321,impacts321,status321} from '../public/parts321.js';

const jobs=five321.map(row=>row.visualId);
const stem=src=>src.split('/').at(-1).replace(/\.png$/,'');
export const assets321=five321.flatMap(row=>[...Object.values(row.parts),...Object.values(row.effects),
  ...Object.values(row.forms??{default:row.images}).flatMap(paths=>Object.entries(paths).filter(([k])=>k.endsWith('core')).map(([,v])=>v))
]).map(stem);
export const scenes321=[...jobs.flatMap(name=>['ready','warning','hit'].map(stage=>name+'-'+stage)),
  'iai-block','siege-blind','angler-reverse','bido-dodge','judge-objection','duo-low'];
const cast=(job,i=0,level=19,pattern='aaaaaaa',awakening='a')=>({
  ...signaturePreset('sig_'+job,level,pattern,awakening),id:'f'+i,name:['새봄','바람','여울','마루'][i]
});
const options=({seed,players})=>({id:'capture',mode:players.length===4?'duo':'duel',seed,limitTicks:2400,outcomePolicy:'ranking'});
export function createFight(source){
  return createArena(structuredClone(source.players),options(source));
}
function renders(c,f){
  const {balls,tick}=withArtRevision(f);
  const players=balls.filter(b=>b.alive);
  court321(c,f,players,tick);
  for(const b of players){
    zoneArt(c,b,123,244,tick,{});
    auraArt(c,b,tick,{});
    paintCore(c,b,b.x,b.y,b.r,true);
  }
  weapons321(c,f,players,tick);
  impacts321(c,f,players,tick);
  for(const b of players)status321(c,b,f,100,15,120,true);
}
function recorder(){
  const used=new Set(),stack=[];
  const c=new Proxy({
    globalAlpha:1,save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop();},
    drawImage(image,...args){
      assert.ok(args.every(Number.isFinite));
      if(this.globalAlpha>.1)used.add(stem(image.src));
    }
  },{get:(obj,key)=>obj[key]??(()=>{})});
  return f=>{
    used.clear();renders(c,f);assert.equal(stack.length,0);
    return [...used];
  };
}
const blankScene=()=>({score:0});
function chooseScenes(f,results,current,sequence){
  const [b,q]=f.balls,t=f.tick,d=b.four,p=q.four;
  const near=(at,n=6)=>at!=null&&at<=t&&t-at<n;
  const hits=(...kinds)=>f.events.some(e=>e.sourceId===b.id&&kinds.includes(e.kind)&&e.type==='hit'&&e.damage>0&&near(e.tick));
  const distance=Math.hypot(q.x-b.x,q.y-b.y);
  const room=Math.min(...f.balls.flatMap(v=>[v.x,v.y,f.width-v.x,f.height-v.y]));
  const score=1+Math.min(room,46)/50;
  function offer(name,when,bonus=0,candidate=current){
    if(!when)return;
    const other=results.get(name)??blankScene();
    if(other.score<score+bonus)results.set(name,{...candidate,score:score+bonus});
    const [job,stage]=name.split('-');
    if(stage==='ready')sequence.ready=candidate;
    if(stage==='warning'&&sequence.ready)sequence.warning=candidate;
    if(stage==='hit'&&sequence.warning&&sequence.ready.frame.tick<sequence.warning.frame.tick&&
      t-sequence.warning.frame.tick<75&&t-sequence.ready.frame.tick<330){
      const quality=score+bonus+10;
      if(quality>(results.get(job+'-hit')?.score??0)){
        for(const [s,row] of Object.entries({...sequence,hit:candidate}))
          results.set(job+'-'+s,{...row,score:quality});
      }
    }
  }
  if(f.mode==='duo'){
    const details=f.balls.map(v=>v.four);
    if(details.every(Boolean)){
      const points=details.reduce((n,d)=>n+(d.knives?.length??0)+(d.shots?.length??0)*3+
        (d.lines?.length??0)*3+(d.trial?3:0)+(d.shield>0?1:0),0);
      offer('duo-low',points>7,points);
    }
    return;
  }
  offer('judge-objection',f.balls.some(player=>{
    const r=player.four?.result;
    return r?.kind==='objection'&&near(r.at);
  }));
  switch(b.classId){
    case 'sig_iai':
      offer('iai-ready',d.charge===3&&!d.due);
      offer('iai-warning',d.lines?.length>0&&t<d.due,d.lines?.length);
      offer('iai-hit',d.lines?.length&&hits('iai-flash'));
      offer('iai-block',!d.due&&distance<38&&f.events.some(e=>near(e.tick,3)&&e.bodyContact&&e.damage>0));
      break;
    case 'sig_siege':
      offer('siege-ready',d.phase==='deploy'&&t>=d.since+12);
      offer('siege-warning',d.shots?.some(p=>p.at>t+11&&p.from+6<t),d.shots?.length);
      offer('siege-hit',d.impact?.some(p=>near(p.at))&&hits('siege-carpet','siege-blast','siege-heavy','siege-barrage'));
      offer('siege-blind',d.phase==='siege'&&distance<d.minRange-1&&!d.shots?.length);
      break;
    case 'sig_angler':
      offer('angler-ready',d.hooks?.some(h=>Math.hypot(h.x-b.x,h.y-b.y)>32));
      offer('angler-warning',d.lines?.some(l=>l.tension>=75&&!l.reelAt),d.fish?2:0);
      offer('angler-hit',near(d.splash?.at)&&hits('angler-reel','angler-fly'));
      offer('angler-reverse',p?.form==='deployed'&&distance>55&&d.lines?.some(l=>l.target===q.id&&near(l.reelAt,12)));
      break;
    case 'sig_bido':
      offer('bido-ready',!d.home&&d.knives.filter(k=>k.phase==='wall').length>=2);
      offer('bido-warning',t<d.home?.due,d.knives.length);
      offer('bido-hit',near(d.cut?.at)&&hits('bido-recall','bido-cut'),d.bleeds.length*2);
      break;
    case 'sig_judge':
      offer('judge-ready',!d.trial&&!d.result&&d.cases[0]?.codes.length===2);
      offer('judge-warning',d.trial&&near(d.trial.start,15));
      offer('judge-hit',d.result?.kind==='guilty'&&near(d.result.at),d.result?.ult==='c'?2:0);
  }
}
function* schedules(){
  for(const level of [1,15]){
    for(const [i,job] of jobs.entries()){
      const next=jobs[(i+1)%jobs.length];
      yield {seed:32101+i+level,players:[cast(job,0,level),cast(next,1,level)]};
    }
  }
  for(let j=0;j<10;j++){
    const awakening=j%2?'b':'a',p=['aaaaaaa','bbbbbbb','bbbbbbc','ccccccb','aaaaaac','cccccca'][j%6];
    for(const [i,job] of jobs.entries()){
      const next=['judge','bido','siege','iai','bido'][i];
      const picks=job==='bido'&&j===0?'aaaaaac':p;
      yield {seed:321100+i+j*11,players:[cast(job,0,19,picks,awakening),cast(next,1,19,p,'a')]};
    }
    yield {seed:321300+j,players:['angler','siege','bido','judge'].map((id,i)=>cast(id,i,19,p,awakening))};
  }
}
export async function harvest321(){
  const previous=globalThis.Image;
  // PNG decode and visibility are measured only in the separate browser pass.
  globalThis.Image=class {
    naturalWidth=256;naturalHeight=256;
    set src(v){this.url=v;queueMicrotask(()=>this.onload?.());}
    get src(){return this.url;}
  };
  const missing=new Set(assets321),results=new Map(),frames=[],trace=recorder();
  assert.equal(missing.size,88);
  try{
    for(const source of schedules()){
      const a=createFight(source);
      await preloadVisuals(withArtRevision(arenaSnapshot(a)).balls);
      const early=a.balls[0].level<19;
      const end=early?420:1700;
      const sequence={};
      let dodge=null,hit=false;
      while(!a.done&&a.tick<end){
        stepArena(a);
        if(a.done||a.balls.some(b=>!b.alive))break;
        if(a.tick%3)continue;
        const frame=arenaSnapshot(a);
        const expected=missing.size?trace(frame):[];
        const current={source,frame,expected};
        if(expected.some(name=>missing.has(name))){
          for(const name of expected)missing.delete(name);
          frames.push(current);
        }
        chooseScenes(frame,results,current,sequence);
        if(frame.mode==='duel'&&frame.balls[0].classId==='sig_bido'){
          const d=frame.balls[0].four;
          if(frame.tick<d.home?.due){dodge=current;hit=false;}
          else if(dodge&&frame.events.some(e=>e.type==='hit'&&e.sourceId==='f0'&&e.kind==='bido-recall'&&e.damage>0))hit=true;
          if(!d.home&&dodge){
            if(!hit)results.set('bido-dodge',{...dodge,score:1,confirmedAt:frame.tick});
            dodge=null;
          }
        }
      }
      if(!missing.size&&results.size===scenes321.length&&jobs.every(k=>results.get(k+'-hit').score>=10))break;
    }
  }finally{
    if(previous)globalThis.Image=previous;else delete globalThis.Image;
  }
  for(const name of scenes321){
    const row=results.get(name);
    if(row)frames.push({...row,expected:trace(row.frame),scenes:[name]});
  }
  // Force the same codec used by server playback before the browser sees it.
  for(const row of frames){
    const {events,...frame}=row.frame;
    row.frame={...unpackFrame(packFrame({...frame,events:[]})),events};
    assert.deepEqual(JSON.parse(JSON.stringify(row.frame)),JSON.parse(JSON.stringify({...frame,events})));
  }
  return {frames,missing:[...missing],missingScenes:scenes321.filter(key=>!results.has(key))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const data=await harvest321();
  console.log({frames:data.frames.length,missing:data.missing,missingScenes:data.missingScenes});
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(data));
  assert.deepEqual([...data.missing,...data.missingScenes],[]);
}
