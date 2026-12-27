import {observeWallCollision} from './moments324.js';
// Server capsules. A wall never counts as a combatant, an arena edge or
// a wallslam surface, so an impact cannot trigger a wall skill recursively.
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
const dot=(x,y,u,v)=>x*u+y*v;
const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const LIMIT=80, THICKNESS=8;
function nearest(w,x,y){
  const t=clamp(dot(x-w.x,y-w.y,w.tx,w.ty),-.5*w.length,.5*w.length);
  return {x:w.x+w.tx*t,y:w.y+w.ty*t};
}
function gap(w,b){
  return dist(nearest(w,b.x,b.y),b)-w.thickness/2-b.r;
}

// Ray against the expanded strip and both circular end caps. This works for
// distances longer than a wall in a single tick and for glancing contact.
function cast(w,x,y,dx,dy,r){
  const R=r+w.thickness/2,v2=dx*dx+dy*dy;
  if(!v2)return null;
  let best=null;
  const put=(t,nx,ny)=>{
    if(t>=0&&t<=1&&(!best||t<best.t)&&dot(dx,dy,nx,ny)<-1e-8)
      best={t,x:x+t*dx,y:y+t*dy,nx,ny,wall:w};
  };
  const n=nearest(w,x,y),d=dist(n,{x,y});
  if(d<=R){
    if(d>1e-8)put(0,(x-n.x)/d,(y-n.y)/d);
    return best;
  }
  const ux=-w.ty,uy=w.tx;
  const h=dot(x-w.x,y-w.y,ux,uy),vn=dot(dx,dy,ux,uy);
  if(vn&&h*vn<0){
    const sign=Math.sign(h),t=(sign*R-h)/vn;
    if(Math.abs(dot(x+dx*t-w.x,y+dy*t-w.y,w.tx,w.ty))<=w.length/2)
      put(t,sign*ux,sign*uy);
  }
  for(const end of [-1,1]){
    const ex=x-w.x-end*w.tx*w.length/2,ey=y-w.y-end*w.ty*w.length/2;
    const b=dot(dx,dy,ex,ey),c=dot(ex,ey,ex,ey)-R*R,disc=b*b-v2*c;
    if(b>=0||disc<0)continue;
    const t=(-b-Math.sqrt(disc))/v2;
    put(t,(ex+t*dx)/R,(ey+t*dy)/R);
  }
  return best;
}

export function wallCast311(a,x0,y0,x1,y1,r=0){
  let best=null;
  for(const w of a.mason311??[]){
    if(!w.active||w.remainingDurability<=0)continue;
    const h=cast(w,x0,y0,x1-x0,y1-y0,r);
    if(h&&(!best||h.t<best.t))best=h;
  }
  return best;
}

function reflect(b,nx,ny,rest,angle=0){
  const vn=dot(b.vx,b.vy,nx,ny);
  const x=b.vx-(1+rest)*vn*nx,y=b.vy-(1+rest)*vn*ny;
  // A positive six-degree tilt must not send a grazing shot into the wall.
  if(dot(x,y,-ny,nx)>0)angle=-angle;
  b.vx=x*Math.cos(angle)-y*Math.sin(angle);
  b.vy=x*Math.sin(angle)+y*Math.cos(angle);
}

