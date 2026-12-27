import {observeRecall} from './moments324.js';
import {foes321,place321,ray321,repeat321,roll321,shadow321} from './five321.js';
import {entry,round,clamp} from './geometry313.js';
import {isMotionFrozen} from './hero-contracts.js';
import {untouchable} from './signature-grab39.js';

const held=c=>c.a.sig.grip39||c.b.grip||isMotionFrozen(c.a,c.b)||c.b.kickPair;
const interval=c=>45-6*(c.p(3)==='a');
const recallWidth=c=>8*(1+.15*(c.p(9)==='b'));
const reach=(a,x,y,nx,ny)=>{
  const w=nx>0?(a.width-x)/nx:nx<0?-x/nx:Infinity;
  const h=ny>0?(a.height-y)/ny:ny<0?-y/ny:Infinity;
  const d=Math.min(w,h);
  return {x:clamp(x+nx*d,0,a.width),y:clamp(y+ny*d,0,a.height),
    side:w<=h?(nx>0?'right':'left'):(ny>0?'bottom':'top')};
};
function route(k,phase,start,x,y,speed){
  const angle=Math.atan2(y-k.y,x-k.x),d=Math.hypot(x-k.x,y-k.y);
  Object.assign(k,{phase,start,end:start+Math.ceil(d*60/speed),fromX:k.x,fromY:k.y,
    toX:x,toY:y,angle,vx:speed*Math.cos(angle),vy:speed*Math.sin(angle),hit:new Set()});
}
function position(k,tick){
  return tick>=k.end?{x:k.toX,y:k.toY}:
    {x:k.fromX+(tick-k.start)*k.vx/60,y:k.fromY+(tick-k.start)*k.vy/60};
}
function launch(c,f){
  const {b,p,s,tick,skillUnit:U}=c;
  if(!c.room()||held(c))return;
  const t=!c.t.submerged323&&c.t.hp>0?c.t:foes321(c)[0];
  if(!t)return;
  if(repeat321(c)){f.next=tick+21;return;}
  const z=f.cycle?f.cycle.z:c.zone(),first=!f.cycle;
  const cycle=f.cycle??={z,capacity:z==='a'?6:4,installed:[],counts:new Map()};
  let wanted=first&&s.focus==='a'?3:z==='a'?2:1;
  if(first)wanted+=Number(p(6)==='a')+Number(!!z&&p(18)==='a');
  if(++f.volleys%3===0&&p(12)==='a')wanted++;
  let count=Math.min(cycle.capacity-f.knives.length,wanted+f.carry);
  while(count&&!c.room(false,count))count--;
  // Only this volley's excess can cross into the next one.
  f.carry=Math.max(0,wanted-count);
  const power=.16*U*(1+.25*(p(6)==='c'));
  const bonus=p(15)==='c'&&f.bleeds.size?.16*U*.35:0;
  const root=c.root((power+bonus)*count);
  const heading=Math.atan2(t.y-b.y,t.x-b.x);
  for(let i=0;i<count;i++){
    const angle=heading+(i-(count-1)/2)*14*Math.PI/180;
    const dest=reach(c.a,b.x,b.y,Math.cos(angle),Math.sin(angle));
    const k={id:++f.serial,x:b.x,y:b.y,side:dest.side,r:4,owner:b,
      damage:power,power:power/b.atk,root};
    route(k,'out',tick,dest.x,dest.y,340*(1+.18*(p(9)==='a')));
    f.knives.push(k);
  }
  f.throwAt=tick;f.next=tick+interval(c);
  f.stats.casts++;
  if(first&&z)f.stats.zone++;
  if(first&&s.focus==='a'&&count>=3)f.stats.focus++;
  c.note('bido-launch',{angle:heading,rootAttackId:root.id});
}

