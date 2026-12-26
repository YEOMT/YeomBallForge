import {attack,init,nearest,spend,stopped,valid,held323} from './shared323.js';

const outcomes={'볼':'ball','헛스윙':'miss','파울':'foul','안타':'hit','홈런':'homer'};
function boost(c,f,z){
  return f.b*((c.p(3)==='c'?45:35))+(f.b&&z&&c.p(18)==='c'?25:0);
}
function plate(c,f,z){
  const {p,s}=c;
  const focus=s.focus==='a'&&f.s===2;
  const reach=105*(1+.07*(p(3)==='a')+.12*(p(6)==='c'&&f.b>0)+.12*(!!z&&p(18)==='a')+.15*focus);
  const min=48-6*(p(9)==='a')-5*(z==='a');
  const arc=35*(1+.10*(p(6)==='a')+.20*(p(9)==='c'&&f.s===2));
  const fair=arc-10+3*(p(12)==='a')+3*(z==='a');
  const half=8.5*(1+.2*(p(9)==='b')+.5*(p(15)==='c'&&f.o===2)+.4*(z==='b')+.6*(c.ult==='b'));
  const sweet=10+3*(p(15)==='b')+5*(c.ult==='b');
  return {reach,min,arc,fair,sweet,sweetMin:Math.max(min,84.5-half),sweetMax:Math.min(reach,84.5+half)};
}
export function swingResult(d,angle,v){
  if(d>155)return '볼';
  if(d>v.reach||angle>v.arc+1e-9)return '헛스윙';
  if(d<v.min||angle>v.fair+1e-9)return '파울';
  if(d>=v.sweetMin&&d<=v.sweetMax&&angle<=v.sweet+1e-9)return '홈런';
  return '안타';
}
function swing(c,f){
  const {b,s,p,tick}=c,t=f.target,z=c.zone(),v=plate(c,f,z);
  const distance=valid(c,t)?Math.hypot(t.x-b.x,t.y-b.y):Infinity;
  const theta=Number.isFinite(distance)?Math.atan2(t.y-b.y,t.x-b.x):f.angle;
  const error=theta-f.angle;
  const raw=swingResult(distance,Math.abs(Math.atan2(Math.sin(error),Math.cos(error)))*180/Math.PI,v);
  let result=raw;
  f.ult=undefined;
  if(raw==='파울'&&c.ult==='a'){
    f.ult=spend(c);
    if(f.ult)result='안타';
  }else if(raw==='안타'||raw==='홈런'){
    if(c.ult==='b')f.ult=spend(c);
    if(c.ult==='c'&&(f.o===2||f.b>0)){
      f.ult=spend(c);
      if(f.ult)result='홈런';
    }
  }
  if(z)f.stats.zone++;
  if(s.focus==='a'&&f.s===2)f.stats.focus++;
  f.last=result;f.struck=false;f.at=tick;f.seq++;f.stats.swings++;f.stats[outcomes[result]]++;
  if(result==='볼')f.b=Math.min(2,f.b+1);
  else {
    if(result==='헛스윙'||result==='파울'){
      if(++f.s===3){
        f.s=0;f.struck=true;f.stats.outs++;
        if(++f.o===3){
          b.threeOuts323=true;
          f.flight=null;
        }
      }
    }else {
      const homer=result==='홈런',king=homer&&s.focus==='b',clutch=f.o===2&&s.focus==='c';
      const add=homer?.15*(p(12)==='b')+.20*(!!z&&p(18)==='b')+.25*(f.ult==='b')+.30*(f.ult==='c'&&raw==='홈런'):
        .18*(p(3)==='b')+.18*f.o*(p(12)==='c')+.25*(z==='a')-.10*(z==='b')+.15*(f.ult==='b');
      const units=(homer?4.8:.95)*(1+add+.30*clutch)*(1+boost(c,f,z)/100);
      const push=(homer?1.30:.35)*(1+.2*(p(6)==='b')+.25*(homer&&z==='b'));
      const r=c.root(7.8*c.D);
      if(king||clutch)f.stats.focus++;
      attack(c,r,t,homer?'baseball-homer':'baseball-hit',units,push,
        {nx:Math.cos(theta),ny:Math.sin(theta),bat323:true,king323:king,fromX:b.x,fromY:b.y});
      if(!homer&&p(15)==='a')f.next-=12;
      f.s=0;
    }
    f.b=0;
  }
  c.note('baseball-swing',{result,swingId:f.seq,b:f.b,s:f.s,o:f.o,struck:f.struck,angle:f.angle});
}
export function baseball(c,phase,e){
  if(phase==='init'){
    init(c,'baseball',{swings:0,miss:0,foul:0,ball:0,hit:0,homer:0,outs:0},
      {next:33,b:0,s:0,o:0,seq:0,at:0,struck:false,last:'',angle:c.b.heading??0});
    return;
  }
  const {tick,b}=c,f=c.s.state.v323;
  if(f.o===3)return;
  const w=f.flight;
  if(w&&(tick>w.until||!valid(c,w.t)||held323(c.a,w.t)||w.t.blocked323>w.at))f.flight=null;
  if(phase==='hit'&&e.h.bat323){
    if(e.h.kind==='baseball-homer'&&e.h.launched323)
      f.flight={t:e.h.target,at:tick,until:tick+54,r:e.h.signatureRoot,king:e.h.king323};
  }else if(phase==='enemy-wall'&&f.flight&&c.t===w.t){
    if(w.king)attack(c,w.r,w.t,'baseball-wall',.8,0,{wallContact:true,reactive:true});
    f.fence={x:e.x,y:e.y,tick};
    c.note('baseball-wall',{x:e.x,y:e.y});
    f.flight=null;
  }else if(phase==='before'&&tick>=f.next&&!stopped(c)){
    const t=f.target=nearest(c);
    if(t){
      const dx=t.x-b.x+.16*(t.vx-b.vx),dy=t.y-b.y+.16*(t.vy-b.vy);
      if(dx||dy)f.angle=Math.atan2(dy,dx);
    }
    f.ready=tick+15;
    f.next=tick+72;
  }else if(phase==='step'&&f.ready){
    if(stopped(c))f.ready=0;
    else if(tick===f.ready){swing(c,f);f.ready=0;}
  }
}
export function baseballView(c,f){
  const {b,s,o,seq,last,at,struck,angle,ready,ult}=f,z=c.zone();
  return {b,s,o,seq,last,at,struck,angle,ready,ult,...(f.fence&&c.tick-f.fence.tick<18?{fence:f.fence}:{}),boost:boost(c,f,z),...plate(c,f,z)};
}
