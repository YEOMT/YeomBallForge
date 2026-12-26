import {foes321,ray321,repeat321,shadow321} from './five321.js';
import {entry,round,clamp,crossing} from './geometry313.js';
import {isMotionFrozen} from './hero-contracts.js';
import {untouchable} from './signature-grab39.js';

const distance=(b,t)=>Math.hypot(b.x-t.x,b.y-t.y);
const stopped=(c,b)=>!b||!b.alive||b.hp<=0||b.grip||c.a.sig.grip39||isMotionFrozen(c.a,b);
const broken=(c,b)=>stopped(c,b)||b.teleportedAt>=c.tick-1;
const protectedShot=(a,b)=>b.kickPair||a.kickers?.some(k=>k.sig.state.v315.shot?.targetId===b.id);

function collisionFactor(c,z,maximum,t){
  const {p,b,s}=c;
  const weight=s.focus==='b'?.40*clamp((t.cl.mass/b.cl.mass-1)/.25,0,1):0;
  return 1+weight+.15*(p(3)==='b')+.30*(maximum&&p(15)==='b')+.28*!!(z&&p(18)==='b');
}
function cast(c,f,targets){
  const {b,p,s,tick,skillUnit:U}=c;
  if(!targets.length||!c.room()||stopped(c,b))return;
  if(repeat321(c)){f.ready=tick+21;return;}
  const z=c.zone(),dual=s.focus==='c'&&c.room(false,2);
  const n=dual?2:1,damage=(z==='a'?.42:.16)*U;
  const speed=340*(1+.20*(p(12)==='c')),r=5*(1+.18*(p(3)==='c'));
  const lane=s.ultimate?.direction;
  const bonus=lane==='a'?.75:lane==='c'?1.10:0;
  const maximum=Math.max(...targets.map(t=>collisionFactor(c,z,true,t)));
  const root=c.root(damage+U*(1.25*maximum*(lane==='b'?2:1)+bonus));
  const primary=targets.includes(c.t)?c.t:targets[0];
  f.cast={root,z,caught:new Set(),claims:new Set(),start:tick};
  f.castAt=tick;
  f.stats.casts++;
  if(dual)f.stats.focus++;
  if(z)f.stats.zone++;
  f.ready=tick+240-24*(p(6)==='c')-30*!!(z&&p(18)==='c');
  for(let i=0;i<n;i++){
    const t=i&&targets.length>1?targets.find(v=>v!==primary):primary;
    const angle=Math.atan2(t.y+.18*(t.vy+t.ky)-b.y,t.x+.18*(t.vx+t.kx)-b.x)+
      (dual&&targets.length===1?(i?1:-1)*Math.PI/36:0);
    f.hooks.push({id:++f.serial,x:b.x,y:b.y,vx:speed*Math.cos(angle),vy:speed*Math.sin(angle),
      angle,r,target:t.id,damage,power:damage/b.atk,start:tick,end:tick+60,root,owner:b});
  }
  c.note('angler-cast',{rootAttackId:root.id});
}

