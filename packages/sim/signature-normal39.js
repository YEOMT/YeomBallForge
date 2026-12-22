// Contact-only signature profiles. Damage is flat D from the server context,
// and push is momentum (before mass). No target steering or combat RNG draws.
import {startArmor,endArmor} from './unstoppable-v393.js';
import {randomStream} from './random.js';
import {COMBAT} from '../content/classes.js';

const R=17, DEG=Math.PI/180, CAP=COMBAT.speedCap;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const speed=o=>Math.hypot(o.vx,o.vy);
const next=(s,tick,delay)=>{s.started=tick;s.ready=tick+delay;};
function refund(s,ticks,base){
  s.ready=Math.max(s.started+Math.ceil(.7*base),s.ready-ticks);
}
function sign(c,key,tangent=0){
  return Math.abs(tangent)>1e-7?Math.sign(tangent):
    randomStream(c.a.seed+':'+c.b.tie+':'+c.tick+':'+key)()<.5?-1:1;
}
function rotate(o,angle){
  const co=Math.cos(angle*DEG),si=Math.sin(angle*DEG);
  [o.vx,o.vy]=[co*o.vx-si*o.vy,si*o.vx+co*o.vy];
}
function redirect(b,x,y){
  const f=Math.min(1,CAP/(Math.hypot(x,y)||1));
  b.vx=x*f;b.vy=y*f;b.kx=b.ky=0;
  b.heading=Math.atan2(y,x);
}
// Reduce only the outgoing component of this solved impact. Do not produce
// a negative separation velocity or subtract unrelated tangential motion.
function resist(b,e,fraction){
  const out=-(b.vx+b.kx)*e.nx-(b.vy+b.ky)*e.ny;
  const restore=Math.min(Math.max(0,out),e.J_actual/b.cl.mass)*fraction;
  b.vx+=restore*e.nx;b.vy+=restore*e.ny;
  if(e.incoming?.push>0)e.incoming.push*=1-fraction;
}
const point=(b,nx,ny)=>({x:b.x+b.r*nx,y:b.y+b.r*ny});
const hands={4:[0,2,4,6],5:[0,1,2,4,5],6:[0,1,2,3,4,5]};

function openCombo(c,e,s){
  const {p,b,tick,skillUnit:D}=c;
  if(tick<s.ready||!c.room())return;
  const zone=c.zone(e),ult=c.use(),major=zone==='a'||ult==='a';
  const extra=zone&&p(18);
  const count=major?6:4+Number(p(3)==='a')+Number(p(12)==='a');
  const ordinary=ult==='b'?.7:Math.min(.6,1/count+(p(6)==='b'?.08:0)+(p(15)==='b'?.08:0));
  const share=zone==='b'&&ult!=='b'?.55:ordinary;
  const budget=.52*D*(b.level<19?.89:.94)*(1+(p(3)==='b'?.06:0)+(p(12)==='b'?.08:0)+
    (ult==='a'?.18:ult==='c'?.08:0));
  const awakened=zone==='a'?.52*D*.12:0;
  // Reserve the strongest possible sequence once. A miss never earns a step.
  const finisher=extra==='b'?.52*D*.08*share:0;
  const initial=budget+awakened+finisher;
  // Weight the planned shares, including the finisher, so even a 70% last
  // fist cannot move the full attack outside the +20% envelope.
  const beforeLast=(1+1.10+1.20+(count-4)*1.35)/(count-1);
  const ceiling=b.level!==19?initial:(budget+awakened)*((1-share)*beforeLast+share*1.35)+finisher*1.35;
  const ratio=Math.min(1,1.20*initial/ceiling);
  const root=c.root(ceiling*ratio,e);
  const reach=2.5+(c.s.focus==='c'?.30:0)+(p(6)==='c'?.15:0)+(p(12)==='c'?.15:0)+(ult==='c'?.4:0);
  const punch=s.punch39={target:c.t,root,zone,extra,ult,count,share,ordinary,budget,awakened,reach,ratio,
    nx:e.nx,ny:e.ny,index:0,hits:0};
  if(b.level===19&&c.s.ultimate)startArmor(c.a,b,'brawler',root.id,10);
  next(s,tick,168-(c.s.focus==='a'?12:0)-(p(6)==='a'?9:0)-(major&&p(12)==='a'?6:0));
  resist(b,e,(c.s.focus==='c'?.06:0)+(p(3)==='c'?.08:0)+(p(15)==='c'?.06:0)+(extra==='c'?.06:0)+(ult==='c'?.12:0));
  s.recover=p(9)==='c';
  c.note('brawler-start',{rootAttackId:root.id,contactEpisodeId:e.contactEpisodeId,
    count,nx:punch.nx,ny:punch.ny,x:e.x,y:e.y});
}

