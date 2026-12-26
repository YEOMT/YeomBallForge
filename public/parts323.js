// Projection only. Use the displayed snapshot for ownership and event decisions,
// and the playback clock for sub-frame animation, never local wall time.
import {partImage,resolveBallVisual,effectImage} from './visual-assets.js';
import {face323} from './face323.js';
export const four323=new Set(['sig_stormcloud','sig_blackfang','sig_tagbomb','sig_baseball']);
const tau=2*Math.PI,rad=Math.PI/180;
const bound=(v,a,b)=>Math.min(b,Math.max(a,v));
const active=(tick,at,n)=>at!=null&&tick>=at&&tick-at<n;
const still=o=>o.low||o.reduced||o.effects===false;
const ally=(a,b)=>a.id===b.id||!!a.teamId&&a.teamId===b.teamId;
function stamp(c,b,key,x,y,size,a=0,alpha=1,h=size){
  const name=b.classId.slice(4)+'_'+key;
  const img=partImage(b,name);
  if(!img||alpha<=0)return;
  const [u,v]=resolveBallVisual(b).anchors[name].pivot;
  c.save();c.translate(x,y);c.rotate(a);c.globalAlpha*=alpha;
  c.drawImage(img,-u*size,-v*h,size,h);c.restore();
}
function halo(c,b,x,y,s){
  const image=effectImage(b,'ultimate_overlay');
  if(image)c.drawImage(image,x-s/2,y-s/2,s,s);
}
function ring(c,x,y,r,color,width=1.25,flat=1){
  c.beginPath();c.ellipse(x,y,r,r*flat,0,0,tau);c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function mesh(c,points,color,weight,fill){
  if(points.length<2)return;
  c.beginPath();points.forEach(({x,y},i)=>i?c.lineTo(x,y):c.moveTo(x,y));
  if(points.length===3)c.closePath();
  if(fill){c.fillStyle=fill;c.fill();}
  c.lineJoin='round';c.strokeStyle=color;c.lineWidth=weight;c.stroke();
}
function storm(c,f,b,s,t){
  const w=s.cast,points=w?.points??s.pins,q=s.fence;
  const warning=w&&t<w.at;
  const color=b.teamId==='B'?'#ffd690':'#86f5ff';
  c.save();
  if(q&&t<q.end){
    if(t<q.netUntil)mesh(c,q.points,'#2675beac',5);
    mesh(c,q.points,'#e4fdff',t<q.netUntil?1.3:.8);
  }
  const cx=points.reduce((n,p)=>n+p.x,0)/3,cy=points.reduce((n,p)=>n+p.y,0)/3;
  if(warning)c.setLineDash([5,3]);
  mesh(c,points,color+'40',2*s.halfWidth);
  mesh(c,points,w?.surge?'#ffd976':color,warning?1.2:1.7,
    w?(warning?'#478aff20':'#5bcbff40'):null);
  if(w){
    const center=points.map(p=>({x:cx+s.centerScale*(p.x-cx),y:cy+s.centerScale*(p.y-cy)}));
    mesh(c,center,'#fff4c6',1,'#f8dc5828');
    if(warning||w.ult==='a'&&t>w.last){
      stamp(c,b,'build',cx,cy,42,0,.85);
    }else {
      stamp(c,b,w.surge||w.ult==='b'?'greatbolt':'bolt',cx,cy,w.ult==='b'?96:76);
      if(w.ult)halo(c,b,cx,cy,51);
    }
  }
  c.setLineDash([]);
  for(const p of points){
    const a=p.x<1?0:p.y<1?Math.PI/2:p.x>=f.width-1?Math.PI:-Math.PI/2;
    stamp(c,b,points.length===1?'rod':'live_rod',p.x,p.y,22,a);
    if(w?.surge)stamp(c,b,'capacitor',p.x,p.y,15);
  }
  c.restore();
}
function sector(c,b,v){
  const {x,y}=b,a=v.angle,arc=v.arc*rad,h=v.sweet*rad;
  c.save();
  c.beginPath();c.moveTo(x,y);c.arc(x,y,v.reach,a-arc,a+arc);c.closePath();
  c.fillStyle='#6cb5ff15';c.fill();c.lineWidth=.8;c.strokeStyle='#9bcdffb0';c.stroke();
  c.beginPath();c.arc(x,y,v.sweetMax,a-h,a+h);c.arc(x,y,v.sweetMin,a+h,a-h,true);c.closePath();
  c.fillStyle='#fecd3a55';c.fill();c.strokeStyle='#ffea9c';c.stroke();
  c.clip();
  const d=(v.sweetMax+v.sweetMin)/2;
  stamp(c,b,'sweet',x+Math.cos(a)*d,y+Math.sin(a)*d,28,a);
  c.restore();
}
export function ground323(c,f,players,t){
  for(const b of players){
    const s=b.four;
    if(s?.stormcloud)storm(c,f,b,s.stormcloud,t);
    if(s?.baseball?.ready)sector(c,b,s.baseball);
  }
}
export function shadow323(c,b,t,o){
  const v=b.four.blackfang,{x,y,r}=b;
  if(v.phase!=='hide'&&v.phase!=='warning')return false;
  c.save();
  if(v.phase==='warning'){
    stamp(c,b,'warning',x,y,3.6*r,v.angle);
    stamp(c,b,'wake',x,y,4.3*r,v.angle,.9);
  }
  stamp(c,b,'pool',x,y,3*r,0,1,1.48*r);
  stamp(c,b,'blink',x,y,1.8*r,0,still(o)?1:.84+.15*Math.sin(t*.28),1.18*r);
  c.setLineDash([3,2]);ring(c,x,y,1.13*r,v.phase==='warning'?'#ff5a71':'#c398ffe0',1.15,.47);
  if(v.charge===2||v.devour)stamp(c,b,'tooth',x,y-r*.68,r*1.16);
  c.restore();return true;
}
export function body323(c,b,players,t){
  const {blackfang:v,stormcloud:s,tagbomb:g,baseball:a}=b.four,r=b.r;
  if(v){
    ring(c,0,0,r,'#dbadff');
    if(v.phase==='windup')stamp(c,b,'emerge',0,0,3.3*r,0,.68);
    if(v.shield>0){ring(c,0,0,r+2,'#77f0ff');stamp(c,b,'return',0,0,3*r);}
    if(v.devour||v.charge===2)stamp(c,b,'hungry',0,-r,r*1.65);
  }
  if(s){
    if(s.charge)stamp(c,b,s.charge===3?'charged':'charge',0,-r,1.6*r);
    for(let i=0;i<s.charge;i++)ring(c,(i-1)*3,r*.91,.9,'#fffaa3',1.6);
  }
  if(g){
    const q=g.bomb,h=players.find(p=>p.id===q?.holderId);
    const key=g.last?.friendly&&active(t,g.last.tick,36)?'soot':!h?null:h.id===b.id?
      (q.passes?'horror':'panic'):ally(h,b)?'dismay':'tease';
    if(key)face323(c,b,'tagbomb_'+key,r);
  }
  if(a){
    const key=a.ready?'ready':a.struck?'out':a.last==='헛스윙'?'miss':null;
    if(key)face323(c,b,'baseball_'+key,r);
  }
}
function batKey(b){
  const stage=resolveBallVisual(b).stage;
  return stage==='base'?'bat':'bat_'+stage;
}
export function restBat323(c,b,r){stamp(c,b,batKey(b),r*.6,r*.6,2.35*r,-1.21);}
export function bats323(c,f,players,t,o){
  for(const b of players){
    const s=b.four?.baseball;
    if(!s)continue;
    const {x,y,r}=b,after=s.seq&&active(t,s.at,14);
    if(!s.ready&&!after){
      c.save();c.translate(x,y);restBat323(c,b,r);c.restore();continue;
    }
    const step=still(o)?0:after?bound((t-s.at)/9,0,1)*1.6-.2:-1.18;
    const a=s.angle+step;
    if(after&&!still(o)){
      stamp(c,b,'swing',x,y,2*s.reach,a,.58);
      if(s.last==='파울'){
        const tip={x:x+Math.cos(a)*s.min,y:y+Math.sin(a)*s.min};
        stamp(c,b,'tip',tip.x,tip.y,23,a);
        c.save();c.setLineDash([2,2]);
        mesh(c,[tip,{x:tip.x-42*Math.sin(a),y:tip.y+42*Math.cos(a)}],'#e8f9ff',1);c.restore();
      }
    }
    const px=x+Math.cos(a)*r*.64,py=y+Math.sin(a)*r*.64;
    stamp(c,b,batKey(b),px,py,s.ready?4*r:s.reach,a);
    if(s.b)stamp(c,b,'ball',px,py,1.45*r,a);
  }
}

export function carriers323(f,players,t){
  const grouped=new Map();
  f.balls.forEach((owner,seat)=>{
    const q=owner.four?.tagbomb?.bomb;
    if(!q||q.end<=t)return;
    const holder=players.find(p=>p.id===q.holderId);
    if(!holder)return;
    if(!grouped.has(holder))grouped.set(holder,[]);
    grouped.get(holder).push({owner,seat,q});
  });
  for(const batch of grouped.values())batch.sort((a,b)=>a.q.end-b.q.end||a.seat-b.seat);
  return grouped;
}
function tokens(c,f,holder,list,t,o){
  const {x,y,r}=holder,size=35;
  const w=size*list.length;
  const origin=bound(x-w/2,3,f.width-w-3);
  const warn=list.some(({owner})=>owner.id!==holder.id&&ally(owner,holder));
  const below=y<r+(warn?34:23);
  const top=below?y+r+12:y-r-12;
  if(warn){
    const cx=bound(x,25,f.width-25),cy=top+(below?13:-13);
    c.save();c.textAlign='center';c.textBaseline='middle';
    c.fillStyle='#681725';c.fillRect(cx-23,cy-5.4,46,10.8);
    c.fillStyle='#fff4aa';c.font='900 8.6px sans-serif';c.fillText('아군 위험',cx,cy,44);c.restore();
  }
  list.forEach(({owner,seat,q},i)=>{
    const danger=ally(owner,holder);
    const seconds=(q.end-t)/60,live=seconds<=1;
    const color=['#94e3ff','#a7f4a9','#ffac76','#f6adff'][seat%4];
    const cx=origin+i*size+9;
    c.save();
    if(!still(o)&&q.passes&&active(t,q.lastPass,13)){
      const dir=Math.atan2(y-q.passY,x-q.passX);
      stamp(c,owner,'pass',x,y,36,dir);
      mesh(c,[{x:q.passX,y:q.passY},{x,y}],q.ult==='b'?'#89e2ff':'#ff8b4a',1.3);
    }
    if(q.ult==='a'&&active(t,q.dash,15)){
      const dir=Math.atan2(holder.vy,holder.vx);
      stamp(c,owner,'pass',x,y,46,dir);halo(c,owner,x,y,3*r);
    }
    if(q.ult==='b'&&q.passes&&active(t,q.lastPass,18))halo(c,owner,x,y,3*r);
    if(q.ult==='c'&&active(t,q.start,24))halo(c,owner,x,y,3*r);
    c.fillStyle=live?'#5a1023':'#061327ee';c.fillRect(cx-8,top-8,size-1,16);
    if(danger){
      c.beginPath();c.moveTo(cx,top-8);c.lineTo(cx+7.4,top+6.5);c.lineTo(cx-7.4,top+6.5);
      c.closePath();c.strokeStyle='#ff755a';c.lineWidth=1.2;c.stroke();
    }else ring(c,cx,top,7,color,1.2);
    stamp(c,owner,q.skull?'skullbomb':live?'hotbomb':'bomb',cx,top,13);
    if(live)stamp(c,owner,'fuse',cx+4,top-5,8);
    // Seat-specific edge notches stay legible without colour perception.
    for(let j=0;j<=seat;j++){
      c.fillStyle=color;c.fillRect(cx+9+j*3.5,top+5.5,2.3,1.5);
    }
    c.textAlign='center';c.textBaseline='middle';c.fillStyle=live?'#fff5b6':'white';
    c.font=i?'800 8.2px sans-serif':'900 10px sans-serif';
    c.fillText(live?(Math.ceil(seconds*10)/10).toFixed(1):Math.ceil(seconds),cx+16,top,15);
    c.restore();
  });
}
function jaws(c,b,x,y,angle,gap,size){
  c.save();c.translate(x,y);c.rotate(angle);
  stamp(c,b,'upper_jaw',0,-gap,size);
  stamp(c,b,'lower_jaw',0,gap,size);c.restore();
}
function effect(c,b,s,t,o){
  const v=s.impact;
  if(!v||!active(t,v.tick,still(o)?7:16))return;
  const {x,y,kind}=v,phase=(t-v.tick)/16;
  const size=(still(o)?34:33+phase*19);
  c.save();c.globalAlpha=1-.85*phase;
  if(v.ult)halo(c,b,x,y,size*1.45);
  if(kind.startsWith('storm-')){
    if(kind==='storm-wire'||kind==='storm-net')stamp(c,b,'spark',x,y,23);
    else{
      stamp(c,b,kind==='storm-surge'||v.ult==='b'?'greatbolt':'bolt',x,y,55);
      stamp(c,b,'impact',x,y,size);
    }
  }
  if(kind.startsWith('fang-')){
    if(v.ult==='b')stamp(c,b,'eclipse',x,y,size*1.6);
    jaws(c,b,x,y,s.angle,Math.max(0,4-15*phase),kind==='fang-devour'?1.4*size:size);
    stamp(c,b,'bite',x,y,size);
    if(kind==='fang-extra'&&v.ult==='a')stamp(c,b,'wake',x,y,size,s.angle);
  }
  if(kind==='baseball-hit')stamp(c,b,'hit',x,y,size);
  if(kind==='baseball-homer'){
    stamp(c,b,'homer',x,y,v.ult==='c'?size*2.4:size*1.8,s.angle);
    ring(c,x,y,size*.45,'#ffe975',2);
  }

  c.restore();
}
export function overlay323(c,f,players,t,o){
  for(const b of players){
    const v=b.four?.blackfang;
    if(v?.phase==='lunge'){
      const x=b.x+v.jawX,y=b.y+v.jawY;
      if(!still(o))stamp(c,b,'pounce',b.x,b.y,b.r*4,v.angle,.83);
      jaws(c,b,x,y,v.angle,3,v.devour?44:34);
    }
  }
  for(const b of f.balls){
    // Older abilities also use four for unrelated fields, including optional scalars.
    if(!b.four||!four323.has(b.classId))continue;
    const wall=b.four.baseball?.fence;
    if(wall&&active(t,wall.tick,still(o)?8:18)){
      const turn=wall.x<=1?Math.PI/2:wall.x>=f.width-1?-Math.PI/2:wall.y<=1?Math.PI:0;
      stamp(c,b,'fence',wall.x,wall.y,46,turn,1-(t-wall.tick)/18);
    }
    const g=b.four.tagbomb?.last;
    if(g&&active(t,g.tick,still(o)?9:24)){
      const size=g.skull?68:52;
      stamp(c,b,g.friendly?'backfire':'boom',g.x,g.y,size,0,1-(t-g.tick)/24);
      if(g.clutch)stamp(c,b,'last',g.x,g.y,size*1.3);
    }
    const state=b.four[b.classId.slice(4)];
    if(state)effect(c,b,state,t,o);
  }
  for(const [holder,list] of carriers323(f,players,t))tokens(c,f,holder,list,t,o);
}