// Resolve both moving disks against the same fraction of the shot's path.
// A hook belongs to the first intersection, including an intervening proxy.
function advance(c,f,h,targets){
  const {a,tick}=c,{x,y,vx,vy,r,damage,root}=h,group=f.cast;
  const dx=vx/60,dy=vy/60;
  const edge=Math.min(dx>0?(a.width-x)/dx:dx<0?-x/dx:Infinity,
                      dy>0?(a.height-y)/dy:dy<0?-y/dy:Infinity);
  const dt=Math.min(1,edge),qx=x+dx*dt,qy=y+dy*dt;
  if(!ray321(c,h,x,y,qx,qy))return false;
  const candidates=[];
  for(const t of targets){
    const shot={px:x,py:y,x:x+dx,y:y+dy};
    const at=crossing(a,t,shot,r+t.r),d=t.sig?.state.shadow;
    const proxy=d?.state==='guard'?crossing(a,d,shot,r+d.r):Infinity;
    if(Math.min(at,proxy)<=dt)candidates.push({t,at,proxy});
  }
  candidates.sort((a,b)=>Math.min(a.at,a.proxy)-Math.min(b.at,b.proxy)||a.t.tie-b.t.tie);
  for(const {t,at,proxy} of candidates){
    if(proxy<at&&proxy<=dt&&shadow321(t,x,y,x+dx,y+dy,r,damage,root.id+'/'+h.id))return false;
    if(at>dt)continue;
    if(!group.claims.has(t.id)&&!broken(c,t)&&!untouchable(t,tick)){
      group.claims.add(t.id);
      h.x=x+dx*at;h.y=y+dy*at;
      c.hit(c.share(root,t),group.z==='a'?'angler-harpoon':'angler-hook',damage,
        {target:t,projectile:h,x:h.x,y:h.y,nx:Math.cos(h.angle),ny:Math.sin(h.angle)});
    }
    return false;
  }
  h.x=qx;h.y=qy;
  if(edge<=1){
    if(!group.wall||tick===group.wall.at&&edge<group.wall.edge)
      group.wall={id:h.id,x:qx,y:qy,edge,at:tick};
    return false;
  }
  return tick<h.end;
}

function connect(c,f,h){
  const {p,tick,b}=c,{target:t,projectile:hook}=h,group=f.cast;
  if(!group||group.caught.has(t.id)||broken(c,b)||broken(c,t))return;
  const chain=!group.caught.size&&c.ult==='b'&&c.use()==='b';
  group.caught.add(t.id);
  f.stats.hits++;
  if(chain)f.stats.ult++;
  const d=distance(b,t);
  f.lines.push({id:hook.id,target:t.id,start:tick,until:tick+168+36*(p(9)==='a'),
    root:group.root,z:group.z,chain,initial:d,previous:d,tension:15*(p(12)==='a')+25*(group.z==='a')});
}
function finishCast(c,f){
  const {b,tick}=c,g=f.cast;
  if(!g||f.hooks.length)return;
  f.cast=null;
  if(g.caught.size)return;
  if(c.p(15)==='c')f.ready-=48;
  if(g.z!=='b'||!g.wall||broken(c,b))return;
  const {id,x,y}=g.wall,d=distance(b,g.wall);
  if(!d)return;
  const nx=(x-b.x)/d,ny=(y-b.y)/d;
  if(!protectedShot(c.a,b))c.kick(b,nx,ny,.75*c.J);
  f.windows.push({id,x,y,tension:0,root:g.root,z:g.z,reelAt:tick,until:tick+33,armed:true});
  c.note('angler-pull',{nx,ny,x,y,rootAttackId:g.root.id});
}

function pullOpponent(c,t,nx,ny,impulse){
  if(protectedShot(c.a,t))return;
  if(t.sig.state.pendulum?.motion!=='swing'){
    c.kick(t,nx,ny,impulse);
    return;
  }
  // A taut pendulum projects body momentum onto its tangent, but treats a
  // large free kick as a rope release. Transfer only this reel's accepted
  // momentum to the constraint solver. Keep other attackers' kicks intact.
  const {kx,ky}=t;
  const accepted=c.kick(t,nx,ny,impulse);
  t.kx=kx;t.ky=ky;
  t.vx+=nx*accepted;t.vy+=ny*accepted;
}

function reel(c,f,l,t,pull){
  const {a,b,p,s,tick}=c;
  const d=distance(b,t),nx=d?(t.x-b.x)/d:Math.cos(b.heading),ny=d?(t.y-b.y)/d:Math.sin(b.heading);
  const maximum=l.tension>=100;
  f.stats.reels++;f.stats.firstAt??=tick;
  if(!maximum&&s.focus==='a'&&!l.second)f.stats.focus++;
  const impulse=(.45+.55*l.tension/100)*(1+.12*(p(6)==='a')+.18*(maximum&&p(15)==='a'))*c.force(t);
  pullOpponent(c,t,-nx,-ny,impulse);
  if(!protectedShot(a,b)){pull.x+=nx*impulse;pull.y+=ny*impulse;}
  if(p(9)==='b')f.fastUntil=tick+31;
  if(p(12)==='b')f.toughUntil=tick+37;
  if(maximum&&c.ult==='c'&&c.use()){
    f.stats.ult++;
    f.fish={x:b.x,y:b.y,x2:t.x,y2:t.y,r:.85*b.r,at:tick+14,target:t.id,root:l.root};
    l.abilityId=s.ultimate.id;
  }
  if(l.chain)l.abilityId=s.ultimate.id;
  l.reelAt=tick;
  f.windows.push({...l,armed:d>b.r+t.r+.01,until:tick+39+12*(p(6)==='b')});
  c.note('angler-pull',{nx,ny,targetId:t.id,rootAttackId:l.root.id});
  if(l.chain&&!l.second){
    l.second=true;l.start=tick;l.until=tick+96;l.tension=0;l.previous=d;
    return true;
  }
  return false;
}

