import test from 'node:test';
import assert from 'node:assert/strict';
import {ImpactTrack,pointAt,contactKey,displayHealth} from '../public/impact-track.js';
import {ArenaFloor} from '../public/arena-floor.js';
import {feedbackFor,retainEffect,FEEDBACK_LIMITS} from '../public/combat-feedback.js';
import {drawContact,drawWake,hitPose} from '../public/impact-render.js';
import {hapticPattern,soundCategory,playCombatSound,playCombatHaptics,unlockAudio,audioOptions,audioDiagnostics,releaseAudio} from '../public/game-audio.js';

const ball=(id,x=80,y=122)=>({id,x,y,r:17,maxHp:300,hp:300,alive:true});
const swept={tick:3,order:0,i:0,j:1,x:122,y:122,nx:1,ny:0,strength:.8,speed:340,di:288,dj:290,ai:true,aj:true,paid:3};
const contact=(c=swept)=>({type:'contact',abilityRevision:7,tick:c.tick,x:c.x,y:c.y,contact:c,impactStrength:c.strength,nx:1,ny:0,affected:['a','b']});
const hit=(seq,sourceId,targetId)=>({seq,tick:3,type:'hit',kind:'body',sourceId,targetId,attackId:'a'+seq,rootAttackId:'a'+seq,
  nx:1,ny:0,damage:8,bodyContact:true,impactKind:'body'});
const frame=(extra={})=>({abilityRevision:7,id:'match',tick:6,width:244,height:244,inset:0,
  balls:[ball('a',94),ball('b',150)],events:[hit(1,'a','b'),hit(2,'b','a')],contacts:[swept],...extra});
const wall=(tick=7)=>({type:'wall',seq:4,tick,sourceId:'b',x:227,y:122,wallX:244,wallY:122,nx:1,ny:0,impactStrength:.84});
const at=(e,extra)=>({...e,abilityRevision:7,...extra});
const prepare=e=>({...e,feedback:feedbackFor(e)});
const normalized=changes=>feedbackFor(contact({...swept,...changes}));

function trace(){
  const log=[];
  const c=new Proxy({},{get:(_,method)=>(...args)=>{log.push([method,...args]);}});
  return {log,c};
}

test('Q01 physical pair owns one contact under swapped IDs, unequal changes, and overlapping keyframes',()=>{
  const track=new ImpactTrack(),f=frame(),original=structuredClone(f);
  const fx=track.events(f,f.events,0,6);
  assert.deepEqual(f,original);
  assert.equal(contactKey(f,swept),contactKey(f,{...swept,i:1,j:0}));
  assert.deepEqual(fx.filter(e=>!e.joined).map(e=>e.type),['contact']);
  assert.equal(fx.filter(e=>e.joined).length,2);
  assert.equal(track.events(f,[],0,6).length,0);
  const unmeasured={...hit(3,'a','b'),bodyContact:false};
  const overlap=frame({contacts:[],events:[unmeasured]});
  assert.equal(track.events(overlap,[unmeasured],0,6).filter(e=>!e.joined).length,0);
  const old={...overlap,abilityRevision:6};
  assert.equal(track.events(old,[unmeasured],0,6).filter(e=>!e.joined).length,1);
  const heavy=normalized({}),normal=normalized({strength:.39}),glance=normalized({strength:.12}),dry=normalized({paid:0});
  assert.ok(heavy.stopMs>=35&&heavy.stopMs<=50&&heavy.squash>=.1&&heavy.squash<=.14);
  assert.ok(normal.stopMs>=12&&normal.stopMs<=18&&normal.squash>=.05&&normal.squash<=.08);
  for(const f of [glance,dry,normal])assert.equal(f.shake,0);
  for(const f of [glance,dry])assert.ok(f.stopMs<=5&&f.squash<=.04);
  const history=new Map();
  track.mark(fx[0],f,history);
  assert.deepEqual([...track.trails.values()].map(v=>v.count),[1,1]);
  track.mark(contact({...swept,dj:380}),f,history);
  assert.deepEqual([...track.trails.keys()],['b']);
  track.mark(contact({...swept,dj:380,aj:false}),f,history);
  assert.equal(track.trails.size,0);
  assert.deepEqual(pointAt(ball('a'),f.balls[0],.5,0,f),{x:105,y:122});
  assert.deepEqual(pointAt(ball('b',170),f.balls[1],.5,0,f),{x:139,y:122});
});

