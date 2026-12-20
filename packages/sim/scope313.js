import {wallCast311} from './mason-walls311.js';
import {interceptWard} from './signature-primitives.js';
import {crossing,entry,round,clamp} from './geometry313.js';
import {absorbShadow} from './shadow313.js';

const fits=(z,x,y,r)=>z&&x-r>=z.left&&x+r<=z.right&&y-r>=(z.top??0)&&y+r<=z.bottom;
function reload(c,d,miss,zone){
  const {p,tick}=c;
  d.misses=miss?d.misses+1:0;
  const streak=p(15)==='c'&&d.misses>=2;
  d.ready=tick+Math.max(72,120-(p(3)==='c'?8:0)-(miss&&p(6)==='c'?12:0)-
    (!miss&&p(12)==='c'?10:0)-(streak?10:0)-(zone&&p(18)==='c'?8:0));
  if(streak)d.misses=0;
  d.circles=[];d.second=null;
}
function install(c,d){
  const {a,s,p,tick}=c,mode=c.ult;
  const preview=p(9)==='c'?18:21;
  const baseR=24*(1+.05*((p(3)==='b')+(p(9)==='b'))+(p(15)==='b'?.06:0));
  for(let tries=0;tries<16&&d.circles.length<(mode==='c'?2:1);tries++){
    const x=a.random()*a.width,y=a.random()*a.height;
    const area=s.domain?.direction;
    const boosted=Math.min(34,baseR*(area==='a'?.90:1.18));
    const zone=s.until>=tick+preview+12&&fits(s.zone,x,y,boosted)?area:null;
    const r=zone?boosted:baseR;
    if(x<r||x>a.width-r||y<r||y>a.height-r||
      d.circles.some(o=>Math.hypot(x-o.x,y-o.y)<r+o.r)||
      a.mason311?.some(w=>w.active&&Math.hypot(x-w.x,y-w.y)<w.length/2+r))continue;
    const armed=Math.min(126,84+(p(6)==='b'?8:0)+(p(12)==='b'?10:0)+(zone==='b'?15:0)+(zone&&p(18)==='b'?8:0));
    const unit=c.skillUnit*.9*(1+(p(3)==='a'?.05:0)+(p(12)==='a'?.06:0)+(zone&&p(18)==='a'?.08:0))*
      (zone==='a'?1.18:zone==='b'?.92:1)*({a:1.35,b:1.5,c:1.1}[mode]??1);
    d.circles.push({x,y,r,zone:zone||null,unit,from:tick+preview,created:tick,
      until:Math.min(tick+preview+armed,zone?s.until:Infinity)});
  }
  if(!d.circles.length){reload(c,d,true,false);return;}
  d.mode=c.use()??'normal';
  const first=p(15)==='a'?1.07:1,late=p(9)==='a'?1.06:1;
  d.root=c.root(Math.max(...d.circles.map(o=>o.unit))*late*(mode==='b'?(first+1)/2:first));
  for(const [i,o] of d.circles.entries()){
    o.id=d.root.id+':'+i;
    o.first=o.unit*first/(mode==='b'?2:1);o.second=mode==='b'?o.unit/2:0;
    c.note('scope-preview',{x:o.x,y:o.y,r:o.r,rootAttackId:d.root.id,objectId:o.id,from:o.from,duration:o.until-tick});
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
  d.trace={tick,x:b.x,y:b.y,endX,endY,blocked,index,id:o.id};
  c.note('scope-shot',{rootAttackId:d.root.id,abilityId:d.root.abilityId,objectId:o.id,endX,endY,index,reason:blocked});
  if(!blocked)c.hit(d.root,'scope-shot',amount,{push:c.J*(.12+(p(6)==='a'?.04:0))/(d.mode==='b'?2:1),
    reactive:false,fromX:b.x,fromY:b.y,endX,endY});
  if(o.second&&!second){d.circles=[o];d.second=tick+10;d.followId=t.id;}
  else reload(c,d,false,o.zone);
}
export function scope(c,phase){
  const {s,tick,t,a}=c;
  if(phase==='init')s.state.scope={circles:[],ready:1,misses:0};
  if(phase!=='step')return;
  const d=s.state.scope;
  if(!d.circles.length){if(tick>=d.ready)install(c,d);return;}
  const zoned=d.circles.some(o=>o.zone);
  d.circles=d.circles.filter(o=>tick<o.until&&(!o.zone||fits(s.zone,o.x,o.y,o.r)));
  if(!d.circles.length){
    c.note('scope-expire',{rootAttackId:d.root.id});
    reload(c,d,!d.second,zoned);return;
  }
  if(d.second){
    const o=d.circles[0];
    if(tick===d.second){
      const previous=a.index.get(d.followId);
      if(previous?.alive&&Math.hypot(previous.x-o.x,previous.y-o.y)<=o.r+previous.r){
        s.eventTarget=previous;shoot(c,d,o,1,true);s.eventTarget=null;
      }
      else {c.note('scope-lost',{rootAttackId:d.root.id});reload(c,d,false,o.zone);}
    }
    return;
  }
  let first,target,at=Infinity;
  for(const o of d.circles)if(tick>=o.from){
    for(const foe of a.duo?c.b.foes:[t])if(foe.alive){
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