function wind(c,f,l,pull){
  const {b,p,s,tick}=c,t=c.a.index.get(l.target);
  if(broken(c,b)||broken(c,t)||tick>l.until)return false;
  const next=distance(b,t),diff=next-l.previous;
  l.previous=next;
  if(diff>.02){
    const rate=1+.18*(p(3)==='a')+.25*!!(l.z&&p(18)==='a');
    l.tension=Math.min(100,l.tension+diff*100/92*rate);
  }else if(diff<-.02)l.tension=Math.max(0,l.tension-18/60);
  const elapsed=tick-l.start;
  const ready=l.second?elapsed>=96||elapsed>=48&&l.tension>=60:
    l.tension>=100||s.focus==='a'&&elapsed>=120&&l.tension>=60;
  if(ready)return reel(c,f,l,t,pull);
  return tick<l.until;
}
function contact(c,f,e){
  const {t,tick,skillUnit:U}=c;
  if(!(e.measuredClosing>0)||broken(c,c.b)||broken(c,t)||untouchable(t,tick))return;
  const w=f.windows.find(w=>w.armed&&!w.spent&&w.reelAt<tick&&tick<=w.until&&(!w.target||w.target===t.id));
  if(!w)return;
  w.spent=true;
  const amount=w.target?(.40+.85*w.tension/100)*collisionFactor(c,w.z,w.tension>=100,t):.52;
  c.hit(c.share(w.root,t),w.target?'angler-reel':'angler-fly',amount*U,
    {target:t,window321:w,abilityId:w.abilityId,nx:e.nx,ny:e.ny,x:e.x,y:e.y});
}

function special(c,f){
  const {tick,b,s,skillUnit:U}=c;
  if(f.fish?.at===tick){
    const {x,y,x2,y2,r,root,target}=f.fish;
    if(c.a.index.get(target)?.hp>0)for(const t of foes321(c)){
      if(entry(x-t.x,y-t.y,x2-x,y2-y,t.r+r)>1||shadow321(t,x,y,x2,y2,r,1.10*U,root.id))continue;
      c.hit(c.share(root,t),'angler-fish',1.10*U,{target:t,abilityId:s.ultimate.id,child321:true});
    }
  }
  if(f.burst){
    const {x,y,root}=f.burst;
    for(const t of foes321(c))if(Math.hypot(t.x-x,t.y-y)<=2.5*b.r+t.r){
      c.hit(c.share(root,t),'angler-splash',.75*U,{target:t,abilityId:s.ultimate.id,child321:true});
    }
    f.burst=null;
  }
}

// Recover from an outward heading after the reel. Only the motor turns, so
// both bodies keep their equal impulse and any independent external kicks.
function followReel(c,f){
  const {a,b,tick}=c;
  if(!f.windows.length||broken(c,b)||protectedShot(a,b)||b.flinchUntil>=tick)return;
  let x=0,y=0;
  for(const w of f.windows){
    if(!w.target||w.spent||tick-w.reelAt>9)continue;
    const t=a.index.get(w.target);
    if(broken(c,t))continue;
    const d=distance(b,t)||1;
    x+=(t.x-b.x)/d;y+=(t.y-b.y)/d;
  }
  if(Math.hypot(x,y)<1e-6)return;
  const speed=Math.hypot(b.vx,b.vy),limit=Math.PI/30;
  const delta=Math.atan2(b.vx*y-b.vy*x,b.vx*x+b.vy*y);
  const angle=Math.atan2(b.vy,b.vx)+clamp(delta,-limit,limit);
  b.vx=Math.cos(angle)*speed;b.vy=Math.sin(angle)*speed;
}

