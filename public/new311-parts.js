// Project bounded snapshot state only. No local attacks, extra timers or RNG.
import {partImage,resolveBallVisual} from './visual-assets.js';

const tau=2*Math.PI;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function circle(c,x,y,r,color,width=1){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.arc(x,y,r,0,tau);c.stroke();
}
function stamp(c,b,key,x,y,size,opacity=1,angle=0){
  const img=partImage(b,key);
  if(!img||!(size>0&&opacity>0))return false;
  c.save();c.translate(x,y);c.rotate(angle);c.globalAlpha*=opacity;
  c.drawImage(img,-size/2,-size/2,size,size);c.restore();
  return true;
}
export function blast(c,b,{x,y,r},age,reduced=false){
  if(age<0||age>=230)return;
  const phase=age/230,alpha=1-phase;
  c.save();c.globalAlpha*=alpha;
  const radius=r*(reduced?1.16:.75+phase*.88);
  if(!stamp(c,b,'bomb_blast_ring',x,y,radius*2.15))circle(c,x,y,radius,'#ff862e',3);
  // These six fragments show detonation even when the centre is behind the KO silhouette.
  c.strokeStyle='#ffb24a';c.lineWidth=2;c.beginPath();
  for(let i=0;i<6;i++){
    const a=(i+.25)*tau/6,u=Math.cos(a)*radius,v=Math.sin(a)*radius;
    c.moveTo(x+u*.92,y+v*.92);c.lineTo(x+u*1.35,y+v*1.35);
  }
  c.stroke();
  if(!reduced)for(let i=0;i<7;i++){
    const a=i*tau/7,d=(.29+phase*.73)*r;
    c.fillStyle=phase<.56?(i%2?'#ff6d24':'#ffd355'):'#9a8e96a0';
    c.beginPath();c.arc(x+Math.cos(a)*d,y+Math.sin(a)*d-4*phase,r*(.12+.09*phase),0,tau);c.fill();
  }
  c.fillStyle='#fff1a9';c.beginPath();c.arc(x,y,radius*.32*alpha,0,tau);c.fill();
  c.restore();
}
function fuse(c,b,s,tick,extras,enemy,frame){
  const m=s.attached;
  if(s.blast)blast(c,b,s.blast,(tick-s.blast.at)*1000/60,!extras);
  if(!m||tick>=m.until||enemy?.alive===false||enemy?.hp===0)return;
  const remaining=m.until-tick;
  const size=m.r*1.20*(1+.35*clamp((6-remaining)/6,0,1)),cx=b.teamId?m.x:enemy?.x??m.x,cy=b.teamId?m.y:enemy?.y??m.y;
  const heading=Math.atan2(enemy?.vy??-1,enemy?.vx??1);
  const x=clamp(cx+Math.cos(heading)*m.r*.94,size*.67,frame.width-size*.67);
  const y=clamp(cy+Math.sin(heading)*m.r*.94,size*.91,frame.height-size*.67);
  circle(c,x,y,size*.48,'#160d21',3);
  if(!stamp(c,b,'bomb_attach',x,y,size))circle(c,x,y,size*.4,'#ff9846',2);
  if(!stamp(c,b,'bomb_fuse',x+size*.19,y-size*.56,size*.62))circle(c,x+size*.19,y-size*.56,2,'#ffed89',2);
  if(remaining<14)circle(c,x,y,size*.51,extras&&Math.floor(remaining/3)%2?'#fff4a3':'#ff443b',1.9);
  c.strokeStyle=remaining>12?'#ffd66f':'#ff6936';c.lineWidth=1.1;
  c.beginPath();c.arc(x,y,size*.59,-Math.PI/2,tau*clamp(remaining/Math.max(1,m.until-(m.start??m.until-48)),0,1)-Math.PI/2);c.stroke();
  if(extras&&remaining<15)stamp(c,b,'bomb_warning',x,y,size*1.8,.9-remaining*.03);
}
function current(c,b,s,tick,extras,next,t){
  if(s.foam&&extras){
    const {x,y,at}=s.foam;
    for(let i=0;i<4;i++)circle(c,x+5*i-8,y-(tick-at)*.65+3*(i%2),1.6,'#c7fff3',.8);
  }
  if(s.vortex&&extras){
    const {x,y,r,at}=s.vortex,age=tick-at;
    if(age>=0&&age<12)stamp(c,b,'current_vortex',x,y,r*2.6,1-age/12,age*.19);
  }
  for(const [i,w] of s.waves.entries()){
    const n=w.streamId?next?.waves?.find(n=>n.streamId===w.streamId):next?.waves?.[i];
    const mix=n&&n.returning===w.returning&&Math.hypot(w.x-n.x,w.y-n.y)<40?t:0;
    const r=w.r;
    c.save();
    c.translate(mix?w.x+(n.x-w.x)*mix:w.x,mix?w.y+(n.y-w.y)*mix:w.y);c.rotate(w.angle);
    if(extras)stamp(c,b,'current_trail',-r*1.8,0,r*3.1,.45);
    c.strokeStyle=w.returning?'#97ffce':'#9be7ff';c.lineWidth=1.6;
    c.beginPath();c.moveTo(r*.98,-r*.43);c.lineTo(r*1.39,0);c.lineTo(r*.98,r*.43);c.stroke();
    const image=partImage(b,w.returning?'current_return_wave':'current_wave');
    // Both tips point along the actual velocity. The return art faces left.
    if(image){
      if(w.returning)c.scale(-1,1);
      const d=r*3.6;
      c.drawImage(image,-d+.86*r,-d/2,d,d);
    }else{
      c.strokeStyle='#90f5ff';c.lineWidth=2;
      c.beginPath();c.moveTo(-r,-r);c.quadraticCurveTo(r*2,0,-r,r);c.stroke();
    }
    c.restore();
  }
}
// Use the server's cast origin, angle and locked landing point. Neither
// the shooting body nor an intended victim can drag the area after a roll.
function diceBounds(c,b,s,tick,extras){
  const {x,y}=s.origin,forecast=tick<s.releaseAt;
  for(const [index,a] of s.arms.entries()){
    const {face,range,r,angle,spread}=a;
    c.save();
    c.fillStyle=forecast?'#ad7bfa19':'#ffc25737';
    c.strokeStyle=forecast?(index?'#8effdc':'#debbff'):s.double?'#ffd535':'#ffe6b7';
    c.lineWidth=forecast?1.5:2.4;
    if(forecast)c.setLineDash(index?[6,3]:[3,2]);
    c.beginPath();
    if(face===6)c.arc(a.x,a.y,r,0,tau);
    else if(face===4)c.rect(a.x-r,a.y-r,2*r,2*r);
    else{
      c.translate(x,y);c.rotate(angle);
      if(face===3){
        c.moveTo(0,0);c.arc(0,0,range,-spread,spread);c.closePath();
      }else if(face===2){
        for(const dir of [-1,1]){
          c.save();c.rotate(spread*dir);c.rect(0,-r,range,r*2);c.restore();
        }
      }else c.rect(0,-r,range,r*2);
    }
    c.fill();c.stroke();c.setLineDash([]);
    if(face===1||face===5){
      const n=face===1?3:1;
      for(let i=0;i<n;i++){
        const px=range*(.52+.17*i);
        c.strokeStyle=!forecast&&i*3<=tick-s.releaseAt?'white':'#d695ff';
        c.beginPath();c.moveTo(px,-.65*r);c.lineTo(px+6,0);c.lineTo(px,.65*r);c.stroke();
      }
    }
    c.restore();
    if(!forecast&&extras&&face>=4&&face!==5)stamp(c,b,'dice_pips_'+face,a.x,a.y,2*r,.65);
  }
}
function die(c,b,s,tick,extras){
  if(!s.face||tick<s.rollAt||tick>=s.releaseAt+14)return;
  if(s.arms)return diceBounds(c,b,s,tick,extras);
  const forecast=tick<s.releaseAt;
  const faces=s.second?[s.face,s.second]:[s.face];
  const {x,y}=s.origin;
  c.save();c.translate(x,y);c.rotate(s.angle);
  if(forecast)c.setLineDash([3,2]);
  for(const [i] of faces.entries()){
    const length=i?s.secondRange:s.range,r=i?s.secondR:s.r;
    c.fillStyle=forecast?'#d8a1ff17':'#e395ff43';
    c.strokeStyle=forecast?'#dfc1ffaf':'#ffe4ac';c.lineWidth=.9;
    c.fillRect(0,-r,length,r*2);c.strokeRect(0,-r,length,r*2);
    // Show the meaning of the rolled face along the real lane, even with FX off.
    const face=faces[i];
    c.strokeStyle=face<3?'#b0caff':face<5?'#9dffdc':'#ffc26e';
    c.lineWidth=face>=5?3:1.4;c.beginPath();
    if(face===1)for(const k of [.50,.67,.84]){c.moveTo(k*length,-r*.3);c.lineTo(k*length,r*.3);}
    if(face===2)for(const side of [-1,1]){c.moveTo(length*.4,0);c.lineTo(length*.9,side*r*.5);}
    if(face===3){c.moveTo(length*.6,-r*.55);c.lineTo(length*.9,0);c.lineTo(length*.6,r*.55);c.closePath();}
    if(face===4)c.rect(length*.64,-r*.48,r*.96,r*.96);
    if(face===5)for(const side of [-1,1]){c.moveTo(length*.45,side*r*.58);c.lineTo(length*.86,0);}
    if(face===6)c.arc(length-r*.62,0,r*.57,0,tau);
    c.stroke();
    if(!forecast&&extras)stamp(c,b,'dice_pip',length,0,r*2.2,.94);
  }
  c.restore();
  if(extras)stamp(c,b,forecast?'dice_roll_fx':'dice_halo',x,y,b.r*3,.68,(tick-s.rollAt)*.14);
}
// Keep the rolled pips above the body, aura and contact flashes. The attack
// lane itself stays behind the contestants to avoid obscuring their faces.
export function drawDiceFace(c,b,tick,frame,opts={}){
  const s=b.six;
  if(!s?.face||b.abilityRevision<16||!b.alive||tick<s.rollAt||tick>=s.releaseAt+14)return;
  const faces=s.double?[6,6]:s.second?[s.face,s.second]:[s.face];
  const cy=b.y>b.r+27?b.y-b.r-15:b.y+b.r+15;
  c.save();
  for(const [i,face] of faces.entries()){
    const cx=clamp(b.x,faces.length*12,frame.width-faces.length*12)+(i-(faces.length-1)/2)*21;
    c.save();
    if(s.arms){
      const progress=clamp((tick-s.rollAt)/Math.max(1,s.releaseAt-s.rollAt-6),0,1);
      const rolling=!opts.reduced&&opts.effects!==false&&progress<1;
      c.translate(cx,cy);c.fillStyle='#0b1120bd';c.fillRect(-8,8,16,3);
      if(rolling){
        c.translate(0,-6*Math.sin(progress*Math.PI));c.rotate(tau*progress);
        c.scale(1,.65+.35*Math.abs(Math.cos(tau*progress)));
      }
      c.beginPath();c.roundRect(-9,-9,18,18,4);c.fillStyle=s.double?'#a45b00':'#341960';c.fill();
      c.strokeStyle=s.double?'#ffea5b':'#eee4ff';c.lineWidth=s.double?2.4:1.25;c.stroke();
      c.translate(-cx,-cy);
    }
    c.beginPath();c.arc(cx,cy,8.4,0,tau);c.fillStyle='#221643';c.fill();
    stamp(c,b,'dice_result_fx',cx,cy,24);
    if(s.double)circle(c,cx,cy,9.6,'#ffe36e',1.7);
    if(!stamp(c,b,'dice_pips_'+face,cx,cy,17)){
      c.font='bold 11px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fff';
      c.fillText(String(face),cx,cy);
    }
    c.restore();
  }
  c.restore();
}
function wall(c,b,w,tick,extras){
  if(tick>=w.until)return;
  const len=w.length,short=len<46;
  c.save();c.translate(w.x,w.y);c.rotate(w.angle);
  if(!w.active){
    if(extras)stamp(c,b,'mason_circle',0,0,25,.55,tick*.06);
    if(!stamp(c,b,'mason_wall_preview',0,0,len*1.06,.84)){
      c.setLineDash([4,3]);c.strokeStyle='#a4fafa';c.lineWidth=1.2;c.strokeRect(-len/2,-4,len,8);
    }
  }else{
    const img=partImage(b,short?'mason_wall_short':'mason_wall_long');
    if(!img){
      c.fillStyle='#d29b53';c.fillRect(-len/2,-4,len,8);
      c.strokeStyle='#faf0b0';c.strokeRect(-len/2,-4,len,8);
    }else{
      // Three-slice the central masonry to fit. The gold end caps keep
      // their original aspect at the eight-unit collider thickness.
      const source=img.naturalWidth/512,cap=short?44:22,height=short?131:60;
      const unit=8/height,edge=cap*unit;
      const slice=(sx,sw,x,width)=>c.drawImage(img,sx*source,(256-height/2)*source,
        sw*source,height*source,x,-4,width,8);
      slice(32,cap,-len/2,edge);
      slice(32+cap,448-2*cap,-len/2+edge,len-2*edge);
      slice(480-cap,cap,len/2-edge,edge);
    }
  }
  c.restore();
}
function pendulum(c,b,s,extras,tick){
  const visual=resolveBallVisual(b);
  if(!visual.suspension)return;
  const {ax,ay}=s;
  const span=b.r*1.9/visual.bodyDiameter;
  const ex=b.x+span*(visual.suspension[0]-visual.pivot[0]);
  const ey=b.y+span*(visual.suspension[1]-visual.pivot[1]);
  const anchors=visual.anchors,attachment=anchors.pendulum_anchor.attachment;
  const anchorSize=24,top=Math.max(ay,anchorSize*(attachment[1]-137/512));
  if(extras&&s.active){
    const pivot=anchors.pendulum_arc_fx.pivot,d=s.length/(370/512-pivot[1]);
    stamp(c,b,'pendulum_arc_fx',ax,ay+d*(.5-pivot[1]),d,.53);
    stamp(c,b,'pendulum_axis',ax,top+4,28,.81);
  }
  c.save();c.translate(ax,top);c.rotate(Math.atan2(ey-top,ex-ax)-Math.PI/2);
  const distance=Math.hypot(ex-ax,ey-top);
  // Old recordings have no motion field and keep their straight chain.
  // A loose rope bows between the fixed pivot and the actual body socket.
  const loose=s.motion==='held'||s.motion==='flight'||s.motion==='return';
  const sag=loose?clamp((s.length-distance)*.24,0,Math.min(17,distance*.3)):0;
  const offset=t=>4*sag*t*(1-t);
  if((!s.maxUntil&&s.momentum===3)||tick<s.maxUntil&&s.maxHits<2){
    c.strokeStyle=tick<s.maxUntil?'#ff3d34':'#ff6846';c.lineWidth=5.4;
    c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(2*sag,distance/2,0,distance);c.stroke();
  }
  const chain=partImage(b,'pendulum_chain');
  if(chain){
    // Repeat short links along the exact two end points; never stretch
    // a single link section to the length of the entire rope.
    const [start,end]=anchors.pendulum_chain.endpoints;
    const count=clamp(Math.round(distance/23),1,16),segment=distance/count;
    for(let i=0;i<count;i++){
      const x=offset(i/count),dx=offset((i+1)/count)-x;
      const size=Math.hypot(dx,segment)/(end[1]-start[1]);
      if(!sag)c.drawImage(chain,-size*start[0],i*segment-size*start[1],size,size);
      else{
        c.save();c.translate(x,i*segment);c.rotate(-Math.atan2(dx,segment));
        c.drawImage(chain,-size*start[0],-size*start[1],size,size);c.restore();
      }
    }
  }else{
    c.strokeStyle='#ffcd70';c.lineWidth=1.8;c.beginPath();c.moveTo(0,0);
    if(sag)c.quadraticCurveTo(2*sag,distance/2,0,distance);else c.lineTo(0,distance);
    c.stroke();
  }
  c.restore();
  if(tick<s.maxUntil&&s.maxHits<2&&s.hard>0&&s.motion==='swing'){
    const start=Math.PI/2-.30*s.hard,end=Math.PI-start;
    c.save();
    c.beginPath();c.arc(ax,ay,s.length,start,end);
    c.strokeStyle='#ff4a2066';c.lineWidth=b.r*1.8;c.stroke();
    c.strokeStyle='#ffad40';c.lineWidth=2;c.stroke();
    for(const angle of [start,end]){
      c.beginPath();
      c.moveTo(ax+(s.length-b.r)*Math.cos(angle),ay+(s.length-b.r)*Math.sin(angle));
      c.lineTo(ax+(s.length+b.r)*Math.cos(angle),ay+(s.length+b.r)*Math.sin(angle));
      c.stroke();
    }
    c.restore();
  }
  if(!stamp(c,b,'pendulum_anchor',ax,top+anchorSize*(.5-attachment[1]),anchorSize))
    circle(c,ax,top,4,'#ffe198',2);
}
function spores(c,b,s,tick,extras,enemy){
  for(const {x,y,r,until} of s.clouds){
    if(tick>=until)continue;
    c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle='#bdff4521';c.fill();
    c.strokeStyle='#c8fe72bf';c.lineWidth=.9;c.stroke();
    stamp(c,b,'spore_cloud',x,y,r*2.26,.85);
  }
  if(s.nodes&&!stamp(c,b,'spore_node',b.x-b.r*.8,b.y+b.r*.72,b.r*.89))
    circle(c,b.x-b.r*.8,b.y+b.r*.72,b.r*.26,'#c6ff5a');
  for(const [i,m] of s.marks.entries())if(tick<m.until){
    circle(c,(b.teamId?m.x:enemy?.x??m.x)+i*5-3,(b.teamId?m.y:enemy?.y??m.y)-b.r-2,1.8,'#ceff3a',1.6);
  }
  if(extras)for(const key of ['scatter','burst']){
    const mark=s[key];
    if(!mark||tick<mark.at||tick>=mark.at+20)continue;
    const t=(tick-mark.at)/20;
    stamp(c,b,'spore_'+key,mark.x,mark.y,mark.r*(1+t*1.4),.92*(1-t));
  }
}
export function drawSixParts(c,b,enemy,tick,opts,frame,next,t){
  const s=b.six;
  if(!s||b.abilityRevision<16||!b.alive)return;
  const extras=opts.effects!==false&&!opts.low&&!opts.reduced;
  c.save();
  switch(b.classId){
    case 'sig_bomb_reborn':fuse(c,b,s,tick,extras,enemy,frame);break;
    case 'sig_current':current(c,b,s,tick,extras,next?.six,t);break;
    case 'sig_dice':die(c,b,s,tick,extras);break;
    case 'sig_mason':
      for(const w of s.walls)wall(c,b,w,tick,extras);
      if(extras&&s.break&&tick>=s.break.at&&tick<s.break.at+20)
        stamp(c,b,'mason_break',s.break.x,s.break.y,46,1-(tick-s.break.at)/20);
      break;
    case 'sig_pendulum':pendulum(c,b,s,extras,tick);break;
    case 'sig_sporearmor':spores(c,b,s,tick,extras,enemy);break;
  }
  c.restore();
}
