import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {deflateSync,inflateSync} from 'node:zlib';
import {AutoBroadcast,AUTO_BROADCAST_LIMITS} from '../public/auto-broadcast.js';
import {PresentationClock} from '../public/presentation.js';
import {createReplayFrameReader,encodeReplayFrame,REPLAY_FRAME_ENCODING} from '../packages/replay/frame-codec.js';

const settle=()=>new Promise(resolve=>setImmediate(resolve));
const summary=id=>({matchId:id,status:'complete',replayAvailable:true,participants:[{id:'a',name:'A'},{id:'b',name:'B'}]});
function recordFor(id='m'){
  const frames=Array.from({length:11},(_,i)=>({id,tick:i*6,width:244,height:244,mode:'duel',done:i===10,
    balls:[{id:'a',name:'A',hp:30},{id:'b',name:'B',hp:i===10?0:30}],objects:[],events:[],
    ...(i===10?{outcome:{winnerId:'a',reason:'ko'}}:{})}));
  const events=[{type:'hit',seq:1,tick:3,damage:10},{type:'hit',seq:2,tick:60,damage:30}];
  const final=frames.at(-1),finalHash=createHash('sha256').update(JSON.stringify({frame:final,events,outcome:final.outcome})).digest('hex');
  return {matchId:id,summary:summary(id),frameEncoding:REPLAY_FRAME_ENCODING,frames:frames.map(f=>encodeReplayFrame(f,text=>deflateSync(text).toString('base64'))),events,finalHash};
}
function harness({request,makeReader,verifyHash}={}){
  let now=0,nextId=1,canceled=0,maxCached=0;
  const callbacks=new Map(),requests=[],states=[],views=[],readers=[];
  const raf=fn=>{const id=nextId++;callbacks.set(id,fn);return id;},caf=id=>callbacks.delete(id);
  const cast=new AutoBroadcast({now:()=>now,raf,caf,verifyHash,
    request:id=>{requests.push(id);return request?request(id):Promise.resolve({record:recordFor(id)});},
    cancelRequest:()=>canceled++,
    makeReader:record=>{
      const reader=makeReader?makeReader(record):createReplayFrameReader(record,{inflate:async f=>JSON.parse(inflateSync(Buffer.from(f.data,'base64')).toString())});
      readers.push(reader);return reader;
    },
    makeView:options=>{
      const timeline=new PresentationClock({maxFrames:2});
      const view={options,timeline,frames:[],seen:[],paused:false,destroyed:false,
        update(f){this.latest=f;this.frames.push(f);timeline.push(f);},
        setOptions(o){Object.assign(options,o);},
        draw(time){for(const f of timeline.sample(time,options)?.commits??[]){this.current=f;this.seen.push({tick:f.tick,at:time});}},
        loop(time){this.raf=raf(t=>this.loop(t));if(!this.paused)this.draw(time);},
        setPlaybackPaused(value){if(value===this.paused)return;if(value&&!this.current)this.draw(now);if(!value)timeline.last=now;this.paused=value;},
        releaseReplayFrames(){if(this.latest!==this.current||!timeline.releaseReplayFrames())return false;return true;},
        destroy(){this.destroyed=true;caf(this.raf);}};
      view.raf=raf(time=>view.loop(time));views.push(view);return view;
    },onChange:s=>states.push({...s,at:now})
  });
  const update=context=>cast.update({runId:'run1',enabled:true,connected:true,paused:false,hidden:false,...context});
  async function advance(ms,step=20){
    const end=now+ms;
    while(now<end){now=Math.min(end,now+step);const pending=[...callbacks.values()];callbacks.clear();for(const fn of pending)fn(now);await settle();for(const reader of readers)maxCached=Math.max(maxCached,reader.cachedFrames??0);}
  }
  async function ready(){for(let tries=0;cast.phase==='loading'&&tries<100;tries++)await new Promise(resolve=>setTimeout(resolve,2));assert.notEqual(cast.phase,'loading');}
  return {cast,requests,states,views,readers,callbacks,update,advance,ready,get canceled(){return canceled;},get now(){return now;},get maxCached(){return maxCached;}};
}

test('host broadcast starts at tick zero after 3,2,1, commits every recorded frame and holds the official result',async()=>{
  const source=recordFor('m'),untouched=structuredClone(source),h=harness({request:async id=>({record:id==='m'?source:recordFor(id)})});
  h.update({queue:[summary('m'),summary('next')]});await h.ready();
  assert.equal(h.cast.phase,'countdown');assert.equal(h.views[0].current.tick,0);assert.equal(h.views[0].paused,true);
  for(let i=0;i<20;i++)h.update({queue:[summary('m'),summary('next')]});
  assert.deepEqual(h.requests,['m']);
  await h.advance(2980);assert.equal(h.cast.phase,'countdown');assert.equal(h.views[0].current.tick,0);
  await h.advance(1500);assert.equal(h.cast.phase,'ending');
  const view=h.views[0],ending=h.states.find(s=>s.phase==='ending').at;
  assert.deepEqual(view.seen.map(s=>s.tick),Array.from({length:11},(_,i)=>i*6));
  assert.deepEqual([...new Set(h.states.filter(s=>s.phase==='countdown').map(s=>s.seconds))],[3,2,1]);
  assert.deepEqual(view.frames.flatMap(f=>f.events.map(e=>e.seq)),[1,2]);
  assert.equal(view.options.playbackRate,1);assert.equal(view.options.replayFrameLimit,2);
  assert.ok(view.seen.at(-1).at-view.seen[1].at>=900);
  await h.advance(Math.max(0,ending+4480-h.now));assert.deepEqual(h.requests,['m']);
  await h.advance(40);assert.deepEqual(h.requests,['m','next']);assert.equal(view.destroyed,true);
  assert.ok(h.maxCached<=2);assert.deepEqual(source,untouched);h.cast.destroy();
});

