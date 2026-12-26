const length=l=>l.hi-l.lo;
const overlap=(l,m)=>l.side!==m.side?0:Math.max(0,Math.min(l.hi,m.hi)-Math.max(l.lo,m.lo));
function span(x,len,max){
  const lo=Math.max(0,Math.min(max-len,x-len/2));return {lo,hi:Math.min(lo+len,max)};
}
function locate(c,e){
  const vertical=e.nx&&(!e.ny||Math.abs(e.incomingX)>=Math.abs(e.incomingY));
  return {side:vertical?(e.nx>0?1:3):(e.ny>0?2:0),coord:vertical?e.y:e.x,
    max:vertical?c.a.height:c.a.width,x:e.x,y:e.y,nx:vertical?e.nx:0,ny:vertical?0:e.ny};
}
function copyDomain(a,zone){
  const {lo,hi}=a;
  const l=a.side%2?(zone.top??0):zone.left,r=a.side%2?zone.bottom:zone.right;
  const center=l+r-(lo+hi)/2;
  const base=span(center-l,60,r-l);
  const x=base.lo+l,y=base.hi+l;
  const left=Math.min(lo,y)-x,right=y-Math.max(x,hi);
  if(Math.max(left,right)<=0)return;
  return {...a,kind:'mirror',...(left>=right?{lo:x,hi:x+left}:{lo:y-right,hi:y})};
}
function stamp(c,f){
  const l=f.original;
  if(!l||l.kind==='repeat'||(c.tick<l.arm&&c.p(6)!=='c'))return;
  f.stamp={targetId:c.t.id,pattern:l.pattern,from:c.tick+1,until:c.tick+151+30*(c.s.focus==='c')+60*(c.p(3)==='c')};
  c.note('paint-stamp',{pattern:l.pattern});
}
function install(c,f,e){
  const {tick,p}=c,old=f.original,previous=f.previous,z=c.zone(e);
  if(old?.ult==='a'&&tick<old.arm+90)return;
  if(tick-f.installed<(z&&f.quick?24:36))return;
  const ult=c.use(),other=previous&&previous.side!==e.side;
  const len=Math.min(156,(96+8*(c.s.focus==='b')+10*(p(3)==='b')+16*!!(p(9)==='b'&&other))*(ult==='a'?.9:1));
  const arm=tick+(p(6)==='b'?9:12);
  const l={side:e.side,...span(e.coord,len,e.max),arm,end:arm+210+30*(c.s.focus==='b')+30*(p(12)==='b'),group:++f.serial,kind:'original',
    pattern:f.pattern,boost:0,ult};
  if(old&&old.kind!=='repeat')f.misses++;
  c.installed?.('paint/'+l.group);
  if(f.misses>=2&&p(15)==='a'){l.boost+=.28;f.misses=0}
  if(previous&&p(6)==='a'&&overlap(l,previous)>=.5*Math.min(length(l),length(previous)))l.boost+=.12;
  if(f.stamp&&f.stamp.from<=tick&&!f.stamp.used&&p(12)==='c'){
    l.pattern=f.stamp.pattern;f.stamp.used=true;
  }else f.pattern=(f.pattern+1)%3;
  f.previous={lo:l.lo,hi:l.hi,side:l.side};
  if(z==='a'){
    const ext=span(e.coord,len+32,e.max),zone=c.s.zone;
    l.base=[l.lo,l.hi];
    l.lo=Math.min(l.lo,Math.max(ext.lo,e.side%2?(zone.top??0):zone.left));
    l.hi=Math.max(l.hi,Math.min(ext.hi,e.side%2?zone.bottom:zone.right));
  }
  // A linked copy cannot outlive its group. Folded paint belongs to the old group.
  // A second impression is a separate, highest-priority reissue. A new
  // original can coexist with it without spending or erasing its 96 ticks.
  if(f.copy?.kind!=='fold'&&f.copy?.kind!=='repeat')f.copy=null;
  if(ult==='b')f.copy={...l,kind:'opposite',side:(l.side+2)%4,...span(e.coord,length(l)*.85,e.max)};
  else if(f.copy?.kind!=='repeat'){
    const mirror=z==='b'&&copyDomain(l,c.s.zone);
    if(mirror)f.copy=mirror;
    else if(p(15)==='b'&&other&&old&&old.kind!=='repeat'&&tick>=old.arm&&old.ult!=='b'){
      const d=length(old)/4;
      f.copy={...old,kind:'fold',lo:old.lo+d,hi:old.hi-d,end:Math.min(old.end,tick+54)};
    }
  }
  f.installed=tick;f.quick=!!z&&p(18)==='b';f.original=l;
  c.note('paint-install',{x:e.x,y:e.y,pattern:l.pattern,group:l.group});
}
function burst(c,f,e){
  const {tick,p}=c;
  const ink=f.stamp?.from<=tick&&f.stamp.targetId===c.t.id?f.stamp:null,z=c.zone(e);
  for(const l of [f.original,f.copy]){
    if(!l||l.arm>tick||l.side!==e.side)continue;
    const gap=Math.max(l.lo-e.coord,e.coord-l.hi);
    const repeat=l.kind==='repeat',primary=l===f.original;
    if(gap>0&&(gap>14||repeat||!ink||p(9)!=='c'))continue;
    const rainbow=z&&p(18)==='c'&&!f.rainbow;
    const main=primary||l.kind==='opposite';
    const perfect=!!(main&&!repeat&&gap<=0&&ink&&(ink.pattern===l.pattern||rainbow));
    if(perfect){
      if(ink.pattern!==l.pattern)f.rainbow=true;
      f.stamp=null;
    }
    const plus=.08*(p(3)==='a')+.14*!!(z&&p(18)==='a')+l.boost+.18*(p(9)==='a'&&tick>=l.arm+60);
    const normal=1.10+plus+.14*(p(12)==='a');
    const power=perfect?2.30+plus+.34*(p(15)==='c'):normal;
    const printBonus=perfect&&c.s.focus==='a'?.15:0;
    const units=repeat?Math.min(l.left,l.repeatPower):printBonus+Math.min(2.6,main?
      (power+.88*(l.ult==='a'))*(l.ult==='b'?1.25:1):normal*.65);
    const amount=units*c.skillUnit,root=c.root(amount,{committedUlt:l.ult});
    if(l.ult)root.abilityId=c.s.ultimate.id;
    c.hit(root,perfect?'paint-print':'paint-burst',amount,{x:e.x,y:e.y,nx:-e.nx,ny:-e.ny,reactive:false,...(perfect?{reward317:'print'}:{})});
    c.note('paint-pop',{x:e.x,y:e.y,nx:e.nx,ny:e.ny,pattern:l.pattern,perfect,replica:l.kind,rootAttackId:root.id});
    if(f.copy?.group===l.group)f.copy=null;
    if(f.original?.group===l.group){
      f.original=null;f.misses=0;
      if(primary&&l.ult==='c'&&!repeat){
        f.copy={...l,kind:'repeat',arm:tick+12,end:tick+108,repeatPower:normal*.7,left:3.10-units};
      }
    }
    return;
  }
}
export function paint(c,phase,e){
  const {s,tick}=c;
  if(phase==='init')return s.state.v314={pattern:0,serial:0,misses:0,installed:-100};
  const f=s.state.v314;
  if(phase==='before'){
    if(tick>=f.stamp?.until)f.stamp=null;
    for(const k of ['original','copy'])if(tick>=f[k]?.end)f[k]=null;
    if(!s.zone){
      f.rainbow=false;f.quick=false;
      if(f.original?.base)[f.original.lo,f.original.hi]=f.original.base;
      if(f.copy?.kind==='mirror')f.copy=null;
    }
  }
  if(phase==='wall'&&c.b.teleportedAt!==tick)f.wall??=locate(c,e);
  if(phase==='enemy-wall'&&c.t.teleportedAt!==tick)(f.enemies??=[]).push({at:locate(c,e),target:c.t});
  if(phase==='contact'&&!f.contact)f.contact=c.t;
  if(phase==='step'){
    for(const {at,target} of f.enemies??[])if(target.alive){
      s.eventTarget=target;burst(c,f,at);
    }
    if(f.contact){s.eventTarget=f.contact;stamp(c,f);}
    s.eventTarget=null;
    if(f.wall)install(c,f,f.wall);
    f.contact=false;f.enemies=f.wall=null;
  }
}
export function paintView(c){
  const f=c.s.state.v314;
  const strips=[f.original,f.copy].filter(Boolean).map(({lo,hi,side,pattern,arm,end,kind,group})=>
    ({lo,hi,side,pattern,arm,end,kind,group}));
  return {strips,stamp:f.stamp?{...f.stamp}:undefined,fringe:c.p(9)==='c'};
}
