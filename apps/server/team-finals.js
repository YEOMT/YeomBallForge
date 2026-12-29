import {saveMoment} from './showreel324.js';
import {finalBuild} from './last-pick.js';
import {recordBattle} from './battle-awards.js';
import {randomUUID,randomInt,createHash} from 'node:crypto';
import {deflateSync,inflateSync} from 'node:zlib';
import {championshipPlan,duoBracket,advanceBracket,cupPodium} from '../../packages/content/championship316.js';
import {sealDuo,DUO_FRAME_INTERVAL} from './league316.js';
import {validatePoints,scoreResult,winnerForScore} from '../../packages/content/team-finals.js';
import {effectiveDisplayLevel,tierOf} from '../../packages/content/economy.js';
import {combatElement,signatureCombatFields} from '../../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../../packages/sim/index.js';
import {REPLAY_FRAME_ENCODING,REPLAY_CODEC_LIMITS,validateReplayRecord} from '../../packages/replay/frame-codec.js';
import {recordedFrames} from './replay-record.js';
import {ensure} from '../../packages/protocol/index.js';
import {CUP_TIME,finalist} from './cup-presentation.js';

import {skipBudget} from './skip-budget.js';
export const TEAM_COMMANDS=['teamForfeit','teamChooseCup','teamSkipIntro','teamSkipResult','teamReveal','teamSetPoints','teamStartMatch','teamNext'];
const REVEAL_MS=3000;
const active=new Set(['intro','countdown','live','holding']);

// Only the allow-listed fields below leave the room. The per-player wallet,
// active socket, mutable slot and pending forge receipt are never retained.
function entrant(p){
  const b=p.build;
  const build={...signatureCombatFields(b),id:p.id,name:p.name,level:b.level,tier:tierOf(b.level),
    classId:b.classId,ballId:b.ballId,element:combatElement(b),path:b.path,traitId:b.traitId};
  Object.freeze(build.augmentPicks);
  return Object.freeze(build);
}

export class TeamFinal {
  constructor(room,standings,now,tournament=false){
    this.room=room;
    this.runId=room.runId;
    this.frozenAt=now;
    this.freezeRevision=room.phaseRevision+1;
    this.stageRevision=0;
    this.builds=new Map();
    this.teams=[];
    this.matches=[];
    this.records=new Map();
    this.score=Object.freeze({black:0,white:0});
    this.index=-1;
    this.error=null;
    this.arena=null;
    if(standings.length<2)return this.abort(now,'팀전 구성 불가 · 최소 두 명이 필요합니다.');
    this.paired=room.duo.enabled;
    this.tournament=tournament;
    this.rows=standings.map((row,i)=>{
      const {id,name,rank,leagueScore,rating,activityPoints,officialLeagueMatches}=row;
      const members=this.paired?room.duo.finalBuilds(id):[entrant(room.students.get(id))];
      for(const b of members)this.builds.set(b.id,finalBuild(room,b));
      const seats=members.map(b=>this.publicSeat(b));
      const humans=seats.filter(b=>!b.ai);
      return {id,name,rank,leagueRank:i+1,leagueScore,rating,activityPoints,officialLeagueMatches,
        ...(this.paired?{seats}:{...seats[0]}),
        displayLevel:humans.reduce((n,b)=>n+b.displayLevel,0)/humans.length};
    });
    this.units=new Map(this.rows.map(row=>[row.id,row]));
    this.plan();
    this.transition('reveal-ready');
    room.setPhase('LOCKED',now);
  }

