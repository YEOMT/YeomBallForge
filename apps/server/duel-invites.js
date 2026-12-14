import {randomUUID} from 'node:crypto';
import {ensure} from '../../packages/protocol/index.js';
import {signatureRef} from '../../packages/content/signature-build.js';

export const INVITES=Object.freeze({ttl:15000,wait:45000,limit:15,window:60000,maxSends:3,declined:20000});
const expired='이미 처리되었거나 만료된 도전장입니다.';
const changed='출전 공이 바뀌어 도전을 취소했어요.';
const disconnected='연결이 끊겨 도전을 취소했어요.';
const ref=p=>signatureRef(p.inventory.slots[p.inventory.battleSlotId]);

// Only the two participants receive the id. No mutable builds or tokens travel
// in an invitation. Approved pairs stay outside the automatic matching pool.
export class DuelInvites {
  constructor(league){
    this.league=league;
    this.entries=new Map();
    this.byPlayer=new Map();
    this.sent=new Map();
    this.declined=new Map();
    this.notices=new Map();
    this.dirty=new Set();
    this.approved=new Set(); // FIFO by consent time
  }
  get clock(){return this.league.clockMs;}
  has(p){return this.byPlayer.has(p.id);}
  get pending(){return this.entries.size-this.approved.size;}
  notify(inv){
    this.league.version++;
    for(const p of [inv.from,inv.to,this.league.room.teacher])this.dirty.add(p.id);
  }
  finish(inv,message){
    if(!this.entries.delete(inv.id))return;
    this.approved.delete(inv);
    for(const p of [inv.from,inv.to]){
      this.byPlayer.delete(p.id);
      if(message)this.notices.set(p.id,{message,until:this.clock+5000});
    }
    this.notify(inv);
  }
  disconnect(p){
    const inv=this.byPlayer.get(p.id);
    if(inv)this.finish(inv,disconnected);
  }
  end(){
    for(const inv of this.entries.values())this.finish(inv,'리그가 마감되어 도전을 취소했어요.');
    this.declined.clear();this.sent.clear();
  }
  cooldown(p,target){
    return Math.max(0,(this.declined.get(p.id)?.get(target.id)??0)-this.clock);
  }
  send(from,msg){
    const r=this.league,to=r.room.students.get(msg.targetId);
    ensure(to&&to!==from,'다른 참가자를 선택하세요.');
    for(const p of [from,to]){
      const status=r.availability(p);
      ensure(status.available,status.reason+' · 잠시 뒤 다시 신청하세요.');
    }
    ensure(this.entries.size<INVITES.limit,'도전장이 가득 찼어요. 잠시 뒤 다시 신청하세요.');
    ensure(!this.cooldown(from,to),'거절 후 20초가 지나면 다시 신청할 수 있어요.');
    const since=(this.sent.get(from.id)??[]).filter(at=>this.clock-at<INVITES.window);
    ensure(since.length<INVITES.maxSends,'도전 신청은 1분에 3번까지 가능해요.');
    const own=ref(from);
    ensure(own.slotId===msg.slotId&&own.instanceId===msg.instanceId&&own.buildRevision===msg.buildRevision&&
      (!r.signature||own.generation===msg.generation),'출전 공이 변경되었습니다. 다시 확인하세요.');
    const inv={id:randomUUID(),runId:r.room.runId,from,to,builds:[own,ref(to)],createdAt:this.clock,
      epochs:[from.epoch,to.epoch],expires:this.clock+INVITES.ttl};
    this.sent.set(from.id,[...since,this.clock]);
    this.entries.set(inv.id,inv);
    for(const p of [from,to]){this.byPlayer.set(p.id,inv);this.notices.delete(p.id);}
    this.notify(inv);
    return {inviteId:inv.id,status:'pending',expiresAtClockMs:inv.expires};
  }
  invalid(inv){
    const r=this.league;
    if(inv.runId!==r.room.runId||r.room.phase!=='ACTIVE'||this.clock>=r.endAt)return '리그가 마감됐어요.';
    if(this.clock>=inv.expires)return this.approved.has(inv)?'전장 대기 시간이 끝났어요.':'도전장 시간이 끝났어요.';
    for(const [i,p] of [inv.from,inv.to].entries()){
      if(r.room.students.get(p.id)!==p||p.epoch!==inv.epochs[i]||p.socket?.readyState!==1)return disconnected;
      if(!r.availability(p,true).available)return changed;
      const saved=inv.builds[i],current=ref(p);
      if(Object.keys(saved).some(k=>saved[k]!==current[k]))return changed;
    }
    return null;
  }
  check(){
    for(const inv of this.entries.values()){
      const why=this.invalid(inv);
      if(why)this.finish(inv,why);
    }
  }
  decide(p,msg){
    const inv=this.byPlayer.get(p.id),cancel=msg.type==='challengeCancel';
    ensure(inv&&inv.id===msg.inviteId&&!this.approved.has(inv)&&p===(cancel?inv.from:inv.to),expired);
    if(!cancel)ensure(typeof msg.accept==='boolean','수락 또는 거절을 선택하세요.');
    const why=this.invalid(inv);
    if(why){this.finish(inv,why);ensure(false,why);}
    if(cancel||!msg.accept){
      if(!cancel){
        const limits=this.declined.get(inv.from.id)??new Map();
        limits.set(inv.to.id,this.clock+INVITES.declined);
        this.declined.set(inv.from.id,limits);
      }
      this.finish(inv,cancel?'보낸 사람이 도전을 취소했어요.':'도전장을 거절했어요.');
      return {status:cancel?'cancelled':'declined'};
    }
    this.approved.add(inv);
    inv.expires=this.clock+INVITES.wait;
    this.notify(inv);
    this.startApproved();
    return p.currentMatch?{status:'playing',matchId:p.currentMatch}:{status:'accepted'};
  }
  startApproved(){
    const r=this.league;
    if(r.room.paused||r.room.phase!=='ACTIVE'||this.clock>=r.endAt)return;
    for(const inv of this.approved){
      const why=this.invalid(inv);
      if(why){this.finish(inv,why);continue;}
      if(!r.makeRoomForMatch())break;
      // Synchronous commit. Neither participant was queued or locked before this point.
      this.finish(inv);
      for(const [i,p] of [inv.from,inv.to].entries()){
        const b=inv.builds[i];
        r.queue(p,b.slotId,b.instanceId,b.buildRevision);
      }
      r.startMatch(inv.from,inv.to,'challenge');
    }
  }
  privateState(p){
    const inv=this.byPlayer.get(p.id);
    if(!inv){
      const notice=this.notices.get(p.id);
      return notice?.until>this.clock?{challengeNotice:notice.message}:{};
    }
    const incoming=p===inv.to,other=incoming?inv.from:inv.to;
    const b=other.inventory.slots[other.inventory.battleSlotId];
    return {[incoming?'incomingChallenge':'outgoingChallenge']:{
      inviteId:inv.id,status:this.approved.has(inv)?'accepted':'pending',expiresAtClockMs:inv.expires,
      opponent:{id:other.id,name:other.name,classId:b.classId,level:b.level,...(b.prestige?{prestige:b.prestige}:{}),ballName:b.ballName}
    }};
  }
}
