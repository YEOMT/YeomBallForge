import {foes321,roll321,shadow321} from './five321.js';
import {clamp,entry} from './geometry313.js';
import {isMotionFrozen} from './hero-contracts.js';
import {untouchable} from './signature-grab39.js';

const free=(c,b)=>!b.grip&&!c.a.sig.grip39&&!isMotionFrozen(c.a,b)&&!untouchable(b,c.tick);
const broken=(c,b)=>!free(c,b)||b.teleportedAt>=c.tick-1;
// Clip along the ray (not each coordinate separately) to keep even diagonal
// previews collinear with the authoritative capsule.
function room(a,x,y,u,v,edge=0){
  return Math.min(u>0?(a.width-edge-x)/u:u<0?(edge-x)/u:Infinity,
                  v>0?(a.height-edge-y)/v:v<0?(edge-y)/v:Infinity);
}
function line(a,x,y,u,v,reach,r){
  const back=Math.min(reach,room(a,x,y,-u,-v)),front=Math.min(reach,room(a,x,y,u,v));
  return {x:x-u*back,y:y-v*back,x2:x+u*front,y2:y+v*front,r};
}
function dodge(c,f){
  const {a,b,tick}=c;
  if(tick<f.dodgeReady||c.zone()!=='b'||broken(c,b)||b.kickPair)return;
  let first=Infinity,enemy;
  for(const t of foes321(c)){
    if(broken(c,t))continue;
    const dx=t.x-b.x,dy=t.y-b.y;
    const vx=t.vx+t.kx-b.vx-b.kx,vy=t.vy+t.ky-b.vy-b.ky;
    if(dx*vx+dy*vy>=0)continue;
    const at=entry(dx,dy,.10*vx,.10*vy,t.r+b.r);
    if(at>0&&at<first){first=at;enemy=t;}
  }
  if(!enemy)return;
  const d=Math.hypot(enemy.x-b.x,enemy.y-b.y);
  const u=(enemy.y-b.y)/d,v=(b.x-enemy.x)/d;
  const sign=room(a,b.x,b.y,u,v,b.r)>=room(a,b.x,b.y,-u,-v,b.r)?1:-1;
  c.kick(b,u*sign,v*sign,.66*c.force(enemy));
  f.dodgeReady=tick+144;
  f.stats.dodges++;f.stats.zone++;
  c.note('iai-dodge',{nx:u*sign,ny:v*sign});
}

// A contact invalidates the entire pass. Rearming is spatial even if the
// cooldown is already over. A high speed pass can both enter and exit in
// one tick, so retain the closest point of the relative motion segment.
function approach(c,f,t,range){
  const {b,p}=c;
  let q=f.passes.get(t.id);
  if(!q){q={};f.passes.set(t.id,q);}
  if(broken(c,b)||broken(c,t)){
    q.blocked=true;q.near=null;
    return;
  }
  const x=t.px-b.px,y=t.py-b.py,mx=b.x-b.px,my=b.y-b.py;
  const u=t.x-b.x-x,v=t.y-b.y-y;
  const radii=t.r+b.r,d=Math.hypot(x+u,y+v)-radii;
  const reset=range+(p(6)==='b'?5:12);
  if(q.blocked&&Math.hypot(x,y)-radii>=reset)q.blocked=false;
  const at=clamp(-(x*u+y*v)/(u*u+v*v||1),0,1);
  const gap=Math.hypot(x+u*at,y+v*at)-radii;
  if(q.contact===c.tick||gap<=.001)q.blocked=true;
  if(q.blocked){
    q.near=null;
    if(d>=reset)q.blocked=false;
    return;
  }
  if(gap<=range&&gap<(q.near?.gap??Infinity)&&Math.hypot(x,y)-radii>.001+gap){
    const speed=Math.hypot(mx,my);
    q.near={gap,id:t.id,tie:t.tie,x:t.px+(t.x-t.px)*at,y:t.py+(t.y-t.py)*at,
      u:speed?mx/speed:Math.cos(b.heading),v:speed?my/speed:Math.sin(b.heading)};
  }
  if(!q.near||d-q.near.gap<2)return;
  const best=q.near;
  q.near=null;q.blocked=d<reset;
  if(best.gap<=range)return best;
}