function swing(c,s,f){
  const {b,t,tick,p,J,skillUnit:D}=c;
  if(tick-s.started!==hands[f.count][f.index])return;
  const {nx,ny,count,root}=f,final=++f.index===count;
  const dx=t.x-b.x,dy=t.y-b.y,dist=Math.hypot(dx,dy);
  const zone=f.zone&&c.zone(point(b,nx,ny))===f.zone;
  const reach=R*(b.level===19&&final?1.10:1)*Math.min(3,f.reach+(zone&&f.zone==='a'?.3:0)+(zone&&f.extra==='c'?.2:0));
  // Swept glove capsule along a fixed launch normal. Handedness only offsets
  // the line of travel, never turns the arm to point at the current enemy.
  const hand=f.index%2?1:-1,wide=f.ult==='c';
  const ray={vx:nx,vy:ny};
  if(wide)rotate(ray,hand*15);
  const along=dx*nx+dy*ny,arm=clamp(dx*ray.vx+dy*ray.vy,b.r,b.r+reach);
  const side=wide?0:hand*R*.18;
  const x=b.x+ray.vx*arm-ray.vy*side,y=b.y+ray.vy*arm+ray.vx*side;
  if(dist<=b.r+t.r+reach&&along>=dist*Math.cos(DEG*(f.ult==='c'?60:45))&&
      Math.hypot(x-t.x,y-t.y)<=t.r+(wide?.55:.28)*R){
    const live=zone&&c.zone({x,y})===f.zone;
    const extra=live&&f.extra==='b'&&final;
    const combo=b.level===19?[1,1.10,1.20,1.35][Math.min(3,f.hits)]:1;
    const damage=f.ratio*combo*(f.budget+(live?f.awakened:0)+(extra?.52*D*.08:0))*
      (final?(live?f.share:f.ordinary):(1-f.share)/(count-1));
    const push=final?J*(b.level===19&&f.hits>=2?1.15:1)*(.30+(c.s.focus==='b'?.10:0)+(p(9)==='b'?.08:0)+(extra?.08:0)+
      (live&&f.zone==='b'?.2:0)+(f.ult==='b'?.30:0)):0;
    c.hit(root,'brawler-fist',damage,{nx,ny,x,y,push,comboIndex:f.index,paidIndex:f.hits+1,final});
  }
  if(final)s.punch39=null;
}

function brawler(c,phase,e,s){
  const {p,b,tick,t}=c;
  if(phase==='contact')openCombo(c,e,s);
  if(phase==='wall'&&s.recover){
    s.recover=false;
    const x=b.vx+b.kx,y=b.vy+b.ky,v=Math.hypot(x,y);
    const gain=1+.05*Math.max(0,e.speed-v)/(v||1);
    redirect(b,x*gain,y*gain);
  }
  const f=s.punch39;
  if(phase==='step'&&f){
    if(!b.alive||!t.alive||b.teleportedAt===tick||t.teleportedAt===tick){
      s.punch39=null;return;
    }
    swing(c,s,f);
    // Keep the final swing until the same-tick hit batch confirms it.
    if(!s.punch39&&f.index===f.count)s.finishing=f;
  }
  if(phase==='before')s.finishing=null;
  if(phase!=='hit'||e.h.kind!=='brawler-fist')return;
  const batch=f||s.finishing;
  if(!batch||batch.root.id!==e.h.attackId)return;
  batch.hits++;
  if(e.h.comboIndex===1&&p(9)==='a')refund(s,9,168);
  if(e.h.final&&batch.hits===batch.count){
    if(p(3)==='a')refund(s,9,168);
    if(p(15)==='a')refund(s,15,168);
    if(batch.extra==='a'&&c.zone(e.h)===batch.zone)refund(s,18,168);
  }
}

