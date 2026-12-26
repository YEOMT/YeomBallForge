import {foes321,ray321,repeat321,shadow321} from './five321.js';
import {entry,clamp,round} from './geometry313.js';
import {untouchable} from './signature-grab39.js';
import {isMotionFrozen} from './hero-contracts.js';

const range=(b,t)=>Math.hypot(t.x-b.x,t.y-b.y);
const interval=c=>96-18*(c.p(3)==='a');
const restrained=({a,b})=>b.grip||a.sig.grip39||isMotionFrozen(a,b);
const distanceLimit=c=>3.6*c.b.r*(c.p(6)==='b'?.88:1);
const EPS=1e-9;

// One true wall intersection, reflecting both components only at a corner.
// All landing tests use the stored point, never a second target prediction.
function predict(a,t,time){
  const lo=a.inset+t.r,right=a.width-lo,bottom=a.height-lo;
  const vx=t.vx+t.kx,vy=t.vy+t.ky;
  const tx=vx?((vx>0?right:lo)-t.x)/vx:Infinity;
  const ty=vy?((vy>0?bottom:lo)-t.y)/vy:Infinity;
  const dt=clamp(Math.min(tx,ty),0,time),left=time-dt;
  return {x:clamp(t.x+vx*(dt+(tx<=ty?-left:left)),lo,right),
    y:clamp(t.y+vy*(dt+(ty<=tx?-left:left)),lo,bottom)};
}
function moveShell(c,o){
  const {a,b,tick}=c;
  if(o.born===tick)return true;
  const x=o.x,y=o.y,dx=o.vx/60,dy=o.vy/60;
  const boundary=(p,d,span)=>d?((d>0?span-o.r:o.r)-p)/d:Infinity;
  const wall=Math.min(boundary(x,dx,a.width),boundary(y,dy,a.height));
  const limit=clamp(wall,0,1);
  o.x=x+dx*limit;o.y=y+dy*limit;
  if(!ray321(c,o,x,y,o.x,o.y))return false;
  const candidates=[];
  for(const t of foes321(c)){
    if(untouchable(t,tick))continue;
    const px=t.teleportedAt===tick?t.x:t.px,py=t.teleportedAt===tick?t.y:t.py;
    const at=entry(x-px,y-py,dx-t.x+px,dy-t.y+py,o.r+t.r);
    const d=t.sig.state.shadow;
    const proxy=d?.state==='guard'?entry(x-d.px,y-d.py,dx-d.x+d.px,dy-d.y+d.py,o.r+d.r):Infinity;
    if(Math.min(at,proxy)<=limit)candidates.push({t,at,proxy,time:Math.min(at,proxy)});
  }
  candidates.sort((u,v)=>u.time-v.time||u.t.tie-v.t.tie);
  for(const {t,at,proxy} of candidates){
    if(proxy<at&&shadow321(t,x,y,x+dx,y+dy,o.r,o.damage,o.root.id))return false;
    if(at>limit)continue;
    c.hit(o.root,'siege-shell',o.damage,{target:t,projectile:o,nx:o.vx/310,ny:o.vy/310,x:x+at*dx,y:y+at*dy});
    return false;
  }
  return wall>1;
}
function shoot(c,f){
  const {b,tick}=c,t=foes321(c).find(t=>t===c.t)??foes321(c)[0];
  if(!t||!c.room())return;
  if(repeat321(c)){f.next=tick+21;return;}
  const angle=f.angle=Math.atan2(t.y-b.y,t.x-b.x),nx=Math.cos(angle),ny=Math.sin(angle);
  const damage=.28*c.skillUnit,root=c.root(damage),r=4;
  f.bullets.push({id:++f.serial,owner:b,kind:'siege-shell',born:tick,root,r,angle,
    x:clamp(b.x+nx*b.r,r,c.a.width-r),y:clamp(b.y+ny*b.r,r,c.a.height-r),
    vx:nx*310,vy:ny*310,damage,power:damage/b.atk});
  f.next=tick+interval(c);
  f.firedAt=tick;
  f.stats.shells++;
  c.note('siege-shell',{rootAttackId:root.id,targetId:t.id,angle});
}
function deploy(c,f){
  const {b,tick,p}=c;
  f.direction=Math.atan2(b.vy,b.vx);
  f.form='deployed';f.phase='deploy';f.since=tick;f.end=tick+21;
  f.left=3+(p(12)==='a');
  f.recheck=false;f.first=true;
  f.stats.deployAt??=tick;
  f.bastion=c.zone()==='b';
  if(f.bastion){
    f.shield=.06*b.initialMaxHp;
    f.stats.zone++;
  }
  c.note('siege-deploy',{duration:21});
}
function fortress(c,f){
  if(c.ult!=='c'||f.used||c.b.hp>.35*c.b.initialMaxHp||restrained(c)||!c.use())return;
  f.used=f.fortress=true;
  if(f.phase==='mobile')deploy(c,f);
  else{
    f.left=Math.max(3,f.left);
    if(f.phase==='recover'){f.phase='siege';f.end=f.since=c.tick;}
    else if(f.phase==='siege'&&!f.recheck&&f.end>c.tick)
      f.end=Math.max(c.tick,f.end-Math.round(f.interval*.25));
  }
  f.shield=Math.min(.12*c.b.initialMaxHp,f.shield+.09*c.b.initialMaxHp);
  f.stats.ult++;
  c.note('siege-fortress',{left:f.left});
}
function motor(c,f){
  const {s,b}=c,held=f.form==='deployed';
  const moving=held&&c.zone()==='a';
  if(moving)f.stats.zone++;
  s.state.drive=held?(moving?.28:0):1;
  s.state.formBody=held?.65:1;
  b.cl.bodyPower=b.baseCombat.bodyPower*s.state.formBody;
  s.state.formResistance=held?(f.bastion?.45*.8:.45):1;
}
function release(c,f){
  const {b,tick,p}=c;
  f.phase=f.form='mobile';f.since=tick;
  f.end=tick+300-36*(p(15)==='a');
  f.shield=0;f.bastion=f.fortress=false;
  f.next=tick+(p(12)==='b'?0:interval(c));
  b.vx=Math.cos(f.direction)*b.cl.speed;b.vy=Math.sin(f.direction)*b.cl.speed;
}
function nextRound(c,f){
  const {p}=c;
  f.left--;f.recheck=false;
  const base=51-6*(p(9)==='a')-6*!!(c.zone()&&p(18)==='a');
  f.interval=Math.max(24,Math.round(base*(f.fortress?.75:1)));
  f.end=c.tick+f.interval;
}
function launch(c,f){
  const {b,p,s,tick,a}=c;
  const legal=foes321(c).filter(t=>range(b,t)>=f.minRange-EPS);
  const t=legal.find(t=>t===c.t)??legal[0];
  if(!t){
    if(!f.recheck){f.recheck=true;f.end=tick+21;}
    else nextRound(c,f);
    return;
  }
  const special=c.ult==='a'||c.ult==='b';
  const fan=!special&&s.focus==='a'&&f.left===1;
  const count=fan||c.ult==='a'?3:1;
  if(!c.room(false,count))return;
  if(!special&&!f.fortress&&repeat321(c)){f.end=tick+21;return;}
  const ult=special?c.use():f.fortress?'c':undefined;
  const heavy=ult==='b',carpet=ult==='a';
  const zone=c.zone(),bonus=zone&&p(18);
  const delay=(heavy?54:39)-6*(p(9)==='b')-6*(f.first&&bonus==='b');
  const r=2*b.r*(1+.12*(p(6)==='c')+.18*(bonus==='c')+.06*f.misses+.45*heavy);
  const forecast=.38+.10*(p(3)==='b')+.04*f.misses;
  const center=predict(a,t,Math.min(forecast,delay/60));
  f.angle=Math.atan2(center.y-b.y,center.x-b.x);
  const weight=1+.14*(p(3)==='c');
  const central=carpet?.72:heavy?2.50:1.20,outer=carpet?.72:heavy?1.35:.80;
  const direct=central*(weight+.25*(p(15)==='b'))+.32*(s.focus==='c');
  const splash=outer*(weight+.20*(p(12)==='c'));
  const cap=(carpet?1.8*weight:Math.max(direct,splash)*(fan?1.35:1))*c.skillUnit;
  const root=c.root(cap);
  if(ult)root.abilityId=s.ultimate.id;
  const group={root,fan,carpet,ult,direct,splash,focus:s.focus,push:.30*(1+.25*(p(9)==='c')),
    kind:fan?'siege-barrage':carpet?'siege-carpet':heavy?'siege-heavy':'siege-blast',remaining:count};
  for(let i=0;i<count;i++){
    const offset=carpet?Math.round(.18*60*i):0;
    const dt=Math.min(forecast+.18*i,(delay+offset)/60);
    const point=carpet?predict(a,t,dt):center;
    const side=fan?(i-1)*r*.85:0;
    const x=clamp(point.x-Math.sin(f.angle)*side,0,a.width);
    const y=clamp(point.y+Math.cos(f.angle)*side,0,a.height);
    f.shots.push({id:++f.serial,x0:b.x,y0:b.y,x,y,r,from:tick,at:tick+delay+offset,
      min:f.minRange,group,ult,targetId:t.id});
  }
  f.first=false;f.firedAt=tick;f.stats.rounds++;
  if(special)f.stats.ult++;
  if(zone)f.stats.zone++;
  if(fan||f.misses)f.stats.focus++;
  c.note('siege-launch',{rootAttackId:root.id,abilityId:root.abilityId,targetId:t.id,
    duration:delay,r,x:center.x,y:center.y,fromX:b.x,fromY:b.y,count});
  nextRound(c,f);
}
function explode(c,f,o){
  const g=o.group;
  for(const t of foes321(c)){
    if(untouchable(t,c.tick)||Math.hypot(t.x-o.x0,t.y-o.y0)<o.min-EPS)continue;
    const dx=t.x-o.x,dy=t.y-o.y,d=Math.hypot(dx,dy);
    if(d>o.r+t.r+EPS)continue;
    const direct=d<=.45*o.r+EPS,scale=g.fan?.60:1;
    const amount=c.skillUnit*(direct?g.direct:g.splash)*scale;
    const root=c.share(g.root,t);
    if(shadow321(t,o.x,o.y,t.x,t.y,0,Math.min(root.limit-root.used,amount),root.id))continue;
    const push=(g.push+.25*(direct&&g.focus==='c'))*scale*c.force(t);
    const angle=d?Math.atan2(dy,dx):Math.atan2(t.y-o.y0,t.x-o.x0);
    c.hit(root,g.kind,amount,{target:t,nx:Math.cos(angle),ny:Math.sin(angle),
      push,x:o.x,y:o.y,volley321:g,direct321:direct});
  }
  f.impact.push({x:o.x,y:o.y,r:o.r,at:c.tick});
  if(--g.remaining===0)f.finished.push(g);
}
export function siege321(c,phase,e){
  const {s,b,tick,p}=c;
  if(phase==='init'){
    s.state.v321={phase:'mobile',form:'mobile',since:0,end:300-48*(p(6)==='a'),next:interval(c),
      left:0,angle:b.heading,minRange:distanceLimit(c),serial:0,shield:0,misses:0,
      shots:[],bullets:[],impact:[],finished:[],stats:{cycles:0,shells:0,rounds:0,landed:0,hits:0,focus:0,zone:0,ult:0}};
    return;
  }
  const f=s.state.v321;
  if(phase==='end'){
    f.shots.length=f.bullets.length=f.finished.length=f.left=f.shield=0;
    return;
  }
  if(phase==='before'){
    f.impact=f.impact.filter(o=>tick-o.at<18);
    if(!restrained(c)){
      fortress(c,f);
      if(tick>=f.end){
        if(f.phase==='mobile')deploy(c,f);
        else if(f.phase==='deploy'){
          f.phase='siege';f.since=tick;f.stats.cycles++;f.stats.firstAt??=tick;
        }
        else if(f.phase==='recover')release(c,f);
      }
    }
    motor(c,f);
  }
  if(phase==='step'){
    f.bullets=f.bullets.filter(o=>moveShell(c,o));
    f.shots=f.shots.filter(o=>{
      if(tick<o.at)return true;
      explode(c,f,o);return false;
    });
    if(restrained(c))return;
    if(f.phase==='mobile'&&tick>=f.next)shoot(c,f);
    if(f.phase==='siege'&&f.left&&tick>=f.end)launch(c,f);
    if(f.phase==='siege'&&!f.left&&!f.shots.length){
      f.phase='recover';f.since=tick;f.end=tick+21;
      c.note('siege-recover',{duration:21});
    }
  }
  if(phase==='hit'&&e.h.volley321){
    e.h.volley321.landed=true;
    f.stats.hits++;
    if(e.h.direct321&&s.focus==='c')f.stats.focus++;
  }
  if(phase==='after321'){
    for(const g of f.finished){
      if(g.landed){f.stats.landed++;f.misses=0;}
      else if(s.focus==='b')f.misses=Math.min(3,f.misses+1);
    }
    f.finished.length=0;
    if(c.ult==='c'&&!f.used&&b.hp<=.35*b.initialMaxHp){fortress(c,f);motor(c,f);}
  }
}
export function siegeView321(c){
  const f=c.s.state.v321;
  return {form:f.form,phase:f.phase,since:f.since,end:f.end,angle:round(f.angle),left:f.left,
    minRange:f.minRange,firedAt:f.firedAt,shield:round(f.shield),
    ...(f.shots.length?{shots:f.shots.map(({id,x0,y0,x,y,r,from,at,ult,targetId})=>
      ({id,x0:round(x0),y0:round(y0),x:round(x),y:round(y),r:round(r),from,at,ult,targetId}))}:{}),
    ...(f.bullets.length?{bullets:f.bullets.map(({id,x,y,angle,r,born})=>({id,x:round(x),y:round(y),angle:round(angle),r,born}))}:{}),
    ...(f.impact.length?{impact:f.impact.map(({x,y,r,at})=>({x:round(x),y:round(y),r:round(r),at}))}:{})};
}
