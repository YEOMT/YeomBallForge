import {observeCharge} from './moments324.js';
import {golden315,goldenGuard315,goldenView315} from './golden315.js';
import {meteor315,meteorView315} from './meteor315.js';
import {slot315,slotView315} from './slot315.js';
import {isMotionFrozen} from './hero-contracts.js';
import {untouchable} from './signature-grab39.js';

export const adapters315=Object.freeze({
  sig_potential:potential,sig_meteor:meteor315,sig_daesong:daesong,
  sig_slot:slot315,sig_golden:golden315
});
export function guard315(c,h,value){
  if(!(value>0))return value;
  if(c.b.classId==='sig_golden')return goldenGuard315(c,h,value);
  const f=c.s.state.v315;
  if(f.guardUntil>c.tick&&h.share314>0){
    value*=1-.1*h.share314;
    f.guardUntil=0;
  }
  if(f.shield>0&&c.tick<f.shieldUntil){
    const used=Math.min(value,f.shield);
    value-=used;f.shield-=used;
  }
  return value;
}
export function view315(c){
  const f=c.s.state.v315;
  switch(c.b.classId){
    case 'sig_golden':return goldenView315(c);
    case 'sig_meteor':return meteorView315(c);
    case 'sig_slot':return slotView315(c);
    case 'sig_potential':return {
      charge:Math.round(f.charge*10)/10,distance:Math.round(f.distance*1000)/1000,
      warnUntil:f.warnUntil,flashUntil:f.flashUntil,repelUntil:f.repelUntil,
      shield:c.tick<f.shieldUntil?f.shield:0
    };
    case 'sig_daesong':return {
      phase:f.phase,end:f.end,style:f.style,angle:f.angle,reach:f.reach,launchX:f.launchX,launchY:f.launchY,
      jabAt:f.jabAt,heavyAt:f.heavyAt,stampUntil:f.stampUntil,jabIndex:f.jabIndex,ult:f.ult
    };
  }
}