function taichi(c,phase,e,s){
  const {b,t,p,tick,J,skillUnit:D}=c;
  if(phase==='before'&&s.stored){
    if(!c.zone()&&s.stored.bonus>0){
      s.stored.until-=s.stored.bonus;s.stored.bonus=0;
    }
    if(tick>=s.stored.until)s.stored=null;
  }
  if(phase==='wall'&&s.stored&&!s.stored.banked){
    const q=s.stored;q.banked=true;
    if(p(6)==='c')q.until=Math.min(q.born+504,q.until+24);
    if(p(9)==='c'){
      const v={vx:b.vx+b.kx,vy:b.vy+b.ky};
      rotate(v,q.spin*4);
      // Do not rotate a grazing rebound back through the wall.
      if(e.nx&&v.vx*e.nx>0)v.vx*=-1;
      if(e.ny&&v.vy*e.ny>0)v.vy*=-1;
      redirect(b,v.vx,v.vy);
    }
  }
  if(phase!=='contact'||e.J_actual<=0)return;
  if(c.a.duo&&e.rootAttackId){
    // A repeated delivery of the same contact cannot spend its own charge.
    const seen=s.taichiImpulses??=new Set();
    if(seen.has(e.rootAttackId))return;
    seen.add(e.rootAttackId);
  }
  const {nx,ny}=e,zone=c.zone(e),extra=zone&&p(18);
  const tangent=(t.vy+t.ky-b.vy-b.ky)*nx-(t.vx+t.kx-b.vx-b.kx)*ny;
  const spin=sign(c,'return',tangent);
  if(!s.stored){
    const q=Math.min(1,e.J_actual/e.J_ref*(c.s.focus==='a'?1.12:1)*(p(9)==='b'?1.2:1));
    const hold=360+(c.s.focus==='c'?60:0)+(p(3)==='c'?36:0)+(p(15)==='c'?36:0)-(zone==='b'?30:0);
    const bonus=extra==='c'?Math.min(48,504-hold):0;
    s.stored={q,born:tick,spin,until:tick+hold+bonus,bonus};
    resist(b,e,(p(3)==='a'?.08:0)+(extra==='a'?.08:0));
    if(p(9)==='a'&&e.incoming?.kind==='body')e.incoming.power*=.95;
    c.note('taichi-store',{q,spin,x:e.x,y:e.y,expiresAtTick:s.stored.until,rootAttackId:e.rootAttackId});
    return;
  }
  if(tick<s.ready||!(s.stored.q>0))return;
  const ult=c.use();
  const q=Math.min(1,s.stored.q);
  const delayed=c.s.focus==='c'&&tick-s.stored.born>=60;
  s.stored=null;next(s,tick,180-(p(6)==='b'?12:0));
  // Spend only the impulse measured on the first contact. The Lv.20
  // increase applies to a committed return, including between ultimates.
  const budget=(b.level===19 ? .66 : .60)*D*q*(1+(p(3)==='b'?.06:0)+(p(12)==='b'?.08:0)+
    (q===1&&c.s.focus==='b'?.10:0)+(q===1&&p(15)==='b'?.08:0)+(extra==='b'?.10:0)+(zone==='a'?.05:zone==='b'?.12:0)+
    (ult==='a'?.10:ult==='b'?.20*q:0));
  const root=c.root(budget,e);
  const angle=ult==='a'?35:Math.min(zone==='b'?10:35,(zone==='a'?30:zone==='b'?0:18)+
    (p(6)==='a'?5:0)+(p(15)==='a'?5:0));
  const direction={vx:nx,vy:ny};rotate(direction,spin*angle);
  resist(b,e,(p(12)==='a'?.08:0)+(zone==='a'?.1:0)+(ult==='a'?.20:0));
  c.note('taichi-release',{x:e.x,y:e.y,q,angle,spin,rootAttackId:root.id});
  c.hit(root,'taichi-counter',budget,{nx:direction.vx,ny:direction.vy,x:e.x,y:e.y,
    push:J*q*(.5+(delayed?.08:0)+(zone==='b'?.30:0)+(ult==='b'?.30:ult==='c'?.12:0))});
  if(p(12)==='c')s.recoil={rootId:root.id,nx,ny};
}

