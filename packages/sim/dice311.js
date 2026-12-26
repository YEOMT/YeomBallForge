import {randomStream} from './random.js';
import {areaHit} from './area-hit.js';
import {wallCast311} from './mason-walls311.js';

const family=face=>Math.floor((face-1)/2);
const lane=face=>'abc'[family(face)];
const base=[.52,.49,.68];
const kind=['dice311-flurry','dice311-shock','dice311-slam'];
const empty=()=>Array(6).fill(0);
const length=(p,n)=>n===0?(p(3)==='a'?152.25:145):n===1?157:174;
const width=[15,21,11];

function roll(c,s){
  const {a,p,t,b,tick,ult,skillUnit:D}=c;
  const domain=c.zone();
  const held=!ult&&!!s.lock;
  const draw=a.seed==null?a.random:randomStream(a.seed+':dice:'+b.tie+':'+(++s.roll));
  let face;
  if(ult){
    // Map one draw to the two legal faces, never retry a failed roll.
    face='abc'.indexOf(ult)*2+1+Math.floor(draw()*2);
    s.stats.forced++;
  }else if(held){
    face=s.lock;s.lock=null;s.stats.held++;
  }else{
    face=1+Math.floor(draw()*6);
    s.stats.rolls[face-1]++;
    if(domain==='a')s.lock=face;
  }
  const six=face===6&&!held&&!ult;
  const double=!!(s.six&&six);
  s.six=six&&!double;
  const faces=[face];
  if(domain==='b'){
    // There are exactly four equally likely faces outside the first family.
    const n=Math.floor(draw()*4);
    faces.push(1+n+(n>=family(face)*2?2:0));
    s.stats.twins++;
  }
  const origin={x:b.x,y:b.y},angle=Math.atan2(t.y-b.y,t.x-b.x);
  const distance=Math.hypot(t.x-origin.x,t.y-origin.y);
  const arms=faces.map((f,index)=>{
    const i=family(f);
    const range=length(p,i);
    const spread=f===2?Math.PI/12:f===3?Math.PI/7:0;
    const r=f===4?34:f===6?38:width[i];
    // A landing spot is locked now; target motion after the warning cannot
    // drag the square or the die. Range limits the centre of both effects.
    const reach=Math.min(distance,range);
    const x=origin.x+Math.cos(angle)*reach,y=origin.y+Math.sin(angle)*reach;
    return {face:f,i,range,angle,spread,r,x,y,hits:0,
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
  if(i===0)return 1+(c.s.focus==='a'?.08:0)+(p(15)==='a'?.08:0)+(inZone&&p(18)==='a'?.10:0);
  if(i===1)return 1+(c.s.focus==='b'?.08:0)+(p(12)==='b'?.06:0);
  return 1+(front&&c.s.focus==='c'?.08:0)+(p(3)==='c'?.06:0)+(front&&p(9)==='c'?.07:0)+(p(12)==='c'?.08:0)+
    (inZone&&p(18)==='c'?.10:0);
}

// Test the disclosed lock geometry against the current enemy disc. A fork
// crossing both lanes pays that enemy only once. The nearer lane wins.
function laneImpact(a,o,t,angle,range,r){
  const nx=Math.cos(angle),ny=Math.sin(angle);
  const dx=t.x-o.x,dy=t.y-o.y;
  const along=dx*nx+dy*ny,cross=Math.abs(dx*ny-dy*nx);
  if(along<0||along>range+t.r||cross>r+t.r)return;
  const d=Math.min(range,along);
  if(wallCast311(a,o.x,o.y,o.x+nx*d,o.y+ny*d,r))return;
  return {angle,front:cross<=t.r};
}

export function diceImpact311(a,o,t,arm){
  const {face,angle,range,spread,x,y,r}=arm;
  if(face===1||face===5)return laneImpact(a,o,t,angle,range,r);
  const dx=t.x-o.x,dy=t.y-o.y;
  const side=dy*Math.cos(angle)-dx*Math.sin(angle);
  if(face===2){
    const branch=side<0?-spread:spread;
    return laneImpact(a,o,t,angle+branch,range,r)??laneImpact(a,o,t,angle-branch,range,r);
  }
  if(face===3){
    const d=Math.hypot(dx,dy);
    if(d>range+t.r||dx*Math.cos(angle)+dy*Math.sin(angle)<0)return;
    if(Math.abs(side)*Math.cos(spread)-(dx*Math.cos(angle)+dy*Math.sin(angle))*Math.sin(spread)>t.r)return;
    if(wallCast311(a,o.x,o.y,t.x,t.y,0))return;
    return {angle:Math.atan2(dy,dx),front:Math.abs(side)<=t.r};
  }
  if(face===4){
    const u=Math.max(0,Math.abs(t.x-x)-r),v=Math.max(0,Math.abs(t.y-y)-r);
    if(u*u+v*v>t.r*t.r)return;
  }else if(Math.hypot(t.x-x,t.y-y)>r+t.r)return;
  if(wallCast311(a,o.x,o.y,x,y,0)||wallCast311(a,x,y,t.x,t.y,0))return;
  return {angle,front:Math.abs(side)<=t.r};
}
function strike(c,cast,arm,index){
  const {origin:o,root}=cast;
  const {a,t,p,J}=c,{i,face}=arm;
  const impact=diceImpact311(a,o,t,arm);
  if(!impact)return;
  const {angle,front}=impact;
  const nx=Math.cos(angle),ny=Math.sin(angle);
  const live=!!c.zone(t);
  const damage=arm.scale*multiplier(c,i,front,live)/(face===1?3:1);
  const dir=angle+(i===1&&p(9)==='b'?5*Math.PI/180:0);
  const pressure=i===0?.06+((index===2||face===2)&&p(9)==='a'?.04:0):
    i===1?.39+(p(3)==='b'?.04:0)+(p(15)==='b'?.08:0)+(live&&p(18)==='b'?.08:0):
    .26+(p(15)==='c'?.04:0);
  areaHit(c,root,kind[i],damage,t,{x:t.x-nx*t.r,y:t.y-ny*t.r,nx:Math.cos(dir),ny:Math.sin(dir),
    fromX:o.x,fromY:o.y,push:J*pressure/cast.arms.length,comboIndex:index+1,
    final:face!==1||index===2,diceFace:face});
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
    for(const arm of cast.arms)if(!elapsed||arm.face===1)strike(c,cast,arm,elapsed/3);
  }
  c.s.eventTarget=null;
}

export function dice311(c,phase,e){
  if(phase==='init'){
    c.s.state.dice311={roll:0,ready:28,stats:{rolls:empty(),hits:empty(),damage:empty(),
      forced:0,held:0,twins:0}};
    return;
  }
  const s=c.s.state.dice311;
  if(phase==='step'){
    if(!c.s.zone)s.lock=null;
    if(c.tick>=s.ready){
      if(!c.ult&&c.disarmed?.())s.ready=c.tick+21;
      else roll(c,s);
    }
    if(s.cast){
      release(c,s.cast);
      if(c.tick-s.cast.releaseAt>=14)s.cast=null;
    }
    if(s.wallUntil<c.tick)s.wallUntil=0;
  }else if(phase==='hit'&&e.h.diceFace&&s.cast?.root.id===e.h.attackId){
    const face=e.h.diceFace,arm=s.cast.arms.find(v=>v.face===face);
    if(++arm.hits===1)s.stats.hits[face-1]++;
    s.stats.damage[face-1]+=e.amount;
    if(arm.i===0&&arm.hits===(face===2?1:2)&&c.p(12)==='a')s.ready-=9;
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
    arms:arms.map(({face,angle,range,r,x,y,spread})=>({face,angle,range,r,x,y,spread})),
    rollAt,releaseAt,angle,origin:{...origin},range:primary.range,r:primary.r};
}
