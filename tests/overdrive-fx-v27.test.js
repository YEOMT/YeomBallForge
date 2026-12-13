import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaSnapshot,createArena,stepArena} from '../packages/sim/arena.js';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {compatibleTraits} from '../packages/content/traits.js';
import {classMaterial,feedbackFor} from '../public/combat-feedback.js';
import {drawContact,drawWake} from '../public/impact-render.js';
import {drawSkillSignature,drawSkillTelegraph} from '../public/skill-effects.js';
import {soundCategory,SOUND_RECIPES} from '../public/game-audio.js';
import {startFinish,advanceFinish,drawFinishWorld} from '../public/final-impact.js';
import {roster,legacyKeys} from '../public/visual-map.js';

// Capture paths, not just colours. Also reject a leaked transform/alpha or
// non-finite canvas geometry before it can spoil subsequent arena passes.
function trace(paint){
  const ops=[],stack=[];
  const c=new Proxy({globalAlpha:1},{get(target,k){
    if(k in target)return target[k];
    return (...args)=>{
      if(k==='save')stack.push(target.globalAlpha);
      if(k==='restore'){assert.ok(stack.length);target.globalAlpha=stack.pop();}
      for(const n of args)if(typeof n==='number')assert.ok(Number.isFinite(n),k);
      ops.push([k,...args]);
    };
  }});
  paint(c);
  assert.equal(stack.length,0);
  return ops;
}

const ids=['mace','seed','bolt','blade','crimson','summoner','frost','crystal','portal','beam',
  'cue_master','scrap_mech','prism','gravity','hourglass'];
function build(classId,i){
  const b=BALL_CATALOG.find(b=>b.classId===classId&&b.level===19);
  return {id:i?'B':'A',name:classId,classId,ballId:b.id,level:b.level,element:b.element,
    path:b.path,traitId:compatibleTraits(classId)[0].id};
}
const paintContact=(e,age=35,options={})=>trace(c=>drawContact(c,{...e,feedback:feedbackFor(e)},age,options));

test('all 15 signatures follow actual server hits, including a reflected crystal shard',()=>{
  assert.deepEqual(new Set(roster.map(b=>b.classId)),new Set(ids));
  const chips=new Set();
  for(const classId of legacyKeys.filter(id=>!ids.includes(id)))assert.equal(classMaterial(classId),undefined);
  for(const [i,id] of ids.entries()){
    const material=classMaterial(id);
    chips.add(material.chip);
    assert.ok(SOUND_RECIPES[material.cue],id);
    const builds=[id,ids[(i+2)%ids.length]].map(build);
    const a=createArena(builds,{seed:270000+i,id:'sample-27',mode:'duel',outcomePolicy:'ranking'});
    let e;
    while(!a.done&&!e){
      stepArena(a);
      e=a.tickEvents.find(e=>e.type==='hit'&&e.sourceId==='A'&&e.damage>0&&e.kind===material.kind);
    }
    assert.ok(e,id+' has a real '+material.kind+' hit');
    if(id==='crystal')assert.equal(e.reflected,true);
    const fx=Object.freeze({...e,sourceClassId:id,presentationTier:4});
    assert.equal(feedbackFor(fx).material,material);
    assert.equal(feedbackFor({...fx,damage:0}).material,null);
    assert.equal(feedbackFor({...fx,sourceClassId:'basic'}).material,null);
    assert.equal(feedbackFor({...fx,kind:'body'}).material,null);
    assert.ok(SOUND_RECIPES[soundCategory(fx)]);
    const ops=paintContact(fx);
    assert.deepEqual(ops,paintContact(fx));
    assert.ok(ops.length>paintContact(fx,35,{low:true}).length);
    assert.ok(ops.length>paintContact(fx,35,{reduced:true}).length);
    assert.notDeepEqual(ops,paintContact({...fx,sourceClassId:'basic'}));
  }
  assert.equal(chips.size,15);
});

test('strongest contact owns the flash, wall damage alone earns cracks and dust',()=>{
  const hit={seq:3,type:'hit',kind:'mace',sourceClassId:'mace',damage:30,initialMaxHp:200,
    impactStrength:.9,impactGrade:3,nx:0,ny:-1,x:73,y:0,presentationTier:4};
  for(const strength of [.5,.7,1]){
    const {stopMs}=feedbackFor({...hit,impactStrength:strength});
    assert.ok(stopMs>=25&&stopMs<=50);
  }
  assert.ok(feedbackFor({...hit,damage:2,impactGrade:1,impactStrength:.1}).stopMs<25);
  assert.ok(paintContact(hit).length>paintContact(hit,35,{primary:false}).length);
  const wall={...hit,kind:'wallslam',wallContact:true,impactKind:'wall'};
  const bounce={...hit,type:'wall',kind:'bounce',y:21,wallX:73,wallY:0,damage:0};
  assert.equal(paintContact(bounce).some(([op])=>op==='fill'),false);
  assert.ok(paintContact(wall).some(([op])=>op==='fill'));
  assert.ok(paintContact(wall).some(([op,a])=>op==='rotate'&&a===Math.PI/2));
  assert.deepEqual(paintContact({...wall,damage:0}),[]);
  assert.deepEqual(paintContact(hit,-1),[]);
  assert.deepEqual(paintContact(hit,500),[]);
});

