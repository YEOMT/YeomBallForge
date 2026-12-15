import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {Broadcast}=await import('../public/session-battle.js');
const {SessionUI}=await import('../public/session.js');
hooks.deregister();

test('a new playback epoch discards all cached arena events even on an immediate same-match rewind',()=>{
  const events=[];
  const cast={cup:{update:b=>events.push(b.arenas[0].tick)},syncArenas:list=>events.push(list.length?'render':'dispose')};
  for(const [playbackId,tick] of [['own',0],['own',144],['host1',60],['host2',0],['host2',0]]){
    Broadcast.prototype.update.call(cast,{cupPresentation:{playbackId},arenas:[{id:'A',tick}]});
  }
  assert.deepEqual(events,['dispose',0,144,'dispose',60,'dispose',0,0]);
});

test('only an explicit teacher restart can rewind and each command carries both stage and channel versions',async()=>{
  const sent=[],cp={stageId:17,channelRevision:10,selectedMatchId:'A',canAdvance:false};
  const ctx={teacher:false,room:{phaseRevision:3},broadcast:{cup:{},latest:{cupPresentation:cp}},
    root:{contains:()=>true},cmd:(...args)=>sent.push(args)};
  const click=(action,value)=>SessionUI.prototype.onClick.call(ctx,{target:{closest:()=>({dataset:{action,value}})}});
  await click('cupWatch','B');
  ctx.teacher=true;
  await click('cupWatch','A');
  await click('cupRestart','B');
  await click('cupAdvance');
  ctx.room.paused=true;await click('cupRestart','A');
  assert.deepEqual(sent,[]);
  ctx.room.paused=false;
  await click('cupRestart','A');
  await click('cupWatch','B');
  await click('cupBracket');
  cp.canAdvance=true;await click('cupAdvance');
  const ref={stageId:17,channelRevision:10,phaseRevision:3};
  assert.deepEqual(sent,[['watch',{...ref,matchId:'A',restart:true}],['watch',{...ref,matchId:'B',restart:false}],
    ['watch',{...ref,matchId:null}],['advance',{...ref,confirm:true}]]);
});
