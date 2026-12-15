import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {PresentationClock} from '../public/presentation.js';
import {advanceFinish} from '../public/final-impact.js';

const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {ArenaView}=await import('../public/arena.js');hooks.deregister();

function environment(t){
  const original=new Map(['document','requestAnimationFrame','cancelAnimationFrame'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  const callbacks=new Map();let id=0;
  Object.assign(globalThis,{document:{hidden:false},requestAnimationFrame:fn=>{callbacks.set(++id,fn);return id;},cancelAnimationFrame:n=>callbacks.delete(n)});
  t.after(()=>{for(const [key,descriptor] of original){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}});
  return callbacks;
}

for(const mode of ['replay','cupPlayback'])test(mode+' pause preserves both effect time and the unmodified KO scene age',t=>{
  const callbacks=environment(t),timeline=new PresentationClock({maxFrames:2});
  const final={id:'official',tick:60,done:true,balls:[],events:[]};timeline.push(final);timeline.sample(100);
  const before=timeline.sample(140).effectTime;
  const view={options:{[mode]:true},timeline,current:final,finish:{start:100,cues:[],nextCue:0},frame(){},wasHidden:true};
  const age=advanceFinish(view.finish,140).age;
  view.frameId=requestAnimationFrame(()=>{});
  ArenaView.prototype.setPlaybackPaused.call(view,true,140);
  assert.equal(callbacks.size,0);assert.equal(view.playbackPausedAt,140);
  ArenaView.prototype.frame.call(view,4000);assert.equal(callbacks.size,0);
  ArenaView.prototype.setPlaybackPaused.call(view,true,4140);assert.equal(view.playbackPausedAt,140);
  ArenaView.prototype.setPlaybackPaused.call(view,false,5140);
  assert.equal(callbacks.size,1);assert.equal(view.wasHidden,false);
  assert.equal(timeline.sample(5140).effectTime,before);
  assert.equal(advanceFinish(view.finish,5140).age,age);
  assert.equal(advanceFinish(view.finish,5240).age,age+100);
});

test('a record decoded in a hidden tab paints tick zero on return while the countdown stays frozen',t=>{
  const callbacks=environment(t);let painted=0;
  const view={options:{replay:true},timeline:{last:null},current:null,
    frame(){painted++;assert.equal(this.playbackPausedAt,null);this.current={tick:0};this.frameId=requestAnimationFrame(()=>{});}};
  document.hidden=true;ArenaView.prototype.setPlaybackPaused.call(view,true,0);
  assert.equal(painted,0);assert.equal(view.playbackPausedAt,0);
  document.hidden=false;ArenaView.prototype.setPlaybackPaused.call(view,true,1000);
  assert.equal(painted,1);assert.equal(callbacks.size,0);assert.equal(view.playbackPausedAt,0);
  ArenaView.prototype.setPlaybackPaused.call(view,false,2000);
  assert.equal(view.timeline.last,2000);assert.equal(callbacks.size,1);
  const live={options:{replay:false}};ArenaView.prototype.setPlaybackPaused.call(live,true,2000);
  assert.equal(live.playbackPausedAt,undefined);
});