test('measured dash smear and part tapers never add a second centrepiece',()=>{
  const b={id:'A',classId:'bolt',r:20,x:62,y:90,color:'#fde125'};
  const wake=(dash,reduced)=>trace(c=>drawWake(c,[{x:50,y:90,tick:3}],{...b,dash},6,1,{reduced}));
  assert.ok(wake(true).some(([op])=>op==='fill'));
  assert.equal(wake(false).some(([op])=>op==='fill'),false);
  assert.deepEqual(wake(true,true),[]);
  const from={id:'part',x:15,y:13};
  const paint=(kind,options)=>trace(c=>drawSkillTelegraph(c,{...from,x:19,kind,r:6},b,{tier:4,painted:true,...options}));
  const path=paint('crescent',{from});
  assert.ok(path.some(([op,x,y])=>op==='lineTo'&&x===15&&y===13));
  assert.ok(!path.some(([op])=>op==='arc'||op==='translate'));
  assert.deepEqual(paint('seed'),[]);
  assert.ok(paint('gravity').length);
});

test('beam, discharge and reflection marks expire at their own deadlines',()=>{
  const base={x:18,y:16,presentationTier:4};
  const beam={...base,type:'skill',kind:'beam',endX:60,endY:16,r:4};
  const arc={...base,type:'hit',kind:'arc',fromX:32,fromY:18,damage:8};
  const reflect={...base,type:'hit',kind:'shard',damage:9,nx:-1,ny:0,reflected:true};
  const paint=(e,age)=>trace(c=>drawSkillSignature(c,e,age));
  for(const [event,expiry] of [[beam,120],[arc,150],[reflect,145]]){
    assert.ok(paint(event,expiry-1).length);
    assert.deepEqual(paint(event,expiry),[]);
  }
  assert.deepEqual(paint({...reflect,reflected:false},0),[]);
  assert.deepEqual(paint({...reflect,damage:0},0),[]);
  assert.deepEqual(paint({...reflect,nx:0},0),[]);
  assert.equal(soundCategory({type:'hit',kind:'hero-cue'}),'ricochet');
  assert.equal(soundCategory({type:'hit',kind:'scrap_mech'}),'part');
  assert.equal(soundCategory({type:'hit',kind:'echo',sourceClassId:'hourglass'}),'time');
});

test('KO cuts use bounded jagged edges and material-specific paths, preserving the winner hold',()=>{
  const frame={id:'ko',tick:270,mode:'duel',width:320,height:320,done:true,outcome:{winnerId:'B',reason:'ko'},
    balls:[{id:'A',name:'손님',classId:'seed',x:52,y:200,r:20,hp:0},{id:'B',name:'승자',classId:'beam',x:151,y:40,r:20,hp:33}],events:[]};
  const paint=(fin,age,options={})=>trace(c=>{
    const time=advanceFinish(fin,age,options);
    drawFinishWorld(c,frame,fin,time,options,{ball:b=>c.body(b.id),orb:b=>c.shard(b.id),part:()=>{}});
  });
  const fin=startFinish(frame,null,0),split=paint(fin,485);
  const clips=split.flatMap(([op],i)=>op==='clip'?[i]:[]);
  assert.equal(clips.length,11);
  for(const index of clips){
    const cut=split.slice(split.findLastIndex(([op],j)=>op==='beginPath'&&j<index),index);
    assert.equal(cut.filter(([op])=>op==='lineTo').length,8);
    assert.equal(cut.find(([op])=>op==='arc')[3],frame.balls[0].r);
    assert.deepEqual(split[index+1],['shard','A']);
  }
  assert.deepEqual(split,paint(fin,485));
  assert.deepEqual(paint(fin,1500,{reduced:true}),paint(fin,4499,{reduced:true}));
  assert.equal(paint(fin,485,{reduced:true}).some(([op])=>op==='clip'),false);
  // Reuse the exact same seeded path plan so different silhouettes cannot
  // pass merely because fragment angles or a fill colour changed.
  const signatures=ids.map(id=>JSON.stringify(paint({...fin,material:classMaterial(id)},730)));
  assert.equal(new Set(signatures).size,ids.length);
});

test('four natural KO materials shatter once per render and a real time decision never breaks a body',()=>{
  // Natural 240px duels. For each 232px seed advance to the first matching
  // material and finish type; keep the four KO and decision assertions intact.
  for(const [seed,left,right,loserId,chip] of [
    [270003,'seed','blade','seed','petal'],
    [270004,'crimson','frost','crimson','ember'],
    [270006,'summoner','crystal','crystal','glass'],
    [270014,'gravity','mace','mace','copper'],
    [270041,'seed','blade','blade',null],
  ]){
    const arena=createArena([left,right].map(build),{id:'sample-27',mode:'duel',outcomePolicy:'ranking',seed});
    while(!arena.done)stepArena(arena);
    const frame=arenaSnapshot(arena),before=structuredClone(frame);
    assert.equal(frame.outcome.reason,chip?'ko':'decision_time');
    const fin=startFinish(frame,null,0);
    assert.equal(fin.winner.id,frame.outcome.winnerId);
    assert.equal(fin.loser.classId,loserId);
    assert.equal(fin.shatter,Boolean(chip));
    if(chip)assert.equal(fin.material.chip,chip);
    const emit=[],paint=age=>trace(c=>{
      const time=advanceFinish(fin,age,{sound:true},e=>emit.push(e.kind));
      drawFinishWorld(c,frame,fin,time,{},{
        ball:b=>c.body(b.id),orb:b=>c.shard(b.id),part:()=>{}
      });
    });
    const split=paint(400);
    assert.deepEqual(split,paint(400));
    assert.deepEqual(emit,chip?[fin.material.cue]:[]);
    assert.deepEqual(split.filter(([op])=>op==='shard').map(([,id])=>id),Array(chip?11:0).fill(fin.loser.id));
    assert.deepEqual(paint(4499).filter(([op])=>op==='body'),[['body',fin.winner.id]]);
    assert.deepEqual(frame,before);
  }
});
