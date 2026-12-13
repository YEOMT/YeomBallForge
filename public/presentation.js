const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
// Display time is independent of authoritative simulation time. Damage, HP,
// sounds and effects are consumed only with the same committed display frame.
export class PresentationClock{
  constructor({maxFrames=64}={}){this.maxFrames=maxFrames===2?2:64;this.reset();}
  reset(frame){
    this.frames=frame?[frame]:[];this.tick=frame?.tick||0;this.last=null;
    this.hold=0;this.ramp=null;this.spent=0;this.windowStart=0;this.pulses=[];
    this.catchup=null;this.presentedTick=null;this.finishedKey=null;this.finishedAt=null;this.finishedPaused=0;
  }
  push(frame,receivedAt){
    const last=this.frames.at(-1);
    if(last?.id===frame.id&&last.done)return false; // explicit reset on replay seek
    if(!last||last.id!==frame.id||frame.tick<last.tick||frame.tick-last.tick>120){
      this.reset(frame);return true;
    }
    if(frame.tick===last.tick){
      if(!frame.done)return false;
      // A live update can already have committed this tick. Replace only
      // its state. The renderer retains its sequence and contact cursors.
      this.frames[this.frames.length-1]=frame;
    }else this.frames.push(frame);
    if(frame.done&&Number.isFinite(receivedAt)){
      this.catchup={start:receivedAt,from:this.tick};
    }
    if(this.frames.length>this.maxFrames)this.frames.shift();
    this.tick=Math.max(this.tick,this.frames[0].tick);
    return true;
  }
  releaseReplayFrames(){if(this.maxFrames!==2)return false;const latest=this.frames.at(-1);if(latest&&this.tick<latest.tick)return false;this.frames=latest?[latest]:[];return true;}
  stop(ms,now){if(now-this.windowStart>=1000){this.windowStart=now;this.spent=0;}const used=Math.max(0,Math.min(100,ms,120-this.spent));this.spent+=used;this.hold+=used;return used;}
  pulse({stopMs,slowMs,slowRate},now){
    this.pulses=this.pulses.filter(p=>now-p.at<1000);
    const remaining=120-this.pulses.reduce((sum,p)=>sum+p.ms,0);
    const used=this.stop(Math.min(90,remaining,stopMs),now);
    if(used>0)this.pulses.push({at:now,ms:used});
    if(used>0&&slowMs>0)this.ramp={duration:Math.min(145,slowMs),elapsed:0,rate:clamp(slowRate,.35,1)};
    return used;
  }
  sample(now,{reduced=false,playbackRate=1}={}){
    if(!this.frames.length)return null;
    const dt=this.last===null?0:clamp(now-this.last,0,100);this.last=now;
    const latest=this.frames.at(-1),lag=latest.tick-this.tick;
    if(reduced||lag>24){this.hold=0;this.ramp=null;}
    const held=Math.min(dt,this.hold);this.hold=Math.max(0,this.hold-held);
    let travel=dt-held;
    if(this.ramp&&travel>0){
      const ramp=this.ramp,remaining=Math.min(travel,ramp.duration-ramp.elapsed);
      // Integrate the recovery curve over the elapsed interval, even at low FPS.
      const midpoint=(ramp.elapsed+remaining*.5)/ramp.duration;
      travel-=remaining*(1-ramp.rate)*(1-midpoint);
      ramp.elapsed+=remaining;
      if(ramp.elapsed>=ramp.duration)this.ramp=null;
    }
    this.tick=clamp(this.tick+travel*.06*playbackRate*(lag>12?1.18:1),Math.max(this.frames[0].tick,latest.tick-24),latest.tick);
    if(this.catchup&&this.tick<latest.tick){
      // Reserve up to 160ms for the last ten ticks. Compress any older
      // backlog first, still committing every crossed state in order.
      const {start,from}=this.catchup,elapsed=Math.max(0,now-start);
      const tail=Math.max(from,latest.tick-10),lead=tail>from?32:0;
      const floor=elapsed<lead?from+(tail-from)*elapsed/lead:
        tail+(latest.tick-tail)*clamp((elapsed-lead)/160,0,1);
      this.tick=Math.max(this.tick,floor);
    }
    let i=this.frames.findLastIndex(f=>f.tick<=this.tick);i=Math.max(0,i);
    const frame=this.frames[i],next=this.frames[i+1]||frame,alpha=next.tick===frame.tick?0:(this.tick-frame.tick)/(next.tick-frame.tick);
    // Catch up crossed snapshots before trimming; each state/event is committed once.
    const earliest=this.presentedTick===null?i:Math.max(0,this.frames.findIndex(f=>f.tick>this.presentedTick));
    const commits=this.presentedTick===null||frame.tick>this.presentedTick?this.frames.slice(earliest,i+1):[];
    if(!commits.length&&frame.done&&!this.finishedKey)commits.push(frame);
    this.presentedTick=frame.tick;
    if(i>2)this.frames.splice(0,i-2);
    const finishedKey=frame.done?`${frame.id}:${frame.tick}`:null;
    if(finishedKey!==this.finishedKey){
      this.finishedKey=finishedKey;this.finishedAt=finishedKey?now:null;this.finishedPaused=0;
    }else if(finishedKey)this.finishedPaused+=held;
    // After the authoritative final state, let only cosmetic tails settle.
    // The final HP, outcome, positions and recorded tick remain unchanged.
    const effectTime=this.tick*1000/60+(finishedKey?now-this.finishedAt-this.finishedPaused:0);
    return {frame,next,alpha,tick:this.tick,effectTime,commits};
  }
}
export class HpTrail{
  constructor(){this.states=new Map();}
  reset(){this.states.clear();}
  value(id,hp,max,now){
    const value=clamp(hp,0,max);let s=this.states.get(id);
    if(!s||s.max!==max||value>s.hp){s={hp:value,red:value,max,first:null,start:now,from:value};this.states.set(id,s);}
    if(value<s.hp){s.from=s.red;s.start=now;s.first??=now;s.hp=value;}
    if(s.red>s.hp){const elapsed=now-Math.min(s.start+200,(s.first??now)+450);const p=clamp(elapsed/450,0,1);s.red=s.from+(s.hp-s.from)*p;if(now-(s.first??now)>=900)s.red=s.hp;if(s.red<=s.hp+.001)s.first=null;}
    return {blue:value/max,red:s.red/max};
  }
}