// Choose using the incoming motion, available wall and previous miss only.
// Distances are world units. The corner path still has one total time budget.
const RAIL_SECONDS=.42, RAIL_LENGTH=75, RAIL_CUE=9, RAIL_ARMOR=48;
function railDirection(c,r){
  const {p,b,a}=c;
  const angle=(40+(c.s.focus==='c'?6:0)+(p(6)==='c'?5:0)+(p(12)==='c'?5:0))*DEG;
  // Commit the inward diagonal before takeoff. Use the remaining wall to
  // avoid bouncing immediately back into the same corner. Never sample rivals.
  const ahead=(a.width/2-b.x)*r.tx+(a.height/2-b.y)*r.ty;
  const along=ahead<r.remaining?-1:1;
  const tangent=along*Math.cos(angle);
  return {nx:r.tx*tangent-r.nx*Math.sin(angle),ny:r.ty*tangent-r.ny*Math.sin(angle)};
}
function startRide(c,s,e){
  const {b,p,tick}=c;
  const zone=c.zone(e);
  let {nx,ny}=e;
  if(nx&&ny){
    if(Math.abs(e.incomingX)>=Math.abs(e.incomingY))ny=0;else nx=0;
  }
  const tangent=nx*e.incomingY-ny*e.incomingX;
  let spin=sign(c,'ride',tangent);
  if(nx&&e.ny)spin=-e.ny*nx;
  if(ny&&e.nx)spin=e.nx*ny;
  const duration=Math.round(60*(RAIL_SECONDS+(zone==='a'?-.08:zone==='b'?.06:0)-(p(3)==='c'?.03:0)));
  const previous=s.railMiss;
  if(previous?.nx===nx&&previous.ny===ny)spin=-previous.spin;
  const speed=Math.min(CAP,Math.max(b.cl.speed*.75,e.speed));
  let length=Math.min(RAIL_LENGTH,speed*(duration-1)/60);
  // Start toward the nearer corner. Keep enough runway for the tell.
  if(!previous)spin=nx?nx*Math.sign(b.y-c.a.height/2||1):-ny*Math.sign(b.x-c.a.width/2||1);
  const available=nx?(nx*spin>0?c.a.height-b.y:b.y):(-ny*spin>0?c.a.width-b.x:b.x);
  // B may take one early corner before the cue, without resetting the timer.
  const runway=available-c.a.inset-b.r;
  // On a grazing first entry keep the incoming momentum around a near
  // corner once. Never extend the timer or turn after the cue.
  const first=!s.railTried;
  const corner=first&&runway<length*.35&&Math.abs(tangent)>Math.abs(nx*e.incomingX+ny*e.incomingY);
  if(!corner&&(zone!=='b'||runway>length*.4)){
    if(runway<length*.35)spin*=-1;
    else length=Math.min(length,runway-1);
  }
  const root=c.root(0); // reserve identity only until the actual body contact
  s.railTried=true;
  const ride=s.rail39={first,corner,sliding:true,until:tick+duration,speed,origin:{nx,ny,spin},
    goal:length,covered:0,remaining:length,nx,ny,tx:-ny*spin,ty:nx*spin,zone,extra:zone&&p(18),root};
  if(b.level===19&&c.s.ultimate)startArmor(c.a,b,'rail',root.id,Math.min(RAIL_ARMOR,duration+24));
  next(s,tick,198-(c.s.focus==='a'?12:0)-(p(9)==='a'?12:0));
  c.note('rail-slide',{durationTicks:duration,nx,ny,tx:ride.tx,ty:ride.ty,x:e.x,y:e.y,rootAttackId:ride.root.id});
}