  publicSeat(b){
    return {id:b.id,name:b.name,ai:!!b.ai,displayLevel:effectiveDisplayLevel(b),level:b.level,
      prestige:b.prestige??0,classId:b.classId,ballId:b.ballId,ballName:b.ballName};
  }
  plan(){
    const plan=this.tournament?{teams:[],matches:duoBracket(this.rows)}:championshipPlan(this.rows,this.paired);
    this.teams=plan.teams;
    this.matches=plan.matches.map(m=>({...m,matchId:randomUUID(),points:m.defaultPoints,
      lockedPoints:null,status:m.bye?'bye':'pending',resultCommitted:!!m.bye,attempts:0}));
  }
  ids(m,side){
    return m[side+'Ids']??this.units.get(m[side+'Id'])?.seats.map(p=>p.id)??[];
  }
  lineup(m){
    return [...this.ids(m,'black'),...this.ids(m,'white')].map(id=>this.builds.get(id));
  }
  get directCup(){return this.paired&&this.tournament;}
  validateCup(m){
    ensure(!m.resultCommitted&&m.blackId!==m.whiteId,'이미 끝났거나 잘못된 대진입니다.');
    const seen=new Set();
    for(const side of ['black','white']){
      const id=m[side+'Id'],team=this.room.duo.duos.get(id);
      const ids=this.ids(m,side),seats=this.units.get(id)?.seats;
      ensure(!team?.forfeit&&team?.ids?.length===2&&ids.length===2&&seats?.length===2,'결선 듀오를 확인하세요.');
      ids.forEach((pid,i)=>{
        const b=this.builds.get(pid),p=this.room.students.get(pid);
        ensure(!seen.has(pid)&&team.ids[i]===pid&&seats[i].id===pid&&b?.id===pid&&b.classId&&
          b.classId===seats[i].classId&&b.level===seats[i].level&&!!b.ai===seats[i].ai&&(b.ai||p&&!p.waiting),'결선 출전자가 바뀌었어요. 명단을 확인하세요.');
        seen.add(pid);
      });
    }
  }
  get current(){return this.matches[this.index];}
  get currentMatchId(){return this.current?.matchId??null;}
  get canSkipIntro(){
    return this.stage==='intro'&&this.remainingMs<=CUP_TIME.intro-CUP_TIME.minimum;
  }
  transition(stage,ms=0){
    this.skipping=false;
    this.stage=stage;
    this.remainingMs=ms;
    this.stageRevision++;
  }
  ready(now){
    this.room.setPhase('BATTLE',now);
    this.room.cheers=[];
    this.arena=null;
    do {this.index++;}while(this.current?.bye);
    this.current.status='ready';
    this.transition('ready');
  }
  abort(now,error){
    this.error=error;
    this.transition('unavailable');
    this.room.setPhase('RESULTS',now);
  }
  validate(msg){
    const r=this.room;
    ensure(!r.paused&&msg.runId===this.runId&&msg.phaseRevision===r.phaseRevision&&
      msg.stageRevision===this.stageRevision&&msg.matchId===this.currentMatchId,
      '현재 팀 경기와 단계를 다시 확인하세요.');
  }
  command(msg,now){
    this.validate(msg);
    const r=this.room,m=this.current;
    switch(msg.type){
      case 'teamChooseCup':
        ensure(this.stage==='reveal-ready'&&this.paired&&!this.tournament&&this.rows.length%2===1&&msg.confirm===true,'현재 결선 방식을 변경할 수 없습니다.');
        this.tournament=true;this.plan();this.stageRevision++;
        break;
      case 'teamReveal':
        ensure(this.stage==='reveal-ready'||this.stage==='revealing','이미 공개된 팀입니다.');
        if(this.stage==='revealing')this.ready(now);
        else this.transition('revealing',REVEAL_MS);
        break;
      case 'teamSetPoints':
        ensure(this.stage==='ready'&&m.lockedPoints===null,'경기 시작 후 배점을 바꿀 수 없습니다.');
        validatePoints(m.kind,msg.points);
        m.points=msg.points;
        this.stageRevision++;
        break;
      case 'teamStartMatch':
        ensure(this.stage==='ready'||this.stage==='void','시작할 수 있는 경기가 없습니다.');
        this.start(now);
        break;
      case 'teamSkipIntro':
        ensure(r.phase==='BATTLE'&&this.canSkipIntro,'입장 2초 후에 건너뛸 수 있습니다.');
        this.countdown();
        break;
      case 'teamSkipResult':
        ensure(r.phase==='BATTLE'&&this.stage==='live'&&!this.skipping&&!m.resultCommitted,'진행 중인 경기만 바로 볼 수 있습니다.');
        this.skipping=true;
        this.stageRevision++;
        break;
      case 'teamNext':
        ensure(this.stage==='result'&&m.resultCommitted,'승리 연출이 끝난 뒤 진행하세요.');
        if(this.index+1<this.matches.length)this.ready(now);
        else{
          ensure(this.matches.every(x=>x.resultCommitted),'아직 끝나지 않은 경기가 있습니다.');
          if(this.tournament){
            this.podium=cupPodium(this.rows,this.matches);
            this.result={winnerId:m.winnerId};
          }else this.result=winnerForScore(this.score,m.winnerTeam);
          this.transition('finished');
          r.setPhase('RESULTS',now);
          this.arena=null;
        }
        break;
      default:throw new Error('팀 경기 명령을 확인하세요.');
    }
    return {stageRevision:this.stageRevision,matchId:this.currentMatchId,points:this.current?.points};
  }