function cast(c,f,q,z){
  const {b,p,s,tick}=c;
  let delay=69-12*(p(6)==='a')-15*!!(z&&p(18)==='a');
  const flash=f.charge===3;
  f.stats.casts++;
  if(z)f.stats.zone++;
  const job={id:q.id,at:tick,due:tick+15,z,flash,lines:[]};
  if(flash){
    f.charge=0;
    job.ult=c.use();
    f.stats.flashes++;f.stats.firstAt??=tick;
    if(job.ult)f.stats.ult++;
    const r=.70*b.r*(1+.3*(p(12)==='b')),cross=job.ult==='b';
    job.lines.push(line(c.a,q.x,q.y,q.u,q.v,cross?Infinity:5*b.r,r));
    if(cross)job.lines.push(line(c.a,q.x,q.y,-q.v,q.u,Infinity,r));
    if(job.ult==='a'){
      f.flurry={end:tick+120,left:3};
      delay=Math.min(delay,19);
    }
  }else{
    if(s.focus==='a'&&tick>=f.rapidReady){
      f.stats.focus++;
      delay=Math.min(delay,23);f.rapidReady=tick+120;
    }
    if(f.flurry?.end>tick&&f.flurry.left>0){
      job.ult='a';
      if(--f.flurry.left>0)delay=Math.min(delay,19);
    }
    if(p(9)==='a')f.fastUntil=tick+37;
    if(p(15)==='a')f.toughUntil=tick+25;
  }
  f.ready=tick+delay;
  f.job=job;
  c.note(flash?'iai-warning':'iai-mark',{x:q.x,y:q.y,duration:15,targetId:q.id});
}

function strike(c,f,job){
  const {a,b,p,s,tick,skillUnit:U}=c,target=a.index.get(job.id);
  if(!target?.alive||target.hp<=0||!free(c,b))return;
  const abilityId=job.ult?s.ultimate.id:undefined;
  if(!job.flash){
    if(untouchable(target,tick))return;
    const amount=.88*U*(1+.14*(p(3)==='c')+.25*(p(15)==='c'&&target.hp<=.5*target.maxHp));
    const root=c.root(amount*(1+.20*(p(9)==='c')+.35*(job.z==='a')));
    c.hit(root,'iai-cut',amount,{target,abilityId,pass321:job,base321:amount});
    return;
  }
  const factor=1+.20*(p(6)==='c')+.28*!!(job.z&&p(18)==='c')+.80*(job.ult==='c');
  const boost=.42*(1+.30*(p(12)==='c')+.40*(job.ult==='c'));
  const hits=[];
  for(const t of foes321(c)){
    if(untouchable(t,tick))continue;
    const lines=job.lines.filter(l=>entry(l.x-t.x,l.y-t.y,l.x2-l.x,l.y2-l.y,l.r+t.r)<=1);
    if(!lines.length)continue;
    const bonus=s.focus==='c'&&t.hp<=.4*t.maxHp?.45:0;
    hits.push({t,l:lines[0],amount:2.1*U*(factor+bonus)*(lines.length===2?1.35:1)});
  }
  if(!hits.length)return;
  const root=c.root(Math.max(...hits.map(h=>h.amount)));
  for(const {t,l,amount} of hits){
    if(shadow321(t,l.x,l.y,l.x2,l.y2,l.r,amount,root.id))continue;
    const d=Math.hypot(l.x2-l.x,l.y2-l.y);
    c.hit(c.share(root,t),'iai-flash',amount,{target:t,abilityId,pass321:job,
      nx:(l.x2-l.x)/d,ny:(l.y2-l.y)/d,push:boost*c.force(t)});
  }
}

