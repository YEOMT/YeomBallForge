import {areaHit} from './area-hit.js';
import {deniesMotion} from './unstoppable-v393.js';
import {isMotionFrozen} from './hero-contracts.js';
import {wallCast311} from './mason-walls311.js';

const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
const LIFE=116;
function launch(c,s){
  const {p,b,t,tick,skillUnit:D}=c,zone=c.zone(),count=c.ult==='b'?2:1;
  if(!c.room(false,count))return;
  if(!c.ult&&c.disarmed?.()){s.ready=tick+21;return;}
  const ult=c.use(),angle=Math.atan2(t.y-b.y,t.x-b.x);
  const out=ult==='a'||zone==='a'?.65:zone==='b'?.35:.50;
  const speed=ult==='a'?1.23:ult==='c'?.82:1;
  const base=.80*D*(zone==='a'?1.08:1)*(ult==='a'?1.18:ult==='b'?1.20:ult==='c'?1.15:1);
  const amount=[base*out,base*(1-out)];
  const gain=['a','b'].map(k=>1+(c.s.focus==='b'&&k==='b'?.10:0)+(p(3)===k?.06:0)+(p(12)===k?.07:0)+(p(15)===k?.08:0));
  const root=c.root(amount[0]*(gain[0]+(p(18)==='a'?.1:0))+amount[1]*(gain[1]+(p(18)==='b'?.1:0)));
  const r=Math.min(27,17*(ult==='a'?.73:ult==='c'?1.36:1)*
    (1+(c.s.focus==='c'?.08:0)+(p(3)==='c'?.09:0)+(p(12)==='c'?.06:0)+(zone&&p(18)==='c'?.08:0)));
  const streams=[];
  for(let i=0;i<count;i++){
    const theta=angle+(count===1?0:i===0?-.20:.20);
    streams.push({streamId:root.id+':'+i,x:b.x,y:b.y,angle:theta,travel:0,returning:false,loss:1});
  }
  s.cast={root,streams,r,amount,gain,zone,started:tick,hit:[false,false],preserved:false,
    distance:145*(p(6)==='c'?1.06:1),speed:[340*speed*(p(6)==='a'?1.05:1),
      306*speed*(p(6)==='b'?1.05:1)*(ult==='c'?.86:1)]};
  s.stats.launched++;
  s.ready=tick+126;
  c.note('current311-launch',{rootAttackId:root.id,count,angle,r});
}

function startReturn(c,s,cast,w){
  const {b,tick}=c;
  // Freeze the return point now. A later movement, blink or swap of either
  // player cannot redirect the wave. Only a physical wall can turn it again.
  w.returning=true;
  w.angle=Math.atan2(b.y-w.y,b.x-w.x);
  w.remaining=Math.hypot(b.x-w.x,b.y-w.y);
  s.foam={x:w.x,y:w.y,r:cast.r,at:tick};
  c.note('current311-return',{rootAttackId:cast.root.id,abilityId:cast.root.abilityId,
    x:w.x,y:w.y,angle:w.angle});
}

// Intersect the directed segment and the target disc. This is deliberately
// not a homing steering function. Split streams share the same two hit bits.
function tryHit(c,cast,w,x,y,nx,ny){
  if(c.t.submerged323)return;
  const {p,t,J}=c,i=Number(w.returning);
  const bit=1<<((t.seat??0)*2+i);
  if(cast.bits&bit)return;
  const vx=w.x-x,vy=w.y-y;
  const f=clamp(((t.x-x)*vx+(t.y-y)*vy)/(vx*vx+vy*vy||1),0,1);
  const px=x+f*vx,py=y+f*vy;
  const tolerance=!i&&p(9)==='c'?1.05:1;
  if(Math.hypot(px-t.x,py-t.y)>t.r+cast.r*tolerance)return;
  cast.bits=(cast.bits??0)|bit;cast.hit[i]=true;
  // Split streams share one payment per direction, but only the same
  // stream coming back across the same enemy earns the return bonus.
  const linked=i&&w.outIds?.has(t.id);
  if(!i)(w.outIds??=new Set()).add(t.id);
  const k=i?'b':'a';
  const damage=cast.amount[i]*(cast.gain[i]+(p(18)===k&&c.zone(t)?.1:0));
  const push=J*(.08+(!i&&c.s.focus==='a'?.06:0)+(p(9)===k?(i?.04:.08):0)+(i&&cast.zone==='b'?.06:0));
  areaHit(c,cast.root,i?'current311-back':'current311-out',damage,t,{nx,ny,push,wave:w,
    ...(linked?{reward317:'return',bonus317:.28}:{}),
    x:t.x-nx*t.r,y:t.y-ny*t.r,fromX:x,fromY:y,comboIndex:i+1,final:!!i});
}

