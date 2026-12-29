// During a swing, integrate one angular coordinate. The rope is never
// entered in a damage map, a projectile list, or the body-pair broad phase.
import {mergeArmor,endArmor} from './unstoppable-v393.js';
import {COMBAT} from '../content/classes.js';

const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const toward=(p,v)=>Math.cos(p.theta)*v.x-Math.sin(p.theta)*v.y;
const tip=(p,angle)=>({x:p.ax+p.L*Math.sin(angle),y:p.ay+p.L*Math.cos(angle)});
const capOmega=(p,v)=>clamp(v,-p.cap,p.cap);
function sync(b,p){
  const c=Math.cos(p.theta),s=Math.sin(p.theta);
  b.x=p.ax+p.L*s;
  b.y=p.ay+p.L*c;
  b.vx=p.speed*c;
  b.vy=-p.speed*s;
  b.kx=b.ky=0;
  b.heading=Math.atan2(b.vy,b.vx);
}

function configure(c){
  const {a,b,p}=c;
  const L=Math.min(a.height-b.r-4,.64*a.height*(p(6)==='b'?1.02:1));
  // The seeded spawn cell chooses the half arc. A small per-seat offset
  // avoids aligning both pivots exactly in a mirror match.
  const side=b.x<a.width/2?-1:1,ax=a.width/2+side*2,ay=1;
  const hard=Math.min(.68,Math.asin(clamp((Math.min(ax,a.width-ax)-b.r-1)/L,0,1)));
  const theta=side*Math.min(hard,.39+.10*(.5+.5*Math.cos(b.heading)));
  const speed=-side*(75+20*Math.abs(Math.sin(b.heading)));
  const state=c.s.state.pendulum={L,ax,ay,theta,omega:speed/L,speed,
    hard,cap:Math.min(2.6,COMBAT.speedCap/L),direction:-side,arcUntil:-1,
    restore:0,angularScale:1,motion:'swing',
    momentum:0,maxUntil:0,maxHits:0,pass:0,side:0,crossed:false};
  a.pendulum311=true;
  sync(b,state);
  b.px=b.x;b.py=b.y;
}

function project(b,p){
  // All free-body impulses have already been divided by mass. Reject the
  // radial component and retain their signed angular momentum / (m L²).
  const v=toward(p,{x:b.vx+b.kx,y:b.vy+b.ky});
  if(!Number.isFinite(v))return;
  const dv=v-p.speed;
  if(Math.abs(dv)>.00001){
    p.omega=capOmega(p,p.omega+dv/p.L);
    p.restore=1;
    p.speed=p.omega*p.L*p.angularScale;
  }
}

// The magnitude is measured on the external velocity channel after mass,
// resistance and control immunity. Ordinary elastic exchanges use vx/vy.
const BREAK_SPEED=100, FREE_TICKS=30, MIN_CATCH=60;
const MAX_REEL_SPEED=235, REEL_ACCEL=1440;

function resetMomentum(a,b,p){
  if(p.maxUntil){
    b.cl.mass=b.baseCombat.mass;
    if(b.armor?.reason==='pendulum-max')endArmor(a,b);
    p.maxUntil=p.momentum=p.maxHits=0;
  }
  // Keep only completed round trips when the rope is no longer taut.
  p.momentum-=p.momentum%2;
  p.side=0;
  p.crossed=p.inCenter=false;
}

export function sweep317(a,b,p){
  if(b.teleportedAt===a.tick||p.motion!=='swing'||b.grip){
    resetMomentum(a,b,p);return;
  }
  const amplitude=p.amplitude??p.hard;
  const center=Math.abs(p.theta)<=amplitude*.30;
  if(center&&!p.inCenter)p.pass++;
  p.inCenter=center;
  if(p.maxUntil)return;
  const edge=Math.abs(p.theta)>=amplitude*.65;
  const side=Math.sign(p.theta);
  // Only an integrated centre crossing counts. A separation correction that
  // happens to push us across x=anchor is not a legitimate half swing.
  if(p.side&&p.previousTheta*p.side>0&&p.theta*p.side<=0)
    p.crossed=Math.abs(p.incoming)>=p.centreSpeed*.5;
  if(!edge)return;
  if(p.side&&side!==p.side&&p.crossed){
    if(++p.momentum===4){
      p.maxUntil=a.tick+150;
      p.maxHits=0;
      b.cl.mass=b.baseCombat.mass*1.50;
      mergeArmor(a,b,'pendulum-max',b.id+':peak:'+a.tick,150);
      b.sig.adapter.note('pendulum-max',{duration:150});
    }
  }
  p.side=side;
  p.crossed=false;
}

function fly(a,b,p,tick){
  resetMomentum(a,b,p);
  p.motion='flight';
  p.releasedAt=tick;p.freeTicks=FREE_TICKS;
  p.arcUntil=-1;
}

