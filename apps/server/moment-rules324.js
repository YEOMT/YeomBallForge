// The official simulation has already settled the tick. This observer never
// emits, rolls, or retains live bodies. Keep one candidate per official bout.
import {actualDamage,actualHit} from '../../packages/sim/moments324.js';

export const rules=new Map([
  ['H01',{base:100,title:'2아웃 2스트라이크, 끝내기 홈런'}],
  ['H02',{base:98,title:'혼자 남아 둘을 잡았다'}],
  ['H03',{base:96,title:'HP 5%의 역전'}],
  ['H04',{base:94,title:'세 번째 골, 경기 종료'}],
  ['H05',{base:92,title:'끝내기 홈런'}],
  ['H06',{base:90,title:'폭발 직전 전달'}],
  ['H07',{base:88,title:'15번째 재료는 당신입니다'}],
  ['H08',{base:86,title:'황금회전 강타'}],
  ['H09',{base:84,title:'잭팟으로 뒤집기'}],
  ['H10',{base:82,title:'그림자 속 포식'}],
  ['H11',{base:80,title:'번개 감옥'}],
  ['H12',{base:78,title:'만개 후 첫 격파'}],
  ['H13',{base:76,title:'최대 진폭 강타'}],
  ['H14',{base:74,title:'마지막 일섬'}],
  ['H15',{base:72,title:'강력한 한 방'}],
  ['H16',{base:70,title:'세 번째 골, 한 명 탈락'}],
  ['H17',{base:65,title:'한 방에 승부 결정'}],
  ['H18',{base:40,title:'결승의 마지막 한 방'}],
]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
export const orderMoments=(x,y)=>y.score-x.score||y.base-x.base||x.order-y.order||
  x.tick-y.tick||cmp(x.key,y.key)||cmp(x.eventId,y.eventId)||cmp(x.ruleId,y.ruleId);
const team=b=>b.teamId??b.id;
const living=b=>b.alive!==false&&b.hp>0;
const fraction=(a,b,ally)=>{
  let hp=0,max=0;
  for(const x of a.balls)if(living(x)&&((team(x)===team(b))===ally)){hp+=x.hp;max+=x.maxHp;}
  return max?hp/max:0;
};
const wins=(a,b)=>a.done&&a.outcome&&!a.outcome.draw&&
  (a.duo?a.outcome.winnerTeamId===b.teamId:a.outcome.winnerId===b.id);
const banned=new Set(['self','risk','self-bomb','ally-bomb','pressure','three-outs','forfeit']);
const passive=new Set(['poison','burn','bleed','spore-poison','wallslam','golden-goal']);
export function createObserver(meta){
  const players=new Map();
  const state=id=>{
    if(!players.has(id))players.set(id,{});
    return players.get(id);
  };
  let seen=-1,best=null;
  function consider(ruleId,e,who=e.sourceId){
    const {base,title}=rules.get(ruleId);
    const candidate={...meta,ruleId,base,title,score:base+(meta.final?3:meta.finals?1:0),
      tick:e.tick,eventId:e.eventId,actor:who,target:e.targetId};
    if(!best||orderMoments(candidate,best)<0)best=candidate;
  }
  function step(a){
    if(a.tick<=seen)return;
    seen=a.tick;
    const ids=new Set(),skills=[],hits=[],kills=[];
    // Collect first. A display event can precede or follow the physical impact.
    for(const e of a.tickEvents){
      if(e.tick!==a.tick||!e.eventId||ids.has(e.eventId))continue;
      ids.add(e.eventId);
      if(e.type==='skill')skills.push(e);
      if(e.type==='hit'&&actualDamage(e)>0&&e.attackId)hits.push(e);
      if(e.type==='ko'&&e.lethalAttackId&&!banned.has(e.cause))kills.push(e);
    }
    for(const e of skills){
      const b=a.index.get(e.sourceId);
      if(!b)continue;
      const s=state(b.id);
      switch(e.kind){
        case 'baseball-swing':
          s.homer=e.result==='홈런'?{at:a.tick,clutch:s.strikes===2&&s.outs===2}:null;
          s.strikes=e.s;s.outs=e.o;break;
        case 'tag-pass':s.pass={id:e.bombId,to:e.holderId,by:e.fromId,at:a.tick};break;
        case 'pantry-complete':if(e.count===14)s.full=a.tick;break;
        case 'slot-paid':
          if(e.grade==='jackpot')s.jackpot=s.behind?b.sig?.state.v315.jackpotUntil:0;
          break;
        case 'storm-closed':s.surge=e.surge?b.sig?.state.v323.cast?.last+9:0;break;
        case 'eclosion-open':s.open=a.tick;break;
        case 'pendulum-max':s.peak=a.tick+e.duration;break;
        case 'golden-goal':{
          if(b.classId!=='sig_golden'||e.goals!==3)break;
          if(!a.duo){
            if(wins(a,b)&&a.outcome.reason==='golden_goal')consider('H04',e);
          }else{
            const out=a.tickEvents.find(t=>t.type==='elimination'&&t.kind==='golden_out'&&t.sourceId===b.id);
            if(!out)break;
            if(wins(a,b)&&a.outcome.reason==='ko'&&!a.balls.some(x=>living(x)&&team(x)!==team(b)))
              consider('H04',out);
            else if(!a.done)consider('H16',out);
          }
          break;
        }
      }
    }
    for(const k of kills){
      const b=a.index.get(k.sourceId),t=a.index.get(k.targetId);
      if(!b||!t||team(b)===team(t)||k.killedById!==b.id||t.hp>0)continue;
      const list=hits.filter(h=>h.sourceId===b.id&&h.targetId===t.id&&
        h.attackId===k.lethalAttackId&&h.kind===k.lethalKind);
      if(!list.length||banned.has(k.lethalKind))continue;
      // Selection in the engine uses the largest packet, never the sum.
      const h=list.reduce((x,y)=>actualDamage(y)>actualDamage(x)?y:x);
      const detail=actualHit(h)??{},s=state(b.id),tick=a.tick;
      const direct=!passive.has(h.kind)&&h.impactKind!=='dot'&&detail.channel!=='dot'&&!h.wallContact;
      const last=wins(a,b)&&a.outcome.reason==='ko'&&direct&&
        !a.balls.some(x=>living(x)&&team(x)!==team(b));
      const linked=kind=>skills.some(q=>q.kind===kind&&q.sourceId===b.id&&
        q.rootAttackId&&(q.rootAttackId===h.attackId||q.rootAttackId===h.rootAttackId));
      if(last&&b.classId==='sig_baseball'&&h.kind==='baseball-homer'&&s.homer?.at===tick){
        consider(s.homer.clutch?'H01':'H05',h);
      }
      if(s.solo&&s.solo.delete(t.id)&&!s.solo.size&&last&&living(b))consider('H02',h);
      if(last&&s.low&&living(b))consider('H03',h);
      if(b.classId==='sig_tagbomb'&&h.kind==='tag-blast'&&s.pass?.id&&s.pass.id===(detail.bombId??h.bombId)&&
         s.pass.to===t.id&&tick-s.pass.at<=30&&skills.some(q=>q.kind==='tag-detonate'&&
         q.sourceId===b.id&&q.bombId===s.pass.id&&q.holderId===t.id&&!q.friendly)){
        const sender=a.index.get(s.pass.by);
        if(sender&&team(sender)!==team(t))consider('H06',h,sender.id);
      }
      if(b.classId==='sig_daldong'&&s.full!=null&&tick-s.full<=300&&linked('pantry-smash')&&direct)consider('H07',h);
      if(b.classId==='sig_golden_spin'&&h.kind==='body'&&linked('phi-impact'))consider('H08',h);
      if(last&&b.classId==='sig_slot'&&s.jackpot>tick)consider('H09',h);
      if(b.classId==='sig_blackfang'&&h.kind==='fang-devour')consider('H10',h);
      if(b.classId==='sig_stormcloud'&&s.surge===tick&&h.kind==='storm-surge'&&
        skills.some(x=>x.kind==='storm-surge'&&x.sourceId===b.id))consider('H11',h);
      if(b.classId==='sig_eclosion'&&s.open!=null&&!s.first&&['body','eclosion-cut'].includes(h.kind)){
        s.first=true;consider('H12',h);
      }
      if(b.classId==='sig_pendulum'&&tick<s.peak&&linked('pendulum-smash')&&
        ['body','pendulum311-apex'].includes(h.kind))consider('H13',h);
      if(last&&b.classId==='sig_iai'&&h.kind==='iai-flash')consider('H14',h);
      if(direct&&actualDamage(h)>=t.maxHp*.25)consider('H15',h);
      if(last&&actualDamage(h)>=t.maxHp*.15)consider('H17',h);
      if(last&&meta.final)consider('H18',h);
    }
    // Ratios are measured after simultaneous damage. Only a later step can
    // complete a comeback. Read the pre-swing scoreboard, never infer it.
    if(!a.done)for(const b of a.balls)if(living(b)){
      const s=state(b.id);
      if(b.classId==='sig_baseball'){
        const f=b.sig?.state.v323;
        if(f?.s!=null){s.strikes=f.s;s.outs=f.o;}
      }
      if(b.classId==='sig_slot')s.behind=fraction(a,b,true)<fraction(a,b,false);
      if(a.duo&&a.balls.some(x=>x!==b&&team(b)===team(x)&&living(x)))continue;
      if(a.duo&&!s.solo&&a.balls.filter(living).length===3)
        s.solo=new Set(a.balls.filter(x=>living(x)&&x!==b).map(x=>x.id));
      if(b.hp<=.05*b.maxHp&&fraction(a,b,false)>=.30)s.low=true;
    }
  }
  return {step,best:()=>best};
}