function advance(c,s,cast,w){
  const {a,p}=c;
  const r=cast.r;
  const x=w.x,y=w.y,nx=Math.cos(w.angle),ny=Math.sin(w.angle);
  const max=w.returning?w.remaining:cast.distance-w.travel;
  const delta=Math.min(max,cast.speed[Number(w.returning)]*w.loss/60);
  // The drawing can extend beyond the arena when a wide wave starts at an
  // edge. Resolve the centre path first, including the nearest temporary wall.
  const edgeX=nx<0?-x/nx:nx>0?(a.width-x)/nx:Infinity;
  const edgeY=ny<0?-y/ny:ny>0?(a.height-y)/ny:Infinity;
  const len=clamp(Math.min(delta,edgeX,edgeY),0,delta);
  const toX=x+nx*len,toY=y+ny*len;
  const wall=wallCast311(a,x,y,toX,toY,r);
  w.x=wall?wall.x:toX;
  w.y=wall?wall.y:toY;
  const travelled=wall?len*wall.t:len;
  if(a.duo){
    const d=t=>(t.x-x)**2+(t.y-y)**2;
    for(const t of c.b.foes.filter(t=>t.alive).sort((u,v)=>d(u)-d(v))){
      c.s.eventTarget=t;
      tryHit(c,cast,w,x,y,nx,ny);
    }
    c.s.eventTarget=null;
  }else tryHit(c,cast,w,x,y,nx,ny);
  if(w.returning){
    w.remaining-=travelled;
    if(w.remaining<=1e-6)return false;
  }else{
    w.travel+=travelled;
    if(w.travel>=cast.distance-1e-6){startReturn(c,s,cast,w);return true;}
  }
  if(wall||len<delta){
    const wx=wall?wall.nx:edgeX<=edgeY?-Math.sign(nx):0;
    const wy=wall?wall.ny:edgeY<edgeX?-Math.sign(ny):0;
    const dot=nx*wx+ny*wy;
    w.angle=Math.atan2(ny-2*dot*wy,nx-2*dot*wx);
    if(!wall&&!cast.preserved&&p(15)==='c'){
      w.loss*=.96;cast.preserved=true;
    }else w.loss*=.88;
    w.x=clamp(w.x+wx*.01,0,a.width);
    w.y=clamp(w.y+wy*.01,0,a.height);
    if(w.loss<.45)return false;
  }
  return true;
}

function finish(c,s){
  const {cast,stats}=s;
  stats.maxObjectLife=Math.max(stats.maxObjectLife,c.tick-cast.started);
  const [out,back]=cast.hit;
  if(!out&&!back)stats.missed++;
  if(back)stats[out?'bothHit':'onlyReturn']++;
  if(c.p(12)==='b')s.ready-=10;
  c.note('current311-end',{rootAttackId:cast.root.id,abilityId:cast.root.abilityId,out,back});
  s.cast=null;
}

export function current311(c,phase,e){
  if(phase==='init'){
    c.s.state.current311={ready:30,stats:{launched:0,outgoingHit:0,returnHit:0,
      bothHit:0,onlyReturn:0,missed:0,maxObjectLife:0,outDamage:0,backDamage:0}};
    return;
  }
  const s=c.s.state.current311;
  if(phase==='step'){
    if(s.foam&&c.tick-s.foam.at>=12)s.foam=null;
    if(s.vortex&&c.tick-s.vortex.at>=12)s.vortex=null;
    if(!s.cast&&c.tick>=s.ready)launch(c,s);
    const v=s.cast;
    if(!v)return;
    for(let i=v.streams.length-1;i>=0;i--){
      if(!advance(c,s,v,v.streams[i]))v.streams.splice(i,1);
    }
    if(!v.streams.length||c.tick-v.started>=LIFE)finish(c,s);
  }else if(phase==='hit'){
    const {h}=e,w=h.wave;
    if(w){
      const shift=(h.target?.seat??0)*2;
      w.paid=(w.paid??0)|((h.final?2:1)<<shift);
      if((w.paid>>shift&3)===3&&!w.combined){
        w.combined=true;
        const {a,t,b,tick}=c;
        s.vortex={x:t.x,y:t.y,r:24,at:tick};
        c.note('current311-whirl',{rootAttackId:h.attackId,streamId:w.streamId,x:t.x,y:t.y});
        if(Math.hypot(t.vx+t.kx,t.vy+t.ky)>0&&!a.sig?.grip39&&!t.grip&&!isMotionFrozen(a,t)&&!t.sig?.state.pendulum&&!deniesMotion(a,t,b,'kick')){
          const d=Math.atan2(h.ny,h.nx)-Math.atan2(t.vy+t.ky,t.vx+t.kx);
          const max=Math.PI/15*(t.trait?.params?.impulse??1);
          const turn=clamp(Math.atan2(Math.sin(d),Math.cos(d)),-max,max);
          for(const [x,y] of [['vx','vy'],['kx','ky']]){
            const u=t[x],v=t[y];
            t[x]=u*Math.cos(turn)-v*Math.sin(turn);t[y]=v*Math.cos(turn)+u*Math.sin(turn);
          }
        }
      }
    }
    if(e.h.kind==='current311-out'){s.stats.outgoingHit++;s.stats.outDamage+=e.amount;}
    if(e.h.kind==='current311-back'){s.stats.returnHit++;s.stats.backDamage+=e.amount;}
  }else if(phase==='end'){s.cast=s.vortex=s.foam=null;}
}

export function currentSnapshot(b){
  const {cast,vortex,foam}=b.sig.state.current311;
  if(!cast&&!vortex&&!foam)return;
  return {waves:cast?cast.streams.map(({streamId,x,y,angle,returning})=>({streamId,x,y,angle,returning,r:cast.r})):[],
    ...(foam?{foam:{...foam}}:{}),...(vortex?{vortex:{...vortex}}:{})};
}