function launch(c,r){
  const {b,p,tick}=c;
  r.ult=c.use();
  if(r.ult)r.root.abilityId=c.s.ultimate.id;
  if(b.armor?.root===r.root.id)b.armor.untilTick=Math.min(b.armor.untilTick,tick+24);
  const live=r.zone&&c.zone()===r.zone;
  const gain=Math.min(.35,.2+(p(3)==='a'?.04:0)+(p(12)==='a'?.04:0)+
    (live&&r.zone==='a'?.08:0)+(live&&r.extra==='a'?.05:0)+(r.ult==='a'?.08:0));
  // Extend only the validity of the first paid contact. No speed boost,
  // extra banks, extra hits or refresh at the wall. Card durations stack as before.
  const duration=(b.level===19?39:15)+Math.round(60*Math.min(1.47,(b.level===19?1.30:1.15)+(p(6)==='a'?.1:0)+(p(15)==='a'?.1:0)+
    (r.ult==='a'?.12:0)-(live&&r.zone==='a'?.1:0)));
  const {nx,ny}=r.direction??railDirection(c,r);
  const v=r.speed*(1+gain);
  // Carry earned knockback through launch. Only the drive is re-aimed.
  redirect(b,nx*v+b.kx,ny*v+b.ky);
  r.full=r.covered+1e-5>=r.goal;
  r.sliding=false;r.until=tick+duration;r.launched=tick;
  c.note('rail-launch',{nx,ny,fullRide:r.full,expiresAtTick:r.until,rootAttackId:r.root.id});
}