// Never let an old kick tail restart the flight clock. A new, paid blow
// during recovery can interrupt the reel, just like a second throw.
export function pendulumKick311(a,b,accepted){
  const p=b.sig?.state.pendulum;
  if(p&&accepted>=BREAK_SPEED&&p.motion!=='held')fly(a,b,p,a.tick);
}

// Called only by a committed enemy shot, after all grip/armor/cancel checks.
export function releaseShot318(a,b){
  const p=b.sig?.state.pendulum;
  if(!p||p.motion==='held')return;
  fly(a,b,p,a.tick);
  p.freeTicks=40;
}

function checkRelease(a,b,p){
  // Include accumulated and scripted kicks only on a taut rope. During
  // flight the decaying tail of the same hit must not reset releasedAt.
  if(p.motion==='held'||(p.motion==='swing'&&Math.hypot(b.kx,b.ky)>=BREAK_SPEED))fly(a,b,p,a.tick);
}

function reel(a,b,p,slow){
  const dx=b.x-p.ax,dy=b.y-p.ay,r=Math.hypot(dx,dy);
  const angle=Math.atan2(dx,dy);
  const vx=b.vx+b.kx,vy=b.vy+b.ky;
  const tangent=Math.cos(angle)*vx-Math.sin(angle)*vy;
  const radial=Math.sin(angle)*vx+Math.cos(angle)*vy;
  const age=a.tick-p.releasedAt,dt=1/COMBAT.hz;
  const step=REEL_ACCEL*dt*slow;
  // Reattach only after the normal integrator actually reached the arc.
  // An intervening pair separation, wall or hit can veto a catch.
  if(age>=MIN_CATCH&&Math.abs(r-p.L)<1e-6&&Math.abs(angle)<p.hard&&
      Math.abs(radial)<=step&&Math.abs(tangent)<=p.cap*p.L){
    p.theta=angle;p.angularScale=slow;p.speed=tangent;
    p.omega=capOmega(p,tangent/(p.L*Math.max(.01,slow)));
    p.motion='swing';p.restore=1;
    return true;
  }
  // Aim one tangential step ahead on the nearest legal arc. Limit the
  // change in velocity as well as the requested speed. The ordinary mover
  // still integrates position, kick decay, walls and swept contacts.
  const edge=p.hard-.045;
  const coast=clamp(tangent*.96,-148*slow,148*slow);
  const theta=clamp(angle,-edge,edge);
  const nearest=tip(p,theta),next=tip(p,clamp(theta+coast*dt/p.L,-edge,edge));
  const x=nearest.x-b.x,y=nearest.y-b.y;
  const approach=Math.hypot(x,y)<=.35?COMBAT.hz:10;
  let ux=x*approach+(next.x-nearest.x)/dt,uy=y*approach+(next.y-nearest.y)/dt;
  const limit=Math.min(1,MAX_REEL_SPEED*slow/Math.max(1,Math.hypot(ux,uy)));
  ux*=limit;uy*=limit;
  const f=Math.min(1,step/Math.max(1e-9,Math.hypot(ux-vx,uy-vy)));
  b.vx+=(ux-vx)*f;b.vy+=(uy-vy)*f;
  return false;
}