function confirmed(c,f,h){
  const {p,tick,s}=c,{target:t,pass321:job}=h;
  if(h.kind==='iai-flash'){
    f.stats.flashHits++;
    if(s.focus==='c'&&t.hp<=.4*t.maxHp)f.stats.focus++;
    if(!job.refunded&&p(15)==='b'){f.charge=Math.min(3,f.charge+1);job.refunded=true;}
    return;
  }
  if(!['iai-cut','iai-twin','iai-trace'].includes(h.kind))return;
  f.cut={x:t.x,y:t.y,at:tick,second:h.kind==='iai-twin'};
  if(h.kind!=='iai-cut')return;
  const extra=s.focus==='b'&&roll321(c,'iai-focus',++f.rolls)<.35;
  f.stats.hits++;
  if(extra)f.stats.focus++;
  f.charge=Math.min(3,f.charge+1+extra);
  const add=(kind,delay,ratio)=>f.follow.push({kind,id:t.id,due:tick+delay,
    root:h.signatureRoot,amount:h.base321*ratio,abilityId:h.abilityId});
  if(p(9)==='c')add('iai-trace',18,.20);
  if(job.z==='a')add('iai-twin',8,.35);
}

export function iai321(c,phase,e){
  const {a,b,p,s,tick}=c;
  if(phase==='init'){
    s.state.v321={passes:new Map(),charge:Number(p(9)==='b'),ready:0,rapidReady:0,
      dodgeReady:0,rolls:0,follow:[],stats:{casts:0,hits:0,flashes:0,flashHits:0,dodges:0,focus:0,zone:0,ult:0}};
    return;
  }
  const f=s.state.v321;
  if(phase==='end'){
    f.job=null;f.follow.length=0;f.passes.clear();return;
  }
  if(phase==='detach'){
    f.passes.delete(e.id);
    f.follow=f.follow.filter(j=>j.id!==e.id);
    if(f.job?.id===e.id)f.job=null;
    return;
  }
  if(phase==='before'){
    // The permanent bonus already lives in the class speed profile.
    s.state.drive=1+(tick<f.fastUntil?.18/(p(3)==='a'?1.06:1):0);
    dodge(c,f);return;
  }
  if(phase==='contact'){
    const q=f.passes.get(c.t.id)??{};
    if(p(12)==='a'&&q.contact!==tick&&e.measuredClosing>0)f.ready=Math.max(tick,f.ready-18);
    q.contact=tick;q.near=null;q.blocked=true;f.passes.set(c.t.id,q);
    return;
  }
  if(phase==='hit')return confirmed(c,f,e.h);
  if(phase!=='step')return;
  if(f.job?.due===tick)strike(c,f,f.job);
  for(const j of f.follow)if(j.due===tick){
    const t=a.index.get(j.id);
    if(t&&!untouchable(t,tick))c.hit(j.root,j.kind,j.amount,{target:t,abilityId:j.abilityId,child321:true});
  }
  if(f.follow.length)f.follow=f.follow.filter(j=>j.due>tick);
  const zone=c.zone(),range=27*(1+.12*(p(3)==='b')+.2*!!(zone&&p(18)==='b'));
  let best;
  for(const t of foes321(c)){
    const q=approach(c,f,t,range);
    if(q&&(!best||q.gap<best.gap||q.gap===best.gap&&q.tie<best.tie))best=q;
  }
  if(best&&tick>=f.ready&&!(f.job?.due>tick))cast(c,f,best,zone);
}
export function iaiView321(c){
  const {charge,job,cut}=c.s.state.v321;
  return {charge,...(job&&c.tick<=job.due+6?{eyeAt:job.at,mark:job.id,due:job.due,lines:job.lines}:{}),
    ...(c.tick<cut?.at+10?{cut}:{})};
}