// Charge uses actual centre separation. Only the charge curve, not the two
// distance-gated bonuses or the UI, sees the virtual distance of domain A.
function potential(c,phase,e){
  const {a,b,t,s,tick,p}=c;
  if(phase==='init'){
    const d=Math.hypot(t.x-b.x,t.y-b.y);
    s.state.v315={charge:0,distance:d/Math.min(a.width,a.height),previous:d,entered:false,
      ready:0,nextRepel:0,nextEscape:0,procs:0};
    return;
  }
  const f=s.state.v315;
  if(phase==='before'){
    s.state.drive=tick<f.fastUntil?1.08:1;
    return;
  }
  if(phase==='contact'&&e.measuredClosing>0&&f.contact!==tick){
    f.contact=tick;
    f.charge=Math.max(0,f.charge-(p(6)==='c'?20:30));
    f.warnUntil=0;
    f.ready=Math.max(f.ready,tick+(p(15)==='b'?12:18));
    if(p(15)==='c'&&tick>=f.nextEscape){
      f.nextEscape=tick+90;
      c.kick(b,-e.nx,-e.ny,.12*c.J);
    }
    return;
  }
  if(phase!=='step')return;
  const wasFull=f.charge>=100;
  const dx=t.x-b.x,dy=t.y-b.y,d=Math.hypot(dx,dy),z=c.zone(),inside=d<=3.6*b.r;
  const approach=d<f.previous;
  f.previous=d;
  f.distance=d/Math.min(a.width,a.height);
  if(!inside)f.entered=false;
  if(inside&&approach&&!f.entered){
    f.entered=true;
    if(tick>=f.nextRepel&&d>b.r+t.r&&b.teleportedAt!==tick&&t.teleportedAt!==tick&&
       !(a.sig.grip39||b.grip||t.grip)&&!isMotionFrozen(a,b)&&!untouchable(t,tick)){
      const surge=c.ult==='c'&&c.use();
      const push=(.20+.08*(s.focus==='c')+(p(3)==='c'?.05:0)+(surge?.22:0))*c.J;
      c.kick(t,dx/d,dy/d,push);
      c.kick(b,-dx/d,-dy/d,push);
      if(surge){
        f.charge=Math.min(100,f.charge+30);
        f.surge=true;
      }
      if(p(9)==='b')f.fastUntil=tick+37; // movement starts next tick
      if(p(9)==='c')f.guardUntil=tick+24;
      f.nextRepel=tick+108-12*(p(12)==='c')-12*!!(z&&p(18)==='c');
      f.repelUntil=tick+12;
      c.note('potential-repel');
    }
  }
  if(tick>=f.ready&&d>b.r+t.r+.01&&!(a.sig.grip39||b.grip||t.grip)){
    const lo=p(6)==='b'?.16:.20,hi=p(3)==='b'?.55:.60;
    // The other lane can help the meter, never the actual range check or the HUD.
    const other=a.duo&&b.foes.find(enemy=>enemy!==t&&enemy.alive&&enemy.hp>0);
    let gap=f.distance;
    if(other){
      const second=Math.hypot(other.x-b.x,other.y-b.y)/Math.min(a.width,a.height);
      gap=.75*Math.min(gap,second)+.25*Math.max(gap,second);
    }
    const ramp=Math.min(1,Math.max(0,(gap+(z==='a'?.10:0)-lo)/(hi-lo)));
    const rate=8+28*ramp+2*(p(3)==='a')+5*(f.distance>=.5&&p(12)==='b')+3*(f.distance>=.5&&s.focus==='b')+4*!!(z&&p(18)==='b');
    f.charge=Math.min(100,f.charge+rate/60);
  }
  if(f.charge<100)return;
  if(!wasFull)observeCharge(b);
  if(!f.warnUntil){
    f.warnUntil=tick+12;
    c.note('potential-warning',{duration:12});
  }else if(tick>=f.warnUntil&&t.alive){
    const ult=c.ult!=='c'?c.use():undefined;
    const units=1.40+.18*(s.focus==='a'&&f.distance>=.55)+.1*(p(6)==='a')+.20*(p(15)==='a'&&f.distance>=.55)+
      .15*!!(z&&p(18)==='a')+.95*(ult==='a')+.35*(tick<f.doubleUntil)+.55*!!f.surge;
    const damage=units*c.skillUnit*(b.level<15?1.09:1.14);
    if(!untouchable(t,tick))c.hit(c.root(damage),'potential-discharge',damage,{push:(.15+.08*(p(12)==='a'))*c.J});
    f.charge=Math.min(80,6*(p(9)==='a')+55*(ult==='b'));
    f.doubleUntil=ult==='b'?tick+180:0;
    f.surge=false;
    f.procs++;
    f.flashUntil=tick+10;f.warnUntil=0;f.ready=tick+24;
    if(z==='b'){f.shield=.03*b.initialMaxHp;f.shieldUntil=tick+90;}
  }
}

