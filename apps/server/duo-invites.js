import {randomUUID} from 'node:crypto';
import {ensure} from '../../packages/protocol/index.js';
import {effectiveDisplayLevel} from '../../packages/content/economy.js';
import {INVITES} from './duel-invites.js';
import {online,occupants,combatant,seatView,initialRating,currentBall} from './duo-roster.js';

const STALE='이미 처리했거나 시간이 지난 대결입니다.';
const CHANGED='출전 공이 바뀌어 대결을 취소했어요.';
const LOST='연결이 끊겨 대결을 취소했어요.';
const TTL=20000;
const actorKeys=['playerId','studentId','actorId','targetId','seatId','botId','accepted','seat','builds','duoIds','ratings'];

// Pending invitations own the right to consent, never ownership of a build.
// Every commitment is rechecked on the server before the arena is allocated.
export class DuoInvites {
  constructor(container) {
    this.container=container;
    this.room=container.room;
    this.live=new Map();
    this.finals=new Map();
    this.bySeat=new Map();
    this.sent=new Map();
    this.cooldowns=new Map();
    this.ready=new Set();
  }
  get clock(){return this.container.clock;}
  get leagueOpen(){
    const r=this.room.ranking;
    return this.room.phase==='ACTIVE'&&this.container.phase==='confirmed'&&r&&r.clockMs<r.endAt;
  }
  available(d,ownInvite=null) {
    if(!this.leagueOpen)return '리그 대기 중';
    if(!d||d.forfeit)return '기권';
    for(const id of d.ids){
      if(this.bySeat.has(id)&&this.bySeat.get(id)!==ownInvite)return '대결 수락 중';
      if(id===d.botId)continue;
      const status=this.room.ranking.availability(this.room.students.get(id));
      if(!status.available)return status.reason;
    }
    return '';
  }
  register(inv){
    ensure(inv.seats.length===4&&new Set(inv.seats.map(p=>p.id)).size===4,'출전할 네 자리를 확인하세요.');
    ensure(inv.seats.every(p=>!this.bySeat.has(p.id)),'이미 다른 대결에 참가하고 있어요.');
    inv.id=randomUUID();
    inv.status='pending';
    inv.expires=this.clock+TTL;
    inv.accepted=new Set(inv.seats.filter(p=>p.ai).map(p=>p.id));
    inv.epochs=inv.seats.map(p=>p.epoch);
    inv.runId=this.room.runId;
    inv.revision=this.container.formationRevision;
    this.live.set(inv.id,inv);
    for(const p of inv.seats){
      this.bySeat.set(p.id,inv);
      this.container.notices.delete(p.id);
    }
    this.container.dirty();
    return inv;
  }
  challenge(p,msg){
    ensure(this.leagueOpen,'리그 중에만 도전할 수 있어요.');
    const c=this.container,from=c.forPlayer(p.id);
    ensure(from&&!this.available(from),'먼저 두 명 모두 출전 준비를 마쳐 주세요.');
    const quick=msg.type==='duo.quick';
    const ready=d=>d&&d!==from&&!this.available(d)&&(this.cooldowns.get(from.id+':'+d.id)??0)<=this.clock;
    const target=quick?[...c.duos.values()].filter(ready).sort((a,b)=>Math.abs(initialRating(this.room,a)-initialRating(this.room,from))-
      Math.abs(initialRating(this.room,b)-initialRating(this.room,from))||a.tie-b.tie)[0]:c.duos.get(msg.duoId);
    ensure(ready(target),'지금 도전할 수 있는 다른 듀오를 선택하세요. 거절 후 20초 동안은 재신청할 수 없어요.');
    const prior=(this.sent.get(from.id)??[]).filter(at=>this.clock-at<INVITES.window);
    ensure(prior.length<INVITES.maxSends,'도전 신청은 1분에 3번까지 가능해요.');
    const seats=[...occupants(this.room,from),...occupants(this.room,target)];
    const inv=this.register({kind:'league',seats,duoIds:[from.id,target.id],builds:seats.map(s=>combatant(this.room,s))});
    if(!quick)inv.accepted.add(p.id);
    this.sent.set(from.id,[...prior,this.clock]);
    return {inviteId:inv.id,status:inv.status};
  }
  offerFinal(matchId,builds){
    ensure(Array.isArray(builds)&&builds.length===4&&matchId,'결선 대진을 확인하세요.');
    const prior=this.finals.get(matchId);
    if(prior&&prior.status!=='expired')return prior;
    const seats=builds.map((b,i)=>b.ai?{id:b.id,name:b.name,ai:true,build:b,
      delta:effectiveDisplayLevel(b)-effectiveDisplayLevel(builds[i^1])}:this.room.students.get(b.id));
    ensure(seats.every(p=>p&&!p.waiting),'결선 출전자가 바뀌었어요.');
    const inv=this.register({kind:'final',matchId,seats,builds:structuredClone(builds)});
    this.finals.set(matchId,inv);
    return inv;
  }
  finish(inv,notice='',consumed=false) {
    if(!this.live.delete(inv.id))return;
    this.ready.delete(inv);
    for(const p of inv.seats){
      if(this.bySeat.get(p.id)===inv)this.bySeat.delete(p.id);
      if(notice&&!p.ai)this.container.notify(p.id,notice);
    }
    // Finals do not start or adjudicate a forfeit on timeout. Keep a passive
    // match summary until a teacher explicitly retries or forfeits this row.
    if(inv.kind==='final'&&!consumed){
      inv.status='expired';
      inv.expires=this.clock;
      inv.accepted.clear();
    }
    this.container.dirty();
  }
  invalid(inv){
    const c=this.container;
    if(inv.runId!==this.room.runId||inv.revision!==c.formationRevision)return '짝 편성이 바뀌었어요.';
    if(this.clock>=inv.expires)return inv.status==='ready'?'전장 대기 시간이 끝났어요.':'수락 시간이 끝났어요.';
    if(inv.kind==='league'){
      if(!this.leagueOpen)return '리그가 끝났어요.';
      for(const [i,did] of inv.duoIds.entries()){
        const d=c.duos.get(did);
        if(!d||d.forfeit||!d.ids.every((id,j)=>inv.seats[i*2+j].id===id))return '짝 편성이 바뀌었어요.';
      }
    }
    for(const [i,p] of inv.seats.entries()){
      if(p.ai)continue;
      if(this.room.students.get(p.id)!==p||p.waiting||p.epoch!==inv.epochs[i]||!online(p))return LOST;
      if(inv.kind==='league'){
        const b=currentBall(p),saved=inv.builds[i];
        if(!this.room.ranking.availability(p).available||!b||b.revision!==saved.buildRevision||
          b.instanceId!==saved.instanceId||b.generation!==saved.generation||b.slotId!==saved.slotId)return CHANGED;
      }
    }
    return '';
  }
  decide(p,msg) {
    const inv=this.bySeat.get(p.id);
    ensure(inv&&inv.id===msg.inviteId&&!actorKeys.some(k=>Object.hasOwn(msg,k))&&inv.seats.includes(p)&&!p.ai,STALE);
    const why=this.invalid(inv);
    if(why){this.finish(inv,why);ensure(false,why);}
    if(msg.type==='duo.withdraw'){
      if(inv.kind==='league'&&inv.seats.indexOf(p)>=2)this.cooldowns.set(inv.duoIds.join(':'),this.clock+INVITES.declined);
      this.finish(inv,inv.kind==='final'?'교사의 재요청을 기다려 주세요.':'대결 신청이 취소됐어요.');
      return {status:'cancelled'};
    }
    inv.accepted.add(p.id);
    if(inv.accepted.size===4&&inv.status!=='ready'){
      inv.status='ready';
      inv.expires=this.clock+INVITES.wait;
      if(inv.kind==='league')this.ready.add(inv);
    }
    this.container.dirty();
    if(inv.kind==='league')this.drain();
    return {status:this.live.has(inv.id)?inv.status:'started'};
  }
  validateLeague(){
    for(const inv of this.live.values())if(inv.kind==='league'){
      const why=this.invalid(inv);
      if(why)this.finish(inv,why);
    }
  }
  drain(){
    const c=this.container;
    if(this.room.paused||c.reopened||!this.leagueOpen)return;
    for(const inv of this.ready){
      const invalid=this.invalid(inv);
      if(invalid){this.finish(inv,invalid);continue;}
      const teams=inv.duoIds.map(id=>c.duos.get(id));
      inv.ratings=teams.map(d=>d.rating??initialRating(this.room,d));
      const ranking=this.room.ranking;
      try{
        if(ranking.startDuoMatch(inv)===false)break;
      }catch{
        // Capacity waits. A failed arena or first frame must vacate all four
        // seats and must never be retried by the next room tick.
        ranking.metrics.duoPreparationFailures=(ranking.metrics.duoPreparationFailures??0)+1;
        this.finish(inv,'경기 준비에 실패했어요. 다시 도전해 주세요.');
        continue;
      }
      teams.forEach((d,i)=>d.rating??=inv.ratings[i]);
      c.started=true;
      this.finish(inv,'',true);
    }
  }
  tick(){
    for(const inv of this.live.values()){
      const why=this.invalid(inv);
      if(why)this.finish(inv,why);
    }
    if(this.ready.size)this.drain();
  }
  disconnect(p){
    const inv=this.bySeat.get(p.id);
    if(inv)this.finish(inv,LOST);
  }
  endLeague(){
    for(const inv of this.live.values())if(inv.kind==='league')this.finish(inv,'리그가 마감됐어요.');
    this.sent.clear();
    this.cooldowns.clear();
  }
  finalReady(matchId){
    const inv=this.finals.get(matchId);
    if(!inv||inv.status!=='ready'||this.room.paused)return false;
    const why=this.invalid(inv);
    if(why)this.finish(inv,why);
    return !why;
  }
  cancelFinal(matchId) {
    const inv=this.finals.get(matchId);
    if(inv)this.finish(inv,'',true);
    this.finals.delete(matchId);
  }
  consumeFinal(matchId){
    ensure(this.finalReady(matchId),'네 자리가 모두 수락해야 합니다.');
    const inv=this.finals.get(matchId);
    this.cancelFinal(matchId);
    return inv;
  }
  view(inv,personal=false) {
    if(!inv)return null;
    return {...(personal?{id:inv.id}:{}),kind:inv.kind,matchId:inv.matchId,status:inv.status,
      remainingMs:Math.max(0,inv.expires-this.clock),
      seats:inv.seats.map((p,i)=>({...seatView(this.room,p,inv.builds[i]),accepted:inv.accepted.has(p.id)}))};
  }
}