export function movePendulum311(a,b,slow=1){
  const c=b.sig.adapter,p=c.s.state.pendulum;
  const z=c.zone(),pick=c.p;
  checkRelease(a,b,p);
  if(p.motion==='flight'&&a.tick-p.releasedAt>(p.freeTicks??FREE_TICKS))p.motion='return';
  if(p.motion==='flight'||(p.motion==='return'&&!reel(a,b,p,slow)))return false;
  project(b,p);
  // A portal or a force field can alter momentum but never move
  // the anchor. Start this sweep from the last point on the rope.
  sync(b,p);b.px=b.x;b.py=b.y;b.previousAngle=b.angle;
  const freq=1+(c.s.focus==='a'?.04:0)+(pick(3)==='a'?.03:0)+(pick(9)==='a'?.03:0)+(pick(15)==='a'?.04:0)
    +(z==='a'?.15:z==='b'?-.07:0)+(z&&pick(18)==='a'?.05:0);
  const target=Math.min(p.hard-.01,.51+(pick(3)==='b'?.04:0)+(pick(12)==='b'?.04:0)
    +(pick(15)==='b'?.04:0)+(z==='b'?.065:z==='a'?-.045:0)+(z&&pick(18)==='b'?.03:0));
  // The orbit's commanded amplitude varies by zone and build. The hard
  // safety stop beyond that orbit is not a reachable turning point.
  p.amplitude=target;
  const swingFreq=freq*(b.lastPickSpeed??1);
  const g=1100*swingFreq*swingFreq,gravity=g/p.L;
  // Peak tangential speed for this swing, from potential to kinetic
  // energy; the global speed limiter isn't the speed of this orbit.
  p.centreSpeed=Math.min(p.cap*p.L,Math.sqrt(2*g*p.L*(1-Math.cos(target))));
  const drag=.29*(pick(6)==='a'?.96:1);
  const abs=Math.abs(p.theta);
  // Restore missing mechanical energy with torque, never by editing theta
  // or assigning a desired velocity. A weak launch from rest avoids stalling.
  const energyError=gravity*(Math.cos(p.theta)-Math.cos(target))-.5*p.omega*p.omega;
  if(Math.abs(p.omega)>.02)p.direction=Math.sign(p.omega);
  else if(abs>.025)p.direction=-Math.sign(p.theta);
  // Compress the impulse recovery window without losing its motor assistance.
  const recovery=pick(12)==='a'?46:50;
  const gain=(c.s.focus==='b'&&abs>target*.68?1.73:1.45)*(abs>target*.68&&pick(9)==='b'?1.04:1)
    *(1+.28*p.restore*50/recovery);
  const motor=clamp(gain*energyError,-2.65,2.65)*p.direction;
  p.restore=Math.max(0,p.restore-1/recovery);
  const stop=Math.max(0,abs-p.hard+.07);
  const brake=Math.sign(p.theta)*stop*130;
  p.angularScale=clamp(slow,0,1);
  const dt=p.angularScale/60;
  p.omega=capOmega(p,p.omega+(-gravity*Math.sin(p.theta)-drag*p.omega+motor-brake)*dt);
  p.previousTheta=p.theta;p.movedAt=a.tick;
  const next=p.theta+p.omega*dt;
  if(Math.abs(next)>p.hard)p.omega*=-.38;
  p.theta=clamp(next,-p.hard,p.hard);
  p.speed=p.omega*p.L*p.angularScale;
  p.incoming=p.speed;
  sweep317(a,b,p);
  b.angle=p.theta;
  sync(b,p);
  return true;
}

// The generic solver separates bodies along the normal. Only a small
// tangential correction is admissible and only once per physical tick.
// Long relocations (swap, grab, teleport) cannot become a sweep attack.
export function constrainPendulum311(a){
  for(const b of a.balls){
    const p=b.sig?.state.pendulum;
    if(!p)continue;
    // The two-body grip owns both centres until release. The throw sets
    // the velocity before the end-of-tick constraint runs.
    if(b.grip||a.sig.grip39?.owner===b.sig.enemy){
      resetMomentum(a,b,p);
      p.motion='held';p.arcUntil=-1;
      continue;
    }
    if(b.teleportedAt===a.tick)resetMomentum(a,b,p);
    checkRelease(a,b,p);
    if(p.motion!=='swing')continue;
    project(b,p);
    const expected=tip(p,p.theta);
    const dx=b.x-expected.x,dy=b.y-expected.y;
    if((Math.abs(dx)+Math.abs(dy)>.00001)&&p.corrected!==a.tick&&p.movedAt===a.tick&&
      Math.hypot(dx,dy)<b.r&&b.teleportedAt!==a.tick&&!a.sig.grip39&&!b.grip){
      const delta=toward(p,{x:dx,y:dy})/p.L;
      const maxTravel=COMBAT.speedCap/(p.L*60);
      p.theta=clamp(p.theta+clamp(delta,-.018,.018),
        Math.max(-p.hard,p.previousTheta-maxTravel),Math.min(p.hard,p.previousTheta+maxTravel));
      p.corrected=a.tick;
    }
    // The free-body projection of a capsule hit need not lie on the
    // rope. Solve the rope/capsule intersection on this tick's arc.
    if(a.mason311?.length){
      const safe=theta=>{
        const q=tip(p,theta);
        return !a.mason311.some(w=>{
          if(!w.active)return false;
          const dx=q.x-w.x,dy=q.y-w.y;
          const d=clamp(dx*w.tx+dy*w.ty,-w.length/2,w.length/2);
          return Math.hypot(dx-d*w.tx,dy-d*w.ty)<w.thickness/2+b.r;
        });
      };
      if(!safe(p.theta)&&p.previousTheta!=null&&safe(p.previousTheta)){
        let free=p.previousTheta,inside=p.theta;
        for(let i=0;i<20;i++){
          const mid=(free+inside)/2;
          if(safe(mid))free=mid;else inside=mid;
        }
        if((inside-free)*p.omega>0){
          p.omega*=-.91;
          p.speed=p.omega*p.L*p.angularScale;
        }
        p.theta=free;
      }
    }
    sync(b,p);
  }
}