function install(c,f,k,restored=false){
  Object.assign(k,{phase:'wall',start:c.tick,end:undefined,ox:k.x,oy:k.y});
  if(!restored)f.cycle.installed.push({x:k.x,y:k.y,side:k.side,angle:k.angle});
  f.stats.installs++;
  place321(c,c.b.id+':knife:'+k.id);
}
function ambush(c,f){
  const {a,b,t}=c;
  const heading=Math.atan2(t.y-b.y,t.x-b.x);
  const ux=-Math.sin(heading),uy=Math.cos(heading);
  const targets=foes321(c);
  let best;
  for(const sign of [1,-1]){
    const x=clamp(b.x+1.3*b.r*ux*sign,b.r,a.width-b.r);
    const y=clamp(b.y+1.3*b.r*uy*sign,b.r,a.height-b.r);
    const score=f.knives.filter(k=>targets.some(o=>
      entry(k.x-o.x,k.y-o.y,x-k.x,y-k.y,recallWidth(c)+o.r)<=1)).length;
    if(!best||score>best.score)best={x,y,score};
  }
  f.sidestepto=c.tick+10;
  f.sidestep={vx:(best.x-b.x)*6,vy:(best.y-b.y)*6};
}

function warn(c,f){
  const {b,p,s,tick,skillUnit:U}=c,g=f.cycle;
  f.sidestep=null;
  f.home={x:b.x,y:b.y,at:tick,due:tick+21-3*(p(12)==='b')};
  g.ult=c.ult==='c'?undefined:c.use();
  f.stats.recalls++;f.stats.firstAt??=tick;
  if(g.ult)f.stats.ult++;
  g.speed=510*(1+.18*(p(6)==='b')+.20*!!(g.z&&p(18)==='b'));
  g.bleed=.16*U*(1+.25*(p(3)==='c')+.35*!!(g.z&&p(18)==='c'));
  g.rounds=3+(p(12)==='c');
  g.base=1+.14*(p(3)==='b');
  const count=f.knives.length;
  const mult=1+.35*(s.focus==='b')+.35*(g.ult==='a');
  const max=.52*U*((g.base+.25*(p(15)==='b'))*count+.16*(p(9)==='c')*(count-1));
  g.root=c.root(max*mult+g.bleed*g.rounds+(s.ultimate?.direction==='c'?1.05*U:0));
  for(const k of f.knives){
    k.root=g.root;k.r=recallWidth(c);
    k.damage=.52*U*g.base;k.power=k.damage/b.atk;
    route(k,'warn',f.home.due,b.x,b.y,g.speed);
    if(g.ult==='a'){
      // A second time sample of the same route, never a physical slot.
      k.echo={start:k.start+7,end:k.end+7,fromX:k.x,fromY:k.y,toX:b.x,toY:b.y,
        vx:k.vx,vy:k.vy,x:k.x,y:k.y,hit:new Set()};
    }
  }
  c.note('bido-warning',{rootAttackId:g.root.id,duration:f.home.due-tick});
}

