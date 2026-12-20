import {randomStream} from './random.js';
import {isMotionFrozen} from './hero-contracts.js';
import {untouchable} from './signature-grab39.js';
import {deniesMotion} from './unstoppable-v393.js';
import {DECISION_EPSILON} from './knockout.js';

const walls=['left','top','right','bottom'];
const vertical=wall=>wall==='left'||wall==='right';
const state=c=>c.s.state.v315;
const alive=b=>b.alive&&b.hp>0;
// A late constraint repair can happen after an adapter's post callback. A
// live shot must still see that change at the start of the following tick.
const displaced=(c,b,from=c.tick)=>b.teleportedAt>=from||b.correctedAt>=from||b.forcedUntil>=from;
const relocated=(c,shot)=>displaced(c,c.b,shot.at)||displaced(c,c.a.index.get(shot.targetId),shot.at)||c.a.sig.grip39||c.b.grip||c.a.index.get(shot.targetId)?.grip;

function place(c){
  const f=state(c),{a,b,t,p}=c;
  const other=t.classId==='sig_golden'&&t.sig.state.v315?.goal.wall;
  const choices=walls.filter(w=>w!==other&&w!==f.goal?.wall);
  const wall=choices[Math.floor(f.random()*choices.length)];
  const span=vertical(wall)?a.height:a.width;
  const width=span*(.28+.02*(p(6)==='b')+.02*(p(12)==='b'));
  // Reserve room for the widest legal net, including a future domain/ultimate.
  const edge=b.r+span*.25;
  const center=edge+f.random()*(span-2*edge);
  f.goal={wall,width,x:vertical(wall)?(wall==='left'?0:a.width):center,
    y:vertical(wall)?center:(wall==='top'?0:a.height)};
}

// Rotate drive and residual kick together. A glancing contact does not get
// replaced with a new homing vector. The original rebound speed is retained.
function steer(t,goal,degrees){
  const angle=Math.atan2(t.vy+t.ky,t.vx+t.kx);
  const delta=Math.atan2(goal.y-t.y,goal.x-t.x)-angle;
  const max=degrees*Math.PI/180;
  const turn=Math.max(-max,Math.min(max,Math.atan2(Math.sin(delta),Math.cos(delta))));
  const x=Math.cos(turn),y=Math.sin(turn);
  [t.vx,t.vy]=[t.vx*x-t.vy*y,t.vx*y+t.vy*x];
  [t.kx,t.ky]=[t.kx*x-t.ky*y,t.kx*y+t.ky*x];
  return angle+turn;
}
function miss(c,why){
  const f=state(c);
  f.retry=.10*(c.p(9)==='c')+.30*(f.shot.ult==='c');
  if(c.p(12)==='c')f.boost=c.tick+36;
  c.note('golden-miss',{rootAttackId:f.shot.id,cancelReason:why});
  f.shot=null;
}
function shoot(c,e){
  const f=state(c),{a,b,t,tick,p}=c;
  if(f.shot&&(!a.duo||f.shot.targetId===t.id))miss(c,'contact');
  if(tick<f.ready||!(e.measuredClosing>0)||displaced(c,b)||displaced(c,t)||
    a.sig.grip39||b.grip||t.grip||isMotionFrozen(a,b)||isMotionFrozen(a,t)||untouchable(t,tick)||
    deniesMotion(a,t,b,'kick')||Math.hypot(t.vx+t.kx,t.vy+t.ky)<1e-8)return;
  const z=c.zone(),ult=c.use();
  const span=vertical(f.goal.wall)?a.height:a.width;
  const goal={...f.goal,width:Math.min(span*.50,f.goal.width+span*(.05*(z==='a')+.10*(ult==='c')))};
  const degrees=Math.min(35,18+3*(p(3)==='b')+3*(p(9)==='b')+4*(p(15)==='b')+4*!!(z&&p(18)==='b'));
  const push=.30+.06*(p(3)==='a')+.08*(p(12)==='a')+.08*(f.goals>=1)+.30*(ult==='a');
  const heading=steer(t,goal,degrees);
  c.kick(t,Math.cos(heading),Math.sin(heading),push*c.J);
  const bonus=.08*(p(6)==='a')+f.retry+.65*(ult==='a')+.14*!!(z&&p(18)==='a')+
    (f.goals>=2?.12+.20*(p(15)==='a'):0);
  const damage=bonus*c.D,r=c.root(damage,e);
  if(e.body){
    const direct=damage*r.scale;
    Object.assign(e.body,{kind:'golden-shot',signatureDirect:direct,signatureLimit:r.bodyAllocated+direct,
      power:e.body.power+direct/b.atk});
  }else if(damage)c.hit(r,'golden-shot',damage,{nx:e.nx,ny:e.ny,x:e.x,y:e.y});
  if(a.duo){
    for(const shooter of t.foes){
      if(shooter.classId!=='sig_golden')continue;
      const other=shooter.sig.state.v315;
      if(other.shot?.targetId===t.id)other.shot=null;
    }
  }
  f.shot={goal,id:r.id,targetId:t.id,at:tick,ult,curve:ult==='b',pass:z==='b',startX:t.x,startY:t.y,
    until:tick+108+12*(p(3)==='c')+18*!!(z&&p(18)==='c')};
  f.ready=tick+90-8*(p(6)==='c');
  f.retry=0;
  c.note('golden-shot',{rootAttackId:r.id,x:e.x,y:e.y,nx:Math.cos(heading),ny:Math.sin(heading),until:f.shot.until});
}
function wallContact(c,e){
  const f=state(c),shot=f.shot,{b,t,tick,p}=c;
  if(!shot||shot.lastWall===tick||shot.at>=tick||shot.targetId!==t.id)return;
  if(tick>=shot.until)return miss(c,'expired');
  if(relocated(c,shot))return miss(c,'relocation');
  shot.lastWall=tick;
  shot.curve=false;
  const g=shot.goal;
  const wall=e.side,along=vertical(wall)?e.cy-g.y:e.cx-g.x;
  if(wall!==g.wall||Math.abs(along)>g.width/2+1e-8){
    if(shot.pass){shot.pass=false;return;}
    return miss(c,'wall');
  }
  f.shot=null;
  if(c.a.duo){
    c.a.duo.goals.push({b,t,time:e.time,score(){
      const prev=c.s.eventTarget;c.s.eventTarget=t;
      try{commitGoal(c,shot,e);}finally{c.s.eventTarget=prev;}
    }});
  }else commitGoal(c,shot,e);
}
function commitGoal(c,shot,e){
  const f=state(c),{b,t,tick,p}=c,g=shot.goal,wall=e.side;
  f.goals++;
  if(c.a.duo)b.totalGoals++;
  f.lastGoal={...g,at:tick,impactX:vertical(wall)?g.x:e.cx,impactY:vertical(wall)?e.cy:g.y};
  c.note('golden-goal',{rootAttackId:shot.id,x:f.lastGoal.impactX,y:f.lastGoal.impactY,goals:f.goals,...(c.a.duo?{totalGoals:b.totalGoals,shotId:shot.id}:{})});
  if(f.goals===3){
    if(c.a.duo){
      f.goals=0;
      f.shield=0;f.shieldUntil=0;
      place(c);
      return;
    }
    // Resolve only after both balls have moved so a mirror match does not
    // depend on iteration order. Do not manufacture a fatal damage packet.
    f.thirdAt=e.time;
    c.a.goldenDecided=true;
    return;
  }
  const amount=(.45+.15*(p(9)==='a')+.55*(shot.ult==='c'))*c.skillUnit;
  const r=c.root(amount);
  c.hit(r,'golden-goal',amount,{x:f.lastGoal.impactX,y:f.lastGoal.impactY});
  if(p(15)==='c'){f.shield=.04*b.maxHp;f.shieldUntil=tick+120;}
  place(c);
}

