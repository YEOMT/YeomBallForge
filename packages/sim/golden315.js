import {releaseShot318} from './pendulum-constraint311.js';
import {randomStream} from './random.js';
import {isMotionFrozen} from './hero-contracts.js';
import {untouchable} from './signature-grab39.js';
import {deniesMotion,mergeArmor} from './unstoppable-v393.js';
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
  const width=span*(.34+.04*(p(6)==='b')+.04*(p(12)==='b')+.03*(c.s.focus==='b'));
  // Reserve room for the widest legal net, including a future domain/ultimate.
  const edge=b.r+span*.25;
  const center=edge+f.random()*(span-2*edge);
  f.goal={wall,width,x:vertical(wall)?(wall==='left'?0:a.width):center,
    y:vertical(wall)?center:(wall==='top'?0:a.height)};
}

// Only an actual, closing body pair may request a shot. Preserve the
// other body's normal contact attack. The pair shares just its closing
// velocity during compression. Neither actor is anchored to a world point.
function onTarget(b,t,run){
  const s=b.sig,prev=s.eventTarget;
  s.eventTarget=t;
  try{return run(s.adapter);}finally{s.eventTarget=prev;}
}
function stop(c,why){
  const f=state(c),w=f.windup;
  if(!w)return;
  const t=c.a.index.get(w.targetId);
  if(t?.kickPair===w)delete t.kickPair;
  if(c.b.kickPair===w)delete c.b.kickPair;
  f.windup=null;
  if(why){
    f.ready=c.tick+18;
    c.note('golden-cancel',{rootAttackId:w.id,cancelReason:why});
  }
}
function miss(c,why){
  const f=state(c),h=f.shot;
  if(!h.oneTouch){
    if(c.s.focus==='c')f.ready=Math.max(c.tick,f.ready-18);
    f.retry=.10*(c.p(9)==='c')+.30*(h.ult==='c');
    if(c.p(12)==='c')f.boost=c.tick+36;
  }
  c.note('golden-miss',{rootAttackId:h.id,cancelReason:why});
  f.shot=null;
}
function ineligible(a,b,t,from=a.tick){
  const pendulum=t.sig?.state.pendulum;
  return !alive(b)||!alive(t)||untouchable(b,a.tick)||untouchable(t,a.tick)||
    a.sig.grip39||b.grip||t.grip||isMotionFrozen(a,b)||isMotionFrozen(a,t)||
    pendulum&&pendulum.motion==='held'||[b,t].some(o=>o.teleportedAt>=from||
      o.correctedAt>=from||o.forcedUntil>=from||o.relocatedUntil>a.tick);
}
function claim(a,b,t){
  if(b.classId!=='sig_golden'||!b.sig?.adapter||b.kickPair||t.kickPair)return;
  const f=b.sig.state.v315;
  if(f.shot||f.windup||a.tick<f.ready||ineligible(a,b,t)||b.flinchUntil>=a.tick||t.flinchUntil>=a.tick)return;
  return onTarget(b,t,c=>{
    const {tick}=a,id=a.id+':kick:'+b.tie+':'+tick;
    if(deniesMotion(a,t,b,'kick')){
      f.ready=tick+72-8*(c.p(6)==='c');
      f.shot={id,oneTouch:true,goal:{...f.goal},targetId:t.id,at:tick,until:tick+108,
        startX:t.x,startY:t.y,pass:false,curve:false};
      c.note('golden-touch',{rootAttackId:id,until:tick+108});
      return 'touch';
    }
    // A shallow brush cannot sustain the compression stroke. Leave it
    // to ordinary restitution and contact damage. Test only transverse
    // drift here, before the inward component is shared.
    const dx=t.x-b.x,dy=t.y-b.y;
    const tangent=((t.vy+t.ky-b.vy-b.ky)*dx-(t.vx+t.kx-b.vx-b.kx)*dy)/(Math.hypot(dx,dy)||1);
    const distance=b.r+t.r;
    if(Math.hypot(distance,tangent*8/60)>distance+8)return;
    const w={id,ownerId:b.id,targetId:t.id,at:tick,until:tick+8,
      x:(b.x+t.x)/2,y:(b.y+t.y)/2};
    b.kickPair=t.kickPair=f.windup=w;
    c.note('golden-windup',{x:w.x,y:w.y,rootAttackId:id,until:w.until});
    return 'claim';
  });
}
export function goldenContact(a,b,t,closing,fresh,friendly){
  if(b.kickPair&&b.kickPair===t.kickPair)return true;
  if(!closing||!fresh)return false;
  let blocked=false;
  for(const owner of a.kickers){
    const f=owner.sig.state.v315;
    if(f.windup&&[b,t].some(o=>o.kickPair===f.windup)){
      onTarget(owner,a.index.get(f.windup.targetId),c=>stop(c,'intercept'));
      blocked=true;
    }
    const shot=f.shot;
    if(shot&&shot.at<a.tick&&(shot.targetId===b.id||shot.targetId===t.id)){
      onTarget(owner,a.index.get(shot.targetId),c=>miss(c,'intercept'));
      blocked=true;
    }
  }
  if(blocked||friendly)return false;
  const [first,second]=b.tie<t.tie?[b,t]:[t,b];
  return (claim(a,first,second)||claim(a,second,first))==='claim';
}
function rotate(t,angle){
  const x=Math.cos(angle),y=Math.sin(angle);
  [t.vx,t.vy]=[t.vx*x-t.vy*y,t.vx*y+t.vy*x];
  [t.kx,t.ky]=[t.kx*x-t.ky*y,t.kx*y+t.ky*x];
}
const rad=Math.PI/180;
function release(c){
  const f=state(c),{a,b,t,tick,p}=c,w=f.windup;
  if(!w||w!==b.kickPair||w!==t.kickPair||ineligible(a,b,t,w.at)||deniesMotion(a,t,b,'kick'))
    return stop(c,'blocked');
  const dx=t.x-b.x,dy=t.y-b.y;
  if(Math.hypot(dx,dy)>b.r+t.r+8)return stop(c,'separated');
  if(tick<w.until)return;
  stop(c);
  const z=c.zone(),ult=c.use();
  const span=vertical(f.goal.wall)?a.height:a.width;
  const width=f.goal.width+span*(.05*(z==='a')+.10*(ult==='c'));
  const goal={...f.goal,width:Math.min(span*.50,width)};
  const requested=21-3*(p(3)==='b')-3*(p(9)==='b')-4*(p(15)==='b')-4*!!(z&&p(18)==='b');
  const spread=Math.max(10,requested);
  const credit=Math.max(0,10-requested)*3+Math.round(100*(width-goal.width)/span);
  const push=.30+.12*(c.s.focus==='a')+.06*(p(3)==='a')+.08*(p(12)==='a')+.08*(f.goals>=1)+.30*(ult==='a');
  const steps=ult==='a'?0:6+12*f.goals+24*(ult==='b');
  const vx=t.vx+t.kx,vy=t.vy+t.ky,gx=goal.x-t.x,gy=goal.y-t.y;
  const roll=randomStream(a.seed+':instep:'+b.tie+':'+(++f.attempt));
  const sign=Math.sign(vx*gy-vy*gx)||(roll()<.5?-1:1);
  const error=(roll()*2-1)*spread;
  const heading=Math.atan2(gy,gx)+rad*(error-sign*steps/2);
  rotate(t,heading-Math.atan2(vy,vx));
  const nx=Math.cos(heading),ny=Math.sin(heading);
  c.kick(t,nx,ny,push*c.J);
  releaseShot318(a,t);
  const bonus=.08*(p(6)==='a')+f.retry+.65*(ult==='a')+.14*!!(z&&p(18)==='a')+
    (f.goals>=2?.12+.20*(p(15)==='a'):0);
  const direct=bonus*c.D;
  const body=w.body??0;
  const r=c.root(direct,{body:!!body,rootAttackId:w.id});
  const extra=direct*r.scale;
  const x=(b.x+t.x)/2,y=(b.y+t.y)/2;
  if(body+extra>0)c.m.hit(a,b,t,'golden-shot',(body+extra)/b.atk,b,{x,y,nx,ny,channel:'body',
    signatureBody:true,signatureDirect:extra,signatureRoot:r,signatureLimit:body+extra,
    normalized:true,abilityId:r.abilityId,attackId:r.id,reward317:'golden'});
  f.shot={goal,id:r.id,targetId:t.id,at:tick,ult,curve:steps>0,sign,steps,pass:z==='b',
    startX:t.x,startY:t.y,error,spread,heading,
    until:tick+108+12*(p(3)==='c')+18*!!(z&&p(18)==='c')};
  f.ready=tick+72-8*(p(6)==='c')-credit;
  if(f.goals===2)mergeArmor(a,b,'match-point',w.id,18);
  f.retry=0;
  c.note('golden-shot',{rootAttackId:r.id,x,y,nx,ny,until:f.shot.until});
}
function continueShot(c){
  const {a,b,t,tick}=c,shot=state(c).shot;
  if(!alive(t)||!alive(b))return miss(c,'out');
  if(tick>=shot.until)return miss(c,'expired');
  if(!alive(b)||!alive(t)||relocated(c,shot))return miss(c,'relocation');
  if(!shot.curve||tick<=shot.at||shot.turned===tick)return;
  shot.turned=tick;
  const heading=Math.atan2(t.vy+t.ky,t.vx+t.kx);
  // The initial curve is immutable. Outside acceleration ends assistance,
  // never re-aims a displaced target at the centre of the goal.
  const delta=heading-shot.heading;
  if(tick>shot.at+shot.steps||isMotionFrozen(a,t)||deniesMotion(a,t,b,'kick')||
    Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))>1e-5){shot.curve=false;return;}
  rotate(t,shot.sign*rad);
  shot.heading=heading+shot.sign*rad;
}
function wallContact(c,e){
  const f=state(c),shot=f.shot,{b,t,tick,p}=c;
  if(!shot||shot.lastWall===tick||shot.at>=tick||shot.targetId!==t.id)return;
  if(tick>=shot.until)return miss(c,'expired');
  if(!alive(b)||!alive(t)||relocated(c,shot))return miss(c,'relocation');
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
  const amount=(.74+.15*(p(9)==='a')+.55*(shot.ult==='c'))*c.skillUnit;
  const r=c.root(amount);
  c.hit(r,'golden-goal',amount,{x:f.lastGoal.impactX,y:f.lastGoal.impactY});
  if(p(15)==='c'){f.shield=.04*b.maxHp;f.shieldUntil=tick+120;}
  place(c);
}