test('room pause and hidden tab preserve countdown, committed frames and the remaining winner hold',async()=>{
  const h=harness();h.update({queue:[summary('m'),summary('next')]});await h.ready();
  await h.advance(1120);const countdown=h.cast.remaining;
  h.cast.update({paused:true});await h.advance(10000);
  assert.equal(h.cast.remaining,countdown);assert.equal(h.views[0].current.tick,0);
  h.cast.update({paused:false});await h.advance(2120);
  const before=h.views[0].current.tick;h.cast.update({hidden:true});await h.advance(10000);
  assert.equal(h.views[0].current.tick,before);assert.equal(h.views[0].paused,true);
  h.cast.update({hidden:false});await h.advance(1500);assert.equal(h.cast.phase,'ending');
  const remaining=h.cast.remaining;h.cast.update({paused:true});await h.advance(10000);
  assert.equal(h.cast.remaining,remaining);assert.deepEqual(h.requests,['m']);
  h.cast.update({paused:false});await h.advance(remaining+40);assert.deepEqual(h.requests,['m','next']);h.cast.destroy();
});

test('manual switch cancels a pending transport and rejects its late reply without replacing manual playback',async()=>{
  let deliver;const h=harness({request:()=>new Promise(resolve=>{deliver=resolve;})});
  h.update({queue:[summary('m')]});assert.equal(h.cast.phase,'loading');
  h.cast.update({enabled:false});assert.equal(h.canceled,1);assert.equal(h.callbacks.size,0);
  deliver({record:recordFor('m')});await settle();await settle();
  assert.equal(h.views.length,0);assert.equal(h.cast.phase,'idle');
  h.cast.update({enabled:true});assert.deepEqual(h.requests,['m']);h.cast.destroy();
});

test('teardown closes the in-flight decoder and stale decompression never creates a canvas',async()=>{
  let finish,closed=false;
  const h=harness({makeReader:record=>({length:record.frames.length,ticks:record.frames.map(f=>f.tick),
    get:()=>new Promise(resolve=>{finish=resolve;}),releaseExcept(){},close(){closed=true;}})});
  h.update({queue:[summary('m')]});await settle();h.cast.destroy();
  assert.equal(closed,true);assert.equal(h.callbacks.size,0);
  const reader=createReplayFrameReader(recordFor('m'),{inflate:async f=>JSON.parse(inflateSync(Buffer.from(f.data,'base64')).toString())});
  finish(await reader.get(reader.length-1));await settle();
  assert.equal(h.views.length,0);reader.close();
});

test('bad records are skipped once with bounded retry pace, and unavailable queue entries are ignored',async()=>{
  const h=harness({request:async id=>({record:id==='bad'?{...recordFor(id),finalHash:'bad'}:recordFor(id)})});
  h.update({queue:[{...summary('expired'),replayAvailable:false},summary('bad'),summary('good')]});await h.ready();
  assert.equal(h.cast.phase,'error');assert.equal(h.readers[0].cachedFrames,0);
  for(let i=0;i<30;i++)h.update({queue:[summary('bad'),summary('good')]});
  assert.deepEqual(h.requests,['bad']);await h.advance(1980);assert.deepEqual(h.requests,['bad']);
  await h.advance(40);await h.ready();assert.deepEqual(h.requests,['bad','good']);assert.equal(h.cast.phase,'countdown');h.cast.destroy();
});

test('latest-window playlist is bounded, keeps run-local seen IDs and resets safely on a new game',async()=>{
  const h=harness();h.update({queue:Array.from({length:40},(_,i)=>summary('m'+i))});await h.ready();
  assert.equal(h.cast.context.queue.length,AUTO_BROADCAST_LIMITS.queue);assert.deepEqual(h.requests,['m28']);
  h.cast.update({enabled:false});assert.equal(h.views[0].destroyed,true);
  h.cast.update({enabled:true});await h.ready();assert.deepEqual(h.requests,['m28','m29']);
  h.cast.update({runId:'run2',queue:[summary('m28')]});await h.ready();
  assert.deepEqual(h.requests,['m28','m29','m28']);assert.equal(h.cast.seen.size,1);h.cast.destroy();
});