test('Q02 keep guard, damage and unrelated same-tick skill independently, KO belongs to the paid contact',()=>{
  const events=[{...hit(1,'a','b'),damage:0},{...hit(2,'b','a')},
    {type:'block',kind:'crystal',sourceId:'b',targetId:'a',seq:3,tick:3,rootAttackId:'a1',blocked:8},
    {...hit(4,'a','b'),bodyContact:false,kind:'bolt'},
    {type:'ko',targetId:'a',lethalAttackId:'a2',tick:3,seq:5}];
  const f=frame({contacts:[{...swept,paid:1}],events}),track=new ImpactTrack();
  const fx=track.events(f,events,0,6);
  assert.deepEqual(fx.filter(e=>!e.joined).map(e=>e.type),['contact','block','hit']);
  assert.deepEqual(fx[0].affected,['a']);
  assert.equal(feedbackFor(at(fx[0])).stopMs,75);
  assert.equal(feedbackFor(at(fx.find(e=>e.type==='block'))).squash,0);
  assert.equal(feedbackFor(at({...hit(6,'a','b'),kind:'burn',damage:200})).stopMs,0);
  assert.deepEqual(events.filter(e=>e.damage>0).map(e=>e.attackId),['a2','a4']);
  const f0=frame({tick:0}),f1=frame({events:[...events, {...hit(7,'a','b'),tick:5}],balls:[ball('a'),{...ball('b'),hp:284}]});
  assert.equal(displayHealth(f0,f1,2),f0);
  assert.equal(displayHealth(f0,f1,3).balls[1].hp,292);
  assert.equal(displayHealth(f0,f1,5).balls[1].hp,284);
});

test('Q03 first strong wall in 4 ticks survives global hold; corner, expiry and teleport reset the trail',()=>{
  const f=frame(),history=new Map(),track=new ImpactTrack(),e=contact({...swept,dj:399});
  e.tick=3;
  track.mark(e,f,history);
  const corner={...wall(),ny:1,y:227,wallY:244};
  track.mark(corner,f,history);
  assert.equal(corner.secondary,true);
  assert.equal(soundCategory(corner),'rebound');
  const feedback=feedbackFor(at(corner));
  assert.ok(feedback.stopMs<=15&&feedback.squash>=.07&&feedback.squash<=.11);
  const second=wall(9);track.mark(second,f,history);assert.equal(second.secondary,undefined);
  assert.equal(track.trails.size,0);
  for(const next of [wall(28),{...wall(),nx:-1},{...wall(),impactStrength:.12}]){
    track.mark(e,f,history);track.mark(next,f,history);assert.equal(next.secondary,undefined);
  }
  track.mark(e,f,history);
  track.expire([{id:'b',teleportedAt:5}],6,history);
  assert.equal(track.launch.size,0);
  const p=ball('b',190),q=ball('b',208);
  assert.deepEqual(pointAt(p,q,.5,4,frame({tick:10,events:[wall()]})),{x:227,y:122});
  assert.equal(pointAt(p,{...q,teleportedAt:7},.4,4,frame({tick:10})),p);
});

test('Q04 merge wallslam by tick, target and normal only; no number or false wall on a natural rebound',()=>{
  const track=new ImpactTrack(),w=wall();
  const slam={...hit(5,'a','b'),kind:'wallslam',tick:7,bodyContact:false,impactOriginTick:3,wallContact:true};
  const f=frame({tick:7,contacts:[],events:[w,slam]});
  const fx=track.events(f,f.events,6,7);
  assert.equal(fx.find(e=>e.type==='wall').joined,true);
  assert.equal(fx.filter(e=>e.damage>0).length,1);
  assert.equal(fx.find(e=>e.wall).rootAttackId,'a5');
  assert.deepEqual(track.events(f,[w,{...slam,targetId:'a'}],6,7).filter(e=>!e.joined).map(e=>e.type),['wall','hit']);
  assert.equal(w.damage,undefined);
});