export function masonShot311(a,o,x0,y0,x1,y1){
  const solid=o.kind==='hero-cue'||o.kind==='hero-ice'||o.kind==='hero-bubble';
  if(!solid&&(o.pierce||o.maxTargets>1||o.field||o.barrier||o.follow||o.orbit||o.cancelled))return false;
  const h=wallCast311(a,x0,y0,x1,y1,o.r);
  if(!h)return false;
  const {wall:w,x,y,nx,ny}=h,c=w.c,g=w.group;
  const mirror=g.mirror&&(a.duo?o.owner.teamId!==c.b.teamId:o.owner===c.t)&&!o.reflected&&!o.damageCopy&&c.room();
  const bounced=solid||mirror||o.bounces>0;
  c.note('mason311-projectile',{x,y,nx,ny,rootAttackId:g.root.id,reflected:bounced});
  o.x=x+nx*.01;o.y=y+ny*.01;
  w.remainingDurability-=.42;
  if(!bounced){o.cancelled=true;return true;}
  reflect(o,nx,ny,1,w.tilt);
  o.angle=Math.atan2(o.vy,o.vx);
  if(mirror){
    g.mirror=false;
    o.reflected=1;
    // Transfer the existing slot, preserve the attack root and expiry.
    // Do not transplant a domain-bound object into another domain.
    if(!solid&&!o.domainId&&(o.hit instanceof Set||o.root&&o.abilityId)){
      o.creatorId??=o.owner.id;
      o.owner=c.b;
      if(a.duo){o.ownerId=c.b.id;o.teamId=c.b.teamId;}
      o.damageOwnerId=c.b.id;
      o.homing=0;
    }
  }
  if(solid)o.bounces=(o.bounces??0)+1;
  else if(!mirror)o.bounces--;
  return true;
}

export function insideWall(a,p,r){
  return a.mason311?.some(w=>w.active&&w.remainingDurability>0&&
    dist(nearest(w,p.x,p.y),p)<r+w.thickness/2+.01);
}

function clear(b,w){
  const n=nearest(w,b.x,b.y),d=dist(n,b),R=b.r+w.thickness/2+.01;
  if(d>=R)return;
  const sign=dot(b.px-n.x,b.py-n.y,-w.ty,w.tx)<0?-1:1;
  b.correctedAt=w.c.tick;
  b.x=n.x+R*(d?(b.x-n.x)/d:-sign*w.ty);
  b.y=n.y+R*(d?(b.y-n.y)/d:sign*w.tx);
}

export function masonBodies311(a){
  const first=a.masonTick311!==a.tick;
  a.masonTick311=a.tick;
  for(const b of a.balls){
    if(!b.alive||b.submerged323)continue;
    const h=first&&b.teleportedAt!==a.tick&&wallCast311(a,b.px,b.py,b.x,b.y,b.r);
    if(h){
      const {wall:w,nx,ny,x,y}=h,c=w.c;
      const impact=-dot(b.vx+b.kx,b.vy+b.ky,nx,ny);
      if(impact>0){
        const enemy=b!==c.b&&(!a.duo||b.teamId!==c.b.teamId),valid=enemy&&!w.spent&&w.last!==a.tick-1;
        b.correctedAt=a.tick;b.x=x+nx*.01;b.y=y+ny*.01;
        b.vx+=b.kx;b.vy+=b.ky;b.kx=b.ky=0;
        reflect(b,nx,ny,w.restitution,w.tilt);
        b.heading=Math.atan2(b.vy,b.vx);
        w.remainingDurability-=clamp(impact/180,.22,1.8);
        const root=w.group.root;
        if(enemy)observeWallCollision(c.b,b,w);
        c.note('mason311-body',{rootAttackId:root.id,x,y,nx,ny,ownerHit:!enemy,impulse:impact});
        if(valid){
          w.spent=true;
          const extra=w.zone&&c.zone({x,y})&&c.p(18)==='b'?.08:0;
          const push=c.J*(.22+(c.s.focus==='b'?.08:0)+(c.p(9)==='b'?.05:0)+extra);
          const bonus=impact>=145?w.damage*(c.b.level>=19?.05:.12):0;
          if(bonus){
            root.skillAllocated+=bonus*root.scale;
            root.limit+=bonus*root.scale;
          }
          c.hit(root,'mason311-impact',w.damage+bonus,{target:b,x,y,nx,ny,push,
            ...(bonus?{reward317:'crack'}:{})});
        }
        if(!a.duo||enemy)w.last=a.tick;
      }
    }
    // Restore clearance after ordinary pair separation and after swaps.
    // A positional repair by itself never pays a skill or turns velocity.
    for(const w of a.mason311)if(w.active)clear(b,w);
  }
}