  start(now){
    const m=this.current;
    // Retries retain the same pair, points and seed. Only the presentation
    // changes identity so a reconnect cannot replay a discarded KO.
    if(this.paired)this.validateCup(m);
    else if(this.lineup(m).length===4){
      const players=this.lineup(m);
      ensure(!m.resultCommitted&&new Set(players).size===4&&players.every(b=>
        b?.classId&&this.room.students.has(b.id)&&!this.room.students.get(b.id).waiting),
        '결선 출전자가 바뀌었어요. 명단을 확인하세요.');
    }
    m.lockedPoints??=m.points;
    m.seed??=randomInt(0x100000000);
    m.attempts++;
    this.playbackId=m.matchId+'.'+m.attempts;
    this.room.lastTickAt=now;
    this.room.accumulator=0;
    this.room.cheers=[];
    this.error=null;
    if(!m.bye&&(this.tournament?m.roundSize===2:m.kind==='captain')){
      m.status='intro';
      this.transition('intro',CUP_TIME.intro);
      return;
    }
    this.countdown();
  }
  countdown(){
    const m=this.current;
    const builds=this.lineup(m);
    try{
      this.arena=createArena(builds,{id:m.matchId,seed:m.seed,mode:builds.length===4?'duo':'duel',duoParty:this.paired,outcomePolicy:'ranking',limitTicks:2400});
      this.record={arena:this.arena,builds,seed:m.seed,frames:[],events:[],lastSeq:0,storageBytes:8192,rawBytes:8192,maxDecodedFrameBytes:0};
      this.room.ranking.recordFrame(this.record);
      if(this.record.recordLimited)return this.invalidate();
      m.status='countdown';
      this.transition('countdown',CUP_TIME.countdown);
    }catch(error){this.lastFailure=error.message;return this.invalidate();}
  }
  invalidate(){
    this.current.status='void';
    this.error='전투 판정 또는 원본 기록 오류 · 점수 없이 같은 공과 배점으로 다시 시작하세요.';
    this.record=this.arena=null;
    this.transition('void');
  }
  sealFour(){
    const m=this.current,a=this.arena;
    const winnerId=a.outcome.winnerTeamId==='A'?m.blackId:m.whiteId;
    const {score,winnerTeam}=scoreResult(this.score,m,winnerId);
    const r=this.room.ranking;
    r.recordFrame(this.record);
    const team={order:m.order,kind:m.kind,points:m.lockedPoints,score,winnerTeam,
      blackId:m.blackId,whiteId:m.whiteId,blackIds:this.ids(m,'black'),whiteIds:this.ids(m,'white')};
    const {bytes,summary}=sealDuo(r,this.record,{team,winningUnit:winnerId});
    this.records.set(m.matchId,bytes);
    if(this.records.size>2)this.records.delete(this.records.keys().next().value);
    this.score=Object.freeze(score);
    Object.assign(m,{winnerId,winnerTeam,reason:a.reason,reasonCode:a.outcome.reason,
      outcome:a.outcome,decisionTick:a.tick,finalHash:summary.finalHash,resultCommitted:true,status:'holding'});
    if(this.tournament)advanceBracket(this.matches,m);
    m.damageChart=recordBattle(this.room,a);
    saveMoment(this.room,a,this.record);
    this.record=null;
    this.transition('holding',this.skipping?1800:CUP_TIME.hold);
  }
  settle(){
    const m=this.current,a=this.arena,rec=this.record;
    ensure(this.stage==='live'&&a.done&&!a.outcome?.draw&&a.outcome?.winnerId,'공식 승자가 없습니다.');
    if(a.mode==='duo')return this.sealFour();
    const winnerId=a.outcome.winnerId;
    const {score,winnerTeam}=scoreResult(this.score,m,winnerId);
    const league=this.room.ranking;
    league.recordFrame(rec);
    ensure(!rec.recordLimited&&!a.eventOverflow,'원본 기록 한도 초과');
    const {builds,frames,events}=rec;
    // Validate the full recording before awarding points. The streaming reader
    // retains only the preceding and current decoded frames, even at 40 s.
    let frame;
    for(const sample of recordedFrames(frames)){
      ensure(sample.tick===(frame?Math.min(frame.tick+6,a.tick):0),'원본 프레임 누락');
      frame=sample;
    }
    ensure(frame?.done&&frame.outcome?.winnerId===winnerId&&frame.tick===a.tick,'종료 판정 불일치');
    const finalHash=createHash('sha256').update(JSON.stringify({frame,events,outcome:a.outcome})).digest('hex');
    const team={order:m.order,kind:m.kind,blackId:m.blackId,whiteId:m.whiteId,points:m.lockedPoints,score,winnerTeam};
    const summary={matchId:m.matchId,winnerId,reason:a.reason,reasonCode:a.outcome.reason,tieRule:a.outcome.tieRule,
      ...(a.outcome.goals?{goals:a.outcome.goals,decisionTick:a.outcome.decisionTick}:{}),
      status:'complete',durationTicks:a.tick,participants:builds.map(({id,name})=>({id,name})),
      players:a.results,finalHash,team};
    const replay={matchId:m.matchId,frameEncoding:REPLAY_FRAME_ENCODING,frames,events,finalHash,summary,team,
      snapshot:{...league.versions,packId:this.room.settings.packId,matchId:m.matchId,participants:builds.map(p=>p.id),
        frozenBuilds:builds,seed:m.seed,status:'complete',startTick:0,outcomePolicy:'ranking'}};
    validateReplayRecord(replay);
    const bytes=deflateSync(JSON.stringify(replay),{level:1});
    ensure(bytes.length<=REPLAY_CODEC_LIMITS.recordBytes,'팀전 기록 한도 초과');
    // No Elo, activity, achievements or league replay eviction on this path.
    this.records.set(m.matchId,bytes);
    if(this.records.size>2)this.records.delete(this.records.keys().next().value);
    this.score=Object.freeze(score);
    Object.assign(m,{winnerTeam,winnerId,reason:a.reason,reasonCode:a.outcome.reason,finalHash,
      ...(summary.goals?{goals:summary.goals,decisionTick:summary.decisionTick}:{}),
      resultCommitted:true,status:'holding'});
    m.damageChart=recordBattle(this.room,a);
    saveMoment(this.room,a,this.record);
    this.record=null;
    this.transition('holding',this.skipping?1800:CUP_TIME.hold);
  }
  tick(now,scheduled=true){
    const r=this.room,revision=this.stageRevision,skipReady=this.canSkipIntro;
    let delta=Math.max(0,now-r.lastTickAt);
    r.lastTickAt=Math.max(now,r.lastTickAt);
    while(this.remainingMs>0){
      const used=Math.min(delta,this.remainingMs);
      delta-=used;this.remainingMs-=used;
      if(this.remainingMs>0)return revision!==this.stageRevision||skipReady!==this.canSkipIntro;
      if(this.stage==='revealing')this.ready(now);
      else if(this.stage==='intro')this.countdown();
      else if(this.stage==='countdown'){this.current.status='live';this.transition('live');}
      else if(this.stage==='holding'){this.current.status='done';this.transition('result');}
    }
    if(this.stage==='live'){
      r.accumulator+=Math.min(1000,delta)*60;
      try{
        const extra=skipBudget(this.skipping&&scheduled);
        while(this.stage==='live'&&(r.accumulator>=1000||extra())){
          r.accumulator=Math.max(0,r.accumulator-1000);
          const a=this.arena;
          stepArena(a);
          if(!a.balls.every(b=>[b.hp,b.x,b.y,b.vx,b.vy,b.kx,b.ky].every(Number.isFinite))){this.invalidate();return true;}
          r.ranking.recordEvents(this.record,false);
          if(a.tick%(a.mode==='duo'?DUO_FRAME_INTERVAL:6)===0)r.ranking.recordFrame(this.record);
          if(this.record.recordLimited||(!a.done&&a.tick>=a.limitTicks))this.invalidate();
          else if(a.done)this.settle();
        }
      }catch(error){this.lastFailure=error.message;this.invalidate();}
    }
    return revision!==this.stageRevision;
  }

