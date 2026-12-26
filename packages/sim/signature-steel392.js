import {untouchable} from './signature-grab39.js';
import {outerBounce,phiTick} from './phi3132.js';
import {masonShot311,wallCast311} from './mason-walls311.js';

// A cast locks one heading and handedness. Only the swept intersection reads
// the opponent after that point. The spiral artwork has no collision shape.
const rad=Math.PI/180,life=72,radius=8;
export function steelStats({b,p},charge,zone,ult){
  const kit=b.cl.steel;
  return {
    gain:p(3)==='a'?1.08:1,
    cooldown:Math.max(Math.ceil(.7*kit.cooldown),kit.cooldown-(b.sig?.focus==='b'?9:0)-(p(3)==='b'?8:0)-(p(12)==='b'?10:0)),
    speed:Math.min(425,kit.speed*(p(6)==='b'?1.05:1)),
    curve:p(9)==='b'?Math.min(20,kit.curve+4):Math.min(12,kit.curve),
    retention:p(9)==='a'?.96:.88,
    bounces:Math.min(2,kit.bounces+(p(15)==='b'?1:0)),
    multiplier:1+charge*.18+(charge>=.5&&p(6)==='a'?.06:0)+(p(9)==='c'?.06:0)+
      (p(12)==='a'?.07:0)+(charge>=.5&&p(15)==='a'?.08:0)+(zone&&p(18)==='a'?.12:0)+(zone==='a'?.18:0),
    tangent:.18+(p(3)==='c'?.05:0)+(p(12)==='c'?.05:0)+(zone&&p(18)==='c'?.06:0)+(ult==='a'?.06:0),
    turn:p(6)==='c'?4:0,cadence:zone&&p(18)==='b'?10:0,
    budget:ult==='b'?1.65:ult==='a'?1.35:ult==='c'?1.30:1,
    echo:ult==='c'?.30:0,count:ult==='b'?2:1
  };
}
const band=b=>[9,16,20].filter(n=>b.level+1>=n).length;
const tag=r=>({rootAttackId:r.id,abilityId:r.abilityId});
function warn(c,q){
  const {b,t,tick,a}=c,until=tick+b.cl.steel.warning;
  if(!c.ult&&c.disarmed?.()){q.readyAt=tick+21;return;}
  // Project once, including the thrower's own motion during wind-up.
  const lead=Math.min(.32,Math.hypot(t.x-b.x,t.y-b.y)/b.cl.steel.speed*.6);
  const project=(o,k,dt,bound)=>{
    const span=bound-2*o.r;
    const pos=o[k]+dt*(o['v'+k]+o['k'+k]*.3)-o.r;
    return o.r+span-Math.abs(((pos%(2*span))+2*span)%(2*span)-span);
  };
  const gap=(k,size)=>project(t,k,lead+(until-tick)/60,size)-project(b,k,(until-tick)/60,size);
  const angle=Math.atan2(gap('y',a.height),gap('x',a.width));
  const rootAttackId=a.id+':spin:'+b.tie+':'+tick;
  q.spinAim={angle,until,rootAttackId,sign:(b.tie+tick)%2?1:-1};
  c.note('spin-charge',{angle,until,rootAttackId,phase:'prepare'});
}
function launch(c,q,cast,index){
  const {b,tick}=c,{root,angle,sign,stats}=cast;
  const dir=index?-sign:sign;
  const ball={id:root.id+'/'+index,cast,x:b.x,y:b.y,angle,dir,speed:stats.speed,
    spin:0,born:tick,bounces:0};
  q.steel.push(ball);
  c.note('steelball-release',{...tag(root),objectId:ball.id,angle,phase:'release',speed:ball.speed,
    distance:Math.hypot(c.t.x-b.x,c.t.y-b.y),curve:dir*stats.curve});
}
function release(c,q){
  const {b,tick}=c,{rootAttackId,angle,sign}=q.spinAim;
  q.spinAim=null;
  if(!c.room(false,c.ult==='b'?2:1)){q.readyAt=tick+12;return;}
  const ult=c.use(),charge=q.spinCharge,stats=steelStats(c,charge,null,ult);
  const unit=b.atk*b.cl.steel.power[band(b)];
  // Reserve the largest legal area bonus. Each projectile only draws the
  // share earned at its own contact point. A miss cannot fund its twin.
  const max=steelStats(c,charge,'a',ult).multiplier;
  const root=c.root(unit*max*stats.budget,{rootAttackId});
  const cast={angle,sign,unit,root,stats,ult,charge};
  q.spinCharge=0;q.readyAt=tick+stats.cooldown;
  launch(c,q,cast,0);
  if(stats.count===2)q.twin={cast,at:tick+10};
}
function impact(c,o,nx,ny){
  const {x,y,cast,dir}=o,{root,charge,ult,unit}=cast;
  const zone=c.zone(o),u=steelStats(c,charge,zone,ult);
  const firstOnly=c.p(9)==='c'&&cast.paid?.06:0;
  const power=unit*(u.multiplier-firstOnly)*(o.bounces===2?.9:1);
  const direct=power*(u.budget-u.echo)/u.count*(ult?.96:1);
  const normal=ult==='a'?1.05:.78;
  const angle=Math.atan2(ny,nx)+dir*Math.min(25*rad,Math.atan2(u.tangent,normal)+u.turn*rad);
  c.hit(root,'steelball-impact',direct,{x,y,nx:Math.cos(angle),ny:Math.sin(angle),
    push:c.J*Math.hypot(normal,u.tangent),signatureDomain:zone?c.s.zone.id:undefined,
    spin:{cast,dir,tangent:u.tangent,angle:o.angle,turn:u.turn,cadence:u.cadence,echo:power*u.echo},fromX:o.x-Math.cos(o.angle)*8,fromY:o.y-Math.sin(o.angle)*8});
}
// Solve |relative position + u * relative travel| = r1+r2 on the
// current subsegment. Split the integration at the exact wall time.
function timeToHit(t,o,time,dt,vx,vy){
  const dx=t.x-t.px,dy=t.y-t.py;
  const x=t.px+dx*time-o.x,y=t.py+dy*time-o.y;
  const ax=dx-vx,ay=dy-vy;
  const k=x*x+y*y-(radius+t.r)**2,b=x*ax+y*ay,a=ax*ax+ay*ay;
  const d=b*b-a*k;
  const u=k<=0?0:d>=0&&a>0?(-b-Math.sqrt(d))/a:Infinity;
  if(u<0||u>dt)return;
  return {u,angle:Math.atan2(y+u*ay,x+u*ax),t};
}
function segment(c,o,time,dt,vx,vy){
  let first;
  for(const target of c.a.duo?c.b.foes:[c.t]){
    if(!target.alive||target.submerged323)continue;
    const contact=timeToHit(target,o,time,dt,vx,vy);
    if(contact&&(!first||contact.u<first.u))first=contact;
  }
  if(!first)return false;
  const {u,angle,t}=first;
  o.x+=u*vx;o.y+=u*vy;
  const previous=c.s.eventTarget;
  c.s.eventTarget=t;
  if(!untouchable(t,c.tick))impact(c,o,Math.cos(angle),Math.sin(angle));
  c.s.eventTarget=previous;
  return true;
}
function fly(c,o){
  if(c.tick===o.born)return true;
  const {stats,root}=o.cast;
  o.angle+=o.dir*stats.curve*rad/life;
  o.spin+=o.dir*o.speed/(60*radius);
  let time=0;
  while(time<1){
    const vx=Math.cos(o.angle)*o.speed/60,vy=Math.sin(o.angle)*o.speed/60;
    const wall=(v,pos,bound)=>Math.abs(v)<1e-10?Infinity:Math.max(0,((v<0?radius:bound-radius)-pos)/v);
    const ix=wall(vx,o.x,c.a.width),iy=wall(vy,o.y,c.a.height),dt=Math.min(1-time,ix,iy);
    if(c.a.mason311){
      const x=o.x+dt*vx,y=o.y+dt*vy;
      const wall=wallCast311(c.a,o.x,o.y,x,y,radius);
      if(wall){
        // Only a target in front of the capsule can win this tick.
        if(segment(c,o,time,dt*wall.t,vx,vy))return false;
        const shot={owner:c.b,bounces:stats.bounces-o.bounces,r:radius,vx,vy};
        masonShot311(c.a,shot,o.x,o.y,x,y);
        if(shot.cancelled)return false;
        o.x=shot.x;o.y=shot.y;o.angle=shot.angle;
        o.bounces++;o.speed*=stats.retention;
        return c.tick-o.born<life;
      }
    }
    if(segment(c,o,time,dt,vx,vy))return false;
    o.x+=dt*vx;o.y+=dt*vy;time+=dt;
    if(dt<ix&&dt<iy)break;
    if(++o.bounces>stats.bounces)return false;
    o.angle=Math.atan2(iy===dt?-vy:vy,ix===dt?-vx:vx);
    o.speed*=o.bounces===1?stats.retention:.88;
    c.note('steelball-wall',{...tag(root),phase:'resolve',x:o.x,y:o.y,objectId:o.id,bounces:o.bounces});
  }
  return c.tick-o.born<life;
}
export function golden392(c,phase,e){
  const {b,s,tick,t}=c,q=s.state;
  if(phase==='init')Object.assign(q,{steel:[],spinCharge:0,readyAt:18,bodyAt:0});
  if(phase==='before'&&!t.submerged323&&tick>=q.readyAt&&!q.spinAim&&!q.twin&&!q.steel.length)warn(c,q);
  if(phase==='init'||phase==='before'||phase==='post'||phase==='end')phiTick(c,phase);
  if(phase==='wall')outerBounce(c,e);
  if(phase==='contact'&&e.body&&!untouchable(t,tick)){
    const held=q.phi.reservedAt===tick?q.phi.reserved:0;
    const left=q.phi.left-held;
    const bonus=left===2?1.20:left===1?.40:0;
    const domain=tick>=q.bodyAt&&c.zone(e)==='b';
    if(domain)q.bodyAt=tick+120;
    if(bonus){
      q.phi.reservedAt=tick;q.phi.reserved=held+1;
      e.body.phi={first:left===2,dir:q.phi.dir,ownerId:b.id};
      e.body.reward317='phi';
      e.body.push=(e.body.push??0)+(left===2?(b.sig.focus==='c'?.83:.65):.40)*e.J_actual;
    }
    // Only the larger additive share survives. B still starts its cooldown.
    if(domain&&.45>e.body.power*bonus){
      const damage=.45*b.atk,root=c.root(damage,e);
      root.abilityId=s.domain.id;
      c.hit(root,'spin-body-hit',damage,{x:e.x,y:e.y,nx:e.nx,ny:e.ny,push:.22*c.J,signatureDomain:s.domain.id});
    }else if(bonus)e.body.power*=1+bonus;
  }
  if(phase==='hit'&&e.h.phi&&q.phi.left){
    c.note('phi-impact',{rootAttackId:e.h.attackId,x:e.h.x,y:e.h.y,first:q.phi.left===2,lane:s.ultimate?.direction});
    if(!--q.phi.left){delete q.phi;phiTick(c,'spent')}
  }
  if(phase==='step'){
    if(b.teleportedAt!==tick){
      const distance=Math.min(425/60,Math.hypot(b.x-b.px,b.y-b.py));
      q.spinCharge=Math.min(1,q.spinCharge+distance*steelStats(c,0).gain/400);
    }
    if(q.spinAim?.until===tick)release(c,q);
    if(q.twin?.at===tick){if(c.room())launch(c,q,q.twin.cast,1);q.twin=null;}
    q.steel=q.steel.filter(o=>fly(c,o));
    if(q.echo?.at===tick){
      if(q.echo.target.alive)c.hit(q.echo.root,'spin-echo',q.echo.damage,{target:q.echo.target});
      q.echo=null;
    }
  }
  if(phase==='hit'&&e.h.spin){
    const {cast,cadence,echo}=e.h.spin;
    cast.paid=true;
    if(cadence&&!cast.reduced){
      cast.reduced=true;
      q.readyAt-=Math.min(cadence,cast.stats.cooldown-Math.ceil(.7*b.cl.steel.cooldown));
    }
    if(echo)q.echo={at:tick+15,root:cast.root,damage:echo,target:e.h.target};
  }
  if(phase==='end')Object.assign(q,{steel:[],spinAim:null,twin:null,echo:null,readyAt:undefined});
}
export function steelObjects(b){
  return b.sig.state.steel.map(o=>({id:o.id,kind:'steelball',ownerId:b.id,x:o.x,y:o.y,
    angle:o.spin,dir:o.dir,heading:o.angle,r:radius,upgraded:!!o.cast.ult,...tag(o.cast.root)}));
}
