import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {railView} from '../public/contact-art.js';
import {soundCategory,SOUND_RECIPES} from '../public/game-audio.js';

const b={id:'r',classId:'sig_rail',alive:true,abilityRevision:13,signature:{}};
const note=(kind,tick,args={})=>({type:'skill',kind,tick,sourceId:'r',sourceClassId:'sig_rail',abilityRevision:13,rootAttackId:'path',...args});
const slide=note('rail-slide',30,{durationTicks:25,nx:0,ny:-1,tx:1,ty:0});
const turn=note('rail-turn',43,{durationTicks:12,nx:1,ny:0,tx:0,ty:1});
const warning=note('rail-warning',46,{nx:-.8,ny:.6,durationTicks:9});
const launch=note('rail-launch',55,{nx:-.8,ny:.6});
const events=[slide,turn,warning,launch];

test('v394 S3 · turn, cue and release have disjoint tick windows, cancellation is root-specific',()=>{
  assert.equal(railView(b,29,events),undefined);
  assert.deepEqual(railView(b,30,events).tangent,[1,0]);
  assert.deepEqual(railView(b,43,events).tangent,[0,1]);
  assert.ok(!railView(b,45.99,events).warning);
  assert.deepEqual(railView(b,46,events).warning,{nx:-.8,ny:.6});
  assert.ok(railView(b,54.99,events).warning);
  assert.equal(railView(b,55,events),undefined);
  assert.equal(railView(b,49,[...events,note('rail-cancel',49)]),undefined);
  assert.ok(railView(b,49,[...events,note('rail-cancel',49,{rootAttackId:'other'})]).warning);
  assert.equal(railView({...b,abilityRevision:12},46,events),undefined);
  assert.equal(railView({...b,alive:false},46,events),undefined);
});
test('v394 S3 · launch and tension sounds are separate from a paid impact and preserve legacy replays',()=>{
  assert.equal(soundCategory(slide),'skid');
  assert.equal(soundCategory(warning),'rail-tension');
  assert.equal(soundCategory(launch),'rail-spring');
  assert.equal(soundCategory({...launch,abilityRevision:12}),undefined);
  assert.equal(soundCategory(turn),undefined);
  assert.equal(soundCategory(note('rail-cancel',48)),undefined);
  assert.equal(SOUND_RECIPES['rail-spring'].length,2);
});
test('v394 S3 · authoritative cue survives a mid-slide join and agrees with the committed heading',()=>{
  const builds=['sig_rail','sig_pure_basic'].map((job,i)=>({...signaturePreset(job,19,'abc','b'),id:i?'e':'r',name:i?'한빛':'별빛'}));
  let checked=0;
  for(let seed=39489;seed<39495;seed++){
    const a=createArena(builds,{seed,id:'rail-test'}),cues=new Map();
    while(!a.done&&a.tick<340){
      stepArena(a);
      for(const e of a.tickEvents){
        if(e.kind==='rail-warning'){
          const snapshot=arenaSnapshot(a),ball=snapshot.balls.find(x=>x.id==='r');
          if(!ball.signature.railWarning)continue;
          const state=railView({...ball,abilityRevision:snapshot.abilityRevision},a.tick);
          assert.equal(state.root,e.rootAttackId);
          assert.deepEqual(state.warning,{nx:e.nx,ny:e.ny});
          assert.equal(state.until,e.tick+e.durationTicks);
          cues.set(state.root,state);
        }
        if(e.kind==='rail-launch'&&cues.has(e.rootAttackId)){
          const state=cues.get(e.rootAttackId);
          assert.deepEqual(state.warning,{nx:e.nx,ny:e.ny});
          assert.ok(e.tick<=state.until);
          checked++;
        }
      }
    }
  }
  assert.ok(checked>=4);
});
