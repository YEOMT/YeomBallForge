import {signatureReady} from '../content/signature-build.js';
import {randomStream} from './random.js';
import {closeDomain,partitionZones} from './signature-domains.js';
import {dispatch} from './signature-expansion.js';
import {endArmor} from './unstoppable-v393.js';
import {forgetRival314} from './four314.js';

export const DUO_SIDE=260;
const distance=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2;
export const allied=(b,t)=>!!b?.teamId&&b.teamId===t?.teamId;
export const hostile=(b,t)=>!!t?.alive&&t!==b&&!allied(b,t);
export const aliveEnemies=b=>b.foes.filter(t=>t.alive&&!t.submerged323);
export function nearestEnemy(b,p=b){
  const [x,y]=b.foes;
  if(!x.alive||x.submerged323)return y.alive&&!y.submerged323?y:null;
  if(!y.alive||y.submerged323)return x;
  return distance(p,x)<=distance(p,y)?x:y;
}
export function initDuo(a,builds){
  if(builds.length!==4||builds.some((b,i)=>!signatureReady(b)||!b.id||
    (b.teamId!=null&&b.teamId!==(i<2?'A':'B'))))throw Error('듀오는 출전 가능한 시그니처 2명씩 두 팀이 필요합니다.');
  const {width:w,balls}=a;
  if(!Number.isInteger(w)||w<=244||w>=272||w!==a.height)throw Error('듀오 전장 크기가 잘못되었습니다.');
  const roll=randomStream(a.seed+':duo-start');
  const angle=[.34+roll()*.39,-.17-roll()*.48];
  for(const [i,b] of balls.entries()){
    const teamId=i<2?'A':'B',slot=teamId+((i%2)+1);
    const x=w*(i<2?.2:.8),y=i%2?w-72:72;
    const theta=i<2?angle[i]:Math.PI-angle[i-2];
    Object.assign(b,{teamId,slot,seat:i,x,y,px:x,py:y,heading:theta,
      vx:b.cl.speed*Math.cos(theta),vy:b.cl.speed*Math.sin(theta),
      totalGoals:0,goalEliminations:0,elimination:null});
    if(balls.slice(0,i).some(t=>distance(b,t)<(b.r+t.r)**2))throw Error('시작 위치 중복');
  }
  a.duo={pairs:[],walls:[],goals:[],trailing:null,
    tie:randomStream(a.seed+':duo-draw')()<.5?'A':'B'};
  for(const b of balls){
    b.foes=balls.filter(t=>!allied(b,t)).sort((x,y)=>x.tie-y.tie);
    for(let j=b.seat+1;j<4;j++){
      const t=balls[j];
      a.duo.pairs.push({b,t,i:b.seat,j,order:a.duo.pairs.length,touching:false,raw:-Infinity,boostAt:-Infinity,contacts:[]});
    }
  }
}

// Event handling temporarily binds the actual contact, victim or attacker.
// The tracking target at the start of the tick stays stable for windups.
export function selectTargets(a){
  for(const b of a.balls){
    if(!b.alive)continue;
    const s=b.sig,q=s.state,f=q.v315,old=s.enemy;
    if(!old?.alive){
      if(b.classId==='bolt'&&b.charge){b.charge=0;b.next=a.tick+1;}
      if(b.classId==='sig_potential')f.warnUntil=0;
      if(b.classId==='sig_daesong')Object.assign(f,{phase:'wait',end:a.tick+20,repeatAt:0});
      q.fangAim=null;
    }
    const priority=b.grip?.target===b?b.grip.owner:b.grip?.target??q.offer?.target??q.punch39?.target;
    if(priority?.alive&&!priority.submerged323){s.enemy=priority;continue;}
    const target=nearestEnemy(b);
    if(!target){if(!old?.alive)s.enemy=b.foes.find(o=>o.alive)??old;continue;}
    const locked=q.fangAim||q.spinAim||b.state.portalExit||b.charge&&['bolt','beam'].includes(b.classId)||
      b.classId==='sig_daesong'&&f.phase!=='wait'||b.classId==='sig_potential'&&f.warnUntil;
    // Once a tell is visible, keep its original target even if another
    // enemy crosses the path. Range loss before a tell can trigger a scan.
    const range=b.classId==='sig_vampire'?b.cl.fang.range+(s.public.augmentPicks[6]==='a'?6:0):
      b.classId==='sig_daesong'?(9+(s.public.augmentPicks[6]==='c'))*b.r:b.cl.range;
    const lost=range&&old?.alive&&distance(b,old)>range*range&&distance(b,target)<=range*range;
    if(!old?.alive||old.submerged323||(!locked&&(lost||b.classId==='sig_potential'||a.tick%12===0&&
      distance(b,target)<distance(b,old)*.85**2)))s.enemy=target;
  }
}