// The attack direction is locked at the end of the chase. Each jab and
// finisher samples a finite capsule, never a guaranteed hit on the target.
function beginCombo(c,f,extra){
  const {p,tick}=c,zone=c.zone();
  f.procs++;
  f.ult=extra?undefined:c.use();
  f.extra=extra;
  f.phase=extra?'chase':'guard';
  f.end=tick+(extra?22+9*(p(9)==='c'):12);
  f.jabs=Math.max(0,Math.min(6,2+(p(3)==='b')+(p(12)==='b')+(zone==='b')+2*(f.ult==='b')-(p(9)==='a')));
  f.interval=Math.max(4,7-(p(6)==='b')-(zone==='b'));
  f.jabIndex=f.paid=0;
  f.jabPower=.18+.035*(p(9)==='b');
  f.jabReach=3;
  f.single=p(15)==='a';
  f.heavy=.54+.10*(p(3)==='a')+.36*(p(9)==='a')+1*(f.ult==='a')+.48*(f.ult==='b');
  if(f.single){f.heavy+=.18+f.jabs*f.jabPower*.9;f.jabs=0;}
  c.note('daesong-guard');
}
function follow(c,f,dx,dy,d){
  const {p,b,tick}=c;
  if(d<=4.5*b.r||tick>=f.end){
    f.angle=Math.atan2(dy,dx);
    f.phase=f.single?'windup':'jab';
    f.end=tick+(f.single?12-(7-f.interval):0);
    f.discount=c.zone()&&p(18)==='c'?15:0;
    return;
  }
  c.s.state.drive=1.35+.10*(c.s.focus==='c')+.08*(p(3)==='c');
  const speed=Math.hypot(b.vx,b.vy),turn=(6+2*(p(12)==='c'))*Math.PI/180;
  const delta=Math.atan2(b.vx*dy-b.vy*dx,b.vx*dx+b.vy*dy);
  f.angle=Math.atan2(b.vy,b.vx)+Math.max(-turn,Math.min(turn,delta));
  b.vx=Math.cos(f.angle)*speed;b.vy=Math.sin(f.angle)*speed;
}
function punch(c,f,heavy){
  const {tick,b,t,p}=c,zone=c.zone(),nx=Math.cos(f.angle),ny=Math.sin(f.angle);
  const zoneReach=zone&&p(18)==='b'?.6:0;
  f.reach=heavy?3+.5*(p(12)==='a')+(f.single?zoneReach/2:0):f.jabReach+zoneReach;
  const reach=b.r*f.reach;
  const radius=b.r*(heavy?.85:.60);
  const dx=t.x-b.x-nx*b.r,dy=t.y-b.y-ny*b.r;
  const at=Math.max(0,Math.min(reach,dx*nx+dy*ny));
  f.launchX=b.x;f.launchY=b.y;
  if(heavy)f.heavyAt=tick;else f.jabAt=tick;
  if(Math.hypot(dx-nx*at,dy-ny*at)>radius+t.r||untouchable(t,tick))return;
  const all=f.jabs>0&&f.paid===f.jabs;
  const units=heavy?f.heavy+(all?(.28*(p(15)==='b')+.12*(c.s.focus==='b')):0)+.25*(zone==='a')+.14*!!(zone&&p(18)==='a'):f.jabPower;
  const push=heavy?.22+.08*(c.s.focus==='a')+.10*(p(6)==='a')+.12*(zone==='a')+.30*(f.ult==='a'):0;
  const amount=units*c.skillUnit*1.15*(f.extra?.75:1);
  c.hit(c.root(amount),heavy?'daesong-heavy':'daesong-jab',amount,{
    ...(heavy?{reward317:'fist'}:{}),
    nx,ny,push:push*c.J,abilityId:f.ult?c.s.ultimate.id:undefined,
    x:b.x+(b.r+at)*nx,y:b.y+(b.r+at)*ny
  });
}
function daesong(c,phase,e){
  const {a,b,t,p,s,tick}=c;
  if(phase==='init'){
    s.state.v315={phase:'wait',end:45,style:p(15)==='a'?'power':p(15)==='b'||p(3)==='b'?'combo':'chase',
      angle:b.heading,reach:3,procs:0};
    return;
  }
  const f=s.state.v315;
  if(phase==='hit'){
    if(e.h.kind==='daesong-jab')f.paid++;
    if(e.h.kind==='daesong-heavy'){f.paid++;f.stampUntil=tick+12;}
    return;
  }
  if(phase==='post'&&f.heavyAt===tick){
    f.phase='wait';
    f.end=tick+120-f.discount-30*(p(15)==='c'&&!f.paid);
    if(f.ult==='c'&&!f.extra)f.repeatAt=tick+20;
    return;
  }
  if(phase==='before'){
    s.state.drive=1;
    if((a.sig.grip39||b.grip||t.grip)||isMotionFrozen(a,b)||b.teleportedAt===tick){
      if(f.phase!=='wait'){f.phase='wait';f.end=tick+120;}
      f.repeatAt=0;
      return;
    }
    const dx=t.x-b.x,dy=t.y-b.y,d=Math.hypot(dx,dy);
    if(f.phase==='wait'){
      if(f.repeatAt===tick)beginCombo(c,f,true);
      else if(tick>=f.end&&d<=(9+(p(6)==='c'))*b.r){
        if(!c.ult&&c.disarmed?.())f.end=tick+21;
        else beginCombo(c,f,false);
      }
    }
    if(f.phase==='guard'){
      f.angle=Math.atan2(dy,dx);
      if(tick>=f.end){f.phase='chase';f.end=tick+22+9*(p(9)==='c');}
    }
    if(f.phase==='chase')follow(c,f,dx,dy,d);
    return;
  }
  if(phase!=='step'||tick<f.end||(a.sig.grip39||b.grip||t.grip)||isMotionFrozen(a,b))return;
  if(f.phase==='jab'){
    punch(c,f,false);f.jabIndex++;
    if(f.jabIndex>=f.jabs){f.phase='windup';f.end=tick+10;}
    else f.end=tick+f.interval;
  }else if(f.phase==='windup'){
    punch(c,f,true);
    c.kick(b,-Math.cos(f.angle),-Math.sin(f.angle),.1*c.J);
  }
}
