import {END_PRESENTATION_MS,hasDuelResult} from './end-presentation.js';

export const AUTO_BROADCAST_LIMITS=Object.freeze({countdownMs:3000,endingMs:END_PRESENTATION_MS,queue:12,seen:256,retryMs:2000});

// A delayed broadcast of the official record. It never starts a simulation,
// changes a result, or delays the students' next match.
export class AutoBroadcast {
  constructor({request,cancelRequest,makeReader,makeView,onChange=()=>{},now=()=>performance.now(),raf=fn=>requestAnimationFrame(fn),caf=id=>cancelAnimationFrame(id),verifyHash=verifyReplayHash}){
    Object.assign(this,{request,cancelRequest,makeReader,makeView,onChange,now,raf,caf,verifyHash});
    this.context={enabled:false,connected:false,paused:false,hidden:false,queue:[],options:{}};
    this.phase='idle';this.seen=new Set();this.generation=0;this.nextAt=0;
  }
  get paused(){return this.context.paused||this.context.hidden;}
  get enabled(){return this.context.enabled&&this.context.connected&&!this.disposed;}
  get state(){return {phase:this.phase,match:this.match??null,seconds:Math.max(1,Math.ceil((this.remaining??0)/1000)),paused:this.paused,hasView:!!this.view,error:this.error??null};}
  emit(){
    const state=this.state,key=JSON.stringify([state.phase,state.match?.matchId,state.seconds,state.paused,state.hasView,state.error]);
    if(key===this.lastState)return;this.lastState=key;this.onChange(state);
  }
  update(context){
    if(this.disposed)return;
    if(context.runId!==undefined&&context.runId!==this.context.runId){this.stop();this.seen.clear();this.nextAt=0;}
    this.context={...this.context,...context,queue:(context.queue??this.context.queue).slice(-AUTO_BROADCAST_LIMITS.queue)};
    if(!this.enabled){this.stop();return;}
    this.view?.setOptions({...this.context.options,replay:true,replayFrameLimit:2,playbackRate:1});
    this.syncPause();this.startNext();this.emit();
  }
  syncPause(){
    const hold=this.paused||this.phase==='countdown';
    this.view?.setPlaybackPaused(hold);
    if(this.paused){this.caf(this.frameId);this.frameId=null;this.last=null;}
    else this.schedule();
  }
  schedule(){
    if(this.frameId!=null||!this.enabled||this.paused||!['countdown','playing','ending','error'].includes(this.phase))return;
    this.frameId=this.raf(time=>this.step(time));
  }
  startNext(){
    if(!this.enabled||this.paused||this.phase!=='idle')return;
    const match=this.context.queue.find(m=>m?.matchId&&m.status==='complete'&&m.replayAvailable!==false&&!this.seen.has(m.matchId));
    if(!match)return;
    this.seen.add(match.matchId);
    while(this.seen.size>AUTO_BROADCAST_LIMITS.seen)this.seen.delete(this.seen.values().next().value);
    this.match=match;this.phase='loading';this.error=null;this.emit();
    const generation=++this.generation;
    void this.load(match,generation);
  }
  current(generation){return !this.disposed&&this.enabled&&generation===this.generation;}
  async load(match,generation){
    try{
      this.loading=true;
      const reply=await this.request(match.matchId);
      if(!this.current(generation))return;
      this.loading=false;
      const record=reply.record??reply;
      if(record.unavailableReason)throw new Error(record.unavailableReason);
      if(record.matchId!==match.matchId||record.summary?.status!=='complete')throw new Error('확정된 경기 기록을 확인할 수 없어요.');
      const reader=this.makeReader(record);this.reader=reader;this.record=record;
      if(reader.length<2||reader.ticks[0]!==0)throw new Error('경기 시작부터 보존된 기록이 아니에요.');
      const final=await reader.get(reader.length-1);
      if(!this.current(generation))return;
      if(final.id!==match.matchId||!hasDuelResult(final))throw new Error('확정된 마지막 프레임을 확인할 수 없어요.');
      await this.verifyHash(record,final);
      if(!this.current(generation))return;
      reader.releaseExcept(-1);
      const first=await reader.get(0);
      if(!this.current(generation))return;
      if(first.id!==match.matchId||first.done)throw new Error('경기 시작 프레임을 확인할 수 없어요.');
      this.view=this.makeView({...this.context.options,replay:true,replayFrameLimit:2,playbackRate:1});
      this.index=0;this.consumed=-1;
      this.present(first);
      this.phase='countdown';this.remaining=AUTO_BROADCAST_LIMITS.countdownMs;this.last=null;
      this.syncPause();this.emit();
    }catch(error){if(this.current(generation))this.fail(error);}
  }
  present(frame){
    const events=this.record.events.filter(e=>e.tick>this.consumed&&e.tick<=frame.tick);
    this.consumed=frame.tick;
    this.view.update({...frame,readoutTick:frame.tick,events});
  }
  async feed(){
    if(this.reading||!this.reader||this.index>=this.reader.length-1||!this.view.releaseReplayFrames())return;
    this.reading=true;const generation=this.generation,index=this.index+1;
    try{
      this.reader.releaseExcept(this.index);
      const frame=await this.reader.get(index);
      if(!this.current(generation))return;
      this.present(frame);this.index=index;
    }catch(error){if(this.current(generation))this.fail(error);}
    finally{if(generation===this.generation)this.reading=false;}
  }
  step(time){
    this.frameId=null;
    if(!this.enabled||this.paused)return;
    const delta=this.last==null?0:Math.max(0,Math.min(100,time-this.last));this.last=time;
    if(this.phase==='countdown'){
      this.remaining=Math.max(0,this.remaining-delta);
      if(this.remaining===0){this.phase='playing';this.view.setPlaybackPaused(false);void this.feed();}
    }else if(this.phase==='playing'){
      if(this.index===this.reader.length-1&&this.view.current?.done){this.phase='ending';this.remaining=AUTO_BROADCAST_LIMITS.endingMs;}
      else void this.feed();
    }else if(this.phase==='ending'){
      this.remaining=Math.max(0,this.remaining-delta);
      if(this.remaining===0){this.release();this.phase='idle';this.match=null;this.last=null;this.startNext();}
    }else if(this.phase==='error'&&time>=this.nextAt){this.phase='idle';this.error=null;this.startNext();}
    this.emit();this.schedule();
  }
  fail(error){
    this.loading=false;this.release();this.phase='error';this.error=error?.message||'경기 기록을 읽지 못했어요.';
    this.nextAt=this.now()+AUTO_BROADCAST_LIMITS.retryMs;this.last=null;this.emit();this.schedule();
  }
  release(){
    this.reader?.close();this.reader=null;this.view?.destroy();this.view=null;this.record=null;
    this.reading=false;this.index=-1;this.consumed=-1;
  }
  stop(){
    this.generation++;this.caf(this.frameId);this.frameId=null;
    if(this.loading){this.loading=false;this.cancelRequest?.();}
    this.release();this.phase='idle';this.match=null;this.error=null;this.last=null;this.emit();
  }
  destroy(){if(this.disposed)return;this.context.enabled=false;this.stop();this.disposed=true;}
}

export async function verifyReplayHash(record,final){
  if(!record.finalHash||!globalThis.crypto?.subtle)return;
  const data=JSON.stringify({frame:final,events:record.events,outcome:final.outcome??undefined});
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data));
  const hash=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
  if(hash!==record.finalHash)throw new Error('경기 기록 무결성 검사에 실패했어요. 다음 기록을 확인합니다.');
}
