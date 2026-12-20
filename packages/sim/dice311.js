import {areaHit} from './area-hit.js';
import {wallCast311} from './mason-walls311.js';

const family=face=>Math.floor((face-1)/2);
const lane=face=>'abc'[family(face)];
const base=[.72,.68,.95];
const kind=['dice311-flurry','dice311-shock','dice311-slam'];
const empty=()=>Array(6).fill(0);
const length=(p,n)=>n===0?(p(3)==='a'?152.25:145):n===1?157:174;
const width=[15,21,11];

function roll(c,s){
  const {a,p,t,b,tick,ult,skillUnit:D}=c;
  const domain=c.zone();
  const held=!ult&&!!s.lock;
  let face;
  if(ult){
    // Map one draw to the two legal faces, never retry a failed roll.
    face='abc'.indexOf(ult)*2+1+Math.floor(a.random()*2);
    s.stats.forced++;
  }else if(held){
    face=s.lock;s.lock=null;s.stats.held++;
  }else{
    face=1+Math.floor(a.random()*6);
    s.stats.rolls[face-1]++;
    if(domain==='a')s.lock=face;
  }
  const six=face===6&&!held&&!ult;
  const double=!!(s.six&&six);
  s.six=six&&!double;
  const faces=[face];
  if(domain==='b'){
    // There are exactly four equally likely faces outside the first family.
    const n=Math.floor(a.random()*4);
    faces.push(1+n+(n>=family(face)*2?2:0));
    s.stats.twins++;
  }
  const origin={x:b.x,y:b.y},angle=Math.atan2(t.y-b.y,t.x-b.x);
  const arms=faces.map((f,index)=>{
    const i=family(f);
    return {face:f,i,range:length(p,i),r:width[i],hits:0,
      scale:D*base[i]*(double&&!index?1.25:1)*(ult?1.18:1)/faces.length};
  });
  const uses=k=>faces.some(f=>lane(f)===k);
  const releaseAt=tick+Math.max(12,18-(p(6)==='c'&&uses('c')?2:0));
  // Off-family picks shorten a non-preferred cycle by one tick in total.
  const minor=[3,6,9,12,15,18].some(l=>p(l)&&!uses(p(l))&&(l!==18||domain));
  s.ready=tick+138-(minor?1:0)-(uses('a')&&p(6)==='a'?7:0);
  const budget=arms.reduce((sum,arm)=>sum+arm.scale*multiplier(c,arm.i,true,true),0);
  const root=c.root(budget);
  s.cast={arms,origin,angle,rollAt:tick,releaseAt,root,ult,double};
  if(double)c.note('double-six',{rootAttackId:root.id,angle,from:releaseAt});
  c.note('dice311-roll',{face,second:faces[1]??0,held,forced:!!ult,angle,from:releaseAt,rootAttackId:root.id});
}

function multiplier(c,i,front,inZone){
  const {p}=c;
  if(i===0)return 1+(p(15)==='a'?.08:0)+(inZone&&p(18)==='a'?.10:0);
  if(i===1)return 1+(p(12)==='b'?.06:0);
  return 1+(p(3)==='c'?.06:0)+(front&&p(9)==='c'?.07:0)+(p(12)==='c'?.08:0)+
    (inZone&&p(18)==='c'?.10:0);
}

function strike(c,cast,arm,index){
  const {origin:o,angle,root}=cast;
  const {a,t,p,J}=c,{i,r,range,face}=arm;
  const nx=Math.cos(angle),ny=Math.sin(angle),dx=t.x-o.x,dy=t.y-o.y;
  const along=dx*nx+dy*ny,cross=Math.abs(dx*ny-dy*nx);
  if(along<0||along>range+t.r||cross>t.r+r)return;
  const d=Math.min(range,along);
  if(wallCast311(a,o.x,o.y,o.x+nx*d,o.y+ny*d,r))return;
  const live=!!c.zone(t);
  const front=cross<=t.r;
  const damage=arm.scale*multiplier(c,i,front,live)/(i===0?3:1);
  const dir=angle+(i===1&&p(9)==='b'?5*Math.PI/180:0);
  const pressure=i===0?.06+(index===2&&p(9)==='a'?.04:0):
    i===1?.39+(p(3)==='b'?.04:0)+(p(15)==='b'?.08:0)+(live&&p(18)==='b'?.08:0):
    .26+(p(15)==='c'?.04:0);
  areaHit(c,root,kind[i],damage,t,{x:t.x-nx*t.r,y:t.y-ny*t.r,nx:Math.cos(dir),ny:Math.sin(dir),
    fromX:o.x,fromY:o.y,push:J*pressure/cast.arms.length,comboIndex:index+1,
    final:i!==0||index===2,diceFace:face});
}

function release(c,cast){
  const elapsed=c.tick-cast.releaseAt;
  if(elapsed===0){
    if(cast.ult){c.use();cast.root.abilityId=c.s.ultimate.id;}
    c.note('dice311-release',{rootAttackId:cast.root.id,abilityId:cast.root.abilityId,
      face:cast.arms[0].face,second:cast.arms[1]?.face??0,...cast.origin,angle:cast.angle});
  }
  if(elapsed<0||elapsed>6||elapsed%3)return;
  for(const t of c.a.duo?c.b.foes.filter(t=>t.alive).sort((x,y)=>Math.hypot(x.x-cast.origin.x,x.y-cast.origin.y)-Math.hypot(y.x-cast.origin.x,y.y-cast.origin.y)):[c.t]){
    c.s.eventTarget=t;
    for(const arm of cast.arms)if(!elapsed||arm.i===0)strike(c,cast,arm,elapsed/3);
  }
  c.s.eventTarget=null;
}

export function dice311(c,phase,e){
  if(phase==='init'){
    c.s.state.dice311={ready:28,stats:{rolls:empty(),hits:empty(),damage:empty(),
      forced:0,held:0,twins:0}};
    return;
  }
  const s=c.s.state.dice311;
  if(phase==='step'){
    if(!c.s.zone)s.lock=null;
    if(c.tick>=s.ready)roll(c,s);
    if(s.cast){
      release(c,s.cast);
      if(c.tick-s.cast.releaseAt>=14)s.cast=null;
    }
    if(s.wallUntil<c.tick)s.wallUntil=0;
  }else if(phase==='hit'&&e.h.diceFace&&s.cast?.root.id===e.h.attackId){
    const face=e.h.diceFace,arm=s.cast.arms.find(v=>v.face===face);
    if(++arm.hits===1)s.stats.hits[face-1]++;
    s.stats.damage[face-1]+=e.amount;
    if(arm.i===0&&arm.hits===2&&c.p(12)==='a')s.ready-=9;
    if(arm.i===1&&c.p(6)==='b')s.wallUntil=c.tick+30;
  }else if(phase==='enemy-wall'&&s.wallUntil>=c.tick){
    const n=Math.hypot(e.nx,e.ny)||1;
    c.kick(c.t,-e.nx/n,-e.ny/n,.04*c.J);
    s.wallUntil=0;
  }else if(phase==='end'){
    s.cast=s.lock=null;s.wallUntil=0;
  }
}

export function diceSnapshot(b){
  const cast=b.sig.state.dice311.cast;
  if(!cast)return;
  const {arms,origin,angle,rollAt,releaseAt}=cast;
  const [primary,second]=arms;
  return {face:primary.face,...(cast.double?{double:true}:{}),...(second?{second:second.face,secondRange:second.range,secondR:second.r}:{}),
    rollAt,releaseAt,angle,origin:{...origin},range:primary.range,r:primary.r};
}
