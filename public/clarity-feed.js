import {damageGroups,damageNumber,impactCategory} from './combat-feedback.js';
import {readoutTiming as timing,addDamage,digits,themeFor} from './clarity-themes.js';
import {flightDuration,readableOpacity,FOLLOWTHROUGH} from './impact-followthrough.js';

const ms=ticks=>ticks*1000/60;
const order=(a,b)=>b.priority-a.priority||Number(b.first)-Number(a.first)||a.seq-b.seq;
const byImportance=(a,b)=>Number(b.finishing)-Number(a.finishing)||Number(b.kind==='wallslam')-Number(a.kind==='wallslam')||
  Number(a.label.dot)-Number(b.label.dot)||Number(b.label.critical)-Number(a.label.critical)||
  Number(b.label.large)-Number(a.label.large)||b.lastTick-a.lastTick||b.damage-a.damage;
const supportAmount=e=>e.type==='block'?e.blocked:e.type==='heal'?e.healing:0;

// KO is a settled result. A signature's decisive flag can simply mean that
// its root hit its damage cap. In a simultaneous KO, keep the winner intact.
function lethalSeqs(events,winner){
  const result=new Set();
  for(const ko of events){
    if(ko.type!=='ko'||ko.targetId===winner||(winner&&ko.sourceId!==winner))continue;
    const hit=events.filter(e=>e.type==='hit'&&e.damage>0&&e.sourceId===ko.sourceId&&e.targetId===ko.targetId&&
      (!ko.lethalAttackId||ko.lethalAttackId===e.attackId)&&(!ko.lethalKind||ko.lethalKind===e.kind))
      .sort((a,b)=>b.damage-a.damage)[0];
    if(hit)result.add(hit.seq);
  }
  return result;
}

