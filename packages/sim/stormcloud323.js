import {attack,init,spend,valid} from './shared323.js';
import {deniesMotion} from './unstoppable-v393.js';
import {pointDistance} from './signature-primitives.js';

const area=(a,b,t)=>(b.x-a.x)*(t.y-a.y)-(b.y-a.y)*(t.x-a.x);
export function insideTriangle([x,y,z],t){
  const a=area(x,y,t),b=area(y,z,t),c=area(z,x,t);
  return Math.min(a,b,c)>=-1e-7||Math.max(a,b,c)<=1e-7;
}
function pin(c,f,e){
  const {tick,b,p}=c;
  if(p(12)==='a'){b.vx*=1.1;b.vy*=1.1;}
  if(tick<f.ready||f.cast)return;
  const point={x:e.x,y:e.y};
  if(f.pins.some(t=>Math.hypot(t.x-point.x,t.y-point.y)<(p(15)==='a'?36:48)))return;
  f.ready=tick+42-9*(p(3)==='a');
  f.pins.push(point);
  c.installed('storm-pin:'+tick);
  c.note('storm-pin',point);
  if(f.pins.length<3)return;
  if(Math.abs(area(...f.pins))<.09*c.a.width*c.a.height){
    f.pins.shift();return;
  }
  const z=c.zone(),points=f.pins.slice();
  const start=tick,at=tick+36-9*(!!z&&p(18)==='a'),last=at+12+6*(p(15)==='b');
  const surge=f.charge===3,ult=spend(c);
  if(surge){f.charge=0;f.stats.surges++;}
  f.aux=0;
  const center={x:points.reduce((s,p)=>s+p.x,0)/3,y:points.reduce((s,p)=>s+p.y,0)/3};
  const core=points.map(t=>({x:center.x+f.centerScale*(t.x-center.x),y:center.y+f.centerScale*(t.y-center.y)}));
  f.cast={points,center,core,start,at,last,surge,ult,z,end:last+(ult==='a'?24:surge?9:0),
    r:c.root(7.5*c.D),hits:0};
  if(z)f.stats.zone++;
  f.stats.casts++;
  c.note('storm-closed',{...center,surge,ult,at});
}

