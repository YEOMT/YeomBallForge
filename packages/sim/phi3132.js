import {activeArmor,mergeArmor} from './unstoppable-v393.js';

// Turn external impulse only. Normal movement and damping remain in arena.
export function turnPhi317(a,b){
  const spin=b.phiSpin;
  if(!b.alive||a.tick>spin.until||activeArmor(a,b)||b.grip||a.sig.grip39||
    b.teleportedAt>=spin.from||b.correctedAt>=spin.from||b.forcedUntil>=spin.from||
    (b.sig?.state.pendulum&&b.sig.state.pendulum.motion!=='free')){
    delete b.phiSpin;
    return;
  }
  if(a.tick<=spin.from)return;
  const delta=spin.dir*(spin.first?3:2)*rad,cos=Math.cos(delta),sin=Math.sin(delta);
  [b.kx,b.ky]=[b.kx*cos-b.ky*sin,b.kx*sin+b.ky*cos];
  if(a.tick===spin.until)delete b.phiSpin;
}

// The path belongs to the runner, never to a thrown steel ball.
const rad=Math.PI/180;
const wrap=i=>(i+4)%4;
export const phiVertex=(t,i)=>[[t,0],[1,1-t],[1-t,1],[0,t]][wrap(i)];
const clean=()=>({points:[],dir:0,left:0});
function rotate(b,delta){
  const cos=Math.cos(delta),sin=Math.sin(delta);
  for(const [x,y] of [['vx','vy'],['kx','ky']]){
    const u=b[x],v=b[y];
    b[x]=u*cos-v*sin;b[y]=u*sin+v*cos;
  }
  b.heading=Math.atan2(b.vy,b.vx);
}
// Rotate both velocity components by the same angle. Preserve capped speed,
// decay and the hit's real momentum, including a resisted impulse.
export function bendImpact(b,prior,after,spin,kick){
  if(!prior||!after.speed||kick<=0||b.sig?.state.pendulum)return;
  const signed=spin.dir*(18+Math.min(6,Math.max(0,spin.tangent-.18)*30)+spin.turn);
  const angle=prior.speed>12?Math.atan2(prior.y,prior.x):spin.angle;
  rotate(b,angle+signed*rad-Math.atan2(after.y,after.x));
}

export function phiTick(c,stage){
  const q=c.s.state,p=q.phi??=clean(),lo=c.a.inset+c.b.r;
  if(p.left?c.tick>=p.until:stage==='end'||c.b.grip||c.a.sig.grip39||c.b.teleportedAt===c.tick||c.tick-p.last>150)q.phi=clean();
  if(stage==='end')q.phi=clean();
  if(p.wall!=null&&[c.b.y-lo,c.a.width-lo-c.b.x,c.a.height-lo-c.b.y,c.b.x-lo][p.wall]>.01)p.wall=null;
}
export function outerBounce(c,e){
  const {b,a,s,tick}=c,q=s.state;
  let p=q.phi;
  if(p.left||b.grip||a.sig.grip39||b.teleportedAt===tick||p.seen===tick)return;
  const edge=e.nx&&(!e.ny||Math.abs(e.incomingX)>=Math.abs(e.incomingY))?(e.nx>0?1:3):(e.ny>0?2:0);
  if(p.wall===edge)return;
  const lo=a.inset+b.r,w=a.width-2*lo,h=a.height-2*lo;
  if(w<=0||h<=0)return;
  const x=(b.x-lo)/w,y=(b.y-lo)/h;
  const u=[x,1-y,1-x,y][edge];
  const tolerance=.16+(s.public.awakeningPick==='a'?.04:0);
  const delta=wrap(edge-p.edge),dir=delta===1?1:delta===3?-1:0;
  if(!p.points.length||!dir||p.dir&&p.dir!==dir||Math.abs(u-p.t)>tolerance+1e-9||tick-p.last>150){
    p=q.phi=clean();p.t=u<.5?.382:.618;
    if(Math.abs(u-p.t)>tolerance+1e-9){p.wall=edge;p.seen=tick;return}
  }else p.dir=dir;
  p.edge=p.wall=edge;p.last=p.seen=tick;
  p.points.push([x,y]);
  if(p.points.length===4){
    p.left=2;p.until=tick+180;
    mergeArmor(a,b,'phi-complete',a.id+':phi:'+b.id+':'+tick,36);
    c.note('phi-complete',{durationTicks:180,rootAttackId:a.id+':phi:'+b.id+':'+tick});
    return;
  }
  const heading=Math.atan2(b.vy+b.ky,b.vx+b.kx);
  function error(d){
    const [nx,ny]=phiVertex(p.t,edge+d);
    const delta=Math.atan2((ny-y)*h,(nx-x)*w)-heading;
    return Math.atan2(Math.sin(delta),Math.cos(delta));
  }
  p.hint=p.dir||(Math.abs(error(1))<Math.abs(error(-1))?1:-1);
  // Keep the same vertices and tolerance. Only the rebound hint changes for a four-seat match.
  const limit=((a.duo?9:7)+(s.focus==='a'&&p.points.length===3?6:0))*rad;
  rotate(b,Math.max(-limit,Math.min(limit,error(p.hint))));
}
export function phiView(p){
  if(!p?.points.length)return;
  return {points:p.points.map(([x,y])=>[+x.toFixed(4),+y.toFixed(4)]),dir:p.dir,
    next:p.left?undefined:phiVertex(p.t,p.edge+p.hint),left:p.left,until:p.until??p.last+150};
}