function rail(c,phase,e,s){
  const {b,tick,p}=c;
  const r=s.rail39;
  function miss(){
    s.railMiss=r.origin;
    if(p(9)==='c')refund(s,12,198);
    if(r.extra==='c'&&c.zone()===r.zone)refund(s,12,198);
    s.rail39=null;
  }
  if(phase==='wall'){
    if(!r){
      if(tick>=s.ready&&(b.flinchUntil??-1)<tick)startRide(c,s,e);
      return;
    }
    if(r.sliding){
      if((r.corner||r.zone==='b'&&c.zone(e)==='b')&&!r.turned&&!r.direction&&r.remaining>0){
        [r.tx,r.ty,r.nx,r.ny]=[-r.nx,-r.ny,r.tx,r.ty];
        r.turned=true;
        c.note('rail-turn',{durationTicks:r.until-tick,nx:r.nx,ny:r.ny,tx:r.tx,ty:r.ty,rootAttackId:r.root.id});
      }else{
        // At the end of a wall the tangent must face back into the arena.
        if(r.tx*e.nx+r.ty*e.ny>0){
          r.tx*=-1;r.ty*=-1;
          c.note('rail-turn',{durationTicks:r.until-tick,nx:r.nx,ny:r.ny,tx:r.tx,ty:r.ty,rootAttackId:r.root.id});
        }
      }
    }else if((r.banks??0)<(r.ult==='c'?2:1))r.banks=(r.banks??0)+1;
    else miss();
    return;
  }
  if(!r)return;
  if(phase==='before'){
    if(b.teleportedAt===tick||!b.alive||b.flinchUntil>=tick&&r.sliding){
      s.rail39=null;
      if(r.sliding)c.note('rail-cancel',{rootAttackId:r.root.id,cancelReason:b.teleportedAt===tick?'teleport':!b.alive?'ko':'flinch'});
      if(b.armor?.root===r.root.id)endArmor(c.a,b);
      return;
    }
    if(!r.sliding&&tick>=r.until)miss();
  }
  if(phase==='motor'&&r.sliding){
    if(tick>=r.until||r.remaining<=1e-5){launch(c,r);return;}
    if(!r.direction&&r.until-tick<=RAIL_CUE){
      r.direction=railDirection(c,r);
      c.note('rail-warning',{...r.direction,durationTicks:r.until-tick,rootAttackId:r.root.id});
    }
    const v=Math.min(r.speed,r.remaining*60/(r.until-tick));
    b.vx=r.tx*v;b.vy=r.ty*v;b.heading=Math.atan2(r.ty,r.tx);
    // move() credits only clamped movement along the current rail.
  }
  if(phase==='contact'){
    // A body interrupts the ride without awarding a pre-launch ram.
    s.rail39=null;
    if(r.sliding){
      // No launch, spending or bonus on this body contact. The first
      // interruption can recover once, only at a new legal wall contact.
      if(r.first)s.ready=tick+48;
      c.note('rail-cancel',{rootAttackId:r.root.id,cancelReason:'contact',
        ...(r.first?{retryAt:s.ready}:{})});
      return;
    }
    s.railMiss=null;
    const extra=r.extra==='b'&&c.zone(e)===r.zone;
    const fullRide=b.level===19&&r.full;
    const budget=(b.level===19?.69:.60)*(fullRide?1.15:1)*c.skillUnit*(1+(p(3)==='b'?.06:0)+(p(12)==='b'?.08:0)+
      (r.ult==='a'?.10:r.ult==='b'?.2:r.ult==='c'?.08:0)+(extra?.1:0));
    const push=c.J*(fullRide?1.20:1)*(.35+(r.full&&c.s.focus==='b'?.08:0)+(p(6)==='b'?.06:0)+(p(15)==='b'?.08:0)+(r.ult==='b'?.20:0));
    if(p(9)==='b')resist(b,e,.08);
    const impact=c.root(budget,{...e,rootAttackId:r.root.id,committedUlt:r.ult});
    impact.abilityId=r.root.abilityId;
    c.hit(impact,'rail-ram',budget,{fullRide,nx:e.nx,ny:e.ny,x:e.x,y:e.y,push});
  }
}

// The root and creator never change. The owner changes only on a fresh,
// closing collision. Shared rewards accrue at most once, even with twins.
function plant(c,e,s){
  const {p,b,skillUnit:D,tick}=c;
  const zone=c.zone(e),twins=zone==='b',amount=twins?2:1;
  if(tick<s.ready||s.bombs39?.length||!c.room(false,amount))return;
  const extra=zone&&p(18),ult=c.use();
  const base=.70*D*(1+(p(3)==='b'?.06:0)+(p(12)==='b'?.08:0)+
    (ult==='a'?.12:ult==='b'?.22:0));
  const retake=.70*D*((p(15)==='c'?.08:0)+(ult==='c'?.15:0));
  const bonus=extra==='b'?.70*D*.10:0;
  const root=c.root(base+retake+bonus,e);
  const fuse=Math.max(.65,0.85-(p(3)==='a'?.08:0)-(p(12)==='a'?.08:0)-(extra==='a'?.08:0));
  const duration=Math.round(60*Math.max(.55,fuse-(ult==='a'?.15:0)));
  const group={root,base,bonus,retake,zone,extra,ult,amount};
  // Split off along the actual outgoing momentum, sampled once at contact.
  // The second twin mirrors its tangent. Nothing re-aims during flight.
  const {vx,vy}=c.t;
  const spin=sign(c,'bomb',e.nx*vy-e.ny*vx);
  const tangent=clamp(Math.abs(e.nx*vy-e.ny*vx)/(Math.hypot(vx,vy)||1),twins?.45:0,1);
  const normal=Math.sqrt(1-tangent*tangent);
  const launchSpeed=172*(1+(p(6)==='c'?.08:0)+(extra==='c'?.10:0));
  const reload=b.level>=19?144:b.level>=15?168:b.level>=8?192:240;
  next(s,tick,reload-(p(6)==='a'?15:0)-(p(15)==='a'?15:0));
  s.bombs39=[];
  for(let i=0;i<amount;i++){
    const dir=i?-spin:spin;
    const radius=(twins?.35:.45)*R;
    const x=clamp(e.x-dir*e.ny*1.2*R,radius,c.a.width-radius);
    const y=clamp(e.y+dir*e.nx*1.2*R,radius,c.a.height-radius);
    const bomb={id:'bomb-'+b.tie+'-'+tick+'-'+i,born:tick,x,y,r:radius,
      vx:(normal*e.nx-dir*e.ny*tangent)*launchSpeed,vy:(normal*e.ny+dir*e.nx*tangent)*launchSpeed,
      originalCreatorId:b.id,currentOwnerId:b.id,frozenElement:b.element,
      frozenPower:base/amount,group,touch:new Set(),retakes:0,
      fuseEndTick:tick+duration+i*9,
      blast:R*Math.min(2.8,(b.level>=15?2.6:2.4)+(p(6)==='b'?.15:0)-(twins?.12:0)-(ult==='b'?.15:0))};
    s.bombs39.push(bomb);
    c.note('bomb-spawn',bombCue(bomb));
  }
}

