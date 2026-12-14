import {ensure} from '../../packages/protocol/index.js';
import {openFollowingRound} from '../../packages/sim/index.js';

export const CUP_TIME=Object.freeze({intro:4000,results:4000,minimum:2000,hold:4500});

// Room owns the monotonic, pausable presentation clock. Competition still
// owns the shuffle, seeds, subsequent waves, combat ticks, winners and byes.
export class CupPresentation {
  constructor(room){
    this.room=room;
    this.c=room.competition;
    this.clock=0;
    this.stageId=0;
    this.revision=0;
    this.ended=new Map();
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
  intro(){
    this.select('bracket');
    for(const m of this.c.bracket)if(m.round===this.c.round&&!m.bye)m.state='waiting';
    this.transition('round-intro',CUP_TIME.intro);
  }
  select(mode,id=null){
    this.mode=mode;
    const t=this.room.teacher;
    t.autoWatch=mode==='auto';
    t.pinnedMatchId=mode==='manual'?id:null;
    t.focus=id;
    this.room.lastBroadcast=null;
    this.revision++;
  }
  holding(id){
    return this.ended.has(id)&&this.clock-this.ended.get(id)<CUP_TIME.hold;
  }
  watch(msg){
    ensure(!this.room.paused&&this.stage==='round-live','경기 진행 중에 중계를 선택하세요.');
    ensure(msg.stageId===undefined||msg.stageId===this.stageId,'라운드가 바뀌었습니다.');
    ensure(!this.holding(this.room.teacher.focus),'승리 연출이 끝난 뒤 선택하세요.');
    if(msg.type==='watchMode'){
      ensure(typeof msg.enabled==='boolean','자동 중계 설정을 확인하세요.');
      this.select(msg.enabled?'auto':'bracket');
      this.follow();
    }else if(msg.matchId===null)this.select('bracket');
    else{
      ensure(this.c.active.some(a=>!a.done&&a.id===msg.matchId),'진행 중인 경기를 선택하세요.');
      this.select('manual',msg.matchId);
    }
    return this.snapshot();
  }
  follow(){
    if(this.stage!=='round-live')return;
    const id=this.room.teacher.focus;
    if(this.holding(id)||this.c.active.some(a=>a.id===id&&!a.done))return;
    if(this.mode==='auto'){
      const next=this.c.active.find(a=>!a.done)?.id??null;
      if(id!==next)this.select('auto',next);
    }else if(id)this.select('bracket');
  }
  focus(p){
    if(!['round-live','last-ko-hold'].includes(this.stage))return null;
    if(p.role==='teacher')return p.focus;
    const own=this.c.active.find(a=>a.balls.some(b=>b.id===p.id)&&(!a.done||this.holding(a.id)));
    if(own)return own.id;
    return this.room.teacher.focus??(this.c.roundSize===2?this.c.active[0]?.id:null)??null;
  }
  snapshot(){
    return {round:this.c.round,roundSize:this.c.roundSize,stage:this.stage,stageId:this.stageId,
      remainingMs:Math.max(0,this.until-this.clock),bracketRevision:this.revision,
      selectedMatchId:this.room.teacher.focus,watchMode:this.mode,
      canAdvance:!this.room.paused&&['round-intro','round-results'].includes(this.stage)&&
        this.clock-this.started>=CUP_TIME.minimum};
  }
  advance(now,manual=false){
    const room=this.room,c=this.c;
    if(manual)ensure(this.snapshot().canAdvance,'발표를 2초 이상 확인한 뒤 진행하세요.');
    if(this.stage==='round-intro'){
      if(c.done){this.transition('finished');room.setPhase('RESULTS',now);return;}
      if(room.phase==='LOCKED')room.setPhase('BATTLE',now);
      for(const m of c.bracket)if(c.active.some(a=>a.id===m.id))m.state='playing';
      this.transition('round-live');
    }else if(this.stage==='last-ko-hold'){
      this.select('bracket');
      this.transition('round-results',CUP_TIME.results);
    }else if(this.stage==='round-results'){
      if(c.done){
        this.transition('finished');
        room.setPhase('RESULTS',now);
      }else{
        openFollowingRound(c);
        this.intro();
      }
    }else throw new Error('라운드 발표 중에만 진행할 수 있습니다.');
  }
  beforeTick(now){
    const room=this.room;
    this.clock+=Math.max(0,now-room.lastTickAt);
    if(this.stage==='round-live')return false;
    room.lastTickAt=now;
    if(this.clock>=this.until)this.advance(now);
    return true;
  }
  afterStep(){
    const c=this.c;
    for(const a of c.active)if(a.done&&!this.ended.has(a.id)){
      this.ended.set(a.id,this.clock);
      this.revision++;
    }
    if(this.wave!==c.active){this.wave=c.active;this.revision++;}
    this.follow();
    if(!c.active.every(a=>a.done))return;
    // The inter-wave wait stays in stepCompetition. Only the last wave can
    // enter the round hold, including when the final has already set c.done.
    if(!c.bracket.every(m=>m.round!==c.round||m.done&&m.ids.includes(m.winnerId)))return;
    this.transition('last-ko-hold',CUP_TIME.hold);
  }
}
