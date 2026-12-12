import test from 'node:test';
import assert from 'node:assert/strict';
import {startFinish,advanceFinish,drawFinishWorld,drawFinishTitle,VICTORY_AT,VICTORY_HOLD} from '../public/final-impact.js';
import {damageLettering,damageNumber} from '../public/combat-feedback.js';
import {SOUND_RECIPES} from '../public/game-audio.js';

function duel(reason='ko'){
  return {
    id:'test',tick:734,mode:'duel',width:320,height:320,done:true,
    outcome:{winnerId:'B',reason},
    balls:[
      {id:'A',name:'가',classId:'seed',x:65,y:188,r:21,hp:reason==='decision_time'?12:0},
      {id:'B',name:'나',classId:'mace',x:205,y:61,r:21,hp:reason==='decision_double_ko'?0:24}
    ],
    objects:[{id:'B/w0',ownerId:'B',kind:'mace',x:247,y:61}],
    events:[{type:'hit',targetId:'A',nx:-1,ny:0,damage:4}]
  };
}

// Record actual canvas calls without a DOM or a test-time raster dependency.
function paint(frame,age,options={}){
  const parts=[],shards=[],balls=[],title=[],calls=[];
  let depth=0;
  const c=new Proxy({}, {get:(_,name)=>(...args)=>{
    if(name==='save')depth++;
    if(name==='restore')assert.ok(--depth>=0);
    if(name==='fillText')title.push(args[0]);
    for(const arg of args)if(typeof arg==='number')assert.ok(Number.isFinite(arg));
    calls.push([name,...args]);
  }});
  const previous={...frame,objects:[{id:'A/w0',ownerId:'A',kind:'thorn',x:77,y:190}]};
  const fin=startFinish(frame,previous,500);
  const time=advanceFinish(fin,500+age,options);
  const position=drawFinishWorld(c,frame,fin,time,options,{
    ball:b=>balls.push(b.id),orb:b=>shards.push(b.id),
    part:(o,b,detached)=>parts.push([o.id,b.id,Boolean(detached)])
  });
  drawFinishTitle(c,fin,time,{x:0,y:0,width:320,height:320});
  assert.equal(depth,0);
  return {parts,shards,balls,title,calls,position};
}

test('only a completed duel with an official winner gets a finish',()=>{
  const frame=duel();
  for(const override of [{done:false},{mode:'rumble'},{balls:frame.balls.slice(1)},
    {outcome:{winnerId:'unknown',reason:'ko'}},{outcome:null}]){
    assert.equal(startFinish({...frame,...override},null,0),null);
  }
  assert.equal(VICTORY_AT,1500);
  assert.equal(VICTORY_HOLD,3000);
});

test('freeze, crack, real sprite pieces, dust, then the original winner and its mounted part',()=>{
  const frame=duel(),before=structuredClone(frame);
  const freeze=paint(frame,0),crack=paint(frame,240),split=paint(frame,500);
  assert.deepEqual(freeze.balls,['A','B']);
  assert.ok(crack.calls.length>freeze.calls.length);
  assert.deepEqual(split,paint(frame,500));
  assert.deepEqual(split.shards,Array(11).fill('A'));
  assert.deepEqual(split.parts,[['A/w0','A',true],['B/w0','B',false]]);
  const dust=paint(frame,920);
  assert.equal(dust.shards.length,0);
  assert.ok(dust.calls.some(([name])=>name==='fillRect'));
  assert.deepEqual(paint(frame,1100).balls,['B']);
  for(const t of [1500,2650,4499,4500]){
    const win=paint(frame,t);
    assert.deepEqual(win.balls,['B']);
    assert.deepEqual(win.title,['나 승리']);
    assert.deepEqual(win.parts,[['B/w0','B',false]]);
    assert.equal(win.position.x,160);
  }
  assert.deepEqual(frame,before);
});

test('time decisions never break the loser and simultaneous KO follows the adjudicated result',()=>{
  const frame=duel('decision_time');
  assert.equal(startFinish(frame,null,0).shatter,false);
  assert.deepEqual(paint(frame,510).shards,[]);
  assert.deepEqual(paint(frame,1600).title,['나 판정승']);
  const double=duel('decision_double_ko');
  double.outcome.winnerId='A';
  assert.deepEqual(paint(double,400).shards,Array(11).fill('B'));
  assert.deepEqual(paint(double,2000).balls,['A']);
  assert.deepEqual(paint(double,2000).title,['가 판정승']);
});

test('low mode simplifies shards, reduced motion stays still after reveal',()=>{
  const frame=duel();
  assert.equal(paint(frame,410,{low:true}).shards.length,6);
  assert.equal(paint(frame,410,{reduced:true}).shards.length,0);
  assert.deepEqual(paint(frame,1500,{reduced:true}),paint(frame,4499,{reduced:true}));
});

test('material and victory sounds are one-shot, muted and missed cues never replay',()=>{
  const heard=[],emit=e=>heard.push(e.kind),fin=startFinish(duel(),null,0);
  for(const age of [344,350,354,1351,1490,1621,1900])advanceFinish(fin,age,{sound:true},emit);
  assert.deepEqual(heard,['organic','victory-low','victory-mid','victory-high']);
  for(const key of heard)assert.ok(SOUND_RECIPES[key]);
  heard.length=0;
  const skipped=startFinish(duel(),null,0);
  advanceFinish(skipped,345,{sound:false},emit);
  advanceFinish(skipped,360,{sound:true},emit);
  assert.equal(advanceFinish(skipped,9000,{sound:true},emit).age,4500);
  assert.deepEqual(heard,[]);
});

test('concept-dependent typography keeps applied values, DoT, block and heal semantics',()=>{
  const hit={type:'hit',kind:'body',damage:40},label=damageNumber(hit);
  const styles=['seed','beam','mace','blade','portal','bolt','frost','crimson'].map(classId=>
    damageLettering(label,{classId},hit,.1,false));
  assert.equal(new Set(styles.map(s=>s.color)).size,styles.length);
  assert.ok(styles[3].font(20).includes('italic'));
  assert.notEqual(styles[2].dy,styles[7].dy);
  assert.equal(label.text,'−40');
  const still=damageLettering(label,{classId:'blade'},hit,.1,true);
  assert.ok(still.dx===0&&still.dy===0);
  for(const e of [{type:'heal',healing:2},{type:'block',blocked:5},{...hit,kind:'burn'}]){
    const original=damageNumber(e);
    assert.equal(damageLettering(original,{classId:'blade'},e,.1,false).color,original.color);
  }
});