function bombCue(o){
  return {rootAttackId:o.group.root.id,x:o.x,y:o.y,r:o.r,objectId:o.id,
    ownerId:o.currentOwnerId,originalCreatorId:o.originalCreatorId,expiresAtTick:o.fuseEndTick};
}

function reflect(c,o){
  const {width,height,inset}=c.a,edge=inset+o.r;
  const nx=o.x<edge?-1:o.x>width-edge?1:0,ny=o.y<edge?-1:o.y>height-edge?1:0;
  const k=c.p(3)==='c'?.99:.94;
  if(nx)o.x=clamp(o.x,edge,width-edge);
  if(ny)o.y=clamp(o.y,edge,height-edge);
  if(!(nx*o.vx>0||ny*o.vy>0))return;
  if(nx*o.vx>0)o.vx*=-k;
  if(ny*o.vy>0)o.vy*=-k;
  if(!o.bank&&c.p(9)==='c'){
    rotate(o,6*sign(c,o.id));
    if(nx*o.vx>0)o.vx*=-1;
    if(ny*o.vy>0)o.vy*=-1;
  }
  o.bank=true;
}

function ricochet(c,o,u,best){
  for(const b of c.a.balls){
    const x=b.px+(b.x-b.px)*u,y=b.py+(b.y-b.py)*u;
    const dx=o.x-x,dy=o.y-y,d=Math.hypot(dx,dy),min=o.r+b.r;
    if(d>min){o.touch.delete(b.id);continue;}
    const nx=d?dx/d:1,ny=d?dy/d:0;
    const closing=(b.vx+b.kx-o.vx)*nx+(b.vy+b.ky-o.vy)*ny;
    const fresh=!o.touch.has(b.id);
    o.touch.add(b.id);
    o.x=x+nx*min;o.y=y+ny*min;
    if(!fresh||closing<2)continue;
    const k=closing*1.8;
    const incoming={ball:b,nx,ny,k};
    if(!best||k>best.k||k===best.k&&b.tie===Number(sign(c,o.id)>0))best=incoming;
  }
  return best;
}