  replay(id){
    ensure(!active.has(this.stage)&&this.records.has(id),'최근 팀전 두 경기만 대기 중에 볼 수 있습니다.');
    return JSON.parse(inflateSync(this.records.get(id),{maxOutputLength:REPLAY_CODEC_LIMITS.responseBytes}).toString());
  }
  frame(){
    const m=this.current,a=this.arena;
    return {battleId:this.runId,mode:'team',stage:'team',round:m?.order??0,roundSize:m?.roundSize??(m?this.lineup(m).length:2),tick:a?.tick??0,
      playbackId:a?this.playbackId:null,countdownRemainingMs:this.stage==='countdown'?this.remainingMs:0,
      ...(this.stage==='intro'?{introRemainingMs:this.remainingMs}:{}),
      done:this.stage==='finished',waitTicks:0,arenas:a?[arenaSnapshot(a)]:[],matches:[],bracket:[]};
  }
  view(teacher){
    const revealed=!['reveal-ready','unavailable'].includes(this.stage);
    const visible=revealed||teacher,control=teacher&&!this.room.paused;
    const matches=visible?this.matches.map(m=>({
      matchId:m.matchId,order:m.order,kind:m.kind,blackId:m.blackId,whiteId:m.whiteId,
      points:m.points,lockedPoints:m.lockedPoints,status:m.status,
      ...(this.tournament?{roundSize:m.roundSize,bye:m.bye,from:m.from}:{}),
      ...(m.forfeit?{forfeit:m.forfeit}:{}),
      ...(m.outcome?{outcome:m.outcome,decisionTick:m.decisionTick,reasonCode:m.reasonCode}:{}),
      blackIds:this.ids(m,'black'),whiteIds:this.ids(m,'white'),
      sides:['black','white'].map(side=>this.ids(m,side).map(id=>{
        const b=this.builds.get(id);
        if(!b)return {id,name:'명단 확인'};
        return this.stage==='intro'&&m===this.current?finalist(b):this.publicSeat(b);
      })),
      ...(m.damageChart?{damageChart:m.damageChart}:{}),
      ...(m.resultCommitted?{winnerTeam:m.winnerTeam,winnerId:m.winnerId,reason:m.reason}:{}),
      ...(m.resultCommitted&&m.goals?{reasonCode:m.reasonCode,goals:m.goals,decisionTick:m.decisionTick}:{}),
      replayAvailable:!active.has(this.stage)&&this.records.has(m.matchId)
    })):[];
    const consent=null;
    const offline=teacher&&this.current?this.lineup(this.current)
      .filter(b=>b&&!b.ai&&this.room.students.get(b.id)?.socket?.readyState!==1).map(b=>b.name):[];
    return {stage:this.stage,tournament:this.tournament,paired:this.paired,consent,offline,
      canChooseCup:!!(this.paired&&!this.tournament&&this.rows.length%2&&this.stage==='reveal-ready'&&control),
      stageRevision:this.stageRevision,frozenAt:this.frozenAt,freezeRevision:this.freezeRevision,
      revealed,teams:visible?this.teams:[],matches,currentMatchId:this.currentMatchId,
      remainingMs:this.remainingMs,score:this.score,error:this.error,
      skipping:this.skipping,canSkip:control&&this.stage==='live'&&!this.skipping,
      canSkipIntro:control&&this.canSkipIntro,
      canStart:control&&['ready','void'].includes(this.stage),
      canSetPoints:control&&!this.tournament&&this.stage==='ready'&&this.current.kind!=='regular',
      canNext:control&&this.stage==='result',...this.result};
  }
}
