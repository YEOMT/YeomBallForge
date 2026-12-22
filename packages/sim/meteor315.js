import {untouchable} from './signature-grab39.js';
const degree=Math.PI/180;
const clamp=(n,hi=1)=>Math.min(hi,Math.max(0,n));

// Squared distance from a point to a finite segment.
function dist2(x,y,dx,dy){
  const h=clamp(-(x*dx+y*dy)/(dx*dx+dy*dy||1));
  return (x+h*dx)**2+(y+h*dy)**2;
}

// Sweep the target's centre in local tail space. The closest point on a
// closed sector is on one radial edge or on the circular arc. Clip the
// relative segment to the two angular half planes before testing the arc.
export function touchesTail315(x,y,ex,ey,length,half,r){
  const dx=ex-x,dy=ey-y,cs=Math.cos(half),sn=Math.sin(half);
  let lo=0,hi=1;
  for(const sign of [-1,1]){
    const u=cs*length,v=sn*length*sign;
    if(Math.min(dist2(x-u,y-v,dx,dy),dist2(x,y,dx,dy),
      dist2(x,y,-u,-v),dist2(ex,ey,-u,-v))<=r*r)return true;
    const h=x*sn+sign*y*cs,d=dx*sn+sign*dy*cs;
    if(!d){if(h<0)hi=-1;}
    else if(d>0)lo=Math.max(lo,-h/d);
    else hi=Math.min(hi,-h/d);
  }
  return lo<=hi&&dist2(x+lo*dx,y+lo*dy,(hi-lo)*dx,(hi-lo)*dy)<=(length+r)**2;
}
function sweeping(c,f){
  const {b,t,tick}=c;
  if(t.teleportedAt===tick||b.teleportedAt===tick||c.a.sig.grip39||b.grip||t.grip)return false;
  const own=f.wall,other=c.a.duo?f.walls?.[t.seat]:f.opponentWall;
  const stops=[0,1];
  if(own)stops.push(own.time);
  if(other)stops.push(other.time);
  if(stops.length>2)stops.sort((a,b)=>a-b);
  const shape=meteorView315(c);
  for(let i=1;i<stops.length;i++){
    const lo=stops[i-1],hi=stops[i];
    if(lo===hi)continue;
    const [x0,y0]=point(b,own,lo),[x1,y1]=point(b,own,hi);
    const [tx0,ty0]=point(t,other,lo),[tx1,ty1]=point(t,other,hi);
    const heading=own?(lo>=own.time?Math.atan2(own.outgoingY,own.outgoingX):Math.atan2(own.incomingY,own.incomingX)):f.angle;
    // Both lobes originate at the rear surface and draw against one shared cap.
    for(const split of shape.split?[-20,20]:[0]){
      const angle=heading+Math.PI+split*degree,nx=Math.cos(angle),ny=Math.sin(angle);
      const sx=tx0-x0+b.r*Math.cos(heading),sy=ty0-y0+b.r*Math.sin(heading);
      const ex=tx1-x1+b.r*Math.cos(heading),ey=ty1-y1+b.r*Math.sin(heading);
      if(touchesTail315(sx*nx+sy*ny,sy*nx-sx*ny,ex*nx+ey*ny,ey*nx-ex*ny,
        b.r*shape.tail,shape.half,t.r))return true;
    }
  }
  return false;
}
function point(b,wall,t){
  if(wall&&t<=wall.time){
    const k=t/(wall.time||1);
    return [b.px+(wall.cx-b.px)*k,b.py+(wall.cy-b.py)*k];
  }
  const from=wall?.time??0,h=(t-from)/(1-from||1),x=wall?.cx??b.px,y=wall?.cy??b.py;
  return [x+(b.x-x)*h,y+(b.y-y)*h];
}