test('Q13 reduced motion keeps the contact core, resets rotation and suppresses all wakes',()=>{
  const {log,c}=trace(),e=prepare(contact());
  const pose=hitPose({...e.feedback,at:0},null,0,true);
  assert.deepEqual([pose.sx,pose.sy,pose.rotation,pose.x,pose.y],[1,1,0,0,0]);
  const squash=hitPose({...e.feedback,at:0},null,0,false);
  assert.ok(squash.sx<.9&&squash.sy>1);
  assert.equal(hitPose({...e.feedback,at:0},null,110,false).sx,1);
  drawContact(c,e,0,{reduced:true});
  assert.equal(log.filter(v=>v[0]==='arc').length,1);
  log.length=0;
  drawWake(c,[{x:1,y:1,tick:1}],ball('a'),5,1,{reduced:true},10,{tick:1,length:10,count:3});
  assert.equal(log.length,0);
  const track=new ImpactTrack();
  for(let tick=1;tick<=1024;tick++){
    const f=frame({tick,contacts:[{...swept,tick}]});
    track.events(f,[],tick-1,tick);
  }
  assert.equal(track.keys.size,64);
  track.reset();assert.equal(track.keys.size,0);
  for(const limit of [FEEDBACK_LIMITS.lowEffects,FEEDBACK_LIMITS.normalEffects]){
    const queue=[];
    retainEffect(queue,e,limit);
    for(let i=0;i<200;i++)retainEffect(queue,wall(i),limit);
    assert.equal(queue.length,limit);assert.equal(queue[0],e);
  }
});

test('Q13 one body voice, independent follow-up and no sound/haptics after mute or release',t=>{
  const param=()=>({setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}});
  const node=()=>({connect(){},disconnect(){},start(){},stop(){},gain:param(),frequency:param(),pan:param()});
  class Audio{
    constructor(){this.state='running';this.sampleRate=6400;this.currentTime=0;}
    resume(){return Promise.resolve();}
    createDynamicsCompressor(){return {...node(),threshold:{},knee:{},ratio:{},attack:{},release:{}};}
    createOscillator(){return node();}
    createGain(){return node();}
    createStereoPanner(){return node();}
  }
  const original=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  t.after(()=>{if(original)Object.defineProperty(globalThis,'AudioContext',original);else delete globalThis.AudioContext;});
  globalThis.AudioContext=Audio;
  unlockAudio();
  const owner={};
  t.after(()=>releaseAudio(owner));
  audioOptions(owner,{sound:true,haptics:false,playerId:'a'});
  const track=new ImpactTrack(),f=frame();
  const fx=track.events(f,f.events,0,6).map(e=>prepare(at(e)));
  for(const e of [...fx,...fx])playCombatSound(e,owner,244);
  assert.equal(audioDiagnostics().played,1);
  assert.equal(playCombatHaptics(fx[0],owner),false);
  assert.ok(hapticPattern(fx[0]));
  assert.equal(hapticPattern(contact({...swept,paid:0})),null);
  playCombatSound(at(wall()),owner,244);
  playCombatSound(at({...wall(),seq:5}),owner,244);
  assert.equal(audioDiagnostics().played,2);
  playCombatSound(at({...wall(),seq:6,secondary:true}),owner,244);
  assert.equal(audioDiagnostics().played,3);
  for(let seq=8;seq<=100;seq++)playCombatSound({...fx[0],eventId:'sim'+seq,seq},owner,244);
  const peak=audioDiagnostics();
  assert.ok(peak.peakVoices<=4&&peak.peakNodes<=8);
  audioOptions(owner,{sound:false,reduced:true});
  playCombatSound(fx[0],owner,244);
  assert.equal(audioDiagnostics().sfxNodes,0);
  releaseAudio(owner);assert.equal(audioDiagnostics().owners,0);
});

test('floor cache invalidates on pixel size, display density and low mode only',t=>{
  const gradient={addColorStop(){}};
  const {c}=trace(),g={...c,createRadialGradient:()=>gradient,beginPath(){},arc(){},fill(){},fillRect(){},stroke(){}};
  let upgrades=0;
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'document');
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'document',descriptor);else delete globalThis.document;});
  globalThis.document={createElement:()=>({getContext(){upgrades++;return g;}})};
  const floor=new ArenaFloor();
  for(const tick of [0,1,7,12])floor.draw(c,frame({tick}),320,320,1,false);
  assert.equal(upgrades,1);
  floor.draw(c,frame(),320,320,2,false);
  floor.draw(c,frame(),320,320,2,true);
  floor.draw(c,frame(),360,360,2,true);
  assert.equal(upgrades,4);
});