function cross(c,f,k,path,x,y,phase,targets){
  const {tick,b,p,skillUnit:U}=c,g=f.cycle;
  const out=phase==='out',real=phase==='back',echo=phase==='echo';
  const kind=out?'bido-throw':real?'bido-recall':echo?'bido-echo':'bido-reverse';
  const list=[];
  for(const t of targets){
    if(path.hit.has(t.id))continue;
    const id=k.root.id+'/'+k.id+'/'+phase;
    if(shadow321(t,path.x,path.y,x,y,k.r,k.damage*(real||out?1:.35),id)){
      path.hit.add(t.id);continue;
    }
    const now=t.teleportedAt===tick||path.start===tick;
    const px=now?t.x:t.px,py=now?t.y:t.py;
    const at=entry(path.x-px,path.y-py,x-path.x-(t.x-px),y-path.y-(t.y-py),k.r+t.r);
    if(at<=1)list.push({t,at});
  }
  list.sort((a,b)=>a.at-b.at||a.t.tie-b.t.tie);
  for(const {t,at} of list){
    path.hit.add(t.id);
    if(untouchable(t,tick))continue;
    const wounded=out&&p(15)==='c'&&f.bleeds.has(t.id);
    const close=!out&&p(15)==='b'&&Math.hypot(t.x-f.home.x,t.y-f.home.y)<=2*b.r;
    const ratio=real||out?1:.35;
    const amount=out?k.damage+.16*U*.35*wounded:.52*U*ratio*(g.base+.25*close);
    const speed=Math.hypot(path.vx,path.vy);
    const opts={target:t,x:path.x+(x-path.x)*at,y:path.y+(y-path.y)*at,
      nx:path.vx/speed,ny:path.vy/speed,child321:!real&&!out,knife321:k.id};
    if(!echo)opts.projectile=k;
    // The damage batch resolves wards and guards in order. A blocked first
    // knife must not make the next simultaneous knife qualify for the bonus.
    if(!out&&p(9)==='c')opts.beforeDamage321=h=>{
      if(g.counts.get(t.id)?.size)h.power+=.52*U*ratio*.16*h.signatureRoot.scale/b.atk;
    };
    if(real)opts.confirmed321=()=>{
      if(!g.counts.has(t.id))g.counts.set(t.id,new Set());
      g.counts.get(t.id).add(k.id);
    };
    c.hit(c.share(k.root,t),kind,amount,opts);
  }
  path.x=x;path.y=y;
}

function fly(c,f,k,targets){
  const {tick}=c;
  if(k.cancelled||k.phase==='wall'||tick<k.start)return;
  if(k.phase==='warn'){observeRecall(c.b,k.id);k.phase='back';}
  if(k.phase!=='after'){
    const {x,y}=position(k,tick);
    if(!ray321(c,k,k.x,k.y,x,y)){k.cancelled=true;return;}
    cross(c,f,k,k,x,y,k.phase,targets);
  }
  if(k.echo&&tick>=k.echo.start){
    const {x,y}=position(k.echo,tick);
    cross(c,f,k,k.echo,x,y,'echo',targets);
    if(tick>=k.echo.end)k.echo=null;
  }
}

function retire(c,f,k){
  if(k.cancelled)return false;
  if(k.phase==='wall'||c.tick<k.end)return true;
  if(k.phase==='out'){
    install(c,f,k);
    return true;
  }
  if(k.phase==='back'&&c.s.focus==='b'){
    f.stats.focus++;
    const point=reach(c.a,k.x,k.y,Math.cos(k.angle),Math.sin(k.angle));
    route(k,'reverse',c.tick,point.x,point.y,f.cycle.speed);
    k.damage*=.35;k.power*=.35;
    return true;
  }
  k.phase='after';
  return !!k.echo;
}
function finish(c,f){
  const {p,tick}=c,g=f.cycle;
  if(g.ult==='b'&&roll321(c,'bido-restore',++f.rolls)<.65){
    for(const seat of g.installed.slice(0,2)){
      if(!c.room())break;
      const k={...seat,id:++f.serial,owner:c.b,r:4};
      install(c,f,k,true);f.knives.push(k);
    }
  }
  f.next=tick+interval(c)-15*(p(15)==='a');
  f.home=f.cycle=null;
}