export function golden315(c,phase,e){
  const {a,b,t,s,tick}=c;
  if(phase==='init'){
    s.state.v315={goals:0,ready:0,shot:null,retry:0,shield:0,random:randomStream(a.seed+':golden:'+b.tie)};
    place(c);
    return;
  }
  const f=state(c);
  if(phase==='end'){f.shot=null;return;}
  if(a.done||!alive(b)||!alive(t))return;
  if(phase==='contact')return shoot(c,e);
  if(phase==='enemy-wall')return wallContact(c,e);
  if(phase!=='before'&&phase!=='post'&&phase!=='step')return;
  if(f.shot&&relocated(c,f.shot))miss(c,'relocation');
  if(phase!=='before')return;
  if(tick>=f.shieldUntil)f.shield=0;
  if(f.shot&&tick>=f.shot.until)miss(c,'expired');
  if(f.shot?.curve){
    if(tick>f.shot.at+24)f.shot.curve=false;
    else {
      const victim=a.index.get(f.shot.targetId);
      if(victim?.alive&&!isMotionFrozen(a,victim)&&!deniesMotion(a,victim,b,'kick'))steer(victim,f.shot.goal,1);
    }
  }
  s.state.drive=tick<f.boost?1.10:1;
}
export function goldenGuard315(c,h,value){
  const f=state(c);
  if(!(value>0&&f.shield>0&&c.tick<f.shieldUntil))return value;
  const prevented=Math.min(value,f.shield);
  f.shield-=prevented;
  return value-prevented;
}
export function goldenView315(c){
  const {goals,goal,shot,lastGoal,shield}=state(c);
  return {kind:'golden',goals,...(c.a.duo?{scorerId:c.b.id,cycleGoals:goals,totalGoals:c.b.totalGoals,goalEliminations:c.b.goalEliminations}:{}),goal:shot?.goal??goal,shield,lastGoal:lastGoal??null,
    shot:shot?{id:shot.id,targetId:shot.targetId,at:shot.at,until:shot.until,curve:shot.curve,pass:shot.pass,
      startX:shot.startX,startY:shot.startY,power:shot.ult==='a'}:null};
}

export function goldenDecision(a){
  const at=b=>b.classId==='sig_golden'?b.sig.state.v315.thirdAt:undefined;
  // Opposite walls can differ by a few ulps when subtracting the same
  // displacement. Use the duel's numerical tolerance for that exact tie.
  const sorted=[...a.balls].sort((l,r)=>{
    const delta=(at(l)??Infinity)-(at(r)??Infinity);
    return Math.abs(delta)>DECISION_EPSILON?delta:l.decisionTie-r.decisionTie;
  });
  const winner=sorted[0];
  const tieRule=at(sorted[1])==null?'three_goals':
    Math.abs(at(winner)-at(sorted[1]))<=DECISION_EPSILON?'seeded_order':'wall_time';
  winner.sig.adapter.note('golden-win',{goals:3});
  return {sorted,outcome:{reason:'golden_goal',winnerId:winner.id,tieRule,tolerance:DECISION_EPSILON,draw:false}};
}
export function goldenScores(a){
  return Object.fromEntries(a.balls.map(b=>[b.id,b.classId==='sig_golden'?b.sig.state.v315.goals:0]));
}
