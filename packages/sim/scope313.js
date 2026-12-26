import {randomStream} from './random.js';
import {wallCast311} from './mason-walls311.js';
import {interceptWard} from './signature-primitives.js';
import {crossing,entry,round,clamp} from './geometry313.js';
import {absorbShadow} from './shadow313.js';

const fits=(z,x,y,r)=>z&&x-r>=z.left&&x+r<=z.right&&y-r>=(z.top??0)&&y+r<=z.bottom;
function reload(c,d,miss,zone){
  const {p,tick}=c;
  d.misses=miss?d.misses+1:0;
  const streak=p(15)==='c'&&d.misses>=2;
  d.ready=tick+Math.max(72,120-(c.s.focus==='c'?12:0)-(p(3)==='c'?8:0)-(miss&&p(6)==='c'?12:0)-
    (!miss&&p(12)==='c'?10:0)-(streak?10:0)-(zone&&p(18)==='c'?8:0));
  if(streak)d.misses=0;
  d.circles=[];d.second=d.followId=null;
}
// Predict once at installation. The reflected candidate must actually be
// reachable within this scope's lifetime; otherwise use the ordinary lead.
export function scopePrediction317(a,t,preview,lifetime,reflect){
  const vx=t.vx+t.kx,vy=t.vy+t.ky;
  const lo=(a.inset??0)+t.r,hx=a.width-lo,hy=a.height-lo;
  const tx=vx?((vx>0?hx:lo)-t.x)/vx:Infinity;
  const ty=vy?((vy>0?hy:lo)-t.y)/vy:Infinity;
  const arrival=Math.min(tx,ty);
  const bounced=!!(reflect&&arrival>=0&&arrival+.15<(preview+lifetime)/60);
  const dt=bounced?arrival+.15:preview/60+.25;
  const fold=(start,v,at,hi)=>clamp(start+v*(dt-2*Math.max(0,dt-at)),lo,hi);
  return {x:fold(t.x,vx,tx,hx),y:fold(t.y,vy,ty,hy),
    plan:bounced?'bounce':'lead',arrival:bounced?dt*60:undefined};
}
function install(c,d){
  const {a,s,p,tick}=c,mode=c.ult;
  if(!mode&&c.disarmed?.()){d.ready=tick+21;return;}
  const preview=p(9)==='c'?18:21;
  const baseR=24*(1+.09*((p(3)==='b')+(p(9)==='b'))+(p(15)==='b'?.10:0));
  const draw=randomStream(a.seed+':scope:'+c.b.tie+':'+(++d.attempt));
  const assisted=d.expired>=2;
  const armedBase=84+(s.focus==='b'?12:0)+(p(6)==='b'?8:0)+(p(12)==='b'?10:0);
  const requested=mode==='c'?2:1;
  let seek=true;
  d.interrupted=false;
  for(let tries=0;tries<16&&d.circles.length<requested;tries++){
    const chance=seek?draw():1;
    const lead=assisted?.70:.50;
    const proposal=!c.t.submerged323&&chance<lead+.20?scopePrediction317(a,c.t,preview,armedBase,chance>=lead):
      {x:draw()*a.width,y:draw()*a.height,plan:'random'};
    seek=false;
    const {x,y}=proposal;
    const area=s.domain?.direction;
    const boosted=Math.min(34,baseR*(area==='a'?.90:1.18));
    const zone=s.until>=tick+preview+12&&fits(s.zone,x,y,boosted)?area:null;
    const r=zone?boosted:baseR;
    if(x<r||x>a.width-r||y<r||y>a.height-r||
      d.circles.some(o=>Math.hypot(x-o.x,y-o.y)<r+o.r)||
      a.mason311?.some(w=>w.active&&Math.hypot(x-w.x,y-w.y)<w.length/2+r))continue;
    const armed=Math.min(s.focus==='b'?138:126,armedBase+(zone==='b'?15:0)+(zone&&p(18)==='b'?8:0));
    const unit=c.skillUnit*.54*(1+(p(3)==='a'?.05:0)+(p(12)==='a'?.06:0)+(zone&&p(18)==='a'?.08:0))*
      (zone==='a'?1.18:zone==='b'?.92:1)*({a:1.35,b:1.5,c:1.1}[mode]??1);
    const until=Math.min(tick+preview+armed,zone?s.until:Infinity);
    if(proposal.arrival!=null&&proposal.arrival>=until-tick)continue;
    d.circles.push({x,y,r,zone:zone||null,unit,from:tick+preview,created:tick,
      plan:proposal.plan,assisted,until});
    seek=true;
  }
  if(!d.circles.length){
    c.note('scope-unavailable');
    reload(c,d,true,false);return;
  }
  if(assisted)d.expired=0;
  d.mode=c.use()??'normal';
  const first=(p(15)==='a'?1.07:1)+(s.focus==='a'?.09:0),late=p(9)==='a'?1.06:1;
  d.root=c.root(Math.max(...d.circles.map(o=>o.unit))*late*(mode==='b'?(first+1)/2:first));
  for(const [i,o] of d.circles.entries()){
    o.id=d.root.id+':'+i;
    o.first=o.unit*first/(mode==='b'?2:1);o.second=mode==='b'?o.unit/2:0;
    c.note('scope-preview',{x:o.x,y:o.y,r:o.r,rootAttackId:d.root.id,objectId:o.id,from:o.from,duration:o.until-tick,plan:o.plan,assisted});
  }
}
function shoot(c,d,o,at,second){
  const {a,b,t,p,tick}=c;
  const instant=t.teleportedAt===tick||second||o.from===tick;
  const x=instant?t.x:t.px+(t.x-t.px)*at,y=instant?t.y:t.py+(t.y-t.py)*at;
  const dx=x-b.x,dy=y-b.y;
  const wall=wallCast311(a,b.x,b.y,x,y);
  let stop=wall?.t??1;
  const late=!second&&p(9)==='a'&&2*(tick-o.from)>=o.until-o.from;
  let amount=second?o.second:o.first*(late?1.06:1);
  const sd=t.sig.state.shadow;
  const guard=sd?.state==='guard'?entry(b.x-sd.x,b.y-sd.y,dx,dy,sd.r):Infinity;
  let blocked=wall?'wall':null;
  if(guard<stop&&guard<entry(-dx,-dy,dx,dy,t.r)&&guard<=sd.mergeAt){
    amount-=absorbShadow(t.sig.adapter,amount,d.root.id);
    if(amount<=0){stop=guard;blocked='shadow';}
  }
  const shot={owner:b,power:amount,r:0,scope:true};
  if(!blocked&&interceptWard(a,c.m,shot,b.x,b.y,x,y)){
    const w=shot.intercept;
    blocked='ward';stop=Math.min(1,entry(b.x-w.x,b.y-w.y,dx,dy,w.r));
  }
  const endX=b.x+stop*dx,endY=b.y+stop*dy;
  const index=second?2:1;
  const bullseye=!blocked&&Math.hypot(x-o.x,y-o.y)<=o.r/3;
  d.expired=0;
  d.trace={tick,x:b.x,y:b.y,endX,endY,blocked,index,id:o.id,bullseye};
  c.note('scope-shot',{rootAttackId:d.root.id,abilityId:d.root.abilityId,objectId:o.id,endX,endY,index,reason:blocked,bullseye});
  if(!blocked)c.hit(d.root,'scope-shot',amount,{push:c.J*(.12+(p(6)==='a'?.04:0))/(d.mode==='b'?2:1),
    reactive:false,fromX:b.x,fromY:b.y,endX,endY});
  if(o.second&&!second){d.circles=[o];d.second=tick+10;d.followId=t.id;}
  else reload(c,d,false,o.zone);
}
export function scope(c,phase){
  const {s,tick,t,a}=c;
  if(phase==='init')s.state.scope={circles:[],ready:1,misses:0,expired:0,attempt:0};
  if(phase==='end'){
    s.state.scope.circles=[];
    s.state.scope.followId=s.state.scope.second=null;
  }
  if(phase!=='step')return;
  const d=s.state.scope;
  if(!d.circles.length){if(tick>=d.ready)install(c,d);return;}
  const zoned=d.circles.some(o=>o.zone);
  d.circles=d.circles.filter(o=>{
    if(tick>=o.until)return false;
    if(!o.zone||fits(s.zone,o.x,o.y,o.r))return true;
    d.interrupted=true;
    return false;
  });
  if(!d.circles.length){
    if(!d.interrupted&&!d.second)d.expired++;
    c.note(d.interrupted?'scope-lost':'scope-expire',{rootAttackId:d.root.id});
    reload(c,d,!d.second,zoned);return;
  }
  if(d.second){
    const o=d.circles[0];
    if(tick===d.second){
      const previous=a.index.get(d.followId);
      if(previous?.alive&&!previous.submerged323&&Math.hypot(previous.x-o.x,previous.y-o.y)<=o.r+previous.r){
        s.eventTarget=previous;shoot(c,d,o,1,true);s.eventTarget=null;
      }
      else {c.note('scope-lost',{rootAttackId:d.root.id});reload(c,d,false,o.zone);}
    }
    return;
  }
  let first,target,at=Infinity;
  for(const o of d.circles)if(tick>=o.from){
    for(const foe of a.duo?c.b.foes:[t])if(foe.alive&&!foe.submerged323){
      const time=crossing(a,foe,o,o.r+foe.r,tick===o.from);
      if(time<at){first=o;at=time;target=foe;}
    }
  }
  if(first){s.eventTarget=target;shoot(c,d,first,at,false);s.eventTarget=null;}
}
export function scopeView(d,tick){
  return {ready:d.ready,mode:d.mode,second:d.second,root:d.root?.id,
    budget:round(d.root?.limit??0),consumed:!d.circles.length||d.second!=null,
    trace:d.trace&&tick-d.trace.tick<14?{...d.trace}:undefined,
    circles:d.circles.map(({id,x,y,r,created,from,until,zone})=>({id,x:round(x),y:round(y),r:round(r),created,from,until,zone}))};
}
