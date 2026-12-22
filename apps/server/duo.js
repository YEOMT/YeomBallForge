import {randomUUID} from 'node:crypto';
import {ensure} from '../../packages/protocol/index.js';
import {signatureBuild} from '../../packages/content/signature-build.js';
import {DuoInvites} from './duo-invites.js';
import {drawStream, aiPolicy, occupants, online, seatView, combatant, standings, scoreChanges} from './duo-roster.js';

const teachers=new Set(['start','extend','close','pin','split','pair','swap','shuffle','reroll','undo',
  'confirm','reopen','attendance','forfeit'].map(x=>'formation.'+x));
export const DUO_COMMANDS=new Set([...teachers,'pair.request','pair.accept','pair.cancel','pair.leave',
  'duo.challenge','duo.quick','duo.gift','duo.consent','duo.withdraw']);

const hasRoster=(room,id)=>room.students.has(id)&&!room.students.get(id).waiting;
const pairChanged='짝 편성이 변경됐어요. 현재 명단을 확인하세요.';
const pairExpired='이미 처리했거나 시간이 지난 짝 신청입니다.';
const sameMembers=(room,undo)=>undo&&room.students.size===undo.attendance.length&&
  undo.attendance.every(([id])=>room.students.has(id));

// This controller is scoped to one room run. No IDs from a completed lesson
// are accepted on rematch. Only final invitations are also used in solo rooms.
export class DuoClass {
  constructor(room){
    this.room=room;
    this.phase='waiting';
    this.formationRevision=0;
    this.deadline=0;
    this.lastAt=room.createdAt??0;
    this.clock=0;
    this.serial=0;
    this.seed=randomUUID();
    this.shuffleCount=0;
    this.reopened=false;
    this.started=false;
    this.duos=new Map();
    this.duoBySeat=new Map();
    this.requests=new Map();
    this.notices=new Map();
    this.completed=new Set();
    this.invites=new DuoInvites(this);
    this.version=0;
  }
  get enabled(){return this.room.settings.partyMode==='duo'&&signatureBuild(this.room);}
  get canReopen(){
    return this.enabled&&!this.started&&this.phase==='confirmed'&&!this.room.paused&&
      ['QUIZ','FORGE','ACTIVE'].includes(this.room.phase)&&!this.room.choiceOnly&&!this.room.ranking?.tournament;
  }
  get canUndo(){return sameMembers(this.room,this.undoState)&&this.undoState.revision===this.formationRevision;}
  // Broadcasts fan out to every seat. Reuse only the public projection within
  // one server turn. Neither command ACKs nor subsequent ticks reuse it.
  invalidateView(){
    this.rows=null;
    this.publicProjection=null;
  }
  dirty(){
    this.invalidateView();
    this.version++;
    if(this.room.ranking)this.room.ranking.version++;
  }
  notify(id,message){
    this.notices.set(id,{message,until:this.clock+5000});
  }
  tick(now){
    this.invalidateView();
    const delta=Math.max(0,now-this.lastAt);
    this.lastAt=Math.max(now,this.lastAt);
    if(this.room.paused||this.room.closed)return false;
    this.clock+=delta;
    const before=this.version;
    if(this.phase==='forming'&&this.clock>=this.deadline)this.close();
    for(const req of this.requests.values())if(this.clock>=req.expires)this.clearRequest(req);
    if(this.invites.live.size)this.invites.tick();
    // Wake idle clients when a cancelled request's shared timer runs out.
    for(const [id,until] of this.invites.cooldowns)if(this.clock>=until){
      this.invites.cooldowns.delete(id);
      this.dirty();
    }
    return before!==this.version;
  }
  disconnect(p){
    this.invalidateView();
    const pair=this.requests.get(p.id);
    if(pair)this.clearRequest(pair);
    this.invites.disconnect(p);
  }
  validateLeague(){this.invalidateView();this.invites.validateLeague();}
  endLeague(){this.invites.endLeague();}
  offerFinal(id,builds,now=this.lastAt){
    this.tick(now);
    return this.invites.offerFinal(id,builds);
  }
  finalReady(id){return this.invites.finalReady(id);}
  cancelFinal(id){return this.invites.cancelFinal(id);}
  consumeFinal(id){return this.invites.consumeFinal(id);}
  finalStatus(id){return this.invites.view(this.invites.finals.get(id));}
  finalBuilds(id){
    const d=this.duos.get(id);
    ensure(d&&!d.forfeit,'출전 가능한 듀오를 확인하세요.');
    return occupants(this.room,d).map(p=>combatant(this.room,p,p.build));
  }
  forPlayer(id){return this.duoBySeat.get(id);}
  standings(){return this.rows??=standings(this.room,this.duos);}
  project(ids,winner){
    return standings(this.room,this.duos,scoreChanges(this.room,this.duos,ids,winner));
  }
  settle(matchId,ids,winner){
    if(this.completed.has(matchId))return false;
    const changes=scoreChanges(this.room,this.duos,ids,winner);
    for(const [i,id] of ids.entries()){
      const d=this.duos.get(id),other=ids[1-i];
      Object.assign(d,changes.get(id));
      d.opponents.set(other,(d.opponents.get(other)??0)+1);
    }
    this.completed.add(matchId);
    this.started=true;
    this.dirty();
    return true;
  }
  clearRequest(req){
    this.requests.delete(req.fromId);
    this.requests.delete(req.toId);
    this.dirty();
  }
  clearSeat(id){
    const req=this.requests.get(id);
    if(req)this.clearRequest(req);
  }
  newGroup(ids,source){
    const id='d'+(++this.serial);
    const botId=ids.length===1?'ai-'+id:null;
    const d={id,ids:botId?[...ids,botId]:[...ids],source,locked:false,
      ...(botId?{botId,aiPolicy:aiPolicy(this.seed+':'+id)}:{}),
      rating:null,wins:0,losses:0,activityPoints:0,officialMatches:0,opponents:new Map(),
      tie:drawStream('tie:'+this.seed+':'+id)(0x100000000)};
    this.duos.set(id,d);
    for(const member of d.ids){
      this.clearSeat(member);
      this.duoBySeat.set(member,d);
    }
    return d;
  }
  editable(id){
    const d=this.duos.get(id);
    ensure(d,pairChanged);
    ensure(!d.locked,'먼저 팀 고정을 풀어 주세요.');
    return d;
  }
  breakGroup(d,notice){
    this.duos.delete(d.id);
    for(const member of d.ids){
      this.duoBySeat.delete(member);
      if(notice&&member!==d.botId)this.notify(member,notice);
    }
  }
  remaining(){
    return this.room.active().map(p=>p.id).filter(id=>!this.duoBySeat.has(id)).sort();
  }
  fill(includeAI){
    const ids=this.remaining();
    const next=drawStream('formation:'+this.seed+':'+(++this.shuffleCount));
    for(let i=ids.length-1;i>0;i--){
      const j=next(i+1);
      [ids[i],ids[j]]=[ids[j],ids[i]];
    }
    for(let i=0;i<ids.length-1;i+=2)this.newGroup([ids[i],ids[i+1]],'auto');
    if(includeAI&&ids.length%2&&![...this.duos.values()].some(d=>d.botId))this.newGroup([ids.at(-1)],'auto');
  }
  change(undo=null){
    this.formationRevision++;
    this.undoState=undo;
    this.dirty();
  }
  close(){
    this.phase='review';
    this.requests.clear();
    this.fill(true);
    this.change();
  }
  // Seat replacement does not move player-owned items. Bot slots can change
  // partners but never turn into participants, even during manual reassignment.
  adjust({type,ids}){
    ensure(Array.isArray(ids)&&ids.length===2&&ids[0]!==ids[1],pairChanged);
    const [a,b]=ids;
    const groups=ids.map(id=>this.forPlayer(id));
    ensure(ids.every((id,i)=>hasRoster(this.room,id)||groups[i]?.botId===id),pairChanged);
    if(type==='formation.pair'){
      ensure(groups.every(d=>!d),'먼저 기존 짝을 풀어 주세요.');
      this.newGroup(ids,'teacher');
      return;
    }
    ensure(groups[0]!==groups[1],'서로 다른 팀의 자리를 선택하세요.');
    for(const d of groups)if(d)this.editable(d.id);
    for(const id of ids){this.clearSeat(id);this.duoBySeat.delete(id);}
    const bot=groups.find(d=>d?.botId&&ids.includes(d.botId));
    const botId=bot?.botId,policy=bot?.aiPolicy;
    for(const [i,d] of groups.entries())if(d){
      const add=i===0?b:a;
      if(ids[i]===botId){delete d.botId;delete d.aiPolicy;}
      if(add===botId){d.botId=botId;d.aiPolicy=policy;}
      d.ids[d.ids.indexOf(ids[i])]=add;
      d.source='teacher';
      this.duoBySeat.set(add,d);
    }
  }
  edit(msg){
    const room=this.room;
    ensure(this.phase==='forming'||this.phase==='review','지금은 편성할 수 없어요.');
    if(msg.type==='formation.undo'){
      ensure(this.canUndo,'되돌릴 수 있는 편성이 없어요.');
      const prior=this.undoState;
      this.duos=prior.duos;
      this.duoBySeat.clear();
      for(const d of this.duos.values())for(const id of d.ids)this.duoBySeat.set(id,d);
      for(const [id,waiting] of prior.attendance)room.students.get(id).waiting=waiting;
      this.requests.clear();
      this.change();
      return;
    }
    const undo={revision:this.formationRevision+1,duos:structuredClone(this.duos),
      attendance:[...room.students.values()].map(p=>[p.id,p.waiting])};
    switch(msg.type){
      case 'formation.pair':
      case 'formation.swap':this.adjust(msg);break;
      case 'formation.pin':{
        const d=this.duos.get(msg.duoId);
        ensure(d&&typeof msg.locked==='boolean'&&msg.locked!==d.locked,pairChanged);
        d.locked=msg.locked;
        break;
      }
      case 'formation.split':this.breakGroup(this.editable(msg.duoId),'짝이 풀렸어요.');break;
      case 'formation.attendance':{
        const p=room.students.get(msg.targetId);
        ensure(p&&typeof msg.absent==='boolean'&&p.waiting!==msg.absent,pairChanged);
        ensure(!this.reopened||p.inventory,'수업 시작 뒤에 들어온 학생은 다음 판에 참가할 수 있어요.');
        const d=this.forPlayer(p.id);
        if(d)this.breakGroup(this.editable(d.id),'짝이 풀렸어요.');
        p.waiting=msg.absent;
        this.clearSeat(p.id);
        break;
      }
      case 'formation.reroll':
        ensure(this.phase==='review','마감 후에 다시 배정할 수 있어요.');
        for(const d of this.duos.values())if(!d.locked&&d.source==='auto')this.breakGroup(d);
        this.fill(true);
        break;
      case 'formation.shuffle':
        ensure(this.remaining().length>0,'이미 모두 짝이 있어요.');
        this.fill(this.phase==='review');
        break;
      default:ensure(false,'편성 명령을 확인하세요.');
    }
    this.change(undo);
  }
  confirm(now){
    const room=this.room;
    ensure(this.phase==='review','먼저 짝 정하기를 마감하세요.');
    const people=room.active();
    ensure(people.length>=3,'학생이 3명 이상 필요해요.');
    const all=[...this.duos.values()],ids=all.flatMap(d=>d.ids);
    ensure(all.every(d=>d.ids.length===2&&d.ids.every(id=>this.forPlayer(id)===d&&(hasRoster(room,id)||d.botId===id)))&&
      ids.length===new Set(ids).size&&ids.length===people.length+people.length%2&&people.every(p=>ids.includes(p.id))&&
      all.filter(d=>d.botId).length===people.length%2,'배정되지 않은 자리와 AI 인원을 확인하세요.');
    this.phase='confirmed';
    if(this.reopened){
      this.reopened=false;
      room.deadline=room.left?now+room.left:null;
      room.paused=false;
      room.phaseRevision++;
      room.ranking.lastAt=room.lastTickAt=now;
      room.left=0;
    }else{
      try{room.startQuiz(now);}
      catch(error){this.phase='review';throw error;}
    }
    this.change();
  }
  teacherAction(msg,now){
    const room=this.room;
    ensure(this.enabled,'듀오 방에서만 사용할 수 있습니다.');
    switch(msg.type){
      case 'formation.start':
        ensure(this.phase==='waiting'&&room.phase==='LOBBY','이미 짝 정하기를 시작했어요.');
        ensure(room.active().length>=3,'학생이 3명 이상 필요해요.');
        ensure([30,60,90,120].includes(msg.seconds??room.settings.formationSeconds??60),'짝을 정할 시간을 확인하세요.');
        this.phase='forming';
        this.deadline=this.clock+(msg.seconds??room.settings.formationSeconds??60)*1000;
        this.change();
        break;
      case 'formation.extend':
        ensure(this.phase==='forming','이미 마감했어요.');
        this.deadline+=30000;
        this.change();
        break;
      case 'formation.close':
        ensure(this.phase==='forming','이미 마감했어요.');
        this.close();
        break;
      case 'formation.confirm':this.confirm(now);break;
      case 'formation.reopen':
        ensure(this.canReopen,'첫 공식 경기 전까지만 편성을 바꿀 수 있어요.');
        this.endLeague();
        room.left=room.deadline===null?0:Math.max(0,room.deadline-now);
        room.paused=this.reopened=true;
        room.deadline=null;
        room.phaseRevision++;
        this.phase='review';
        this.change();
        break;
      case 'formation.forfeit':{
        const d=this.duos.get(msg.duoId);
        ensure(d&&this.phase==='confirmed'&&['ACTIVE','QUIZ','FORGE'].includes(room.phase)&&
          !d.forfeit&&d.ids.every(id=>!room.students.get(id)?.currentMatch),'경기 밖에서만 기권 처리할 수 있어요.');
        ensure(typeof msg.reason==='string'&&msg.reason.trim()&&msg.reason.length<=80,'기권 사유를 80자 이내로 입력하세요.');
        d.forfeit=msg.reason.trim();
        this.validateLeague();
        this.dirty();
        break;
      }
      default:this.edit(msg);
    }
    return {formationRevision:this.formationRevision,phase:this.phase};
  }
  pairAction(p,msg){
    ensure(this.enabled&&this.phase==='forming'&&this.clock<this.deadline,'짝 신청 시간이 끝났어요.');
    if(msg.type==='pair.leave'){
      const d=this.editable(msg.duoId);
      ensure(d.ids.includes(p.id),pairChanged);
      this.breakGroup(d,'짝이 풀렸어요.');
      this.change();
      return {};
    }
    ensure(!this.forPlayer(p.id),'이미 짝이 있어요.');
    const req=this.requests.get(p.id);
    if(msg.type==='pair.request'){
      const target=this.room.students.get(msg.targetId);
      ensure(target&&p!==target&&!target.waiting&&online(target)&&!this.forPlayer(target.id),'다른 학생을 선택하세요.');
      if(req&&[req.fromId,req.toId].includes(target.id))return {pairId:req.id};
      ensure(!req&&!this.requests.has(target.id),'이미 진행 중인 짝 신청이 있어요.');
      const pair={id:randomUUID(),revision:this.formationRevision,fromId:p.id,toId:target.id,expires:Math.min(this.clock+15000,this.deadline)};
      this.requests.set(p.id,pair);
      this.requests.set(target.id,pair);
      this.dirty();
      return {pairId:pair.id};
    }
    ensure(req&&msg.pairId===req.id,pairExpired);
    if(msg.type==='pair.cancel')this.clearRequest(req);
    else{
      ensure(msg.type==='pair.accept'&&req.toId===p.id,pairExpired);
      this.newGroup([req.fromId,req.toId],'free');
      this.change();
    }
    return {};
  }
  command(p,msg,now){
    this.tick(now);
    // A different pair can lock in at the same instant. A response still
    // belongs to its original, unbroken request. Editing either seat removes
    // that request, while teacher edits always require the latest revision.
    const req=this.requests.get(p.id);
    const independent=req&&req.id===msg.pairId&&['pair.accept','pair.cancel'].includes(msg.type)&&
      Number.isInteger(msg.formationRevision)&&msg.formationRevision>=req.revision&&msg.formationRevision<=this.formationRevision;
    ensure(DUO_COMMANDS.has(msg.type)&&(independent||msg.formationRevision===this.formationRevision),pairChanged);
    ensure(!this.room.closed&&(!this.room.paused||this.reopened&&teachers.has(msg.type)),'일시정지 중입니다.');
    if(teachers.has(msg.type)){
      ensure(p===this.room.teacher,'교사만 사용할 수 있어요.');
      return this.teacherAction(msg,now);
    }
    ensure(this.room.students.get(p.id)===p&&!p.waiting&&online(p),'수업에 참가한 뒤 사용하세요.');
    if(msg.type==='duo.gift')return this.gift(p,msg);
    if(msg.type==='duo.consent'||msg.type==='duo.withdraw')return this.invites.decide(p,msg);
    if(msg.type==='duo.challenge'||msg.type==='duo.quick')return this.invites.challenge(p,msg);
    return this.pairAction(p,msg);
  }
  // Room.dispatch journals this transaction by run, sender and commandId.
  // The packet confirms a displayed partner. Only the frozen roster selects a wallet.
  gift(p,{amount,partnerId,commandId}){
    const r=this.room,d=this.forPlayer(p.id);
    ensure(this.enabled&&this.phase==='confirmed'&&d&&!d.botId&&!d.forfeit&&
      ['QUIZ','FORGE','ACTIVE'].includes(r.phase)&&!r.choiceOnly&&!r.teamFinal&&
      r.ranking&&!r.ranking.finalStandings,'지금은 강화권을 보낼 수 없어요.');
    const other=r.students.get(d.ids.find(id=>id!==p.id));
    ensure(other&&other.id===partnerId&&this.forPlayer(other.id)===d&&
      !other.waiting&&online(other)&&other.inventory&&p.inventory,'짝의 접속 상태를 확인하세요.');
    ensure(![p,other].some(x=>x.currentMatch||x.queue||this.invites.bySeat.has(x.id)),
      '대결 신청이나 경기가 끝난 뒤 보낼 수 있어요.');
    ensure(typeof commandId==='string'&&commandId.length>0&&Number.isSafeInteger(amount)&&amount>0&&
      amount<=p.inventory.tickets&&Number.isSafeInteger(other.inventory.tickets+amount),'보낼 수량을 확인하세요.');
    p.inventory.tickets-=amount;
    other.inventory.tickets+=amount;
    this.notify(other.id,p.name+' 님이 강화권 '+amount+'장을 보냈어요.');
    this.dirty();
    this.notices.get(other.id).serial=this.version;
    return {amount,partnerId,tickets:p.inventory.tickets};
  }
  publicState(){
    const forming=this.enabled&&this.phase!=='confirmed';
    const roster=forming?[...this.room.students.values()].map(p=>({...seatView(this.room,p),
      ...(this.reopened&&!p.inventory?{nextRun:true}:{}),available:
      online(p)&&!p.waiting&&!this.forPlayer(p.id)&&!this.requests.has(p.id)})):[];
    const duos=this.standings().map(row=>{
      const d=this.duos.get(row.id),reason=this.invites.available(d);
      return {...row,source:d.source,locked:d.locked,available:!reason,reason};
    });
    return {phase:this.phase,formationRevision:this.formationRevision,roster,duos,
      remainingMs:this.phase==='forming'?Math.max(0,this.deadline-this.clock):0,
      canUndo:!!this.canUndo,canReopen:this.canReopen};
  }
  view(p,now){
    if(!this.enabled&&!this.invites.finals.size)return null;
    const pair=this.requests.get(p.id),notice=this.notices.get(p.id);
    const out={...(this.publicProjection??=this.publicState())};
    if(p===this.room.teacher){
      out.finals=[...this.invites.finals.values()].map(inv=>this.invites.view(inv));
      if(out.duos.some(row=>row.forfeit))out.duos=out.duos.map(row=>
        row.forfeit?{...row,forfeitReason:this.duos.get(row.id).forfeit}:row);
    }
    if(pair)out.pair={id:pair.id,fromId:pair.fromId,toId:pair.toId,remainingMs:Math.max(0,pair.expires-this.clock)};
    const remainingMs=this.invites.remaining(this.forPlayer(p.id));
    if(remainingMs)out.challenge={remainingMs};
    if(notice?.until>this.clock){
      out.notice=notice.message;
      if(notice.serial)out.noticeSerial=notice.serial;
    }
    const invite=this.invites.bySeat.get(p.id);
    if(invite)out.invite=this.invites.view(invite,true);
    return out;
  }
}
