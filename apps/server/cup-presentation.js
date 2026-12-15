import {ensure} from '../../packages/protocol/index.js';
import {arenaSnapshot,openFollowingRound} from '../../packages/sim/index.js';
import {REPLAY_CODEC_LIMITS} from '../../packages/replay/frame-codec.js';
import {packFrame,unpackFrame} from './replay-record.js';

export const CUP_TIME=Object.freeze({intro:4000,results:4000,minimum:2000,hold:4500,countdown:3000});
const STEP=6; // 10Hz, plus the exact last tick even when off the grid.

function immutable(data){
  if(data&&typeof data==='object'&&!Object.isFrozen(data)){
    Object.freeze(data);
    for(const key in data)immutable(data[key]);
  }
  return data;
}

// One recording per actual bout, only for the current round. Keep the same
// rolling audio/VFX window as a live packet, inside the compressed frame.
// No arenas, RNGs or mutable simulator objects are retained here.
class Recording {
  constructor(c,arena){
    this.id=arena.id;
    this.round=c.round;
    this.builds=immutable(arena.balls.map(b=>structuredClone(c.byId.get(b.id))));
    this.frames=[];
    this.bytes=0;
    this.head=-1;
    this.result=null;
    this.decoded=new Map();
  }
  capture(arena){
    if(this.result||this.head===arena.tick||(!arena.done&&arena.tick%STEP))return;
    const {events,...frame}=arenaSnapshot(arena);
    const packed=Object.freeze(packFrame({...frame,events:[],cueWindow:events}));
    ensure(this.frames.length<REPLAY_CODEC_LIMITS.frames,'경기 기록 길이 초과');
    this.frames.push(packed);
    this.bytes+=packed.data.length;
    this.head=arena.tick;
    if(arena.done){
      this.result=immutable(structuredClone(arena.outcome));
      Object.freeze(this.frames);
    }
  }
  read(tick=this.head){
    const index=tick>=this.head?this.frames.length-1:Math.max(0,Math.floor(tick/STEP));
    if(!this.decoded.has(index)){
      const {cueWindow,...frame}=unpackFrame(this.frames[index]);
      if(this.decoded.size>=REPLAY_CODEC_LIMITS.cachedFrames)this.decoded.delete(this.decoded.keys().next().value);
      this.decoded.set(index,immutable({...frame,events:cueWindow}));
    }
    return this.decoded.get(index);
  }
}