// The resolver is injected from packages/sim/attack-names.js, shared with the
// server's results and replay ledger. The only clock here is the combat tick.
export class ClarityFeed{
  constructor(frame,names){
    this.names=names;this.builds=names.lockedBuilds(frame);
    this.id=frame.id;this.seq=-1;
    this.revision=frame.abilityRevision;
    this.markers=new Map();
    // DUO labels belong to its outside health panel, including in replays.
    this.duo=frame.mode==='duo';
    if(!this.duo&&frame.balls.length===2&&frame.balls[0].classId===frame.balls[1].classId){
      this.markers.set(frame.balls[0].id,'●');this.markers.set(frame.balls[1].id,'◆');
    }
    this.casts=new Map();this.seen=new Set();this.shown=new Set();
    this.totals=new Map();this.receipts=new Map();this.support=new Map();
    this.groups=new Map();this.flights=new Set();this.unknown=new Set();
    this.visibleFlights=new Set();this.retiringFlights=new Map();
  }
  accept(frame){
    const fresh=(frame.events||[]).filter(e=>e.seq>this.seq&&e.tick<=(frame.readoutTick??frame.tick)).sort((a,b)=>a.seq-b.seq);
    for(let i=0;i<fresh.length;){
      const tick=fresh[i].tick,events=[];
      while(i<fresh.length&&fresh[i].tick===tick){
        const e=fresh[i++];
        if(e.seq>this.seq){events.push(e);this.seq=e.seq;}
      }
      this.ingest(events,tick,frame);
    }
    this.expire(frame.readoutTick??frame.tick);
  }
  expire(tick){
    for(const [id,e] of this.casts)if(ms(tick-e.tick)>=e.duration)this.casts.delete(id);
    for(const [id,e] of this.receipts)if(ms(tick-e.tick)>=timing.receiptMs)this.receipts.delete(id);
    for(const [id,e] of this.support)if(ms(tick-e.tick)>=timing.flightMs)this.support.delete(id);
    for(const [id,e] of this.totals)if(tick-e.tick>240)this.totals.delete(id);
    for(const [id,e] of this.groups)if(tick-e.tick>timing.burstMaxTickDelta)this.groups.delete(id);
    for(const e of this.flights)if(ms(tick-e.lastTick)>=flightDuration(true,this.revision))this.flights.delete(e);
    for(const [group,at] of this.retiringFlights)if(ms(tick-at)>=FOLLOWTHROUGH.retireMs)this.retiringFlights.delete(group);
  }
  ingest(events,tick,frame){
    this.expire(tick);
    const candidates=[],hits=[],lethal=lethalSeqs(events,frame.outcome?.winnerId);
    const {resolveCast,attackName,attackKey,castIdentity}=this.names;
    for(const e of events){
      const {sourceId,targetId}=e;
      const sourceClassId=this.builds.find(b=>b.id===sourceId)?.classId;
      const cast=resolveCast(e,this.builds);
      if(cast){
        const instance=castIdentity(e,this.builds);
        if(!this.seen.has(instance)){
          this.seen.add(instance);
          candidates.push({...cast,sourceId,tick,seq:e.seq,theme:themeFor(sourceClassId),
            first:!this.shown.has(sourceId+'/'+cast.key)});
        }
      }
      const support=supportAmount(e);
      if(Number.isFinite(support)&&support>0){
        const id=sourceId+'/'+e.type,old=this.support.get(id);
        const sum=addDamage(old&&tick-old.start<=timing.burstMaxTickDelta?old.sum:0,support);
        this.support.set(id,{sourceId,type:e.type,sum,tick,start:sum===support?tick:old.start});
      }
      if(!['hit','part-hit'].includes(e.type)||!Number.isFinite(e.damage)||e.damage<=0)continue;
      const finishing=lethal.has(e.seq),skillKey=attackKey(e,this.builds);
      const initialMaxHp=e.initialMaxHp||frame.balls.find(b=>b.id===targetId)?.maxHp||300;
      hits.push({...e,skillKey,sourceClassId,initialMaxHp,finishing});
      if(e.type!=='hit')continue;
      const name=attackName(e,this.builds);
      if(name==='기타 피해'||!this.names.knownAbility(e,this.builds))this.unknown.add(skillKey);
      const phase=this.revision>=7?JSON.stringify([impactCategory(e)==='wallslam',impactCategory(e)==='dot',
        !!e.reflected,e.critical===true&&!!e.criticalReason?.trim(),finishing]):'';
      const id=castIdentity(e,this.builds)+'/'+targetId+phase;
      const prior=this.totals.get(id);
      const periodic=e.domainId===skillKey||e.kind==='shadow'||impactCategory(e)==='dot';
      const old=(this.revision>=7||periodic)&&prior&&tick-prior.start>timing.burstMaxTickDelta?null:prior;
      const damage=addDamage(old?.damage??0,e.damage),count=(old?.count??0)+1;
      const receipt={name,damage,count,id,start:old?.start??tick,tick,sourceId,targetId,
        theme:themeFor(sourceClassId),large:damage/initialMaxHp>=.04,heavy:damage/initialMaxHp>=.09,
        finishing:finishing||!!old?.finishing,
        text:[name,digits(damage,this.revision)].filter(Boolean).join(' ')+(count>1?' · '+count+'타':'')};
      this.totals.set(id,receipt);
      if(!digits(damage,this.revision)&&!finishing)continue;
      const last=this.receipts.get(sourceId);
      if(!last||last.id===id||receipt.finishing||
        (!last.finishing&&(!last.large||receipt.large)&&(!last.heavy||receipt.heavy)))this.receipts.set(sourceId,receipt);
    }
    const settled=new Set();
    for(const candidate of candidates.sort(order)){
      const {sourceId,priority,key}=candidate,old=this.casts.get(sourceId);
      if(settled.has(sourceId)||old&&priority<=old.priority&&
        (old.priority>=4||ms(tick-old.tick)<timing.castGapMs))continue;
      if(!old&&this.casts.size>=2)continue;
      this.casts.set(sourceId,candidate);settled.add(sourceId);this.shown.add(sourceId+'/'+key);
    }
    for(const group of damageGroups(hits,{abilityRevision:this.revision,groups:this.groups}))this.flights.add(group);
  }
  view(tick,width){
    const flights=[],casts=[],counts=new Map();
    for(const group of this.flights){
      const label=damageNumber(group,{abilityRevision:this.revision,width});
      if(!label)continue;
      const duration=flightDuration(label.large,this.revision);
      const age=ms(tick-group.lastTick);
      if(age<duration&&age>=0)flights.push({...group,label,age,duration,group});
    }
    for(const cast of this.casts.values()){
      const age=ms(tick-cast.tick);
      if(age<cast.duration&&age>=0)casts.push({...cast,age,group:cast});
    }
    const selected=flights.sort(byImportance).filter(e=>{
        const count=counts.get(e.targetId)||0;
        counts.set(e.targetId,count+1);return count<timing.damageMaxPerTarget;
      }).slice(0,4);
    if(this.revision>=8){
      const next=new Set(selected.map(e=>e.group));
      for(const group of this.visibleFlights)if(!next.has(group)&&this.flights.has(group)&&!this.retiringFlights.has(group))
        this.retiringFlights.set(group,tick);
      this.visibleFlights=next;
      // One outgoing label per fighter may finish fading while the two
      // current labels stay readable. The queue remains bounded at six.
      const exiting=new Set();
      for(const e of flights){
        const at=this.retiringFlights.get(e.group);
        if(at==null||next.has(e.group)||exiting.has(e.targetId))continue;
        const opacity=readableOpacity(e.age,e.duration)*(1-Math.min(1,ms(tick-at)/FOLLOWTHROUGH.retireMs));
        if(opacity>0){selected.push({...e,opacity,retiring:true});exiting.add(e.targetId);}
      }
      for(const e of selected)if(e.opacity==null)e.opacity=readableOpacity(e.age,e.duration);
    }
    return {duo:this.duo,revision:this.revision,markers:this.markers,casts:casts.sort(order),receipts:this.receipts,support:this.support,
      fallback:new Map(),flights:selected};
  }
}