export function golden315(c,phase,e){
  const {a,b,t,s,tick}=c;
  if(phase==='init'){
    (a.kickers??=[]).push(b);
    s.state.v315={goals:0,attempt:0,ready:0,shot:null,retry:0,shield:0,random:randomStream(a.seed+':golden:'+b.tie)};
    place(c);
    return;
  }
  const f=state(c);
  if(phase==='end'){stop(c);f.shot=null;return;}
  if(phase==='enemy-wall')return wallContact(c,e);
  if(phase==='contact'&&f.windup?.targetId===t.id&&f.windup.at===tick){
    if(e.body){
      f.windup.body=.85*e.body.power*b.atk;
      e.body.cancelled=true;
    }
    return;
  }
  if(phase!=='before'&&phase!=='post'&&phase!=='step')return;
  if(f.windup)onTarget(b,a.index.get(f.windup.targetId),release);
  if(f.shot){
    const victim=a.index.get(f.shot.targetId);
    if(phase==='before')onTarget(b,victim,continueShot);
    else if(!alive(b)||!alive(victim)||relocated(c,f.shot))onTarget(b,victim,cc=>miss(cc,'relocation'));
  }
  if(phase!=='before')return;
  if(tick>=f.shieldUntil)f.shield=0;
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
  const {goals,goal,shot,lastGoal,shield,windup}=state(c);
  return {kind:'golden',goals,...(c.a.duo?{scorerId:c.b.id,cycleGoals:goals,totalGoals:c.b.totalGoals,goalEliminations:c.b.goalEliminations}:{}),goal:shot?.goal??goal,shield,lastGoal:lastGoal??null,
    ...(windup?{windup:{at:windup.at,until:windup.until,targetId:windup.targetId,x:windup.x,y:windup.y}}:{}),
    shot:shot?{oneTouch:!!shot.oneTouch,id:shot.id,targetId:shot.targetId,at:shot.at,until:shot.until,curve:shot.curve,pass:shot.pass,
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