function burst(c,f){
  const {p,tick}=c;
  f.procs++;
  f.repeat=f.phase==='pause';
  if(!f.repeat){
    f.ult=c.use();
    f.extra=f.ult==='c'?2:0;
  }else f.extra--;
  f.end=tick+(f.repeat?36:72+12*(c.s.focus==='c')+8*(p(12)==='c'));
  f.tailHits=0;f.next=tick;f.front=true;f.extended=false;
  f.phase='burst';
  c.note('meteor-start',{duration:f.end-tick});
}
function advance(c,f){
  const {p,tick,s}=c;
  f.wall=f.opponentWall=undefined;
  if(f.walls)f.walls.length=0;
  if(tick>=f.end){
    switch(f.phase){
      case 'charge':f.phase='ignite';f.end=tick+15;break;
      case 'pause':
      case 'ignite':burst(c,f);break;
      case 'burst':
        f.phase=f.extra?'pause':'cool';
        f.end=tick+(f.extra?12:30-8*(p(15)==='c'));
        f.front=false;
        break;
      case 'cool':f.phase='charge';f.end=tick+150-12*(p(3)==='c');f.ignited=false;f.ult=undefined;break;
    }
  }
  s.state.drive=f.phase==='burst'?1.45+.05*(p(6)==='c')+.1*(tick<f.fastUntil):1;
}
function front(c,f,e){
  const {p,tick}=c;
  if(!f.front||!(e.measuredClosing>0)||untouchable(c.t,tick))return;
  f.front=false;f.frontAt=tick;f.frontId=c.t.id;
  const units=.40+.13*(c.s.focus==='a'&&tick<f.bouncedUntil)+.06*(p(3)==='a')+.09*(p(9)==='a')+.18*(p(15)==='a'&&tick<f.bouncedUntil)
    +.12*(tick<f.fastUntil)+.12*!!(c.zone()&&p(18)==='a')+.95*(f.ult==='a');
  const damage=units*c.D*(f.repeat?.60:1),root=c.root(damage,e);
  const push=(.35+.08*(p(6)==='a')+.25*(f.ult==='a'))*c.J;
  const {nx,ny,x,y}=e;
  if(f.ult)root.abilityId=c.s.ultimate.id;
  if(e.body){
    const direct=damage*root.scale;
    Object.assign(e.body,{kind:'meteor-front',nx,ny,x,y,push,signatureDirect:direct,
      signatureLimit:root.bodyAllocated+direct,power:e.body.power+direct/c.b.atk});
  }else c.hit(root,'meteor-front',damage,{nx,ny,x,y,push});
  if(p(12)==='a'){
    // Return 10% of the contact's recoil along the normal. Never reverse
    // the contact impulse or damp the tangential velocity.
    c.kick(c.b,nx,ny,e.J_actual*.1);
  }
}
function tail(c,f){
  const {tick,p}=c;
  if(f.frontAt===tick&&(!c.a.duo||f.frontId===c.t.id)||tick<f.next||f.tailHits>=(f.repeat?2:3)||untouchable(c.t,tick)||!sweeping(c,f))return;
  f.next=tick+15;f.tailHits++;
  const units=.18+.09*(c.s.focus==='b'&&f.tailHits===3)+.02*(p(3)==='b')+.12*(f.tailHits===3&&p(15)==='b')+
    .035*!!(c.zone()&&p(18)==='b')+.28*(f.ult==='b');
  const damage=units*c.skillUnit*(f.repeat?.60:1);
  c.hit(c.root(damage),'meteor-tail',damage,{
    push:(.06+.04*(p(12)==='b'))*c.J,abilityId:f.ult?c.s.ultimate.id:undefined
  });
}
export function meteor315(c,phase,e){
  const {b,p,s,tick}=c;
  if(phase==='init'){
    s.state.v315={phase:'charge',end:151-12*(p(3)==='c'),angle:b.heading,procs:0};
    return;
  }
  const f=s.state.v315;
  if(phase==='before')advance(c,f);
  if(phase==='wall'&&b.teleportedAt!==tick){
    f.wall=e;
    f.bouncedUntil=tick+24;
    if(c.zone()==='a')f.fastUntil=tick+24;
    if(f.phase==='charge'&&p(9)==='c'&&!f.ignited){
      f.ignited=true;f.end=Math.max(tick+1,f.end-10);
    }
  }
  if(phase==='enemy-wall'){
    if(c.a.duo)(f.walls??=[])[c.t.seat]=e;
    else f.opponentWall=e;
  }
  if(phase==='contact'&&f.phase==='burst')front(c,f,e);
  if(phase!=='step')return;
  const vx=b.vx+b.kx,vy=b.vy+b.ky;
  if(Math.hypot(vx,vy)>.01)f.angle=Math.atan2(vy,vx);
  if(f.phase==='burst'){
    if(!f.extended&&c.zone()&&p(18)==='c'){
      f.extended=true;f.end+=10;
    }
    tail(c,f);
    if(c.a.duo&&tick>=f.next){
      const other=b.foes.find(t=>t.alive&&t!==c.t);
      if(other){s.eventTarget=other;tail(c,f);s.eventTarget=null;}
    }
  }
}
export function meteorView315(c){
  const f=c.s.state.v315;
  return {phase:f.phase==='pause'?'cool':f.phase,end:f.end,angle:f.angle,
    tail:3.5+.25*(c.s.focus==='b')+.35*(c.p(6)==='b')+(f.ult==='b'),half:(27.5+5*(c.p(9)==='b'))*degree,
    split:c.zone()==='b',front:!!f.front,ult:f.ult,repeat:!!f.repeat};
}