// Competition owns the shuffle, seeds, waves, combat ticks, winners and byes.
// Presentation only records completed simulator steps and reads them back.
export class CupPresentation {
  constructor(room){
    this.room=room;
    this.c=room.competition;
    this.clock=0;
    this.stageId=0;
    this.revision=0;
    this.channelRevision=0;
    this.seeds=new Map((this.c.seedOrder??this.c.bracket.filter(m=>m.round===1).flatMap(m=>m.ids)).map((id,i)=>[id,i+1]));
    this.intro();
  }
  transition(stage,duration=0){
    this.stage=stage;
    this.stageId++;
    this.started=this.clock;
    this.until=this.clock+duration;
    this.room.accumulator=0;
    this.revision++;
  }
  clearRound(){
    this.select('bracket');
    this.recordings=new Map();
    this.own=new Map();
    this.ended=new Map();
    this.watched=new Set();
  }
  intro(){
    this.clearRound();
    for(const m of this.c.bracket)if(m.round===this.c.round&&!m.bye)m.state='waiting';
    this.transition('round-intro',CUP_TIME.intro);
  }
  select(mode,id=null){
    this.mode=mode;
    const t=this.room.teacher;
    t.autoWatch=mode==='auto';
    t.pinnedMatchId=mode==='manual'?id:null;
    t.focus=id;
    this.playMs=-CUP_TIME.countdown;
    this.room.lastBroadcast=null;
    this.channelRevision++;
    this.revision++;
  }
  holding(id){
    return this.ended.has(id)&&this.clock-this.ended.get(id)<CUP_TIME.hold;
  }
  validate(msg){
    ensure(msg.stageId===this.stageId,'라운드가 바뀌었습니다.');
    ensure(msg.phaseRevision===this.room.phaseRevision&&msg.channelRevision===this.channelRevision,'중계 선택이 변경되었습니다.');
  }
  watch(msg){
    this.validate(msg);
    ensure(!this.room.paused&&['round-live','last-ko-hold','round-results'].includes(this.stage),'경기 진행 중에 중계를 선택하세요.');
    if(msg.type==='watchMode'){
      ensure(typeof msg.enabled==='boolean','자동 중계 설정을 확인하세요.');
      if(!msg.enabled)this.select('bracket');
      else if(this.mode!=='auto'){this.select('auto');this.follow();}
    }else if(msg.matchId===null)this.select('bracket');
    else{
      ensure(this.recordings.has(msg.matchId),'이번 라운드에서 시작한 경기를 선택하세요.');
      if(msg.matchId!==this.room.teacher.focus||msg.restart===true)this.select('manual',msg.matchId);
    }
    return this.snapshot();
  }
  follow(){
    if(this.mode!=='auto'||this.room.teacher.focus)return;
    const next=[...this.recordings.values()].find(r=>!this.watched.has(r.id));
    if(next)this.select('auto',next.id);
  }
  play(delta){
    const rec=this.recordings.get(this.room.teacher.focus);
    if(!rec)return;
    this.playMs+=delta;
    const end=rec.head*1000/60;
    // A stalled or unfinished official game cannot be fast-forwarded.
    if(!rec.result){this.playMs=Math.min(this.playMs,end);return;}
    if(this.playMs<end+CUP_TIME.hold)return;
    this.watched.add(rec.id);
    this.select(this.mode==='auto'?'auto':'bracket');
    this.follow();
  }
  ownRecording(p){
    const rec=p.role==='student'&&this.own.get(p.id);
    return rec&&(!rec.result||this.holding(rec.id))?rec:null;
  }
  focus(p){
    return this.ownRecording(p)?.id??this.room.teacher.focus;
  }
  playbackId(p){
    const own=this.ownRecording(p);
    return own?'own:'+own.id:'host:'+this.channelRevision;
  }
  snapshot(p=this.room.teacher){
    return {round:this.c.round,roundSize:this.c.roundSize,stage:this.stage,stageId:this.stageId,
      remainingMs:Math.max(0,this.until-this.clock),bracketRevision:this.revision,
      selectedMatchId:this.room.teacher.focus,watchMode:this.mode,channelRevision:this.channelRevision,
      playbackId:this.playbackId(p),view:this.ownRecording(p)?'own':this.room.teacher.focus?'host':'bracket',
      canAdvance:!this.room.paused&&(this.stage==='round-results'||
        this.stage==='round-intro'&&this.clock-this.started>=CUP_TIME.minimum)};
  }
  present(frame,p){
    const cp=frame.cupPresentation=this.snapshot(p);
    const own=this.ownRecording(p),channel=this.recordings.get(cp.selectedMatchId);
    const broadcast=channel?.read(Math.max(0,this.playMs*.06));
    const arena=own?.read()??broadcast;
    frame.countdownRemainingMs=!own&&broadcast?Math.max(0,-this.playMs):0;
    frame.arenas=arena?[arena]:[];
    frame.broadcast=broadcast?{id:broadcast.id,players:broadcast.balls.map(({id,name,hp,maxHp})=>({
      id,name,hp:Math.max(0,Math.round(hp*10)/10),maxHp
    }))}:null;
    frame.matches=[];
    for(const m of frame.bracket){
      if(m.round!==this.c.round||m.bye)continue;
      m.canWatch=this.recordings.has(m.id);
      m.viewState=m.id===cp.selectedMatchId?'playing':this.watched.has(m.id)?'watched':'unwatched';
      if(!m.canWatch)continue;
      frame.matches.push({id:m.id,ids:m.ids,done:m.done});
    }
  }
  advance(now,manual=false){
    const room=this.room,c=this.c;
    if(manual)ensure(this.snapshot().canAdvance,'라운드 발표 2초 및 모든 경기 결과를 확인한 뒤 진행하세요.');
    if(this.stage==='round-intro'){
      if(c.done){this.transition('finished');room.setPhase('RESULTS',now);return;}
      if(room.phase==='LOCKED')room.setPhase('BATTLE',now);
      for(const m of c.bracket)if(c.active.some(a=>a.id===m.id))m.state='playing';
      this.transition('round-live');
      this.record();
    }else if(this.stage==='last-ko-hold'){
      this.transition('round-results',CUP_TIME.results);
    }else if(this.stage==='round-results'){
      if(c.done){
        this.clearRound();
        this.transition('finished');
        room.setPhase('RESULTS',now);
      }else{
        openFollowingRound(c);
        this.intro();
      }
    }else throw new Error('라운드 발표 중에만 진행할 수 있습니다.');
  }
  beforeTick(now){
    const room=this.room,delta=Math.max(0,now-room.lastTickAt);
    this.clock+=delta;
    this.play(delta);
    if(this.stage==='round-live')return false;
    room.lastTickAt=now;
    if(this.stage!=='round-results'&&this.clock>=this.until)this.advance(now);
    return true;
  }
  record(){
    for(const a of this.c.active){
      let rec=this.recordings.get(a.id);
      if(!rec){
        rec=new Recording(this.c,a);
        this.recordings.set(a.id,rec);
        for(const b of a.balls)this.own.set(b.id,rec);
        this.revision++;
      }
      rec.capture(a);
      if(a.done&&!this.ended.has(a.id)){
        this.ended.set(a.id,this.clock);
        this.revision++;
      }
    }
  }
  afterStep(){
    const c=this.c;
    this.record();
    this.follow();
    if(!c.active.every(a=>a.done))return;
    // The inter-wave wait stays in stepCompetition. Only the last wave can
    // enter the round hold, including when the final has already set c.done.
    if(!c.bracket.every(m=>m.round!==c.round||m.done&&m.ids.includes(m.winnerId)))return;
    this.transition('last-ko-hold',CUP_TIME.hold);
  }
}
