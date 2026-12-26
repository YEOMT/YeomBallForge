import {COMBAT} from '../content/classes.js';
import {entry,crossing,round,clamp,bodyBudget} from './geometry313.js';
import {reboundPower,consumeHeat} from './rebound313.js';

function separate(c,d,renew){
  const {a,b,tick,p}=c;
  if(renew){d.life=d.max;d.fresh=true;}
  const angle=Math.atan2(a.height/2-b.y,a.width/2-b.x);
  const offset=b.r+d.r+12;
  // Try inward first, then outward. Never spawn intersecting the owner.
  for(let i=0;i<8;i++){
    const dir=angle+i*Math.PI/4;
    d.x=clamp(b.x+Math.cos(dir)*offset,d.r,a.width-d.r);
    d.y=clamp(b.y+Math.sin(dir)*offset,d.r,a.height-d.r);
    if(Math.hypot(d.x-b.x,d.y-b.y)>b.r+d.r)break;
  }
  d.px=d.x;d.py=d.y;d.mergeAt=Infinity;
  d.heading=b.heading+(a.random()<.5?-1:1)*(1+a.random());
  d.since=tick;d.state=d.budget>0?'guard':'echo';
  if(d.repeat){d.repeatUntil=tick+240;d.repeat=false;}
  d.lock=tick+(d.repeatUntil>tick?36:Math.max(36,120-(p(9)==='c'?15:0)-(p(15)==='c'?15:0)));
  if(tick)c.note(renew?'shadow-reform':'shadow-split',{x:d.x,y:d.y});
}
function move(c,d){
  const {b,p,tick,zone,a}=c;
  if(d.state==='broken'||d.state==='fusion'){
    if(tick<d.until)return;
    separate(c,d,d.state==='broken');
  }
  if(tick-d.since>=180){
    const z=zone()&&zone(d);
    const rate=Math.min(1.2,.8*(1+(z==='b'?.30:0)+(z&&p(18)==='c'?.2:0)))*Math.PI/180;
    const delta=Math.atan2(b.y-d.y,b.x-d.x)-d.heading;
    d.heading+=clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-rate,rate);
  }
  const v=Math.min(425,b.cl.speed*.95*(p(3)==='c'?1.06:1));
  d.px=d.x;d.py=d.y;
  d.x+=Math.cos(d.heading)*v/60;d.y+=Math.sin(d.heading)*v/60;
  if(d.x<d.r||d.x>a.width-d.r)d.heading=Math.PI-d.heading;
  if(d.y<d.r||d.y>a.height-d.r)d.heading=-d.heading;
  d.x=clamp(d.x,d.r,a.width-d.r);d.y=clamp(d.y,d.r,a.height-d.r);
}
function fuse(c,d){
  const {tick,p,zone,b,s}=c;
  const repeat=d.repeatUntil>tick;
  const lane=repeat?null:c.use(),z=zone()&&zone(d);
  d.repeatUntil=0;d.repeat=lane==='b';
  const dur=repeat?90:(lane==='a'?216:lane==='b'?120:150)+15*((p(3)==='b')+(p(12)==='b'));
  const extra=z&&!repeat?Math.min(Math.max(0,s.until-tick-dur),18*((z==='b')+(p(18)==='b'))):0;
  d.until=tick+Math.min(lane?252:210,dur+extra);
  d.bonus=(lane==='a'?.35:lane==='c'?.30+.05*Math.min(3,Math.floor(d.saved/(b.initialMaxHp*.1))):.25)+
    .03*((p(6)==='b')+(p(15)==='b'));
  if(lane==='c')d.saved=0;
  d.state='fusion';d.first=!repeat;
  c.note('shadow-fuse',{duration:d.until-tick,repeat});
}
export function absorbShadow(c,amount,root){
  const {s,b,p,tick,zone}=c,d=s.state.shadow;
  if(d.state!=='guard'||d.seen.has(root)||!(amount>0))return 0;
  const z=zone()&&zone(d);
  const q=Math.max(.65,1-(z==='a'?.2:0)-(z&&p(18)==='a'?.1:0)-(d.fresh&&p(9)==='a'?.1:0));
  const taken=Math.min(amount,d.life/q,d.budget);
  d.seen.add(root);d.fresh=false;d.flash=tick;
  d.saved+=taken;d.life-=taken*q;d.budget-=taken;
  c.note('shadow-guard',{x:d.x,y:d.y,blocked:taken,rootAttackId:root,objectId:d.id});
  if(d.budget<1e-7){d.state='echo';d.budget=0;}
  else if(d.life<1e-7){
    d.state='broken';d.until=tick+Math.max(270,420-(c.s.focus==='c'?36:0)-24*((p(6)==='c')+(p(12)==='c')));
    c.note('shadow-break',{x:d.x,y:d.y});
  }
  return taken;
}
// The proxy is a sensor. It cannot be inserted in arena.balls or receive
// combat credit. The real projectile carries only its residual forward.
export function guardRay(t,x,y,u,v,r,amount,root,to=1){
  const d=t?.sig?.state.shadow;
  if(d?.state!=='guard')return 0;
  const hit=entry(x-d.x,y-d.y,u-x,v-y,r+d.r);
  const body=entry(x-t.x,y-t.y,u-x,v-y,r+t.r);
  if(hit>to||hit>=body||hit>d.mergeAt)return 0;
  return absorbShadow(t.sig.adapter,amount,root);
}
export function shieldContact(c){
  if(c.t.submerged323||c.t.sig?.state.v323?.phase==='lunge')return;
  const {s,t,a,b,tick}=c,d=s.state.shadow;
  if(!d||!['guard','echo'].includes(d.state))return;
  d.mergeAt=tick>=d.lock?crossing(a,b,d,b.r+d.r):Infinity;
  const at=crossing(a,t,d,t.r+d.r);
  const body=crossing(a,t,b,t.r+b.r);
  const episodes=a.duo?(d.episodes??=[]):null;
  const ep=episodes?(episodes[t.seat]??={}):d;
  if(d.state==='guard'&&at<=1&&at<=d.mergeAt&&at<body&&!ep.touch&&
    !(ep.untilBody>tick)&&!(t.immunity.get('body/'+b.id)>tick||b.immunity.get('body/'+t.id)>tick)){
    const elastic=t.classId==='sig_rebound'?t.sig.adapter:null;
    const power=t.atk*t.cl.bodyPower*(t.contactScale??1)*(elastic?reboundPower(elastic):1);
    const root=a.id+':proxy:'+b.tie+':'+tick+(a.duo?':'+t.seat:'');
    const taken=absorbShadow(c,power,root);
    ep.body={root,remaining:power-taken};ep.untilBody=tick+COMBAT.bodyCooldown;
    if(elastic)consumeHeat(elastic);
  }
  ep.touch=at<=1;
}
// Consume the shared body episode even if an owner is physically struck
// shortly after their proxy. The opposing body still retaliates normally.
export function bodyRemainder(a,b,t){
  const d=t.sig?.state.shadow;
  const ep=a.duo?d?.episodes?.[b.seat]:d;
  if(!ep||!(ep.untilBody>a.tick))return false;
  const {remaining,root}=ep.body;
  ep.body.remaining=0;
  if(remaining>1e-8)b.sig.adapter?.note('shadow-remainder',{rootAttackId:root});
  return {remaining,root};
}
export function shadow(c,phase,e){
  const {s,b,t,p,tick}=c;
  if(phase==='init'){
    const max=b.initialMaxHp*(.25+(c.s.focus==='a'?.04:0)+.025*((p(3)==='a')+(p(12)==='a')));
    const d=s.state.shadow={id:b.id+':shadow',saved:0,max,life:max,seen:new Set(),
      r:b.r*.85*(p(6)==='a'?1.05:1),budget:b.initialMaxHp*(p(15)==='a'?.66:.6)};
    separate(c,d,false);
  }
  const d=s.state.shadow;
  if(phase==='before')move(c,d);
  if(phase==='post'&&b.hp>0&&d.mergeAt<=1&&['guard','echo'].includes(d.state)&&
    (t.hp>0||c.a.duo&&b.foes.some(v=>v.alive&&v.hp>0)))fuse(c,d);
  if(phase==='contact'&&d.state==='fusion'&&e.body){
    const boost=Math.min(.60,d.bonus+(c.s.focus==='b'&&d.first?.10:0)+(d.first&&p(9)==='b'?.05:0));
    bodyBudget(c,e,c.D*(b.contactScale??1)*(1+boost));d.first=false;
  }
}
export function shadowView(b,d){
  return {id:d.id,ownerId:b.id,created:d.since,lock:d.lock,state:d.state,x:round(d.x),y:round(d.y),r:round(d.r),hp:round(d.life/d.max),
    remaining:round(d.budget),charge:Math.min(3,Math.floor(d.saved/(b.initialMaxHp*.1))),
    until:d.until,flash:d.flash,returnAt:d.since+180};
}