function legal(c,w){
  for(const b of c.a.balls)if(b.alive&&!b.submerged323&&gap(w,b)<.5)return false;
  return true;
}

function site(c,s,length,zone,offset){
  const {a,b,t}=c,edge=THICKNESS/2+8+2*Math.max(b.r,t.r);
  const left=zone?Math.max(edge,c.s.zone.left+5):edge;
  const right=zone?Math.min(a.width-edge,c.s.zone.right-5):a.width-edge;
  // Sample the opponent's velocity exactly once, when announcing the wall.
  const ang=Math.atan2(t.vy,t.vx)+Math.PI/2;
  const attempts=c.p(9)==='c'?5:4;
  for(let k=0;k<attempts;k++){
    const angle=[ang,Math.PI/2,0,ang+.8,ang-.8][k];
    const tx=Math.cos(angle),ty=Math.sin(angle);
    const rx=Math.abs(tx)*length/2,ry=Math.abs(ty)*length/2;
    if(left+rx>right-rx||2*(edge+ry)>a.height)continue;
    const x=clamp(t.x+.56*t.vx+(k%2?17:-17),left+rx,right-rx);
    const top=zone&&a.duo?Math.max(edge,c.s.zone.top):edge,bottom=zone&&a.duo?Math.min(a.height-edge,c.s.zone.bottom):a.height-edge;
    if(bottom-top<2*ry)continue;
    const y=clamp(t.y+.56*t.vy+offset+(k>1?(-1)**k*44:0),top+ry,bottom-ry);
    const w={x,y,length,angle,tx,ty,thickness:THICKNESS,ax:x-tx*length/2,ay:y-ty*length/2,
      bx:x+tx*length/2,by:y+ty*length/2};
    if(!legal(c,w))continue;
    // Two enclosing circles with an extra diameter between them guarantee
    // both a through path and unambiguous single-wall separation.
    if(a.mason311.some(v=>dist(v,w)<(v.length+w.length)/2+2*Math.max(b.r,t.r)+THICKNESS+.1))continue;
    return w;
  }
}

function prepare(c,s){
  const {a,tick,p}=c;
  const zone=c.s.zone?c.s.domain.direction:undefined;
  const count=zone==='b'?2:1;
  const length=Math.min(LIMIT,(zone==='a'?73:64)*(1+(p(3)==='a'?.05:0)+(p(12)==='a'?.05:0)))/count;
  const group={count},delay=Math.max(12,20-(p(3)==='c'?4:0)-(p(15)==='c'?2:0));
  for(let i=0;i<count;i++){
    const w=site(c,s,length,zone,count===1?0:i?62:-62);
    if(!w)continue;
    const activeTick=tick+delay+i*24;
    Object.assign(w,{c,zone,group,wallId:a.id+':wall:'+c.b.tie+':'+(++s.serial),ownerId:c.b.id,
      spawnTick:tick,activeTick,expireTick:activeTick+108,remainingDurability:0,active:false,
      restitution:.91+(p(6)==='b'?.08:0),tilt:p(12)==='b'?Math.PI/30:0});
    a.mason311.push(w);
    c.note('mason311-preview',{x:w.x,y:w.y,x2:w.bx,y2:w.by,duration:activeTick-tick});
  }
  s.ready=tick+184-(c.s.focus==='c'?15:0)-(p(6)==='c'?9:0)-(p(15)==='c'?6:0);
  if(!a.mason311.some(w=>w.group===group))retry(c,s,group);
}

function retry(c,s,g){
  if(g.refunded||g.root)return;
  g.refunded=true;
  // Only one short retry per failed installation, never a per-tick search.
  if(!s.retry){s.ready=c.tick+33;s.retry=true;}
  else s.retry=false;
}