// A speed-limited step is shorter than a victim's radius. Initial entry or
// crossing is therefore visible at one end of the real motion segment.
function wires(c,f){
  if(f.fence&&f.fence.end<c.tick)f.fence=null;
  const {p,tick,s}=c,q=f.fence;
  if(f.pins.length<2&&!q)return;
  for(const t of c.a.balls){
    if(!valid(c,t)||t.teleportedAt===tick||t.emerged323===tick)continue;
    let wire=false,net=false;
    const check=points=>{
      for(let i=0;i<(points.length===2?1:points.length);i++){
        const a=points[i],b=points[(i+1)%points.length],r=t.r+f.halfWidth;
        const segment={x:a.x,y:a.y,x2:b.x,y2:b.y};
        if(pointDistance(segment,{x:t.px,y:t.py})>r&&pointDistance(segment,t)<=r)return true;
      }
      return false;
    };
    if(f.pins.length>=2)wire=check(f.pins);
    if(q&&check(q.points)){
      if(q.lineUntil>=tick)wire=true;
      if(q.netUntil>=tick&&!q.spent.has(t.id))net=true;
    }
    if(wire&&(f.cd.get(t.id)??0)<=tick){
      f.cd.set(t.id,tick+36-6*(p(9)==='c'));
      const r=c.root(c.D*7.5);
      const extra=c.zone(t)&&p(18)==='c'?.25:0;
      attack(c,r,t,'storm-wire',.35*(1+.20*(p(3)==='c')+.25*(p(15)==='c'))+extra,0,
        {slowTicks:p(12)==='c'?15:0,slowFactor:.85});
      if(s.focus==='c'&&(f.count.get(t.id)??0)%2===1){
        attack(c,r,t,'storm-after',.55,0,{reactive:true});f.stats.focus++;
      }
    }
    if(net){
      q.spent.add(t.id);
      attack(c,c.share(q.r,t),t,'storm-net',1.45,0,{reactive:true});
    }
  }
}
function lightning(c,f,w){
  const {tick,p}=c,final=tick===w.last;
  const base=tick>=w.at&&tick<=w.last&&(tick-w.at)%6===0;
  const surge=w.surge&&tick===w.last+9,echo=w.ult==='a'&&tick===w.last+24;
  if(!base&&!surge&&!echo)return;
  c.note(surge?'storm-surge':echo?'storm-after':'storm-lightning',{...w.center,final,ult:w.ult});
  for(const t of c.a.balls){
    if(!valid(c,t)||!insideTriangle(w.points,t))continue;
    const r=c.share(w.r,t),center=final&&insideTriangle(w.core,t);
    const angle=Math.atan2(t.y-w.center.y,t.x-w.center.x);
    const dir={nx:Math.cos(angle),ny:Math.sin(angle)};
    if(base){
      const units=.65*(1+.12*(p(3)==='b')+.3*(final&&p(9)==='b'));
      attack(c,r,t,'storm-lightning',units,0,{cast323:w});
      if(center)attack(c,r,t,'storm-center',.65*(1+.35*(!!w.z&&p(18)==='b')+.4*(w.z==='a')),
        p(12)==='b'?.75:.6,{...dir,cast323:w});
      if(final&&w.ult==='b'&&(center||w.surge))attack(c,r,t,'storm-after',2.1,0,{reactive:true});
    }else attack(c,r,t,surge?'storm-surge':'storm-after',surge?2.4:1.35,surge?.9:0,{...dir,reactive:true});
  }
  if(final){
    f.pins.shift();
    f.ready=tick+150-18*(p(9)==='a');
    if(w.z==='b'||w.ult==='c'){
      const lineUntil=w.z==='b'?tick+120:0,netUntil=w.ult==='c'?tick+54:0;
      f.fence={points:w.points,lineUntil,netUntil,end:Math.max(lineUntil,netUntil),spent:new Set(),r:w.r};
    }
  }
}
export function stormcloud(c,phase,e){
  if(phase==='init'){
    init(c,'stormcloud',{casts:0,hits:0,center:0,surges:0,wires:0},
      {pins:[],cd:new Map(),count:new Map(),aux:0,ready:0,centerScale:c.p(6)==='b'?.54:.45,halfWidth:c.p(6)==='c'?5:4});
    return;
  }
  const {s,tick}=c,f=s.state.v323,w=f.cast;
  if(phase==='wall')pin(c,f,e);
  else if(phase==='step'){
    wires(c,f);
    if(w)lightning(c,f,w);
  }else if(phase==='hit'){
    const {target:t,kind,cast323:q}=e.h;
    if(kind==='storm-wire'){
      f.stats.wires++;f.count.set(t.id,(f.count.get(t.id)??0)+1);
      if(!w?.surge&&++f.aux===3)f.charge=Math.min(3,f.charge+1);
    }
    if(q){
      if(q.hits++===0){
        f.stats.hits++;
        if(!q.surge)f.charge=Math.min(3,f.charge+1);
      }
      if(kind==='storm-center'){
        f.stats.center++;
        if(q.z==='a'&&!deniesMotion(c.a,t,c.b,'stun'))t.stun323=tick+7;
        if(!q.surge&&s.focus==='b'&&!q.focus){
          q.focus=true;f.charge=Math.min(3,f.charge+1);f.stats.focus++;
        }
      }
    }
  }else if(phase==='post'&&w){
    if(tick===w.last&&!w.hits&&s.focus==='a'){
      f.ready=tick+Math.max(60,(f.ready-tick)/2);f.stats.focus++;
    }
    if(tick>=w.end)f.cast=null;
  }
}
export function stormView(c,f){
  const {centerScale,halfWidth,charge,cast:w,fence:q}=f;
  const out={pins:f.pins.slice(),centerScale,halfWidth,charge};
  if(w){
    const {points,start,at,last,end,surge,ult}=w;
    out.cast={points,start,at,last,end,surge,ult};
  }
  if(q)out.fence={points:q.points,end:q.end,lineUntil:q.lineUntil,netUntil:q.netUntil};
  return out;
}