function bat(c,o,{ball,nx,ny,k}){
  const {tick,p}=c;
  const g=o.group;
  const active=g.zone&&c.zone(o)===g.zone;
  const legal=tick-o.born>=9;
  const changed=legal&&o.currentOwnerId!==ball.id&&o.retakes<6;
  if(changed){
    o.currentOwnerId=ball.id;o.retakes++;
    if(!g.changed){
      g.changed=true;
      if(p(9)==='a')o.fuseEndTick=Math.min(o.fuseEndTick,Math.max(tick+11,o.fuseEndTick-5));
    }
  }
  if(active&&g.zone==='a'&&legal&&!o.triggered){
    o.fuseEndTick=Math.min(o.fuseEndTick,tick+11);
    o.triggered=true;
  }
  const momentum=k*(1+(ball.id===o.originalCreatorId&&p(12)==='c'?.10:0)+
    (active&&g.extra==='c'&&changed&&o.retakes===1?.10:0));
  o.vx+=nx*momentum;o.vy+=ny*momentum;
  const scale=Math.min(changed&&o.retakes===1&&g.ult==='c'?1.12:1,CAP/(speed(o)||1));
  o.vx*=scale;o.vy*=scale;
  if(changed)c.note('bomb-retake',bombCue(o));
}

function detonate(c,o){
  const g=o.group;
  const source=c.a.index.get(o.currentOwnerId);
  const target=source===c.b?c.t:c.b;
  const dx=target.x-o.x,dy=target.y-o.y,d=Math.hypot(dx,dy);
  c.note('bomb-explode',{...bombCue(o),r:o.blast});
  if(d>o.blast+target.r||!source.alive||!target.alive)return;
  const active=g.zone&&c.zone(o)===g.zone;
  const damage=o.frozenPower+((o.retakes?g.retake:0)+(active?g.bonus:0))/g.amount;
  const push=c.J*(.36+(c.p(9)==='b'?.08:0)+(c.p(15)==='b'?.08:0)+(g.ult==='b'?.20:0))/g.amount;
  c.hit(g.root,'bomb-blast',damage,{x:o.x,y:o.y,nx:d?dx/d:1,ny:d?dy/d:0,
    push,source,target,creatorId:o.originalCreatorId,frozenElement:o.frozenElement});
}

function roll(c,s){
  for(const o of s.bombs39){
    if(o.born===c.tick)continue;
    // Even at the velocity cap a substep is < 2.4 units. Pick one winner
    // per tick before transferring ownership; overlapping bodies cannot farm it.
    let impact;
    for(let step=1;step<=3;step++){
      o.x+=o.vx/180;o.y+=o.vy/180;reflect(c,o);
      impact=ricochet(c,o,step/3,impact);
    }
    if(impact)bat(c,o,impact);
    reflect(c,o);
    if(c.tick>=o.fuseEndTick)detonate(c,o);
  }
  s.bombs39=s.bombs39.filter(o=>o.fuseEndTick>c.tick);
}

export function normalObjects39(b){
  const s=b.sig.state;
  return (s.bombs39||[]).map(o=>({
    id:o.id,kind:'sig-bomb',signature:true,ownerId:o.currentOwnerId,creatorId:o.originalCreatorId,
    x:o.x,y:o.y,r:o.r,born:o.born,expires:o.fuseEndTick,vx:o.vx,vy:o.vy,angle:Math.atan2(o.vy,o.vx)
  }));
}

export function normal39(c,phase,e){
  const s=c.s.state;
  if(phase==='end'){
    s.rail39=s.punch39=s.finishing=s.stored=s.recoil=null;
    s.bombs39=[];return;
  }
  if(!Number.isFinite(s.ready))s.ready=0;
  switch(c.b.classId){
    case 'sig_brawler':brawler(c,phase,e,s);break;
    case 'sig_taichi':
      if(phase==='hit'&&s.recoil&&e.h.kind==='taichi-counter'&&s.recoil.rootId===e.h.attackId){
        c.kick(c.b,-s.recoil.nx,-s.recoil.ny,.08*c.J);
        s.recoil=null;
      }
      taichi(c,phase,e,s);break;
    case 'sig_rail':rail(c,phase,e,s);break;
    case 'sig_bomb':
      if(phase==='contact')plant(c,e,s);
      if(phase==='step'&&s.bombs39?.length)roll(c,s);
      break;
  }
}
