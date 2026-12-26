import {COMBAT} from '../content/classes.js';
import {wallCast311} from './mason-walls311.js';
import {attack,init,nearest,spend,stopped,turn,valid} from './shared323.js';
import {entry} from './geometry313.js';

function hide(c,f){
  const {b,tick}=c;
  f.hiddenEnd=tick+108-12*(c.p(9)==='a');
  f.phase='hide';f.until=f.hiddenEnd-24;
  f.ult=null;f.follow=null;f.devour=f.charge===2;
  b.submerged323=true;b.cl.mass=f.mass;b.kx=b.ky=0;
  f.motor=198*(c.p(3)==='c'?1.1:1);
}
function emerge(c,f){
  const {b,tick}=c;
  b.submerged323=false;b.emerged323=tick;
  b.cl.mass=f.mass*(c.p(12)==='c'?1.15:1);
  f.motor=0;f.realEnd=tick+132;f.phase='windup';f.until=tick+12;
  f.devour=f.charge===2;f.follow=null;f.ult=null;
}
function expose(c,f){
  f.phase='exposed';f.until=f.realEnd;f.motor=0;
  const {b}=c;
  const speed=Math.hypot(b.vx,b.vy);
  if(speed>b.cl.speed){b.vx*=b.cl.speed/speed;b.vy*=b.cl.speed/speed;}
}
// Resolve visibility for every shadow before locking *any* attack. A
// simultaneous mirror emergence therefore never depends on seat order.
export function phaseFangs(a){
  const tick=a.tick;
  for(const b of a.fangs323){
    if(!b.alive)continue;
    const c=b.sig.adapter,f=b.sig.state.v323;
    if(f.shieldUntil<=tick)f.shield=0;
    if(!b.submerged323&&tick>=f.realEnd&&!f.lastRun){
      const busy=b.grip||a.sig.grip39||b.kickPair||a.kickers?.some(o=>o.sig.state.v315.shot?.targetId===b.id)||
        a.tags323?.some(o=>o.sig.state.v323.bomb?.holderId===b.id);
      if(busy)continue;
      if(a.limitTicks-tick<=180){
        f.lastRun=true;f.hiddenEnd=tick+108-12*(c.p(9)==='a');
      }else hide(c,f);
    }
    if(b.submerged323&&tick===f.hiddenEnd-24){f.phase='warning';f.until=f.hiddenEnd;}
    if(tick===f.hiddenEnd)emerge(c,f);
  }
  // Position correction cannot start body damage or a tag transfer.
  for(const b of a.fangs323){
    if(b.emerged323!==tick||b.sig.state.v323.lastRun)continue;
    for(const t of a.balls){
      if(b===t||!t.alive||t.submerged323)continue;
      const d=Math.hypot(b.x-t.x,b.y-t.y),r=b.r+t.r+.02;
      if(d>=r)continue;
      const angle=Math.atan2(b.y-t.y,b.x-t.x);
      for(const off of [0,Math.PI/2,-Math.PI/2,Math.PI]){
        const x=t.x+r*Math.cos(angle+off),y=t.y+r*Math.sin(angle+off);
        if(x>=b.r&&y>=b.r&&x<=a.width-b.r&&y<=a.height-b.r){
          b.x=x;b.y=y;break;
        }
      }
      b.teleportedAt=tick;
    }
  }
}
function aim(c,f,t){
  f.target=t;
  if(t)f.angle=Math.atan2(t.y-c.b.y,t.x-c.b.x);
}
function lunge(c,f,follow){
  const {b,tick,p,s}=c;
  if(follow)aim(c,f,follow.target);
  if(!valid(c,f.target)||stopped(c))return expose(c,f);
  const z=c.zone();
  const mode=follow?.mode??'main';
  if(!follow){
    if(c.ult!=='b'||f.devour)f.ult=spend(c);
    if(f.devour){f.charge=0;f.stats.devours++;}
    f.r=c.root(7.5*c.D);
    f.stats.hunts++;
    if(z)f.stats.zone++;
    f.extended=z&&p(18)==='a';
    f.radius=20+3*(p(12)==='a')+5*(f.zone==='b')+6*(f.ult==='b');
    f.areaDamage=z&&p(18)==='b';
  }
  const duration=follow?12:p(6)==='a'?15:18;
  const reach=134*(1+.12*(p(3)==='a')+.15*(p(15)==='a')+.20*!!f.extended)+12*f.devour;
  f.distance=follow?(mode==='return'?86:90):Math.min(f.extended?195:175,reach);
  f.mode=mode;f.start=tick;f.until=tick+duration;f.phase='lunge';f.wall=false;
  f.motor=f.distance*60/duration;
  f.jawX=f.jawY=0;
  b.vx=f.motor*Math.cos(f.angle);b.vy=f.motor*Math.sin(f.angle);
  c.note('fang-leap',{angle:f.angle,mode,devour:f.devour,ult:f.ult});
}
function bite(c,f,t){
  const {p,s,b,tick}=c,r=c.share(f.r,t);
  const fraction=t.hp/t.maxHp,devour=f.devour,execute=devour&&s.focus==='b'&&fraction<=.35;
  const units=(devour?f.ult==='b'?5.9:4.4:2.7)*
    (1+.12*(!devour&&p(3)==='b')+.18*(devour&&p(6)==='b')+.18*(fraction<=.5&&p(12)==='b')+
    .22*!!f.areaDamage+.40*execute+.60*(f.zone==='b')*(1-fraction));
  const nx=Math.cos(f.angle),ny=Math.sin(f.angle);
  if(f.mode==='main'){
    if(execute)f.stats.focus++;
    f.main=units;
    const push=(devour?.70:.35)*(1+.25*(p(9)==='b')+.35*(devour&&p(15)==='b'));
    attack(c,r,t,devour?'fang-devour':'fang-bite',units,push,{nx,ny,main323:true});
    if(f.ult==='a'||f.ult==='c')attack(c,r,t,'fang-extra',f.ult==='a'?.8:.9,0,{nx,ny,reactive:true});
  }else attack(c,r,t,'fang-return',f.mode==='return'?.45*f.main:.75*units,0,{nx,ny,reactive:true});
  expose(c,f);
  const rebound=b.cl.speed*(p(9)==='c'?1.2:1);
  b.vx=-rebound*nx;b.vy=-rebound*ny;
}
function hunt(c,f){
  const {tick,b}=c;
  if(stopped(c))return expose(c,f);
  let first,time=Infinity;
  const dx=b.x-b.px,dy=b.y-b.py;
  // The motor is capped at 425/s. Reach above that limit extends the
  // moving jaw, never the ball. A wall or knockback still stops the hunt.
  const lead=Math.max(0,f.motor-COMBAT.speedCap)*(tick-f.start+1)/60;
  const nx=Math.cos(f.angle),ny=Math.sin(f.angle);
  const px=b.px+f.jawX,py=b.py+f.jawY;
  f.jawX=lead*nx;f.jawY=lead*ny;
  const mx=b.x+f.jawX-px,my=b.y+f.jawY-py;
  for(const t of c.a.balls){
    if(!valid(c,t)||t.teleportedAt===tick||f.mode!=='main'&&t!==f.target)continue;
    if(c.a.mason311&&wallCast311(c.a,b.x,b.y,t.x,t.y))continue;
    const x=t.px-px,y=t.py-py,rx=t.x-t.px-mx,ry=t.y-t.py-my;
    const at=entry(x,y,rx,ry,f.radius+t.r);
    if(at<time&&(x+rx*at)*nx+(y+ry*at)*ny>=0){
      first=t;time=at;
    }
  }
  if(first)return bite(c,f,first);
  if(tick+1>=f.until||f.wall||dx*Math.cos(f.angle)+dy*Math.sin(f.angle)<=0){
    expose(c,f);
    if(f.ult==='a'&&f.mode==='main')f.follow={at:tick+12,mode:'retry',target:f.target};
  }
}
export function blackfang(c,phase,e){
  const {b,tick,s}=c;
  if(phase==='init'){
    const f=init(c,'blackfang',{hunts:0,bites:0,devours:0,exposedTicks:0},{angle:b.heading??0,shield:0});
    (c.a.fangs323??=[]).push(b);
    hide(c,f);
    return;
  }
  const f=s.state.v323;
  if(phase==='before'){
    if(b.submerged323){
      if(f.phase==='warning')aim(c,f,nearest(c));
      return;
    }
    f.stats.exposedTicks++;
    if(b.emerged323===tick){
      aim(c,f,nearest(c));f.zone=c.zone();
      if(f.zone==='b')f.until+=6;
    }
    if(f.phase==='windup'){
      if(stopped(c)&&b.teleportedAt!==tick)return expose(c,f);
      if(tick===f.until)lunge(c,f);
    }else if(f.follow?.at===tick){
      const follow=f.follow;f.follow=null;
      lunge(c,f,follow);
    }else if(f.phase==='lunge'&&s.focus==='a'&&f.mode==='main'&&tick===Math.floor((f.start+f.until)/2)&&valid(c,f.target)){
      const old=Math.atan2(b.vy,b.vx);
      f.angle=turn(old,Math.atan2(f.target.y-b.y,f.target.x-b.x),25*Math.PI/180);
      b.vx=f.motor*Math.cos(f.angle);b.vy=f.motor*Math.sin(f.angle);f.stats.focus++;
    }
  }else if(phase==='wall'&&f.phase==='lunge')f.wall=true;
  else if(phase==='step'&&f.phase==='lunge')hunt(c,f);
  else if(phase==='hit'&&e.h.main323){
    f.stats.bites++;
    if(!f.devour)f.charge=Math.min(2,f.charge+1);
    if(f.zone==='a')f.follow={at:tick+21,target:e.h.target,mode:'return'};
    if(s.focus==='c'||f.ult==='c'){
      if(s.focus==='c')f.stats.focus++;
      f.shield=Math.max(f.shield,b.maxHp*(f.ult==='c'?.06:.04));
      f.shieldUntil=tick+(f.ult==='c'?72:48);
    }
  }
}
export function fangView(c,f){
  const {phase,until,charge,devour,angle,shield,ult}=f;
  return {phase,until,charge,devour,angle,shield,ult,...(phase==='lunge'?{jawX:f.jawX,jawY:f.jawY}:{})};
}