function contact(c,e,p){
  const {tick,b,J,skillUnit:D}=c;
  const pick=c.p,dir=Math.sign(p.incoming),center=Math.abs(p.theta)<=.30;
  if(!e.body||e.J_actual<=0)return;
  const slam=tick<p.maxUntil&&p.inCenter&&Math.abs(p.incoming)>=.5*p.centreSpeed&&
    p.maxHits<2&&p.lastHitPass!==p.pass;
  if(slam){
    p.maxHits++;p.lastHitPass=p.pass;
    c.note('pendulum-smash',{x:e.x,y:e.y,index:p.maxHits,rootAttackId:e.rootAttackId});
  }
  const z=c.zone(),precise=Math.abs(p.theta)<=.18;
  if(p.echo&&tick>p.echo.at&&dir===-p.echo.dir){
    const {root,amount}=p.echo;
    c.hit(root,'pendulum311-echo',amount,{nx:e.nx,ny:e.ny,x:e.x,y:e.y,push:.35*J});
    delete p.echo;
  }
  c.note('pendulum311-contact',{x:e.x,y:e.y,rootAttackId:e.rootAttackId,central:center});
  if(!center)return;
  const ult=c.use();
  const gain=1+(slam&&c.s.focus==='c'?.16:0)+(pick(3)==='c'?.05:0)+(precise&&pick(9)==='c'?.06:0)
    +(precise&&pick(15)==='c'?.07:0);
  const degrees=Math.abs(p.theta)*180/Math.PI;
  const precision=b.level!==19?1:degrees<=5?1.35:degrees<=10?1.15:1;
  const direct=D*.45*(.92*gain+(ult==='a'?.92:0))*precision;
  const follow=D*(ult==='b'?.61:ult==='c'?.40:0);
  const root=c.root(direct+follow,e);
  if(slam){
    // Raise only the amount reserved for this contact's original H0.
    root.limit+=.65*root.bodyAllocated;
    root.bodyAllocated*=1.65;
    e.body.signatureLimit=root.bodyAllocated;
    e.body.power*=1.65/(c.a.duo?.85:.92);
  }
  const impulse=J*(.22+(z==='b'?.15:0)+(pick(6)==='c'?.04:0)
    +(pick(18)==='c'&&z?.08:0)+(ult==='a'?.42:0));
  c.hit(root,'pendulum311-apex',direct,{nx:e.nx,ny:e.ny,x:e.x,y:e.y,push:impulse*(precision===1.35?1.25:1)*(slam?1.50:1),apexAngle:p.theta});
  if(pick(12)==='c'){
    // Preserve a small share of the pre-collision tangent.
    const loss=p.incoming-toward(p,{x:b.vx+b.kx,y:b.vy+b.ky});
    b.vx+=.06*loss*Math.cos(p.theta);
    b.vy-=.06*loss*Math.sin(p.theta);
  }
  p.arcUntil=tick+17;
  if(ult==='b')p.echo={root,dir,amount:follow,at:tick,until:tick+178};
  if(ult==='c')p.arc={root,angle:p.theta,amount:follow,due:tick+3};
}

export function pendulum311(c,phase,e){
  if(phase==='init')return configure(c);
  const p=c.s.state.pendulum;
  if(phase==='before'&&p.maxUntil&&c.tick>=p.maxUntil)resetMomentum(c.a,c.b,p);
  if(phase==='contact'){
    if(e.body)e.body.power=(e.body.power??c.b.cl.bodyPower)*(c.a.duo?.85:.92);
    if(p.motion==='swing')contact(c,e,p);
  }
  if(phase==='before'&&p.echo&&p.echo.until<=c.tick)delete p.echo;
  if(phase==='step'&&p.arc&&p.arc.due<=c.tick){
    const {angle,amount,root}=p.arc,t=c.t;
    delete p.arc;
    const nearest=clamp(Math.atan2(t.x-p.ax,t.y-p.ay),angle-.19,angle+.19);
    const {x,y}=tip(p,nearest);
    const d=Math.hypot(x-t.x,y-t.y);
    c.note('pendulum311-arc',{x,y,rootAttackId:root.id,abilityId:root.abilityId});
    if(d<=t.r+24)c.hit(root,'pendulum311-resonance',amount,{x,y,
      nx:(t.x-x)/(d||1),ny:(t.y-y)/(d||1),push:.15*c.J});
  }
  if(phase==='end'){resetMomentum(c.a,c.b,p);delete p.arc;delete p.echo;}
}

export function pendulumSnapshot(b){
  const p=b.sig.state.pendulum;
  const swinging=p.motion==='swing';
  const angle=swinging?p.theta:Math.atan2(b.x-p.ax,b.y-p.ay);
  return {ax:p.ax,ay:p.ay,angle,omega:swinging?p.omega*p.angularScale:0,length:p.L,
    hard:p.amplitude??p.hard,momentum:p.momentum,maxUntil:p.maxUntil,maxHits:p.maxHits,
    motion:p.motion,active:swinging&&p.arcUntil>=b.sig.adapter.tick};
}