export function angler321(c,phase,e){
  const {a,b,p,s,tick}=c;
  if(phase==='init'){
    s.state.v321={serial:0,hooks:[],lines:[],windows:[],ready:p(9)==='c'?36:60,
      stats:{casts:0,hits:0,reels:0,collisions:0,focus:0,zone:0,ult:0}};
    return;
  }
  const f=s.state.v321;
  if(phase==='before'){s.state.drive=tick<f.fastUntil?1.2:1;followReel(c,f);return;}
  if(phase==='end'){
    f.hooks=[];f.lines=[];f.windows=[];f.fish=f.cast=f.burst=null;return;
  }
  if(phase==='detach'){
    for(const key of ['lines','windows','hooks'])f[key]=f[key].filter(o=>o.target!==e.id);
    if(f.fish?.target===e.id)f.fish=null;
    if(!f.hooks.length)f.cast=null;
    return;
  }
  if(phase==='contact')return contact(c,f,e);
  if(phase==='hit'){
    const {h}=e;
    if(h.kind==='angler-hook'||h.kind==='angler-harpoon')connect(c,f,h);
    if(h.kind==='angler-reel'||h.kind==='angler-fly'){
      f.stats.collisions++;
      if(h.kind==='angler-reel'&&s.focus==='b'&&h.target.cl.mass>b.cl.mass)f.stats.focus++;
      const {x,y}=h.target;
      f.splash={x,y,at:tick};
      if(h.window321.tension>=100&&c.ult==='a'&&c.use()){
        f.stats.ult++;
        f.burst={x,y,root:h.window321.root};
        f.splash.big=true;
      }
    }
    return;
  }
  if(phase==='after321')return finishCast(c,f);
  if(phase!=='step')return;
  const targets=foes321(c);
  special(c,f);
  f.windows=f.windows.filter(w=>{
    if(w.spent||tick>=w.until||broken(c,b))return false;
    const t=a.index.get(w.target);
    if(w.target&&broken(c,t))return false;
    if(!w.armed&&distance(b,t)>b.r+t.r+.01)w.armed=true;
    return true;
  });
  const pull={x:0,y:0};
  f.lines=f.lines.filter(l=>wind(c,f,l,pull));
  const length=Math.hypot(pull.x,pull.y);
  if(length)c.kick(b,pull.x/length,pull.y/length,Math.min(length,1.4*c.J));
  if(f.hooks.length)f.hooks=f.hooks.filter(h=>advance(c,f,h,targets));
  if(!f.cast&&!f.lines.length&&!f.windows.length&&tick>=f.ready)cast(c,f,targets);
}

export function anglerView321(c){
  const f=c.s.state.v321,{tick}=c;
  const hooks=f.hooks.map(({id,x,y,angle,r,start,end})=>({id,x:round(x),y:round(y),angle:round(angle),
    r,start,end,harpoon:f.cast?.z==='a',chain:c.ult==='b'}));
  const lines=[];
  for(const l of [...f.lines,...f.windows]){
    const t=c.a.index.get(l.target)??l;
    const active=lines.find(v=>v.id===l.id);
    if(active){active.hitUntil=l.until;continue;}
    lines.push({id:l.id,target:l.target??null,x:round(t.x),y:round(t.y),tension:round(l.tension),
      reelAt:l.reelAt,until:l.until,harpoon:l.z==='a',chain:!!l.chain,
      ...(f.windows.includes(l)?{hitUntil:l.until}:{})});
  }
  const view={castAt:f.castAt,hooks,lines};
  if(tick<f.splash?.at+10)view.splash=f.splash;
  if(tick<f.fish?.at+10){
    const {x,y,x2,y2,r,at}=f.fish;
    view.fish={x,y,x2,y2,r,at};
  }
  return view;
}