function activate(c,s,w){
  const {p,tick,skillUnit:D}=c,g=w.group;
  if(!g.root){
    g.ult=c.use();
    g.budget=.25*D*(1+(p(3)==='b'?.05:0)+(p(15)==='b'?.08:0)+(g.ult==='a'?.42:0));
    g.root=c.root(g.budget);
    g.mirror=g.ult==='b';
    s.retry=false;
  }
  const zone=w.zone&&c.zone(w);
  w.active=true;
  c.installed?.(w.wallId);
  w.sourceRoot=g.root.id;
  w.damage=g.budget*(g.ult==='c'?.7:1)/g.count;
  w.remainingDurability=2.5*(1+(p(6)==='a'?.10:0)+(p(15)==='a'?.10:0)+
    (zone&&p(18)==='a'?.15:0)+(zone==='a'?.25:0)+(g.ult==='a'?.42:0))/g.count;
  w.checkOnExit=!!zone&&p(18)==='c';
  w.expireTick=tick+108+(c.s.focus==='a'?24:0)+(p(9)==='a'?10:0)+(zone&&p(18)==='c'?12:0)+(g.ult==='a'?26:0);
  c.note('mason311-installed',{x:w.x,y:w.y,rootAttackId:g.root.id,duration:w.expireTick-tick});
}

function remove(c,s,w){
  const g=w.group;
  if(w.active){
    s.break={x:w.x,y:w.y,at:c.tick};
    c.note('mason311-break',{x:w.x,y:w.y,rootAttackId:g.root.id,abilityId:g.root.abilityId});
    if(c.p(12)==='c'&&!g.hasted){s.ready-=10;g.hasted=true;}
    if(g.ult==='c'&&!g.burst){
      g.burst=true;
      const t=c.t,{x,y}=nearest(w,t.x,t.y),d=Math.hypot(x-t.x,y-t.y);
      if(d<=t.r+29)c.hit(g.root,'mason311-shard',g.budget*.30,
        {x,y,nx:(t.x-x)/(d||1),ny:(t.y-y)/(d||1),push:.20*c.J});
    }
  }
  const all=c.a.mason311;
  all.splice(all.indexOf(w),1);
  if(!all.some(v=>v.group===g))retry(c,s,g);
}

export function mason311(c,phase){
  const a=c.a;
  if(phase==='init'){
    a.mason311??=[];
    c.s.state.mason={serial:0,ready:22+5*c.b.tie,retry:false};
    return;
  }
  if(phase==='end'){
    a.mason311=a.mason311.filter(w=>w.c!==c);
    return;
  }
  if(phase!=='before')return;
  const s=c.s.state.mason;
  if(s.break&&s.break.at+20<c.tick)delete s.break;
  for(const w of [...a.mason311]){
    if(w.c!==c)continue;
    if(w.active){
      // Extended walls keep their original lifetime only while safe, even if
      // a radius changed during the domain. Recheck both ends just once.
      if(w.checkOnExit&&!c.zone(w)){
        w.checkOnExit=false;
        const edge=w.thickness/2+8+2*Math.max(c.b.r,c.t.r);
        if(Math.min(w.ax,w.bx,w.ay,w.by,a.width-w.ax,a.width-w.bx,
          a.height-w.ay,a.height-w.by)<edge-1e-6||!legal(c,w)){
          remove(c,s,w);
          continue;
        }
      }
      if(w.expireTick<=c.tick||w.remainingDurability<=0)remove(c,s,w);
    }else if(w.activeTick<=c.tick){
      if(!legal(c,w)||w.zone&&!c.zone(w))remove(c,s,w);
      else activate(c,s,w);
    }
  }
  if(c.tick>=s.ready&&!a.mason311.some(w=>w.c===c)){
    if(!c.ult&&c.disarmed?.())s.ready=c.tick+21;
    else prepare(c,s);
  }
}

export function masonSnapshot(b){
  const s=b.sig.state.mason;
  const walls=b.sig.adapter.a.mason311.filter(w=>w.ownerId===b.id)
    .map(({x,y,angle,length,active,expireTick:until,ax,ay,bx,by})=>({x,y,angle,length,active,until,ax,ay,bx,by}));
  return {walls,...(s.break?{break:s.break}:{})};
}