function bleed(c,f,t){
  const {s,tick}=c,g=f.cycle;
  if(g.bled?.has(t.id))return;
  (g.bled??=new Set()).add(t.id);
  const burst=s.focus==='c',root=c.share(g.root,t);
  f.stats.bleeds++;
  if(burst)f.stats.focus++;
  if(!g.ult&&c.ult==='c'&&c.use()){
    f.stats.ult++;
    g.ult='c';
    f.finisher={target:t.id,root,at:tick+12};
    root.abilityId=s.ultimate.id;
  }
  if(burst)c.hit(root,'bido-burst',g.bleed*g.rounds*.5,{target:t,child321:true,dot321:true});
  f.bleeds.set(t.id,{root,dose:g.bleed*(burst?.5:1),next:tick+24,until:tick+24*g.rounds});
}
function resolve(c,f){
  const {tick}=c,g=f.cycle;
  if(!g)return;
  if(f.home){
    for(const [id,ids] of g.counts)if(ids.size>=3){
      const t=c.a.index.get(id);
      if(t?.alive&&t.hp>0)bleed(c,f,t);
    }
  }
  f.knives=f.knives.filter(k=>retire(c,f,k));
  if(f.home){
    if(!f.knives.length)finish(c,f);
  }else if(f.knives.length===g.capacity&&f.knives.every(k=>k.phase==='wall')){
    if(g.z==='b'&&!g.moved&&!held(c)){
      g.moved=true;ambush(c,f);return;
    }
    if(!f.sidestep||held(c)||tick>=f.sidestepto)warn(c,f);
  }
}
function delayed(c,f){
  const {tick,a}=c;
  for(const [id,dot] of f.bleeds)if(tick>=dot.next){
    const t=a.index.get(id);
    if(t?.alive)c.hit(dot.root,'bido-bleed',dot.dose,{target:t,child321:true,dot321:true});
    dot.next+=24;
    if(dot.next>dot.until)f.bleeds.delete(id);
  }
  if(f.finisher?.at===tick){
    const {target,root}=f.finisher,t=a.index.get(target);
    if(t?.alive)c.hit(root,'bido-cut',1.05*c.skillUnit,{target:t,child321:true,abilityId:c.s.ultimate.id});
    f.finisher=null;
  }
}

export function bido321(c,phase,e){
  const {s,tick}=c;
  if(phase==='init'){
    s.state.v321={knives:[],bleeds:new Map(),next:21,serial:0,volleys:0,carry:0,rolls:0,
      stats:{casts:0,hits:0,installs:0,recalls:0,recallHits:0,bleeds:0,focus:0,zone:0,ult:0}};
    return;
  }
  const f=s.state.v321;
  if(phase==='end'){
    f.knives=[];f.bleeds.clear();f.home=f.cycle=f.sidestep=f.finisher=null;
    return;
  }
  if(phase==='detach'){
    f.bleeds.delete(e.id);f.cycle?.counts.delete(e.id);
    if(f.finisher?.target===e.id)f.finisher=null;
    return;
  }
  if(phase==='before'){
    if(f.sidestep&&(held(c)||c.b.teleportedAt>=tick-1))f.sidestep=null;
    return;
  }
  if(phase==='hit'){
    const {kind,target:t}=e.h;
    if(kind==='bido-throw')f.stats.hits++;
    if(kind==='bido-recall')f.stats.recallHits++;
    if(kind==='bido-cut'||kind==='bido-recall'&&!(f.cut?.finish&&tick<f.cut.at+10))
      f.cut={x:t.x,y:t.y,at:tick,finish:kind==='bido-cut'};
    return;
  }
  if(phase==='after321')return resolve(c,f);
  if(phase!=='step')return;
  delayed(c,f);
  if(tick>=f.next&&!f.home&&(!f.cycle||f.knives.length<f.cycle.capacity))launch(c,f);
  const targets=foes321(c);
  for(const k of f.knives)if(k.phase!=='out'||tick!==k.start)fly(c,f,k,targets);
}
export function bidoView321(c){
  const f=c.s.state.v321;
  const knives=f.knives.map(k=>{
    const path=k.phase==='after'?k.echo:k;
    return {id:k.id,x:round(path.x),y:round(path.y),angle:round(k.angle),phase:k.phase==='after'?'back':k.phase,
      r:k.r,start:path.start,end:path.end,ox:k.ox,oy:k.oy,echo:!!k.echo,
      ...(k.echo&&c.tick>=k.echo.start?{ex:round(k.echo.x),ey:round(k.echo.y)}:{})};
  });
  return {knives,throwAt:f.throwAt,home:f.home,
    bleeds:Array.from(f.bleeds,([target,d])=>({target,until:d.until})),
    ...(c.tick<f.cut?.at+10?{cut:f.cut}:{})};
}