export function detachDuo(a,b,m,cause){
  if(!b.alive)return;
  b.alive=false;b.elimTick=a.tick;b.elimination=cause;
  const killer=a.index.get(b.killedById);
  m.emit(a,'elimination',cause,killer,b,b.x,b.y,{slot:b.slot});
  if(b.armor)endArmor(a,b);
  if(b.phiSpin)delete b.phiSpin;
  closeDomain(a,b,m,'ko');
  if(b.grip)dispatch(b.grip.owner,'end',null,b.grip.target);
  dispatch(b,'end');
  b.sig.queue.length=0;
  b.dots.clear();b.wallHit=b.delayed=b.tether=null;
  a.objects=a.objects.filter(o=>o.owner!==b);
  a.sig.objects=a.sig.objects.filter(o=>o.owner!==b);
  for(const o of a.heroProxies??[])if(o.owner===b)o.active=false;
  for(const t of a.balls){
    for(const [k,d] of t.dots)if(d.owner===b)t.dots.delete(k);
    if(t.wallHit?.source===b)t.wallHit=null;
    if(t.delayed?.target===b)t.delayed=null;
    if(t.tether?.target===b)t.tether=null;
    const q=t.sig.state;
    if(t.alive&&q.v321&&!allied(t,b))dispatch(t,'detach',b,b);
    if(t.disarm321?.judge===b)delete t.disarm321;
    if(t.sentence321?.judge===b)delete t.sentence321;
    t.state.link317?.delete(b.id);
    if(t.state.portalExit?.targetId===b.id)t.state.portalExit=null;
    for(const wave of q.current311?.cast?.streams??[])wave.outIds?.delete(b.id);
    if(q.v314?.stamp?.targetId===b.id)q.v314.stamp=null;
    if(q.v314?.contact===b)q.v314.contact=null;
    if(q.pantry?.markId===b.id)q.pantry.markId=t.foes.find(o=>o.alive&&o.hp>0)?.id;
    if(t.classId==='sig_fencing')forgetRival314(q.v314,b.id);
    if(q.shadow?.episodes)delete q.shadow.episodes[b.seat];
    if(q.punch39?.target===b)q.punch39=null;
    if(q.offer?.target===b)q.offer=null;
    if(q.rider?.target===b)q.rider=null;
    if(q.v315?.windup?.targetId===b.id)dispatch(t,'post',null,b);
    if(q.v315?.shot?.targetId===b.id)q.v315.shot=null;
    if(q.echo?.target===b)q.echo=null;
    if(t.heroControl?.ownerId===b.id)t.heroControl.until=a.tick;
  }
}

// Contact-time precedence within a movement step. Exact ties are resolved
// from the same set of pre-impact survivors, including opposite goal-outs.
export function resolveGoals(a,m){
  const list=a.duo.goals;
  if(!list.length)return;
  list.sort((x,y)=>x.time-y.time||x.b.tie-y.b.tie);
  for(let i=0;i<list.length;){
    let end=i+1;
    while(end<list.length&&list[end].time-list[i].time<=1e-10)end++;
    const eliminated=[];
    for(;i<end;i++){
      const {b,t,score}=list[i];
      if(!b.alive||!t.alive)continue;
      score();
      if(b.sig.state.v315.goals===0){
        t.killedById=b.id;t.killedByName=b.name;t.cause='golden_out';
        b.kills++;b.goalEliminations++;eliminated.push(t);
      }
    }
    for(const t of eliminated)detachDuo(a,t,m,'golden_out');
  }
  list.length=0;
}
export function settleDuo(a,m){
  let left=0,right=0,removed=false;
  for(const b of a.balls)if(b.alive){
    if(b.hp<=0){detachDuo(a,b,m,'ko');removed=true;continue;}
    if(b.teamId==='A')left++;else right++;
  }
  if(removed)partitionZones(a);
  if(left+right===3)a.duo.trailing=left===1?'A':'B';
  return !left||!right;
}
export function resultFields(b){
  return {teamId:b.teamId,slot:b.slot,elimination:b.elimination,elimTick:b.elimTick,
    cycleGoals:b.classId==='sig_golden'?b.sig.state.v315.goals:0,
    totalGoals:b.totalGoals,goalEliminations:b.goalEliminations};
}
export function decideDuo(a){
  const teams={};
  for(const teamId of ['A','B']){
    const team=a.balls.filter(b=>b.teamId===teamId);
    teams[teamId]={alive:team.filter(b=>b.alive).length,
      hpRatio:team.reduce((s,b)=>s+(b.alive?b.hp/b.initialMaxHp:0),0),
      effectiveDamage:team.reduce((s,b)=>s+b.damage,0)};
  }
  const tieRule=['alive','hpRatio','effectiveDamage'].find(k=>Math.abs(teams.A[k]-teams.B[k])>1e-10)??'seeded_order';
  const winnerTeamId=tieRule==='seeded_order'?a.duo.tie:teams.A[tieRule]>teams.B[tieRule]?'A':'B';
  const reason=!teams.A.alive&&!teams.B.alive?'decision_double_ko':
    !teams.A.alive||!teams.B.alive?'ko':'decision_time';
  const winners=a.balls.filter(b=>b.teamId===winnerTeamId);
  const winnerId=(winners.find(b=>b.alive)??winners[0]).id;
  const comeback=reason==='ko'&&a.duo.trailing===winnerTeamId;
  for(const b of a.balls)b.rank=b.teamId===winnerTeamId?1:2;
  const label={alive:'생존 인원',hpRatio:'잔여 체력 비율',effectiveDamage:'실제 피해량',seeded_order:'경기 전 추첨'};
  a.reason=reason==='ko'?(comeback?'혼자서 역전!':'상대 전원 탈락'):
    (reason==='decision_time'?'제한 시간':'동시 탈락')+' · '+label[tieRule];
  a.outcome={matchId:a.id,mode:'duo',winnerTeamId,winnerId,draw:false,reason,tieRule,
    decisionTick:a.tick,comeback,teams,goals:Object.fromEntries(a.balls.map(b=>[b.id,b.totalGoals])),
    players:a.balls.map(b=>({id:b.id,alive:b.alive,hp:b.hp,maxHp:b.maxHp,kills:b.kills,...resultFields(b)}))};
}
