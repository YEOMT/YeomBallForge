import {combatTarget} from './duo-target.js';
import {condition324} from './score323.js';
// No private combat clocks. All the moving components use simulation ticks and
// the current owner snapshot. Only short impact sparks need an event receipt.
import {resolveBallVisual,partImage} from './visual-assets.js';
import {five315 as catalog} from './visual-map-v315-R2.js';
export const five315=new Set(catalog.map(entry=>entry.classId));

const half=Math.PI/2,turn=4*half;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const still=o=>o.reduced||o.effects===false;
const unit=v=>clamp(v,0,1);
const recent=(t,at,n)=>at>0&&t>=at&&t-at<n;
function image(c,b,key,x,y,w,h=w,angle=0,alpha=1,flip=false){
  const img=partImage(b,key);
  if(!img||!(w>0&&h>0&&alpha>0))return;
  const [px,py]=resolveBallVisual(b).anchors[key].pivot;
  c.save();c.translate(x,y);if(angle)c.rotate(angle);if(flip)c.scale(-1,1);
  c.globalAlpha*=unit(alpha);c.drawImage(img,-px*w,-py*h,w,h);c.restore();
}
function line(c,x,y,x2,y2,color,width){
  c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function polar(c,b,angle){
  c.translate(b.x,b.y);c.rotate(angle);
}

// Three independent, clipped strips. Motion is purely decorative until a
// symbol is released. Never peek at the next snapshot before its stop tick.
const stops=[33,54,84],symbols=['cherry','lightning','fire','gem','star'];
const strip={cherry:'slot_cherry',fire:'slot_flame',lightning:'slot_bolt',gem:'slot_gem',star:'slot_star'};
function glyph(c,b,key,y){
  const [l,,r]=resolveBallVisual(b).anchors[key].bounds;
  image(c,b,key,0,y,99.2/Math.max(.8,r-l));
}
function reels(c,b,d,elapsed,x,y,size,o){
  const scale=size/512,near=elapsed>=54&&d.reels[0]===d.reels[1]&&d.reels[0]!=='?';
  c.save();c.translate(x,y);
  c.scale(scale,scale*(still(o)?1:Math.min(1,.6+elapsed/10,(126-elapsed)/6)));
  const lit=[];
  const modern=b.abilityRevision>=25;
  if(modern){
    c.fillStyle='#32162f';c.beginPath();c.roundRect(-232,-91,464,182,24);c.fill();
  }
  for(let i=0;i<3;i++){
    const dx=(i-1)*146,age=elapsed-stops[i],symbol=d.reels[i],stopped=age>=0&&!!strip[symbol];
    c.save();c.translate(dx,0);
    if(b.abilityRevision>=24&&!still(o)&&near&&elapsed>=54&&elapsed<84&&i<2)
      c.translate(0,Math.sin((elapsed-54)*1.28)*5.5);
    image(c,b,'slot_reel_back',0,0,512/3);
    c.beginPath();c.rect(-62,-68,124,136);c.clip();
    if(stopped){
      if(!still(o)&&age<7)c.translate(0,8*Math.sin(age*Math.PI/7));
      glyph(c,b,strip[symbol],0);
      const win=symbol===d.prize||symbol==='star';
      if(age<8||elapsed>=84&&d.grade!=='miss'&&win)lit.push(dx);
    }else{
      // Integral of a linear deceleration. The last reel builds suspense
      // when the two *visible* symbols agree, without predicting a prize.
      const span=i===2&&near?27:11,delta=clamp(age+span,0,span);
      const travel=Math.max(0,elapsed-6)-.45*delta*delta/span;
      const rewind=i===2&&d.retry&&elapsed>=64?Math.min(17,2.55*(elapsed-64)):0;
      // Reduced motion swaps symbols in place. Low FX still shows the game mechanic.
      const scroll=modern?(o.reduced?Math.floor(elapsed/9):(travel-rewind+6*unit(elapsed/6))/(5.2+i*.36)):
        still(o)?(b.abilityRevision>=24?0:travel/6):(travel-rewind)/3.4;
      const n=Math.floor(scroll);
      for(let k=-1;k<=1;k++){
        const choice=symbols[(n-k+5+i*2)%5];
        glyph(c,b,strip[choice],(scroll-n+k)*136);
      }
    }
    c.restore();
    if(modern){
      // Each lane shows its own countdown even at the lowest effects setting.
      const progress=unit(elapsed/stops[i]);
      line(c,dx-59,109,dx+59,109,'#3c2546',13);
      line(c,dx-59,109,dx-59+118*progress,109,stopped?'#8effc7':near?'#ffe053':'#ff84b3',9);
    }
  }
  image(c,b,'slot_reel_frame',0,0,512);
  for(const dx of lit)image(c,b,'slot_reel_stop',dx,0,512/3);
  if(lit.length===3&&elapsed>=84){
    c.strokeStyle='#fff5a2';c.lineWidth=6;c.beginPath();c.roundRect(-234,-98,468,196,31);c.stroke();
  }
  c.restore();
}

// Keep the plate inside the court. When two reels are active their exclusion
// rectangles also prevent one owner's result from masking the other.
function position(f,b,players,occupied,w,h){
  const bounded=(x,y)=>({x:clamp(x,3+w/2,f.width-3-w/2),y:clamp(y,3+h/2,f.height-3-h/2)});
  const dx=b.r+w/2+6,dy=b.r+h/2+9;
  const candidates=[[0,-dy],[0,dy],[dx,0],[-dx,0],[-dx,-dy],[dx,-dy],[-dx,dy],[dx,dy]];
  for(const [u,v] of candidates){
    const {x,y}=bounded(b.x+u,b.y+v);
    if(players.some(p=>Math.abs(p.x-x)<p.r+w/2+2&&Math.abs(p.y-y)<p.r+h/2+2))continue;
    if(occupied.some(p=>Math.abs(p.x-x)<w&&Math.abs(p.y-y)<h))continue;
    return {x,y};
  }
  return bounded(b.x,b.y<f.height/2?f.height:0);
}
export function drawReels315(c,f,players,tick,nextBalls,options,stations=new Map()){
  const occupied=[];
  for(const b of players){
    if(b.classId!=='sig_slot')continue;
    const next=nextBalls.get(b.id)?.four;
    const d=next?.start>0&&tick>=next.start?next:b.four;
    if(!d?.start||tick<d.start||tick-d.start>=126)continue;
    // The next packet can supply any stop already crossed by playback.
    const age=tick-d.start;
    const jackpot=b.abilityRevision>=24&&age>=84&&d.grade==='jackpot'&&d.start+84>(options.arrivalTick??-1);
    const modern=b.abilityRevision>=25;
    const triple=modern&&age>=84&&d.grade==='triple'&&d.start+84>(options.arrivalTick??-1);
    const win=jackpot||triple;
    const size=modern?f.width*(f.mode==='duo'?.30:.435)*(win&&!options.reduced?1.06:1):
      Math.min(f.width*(f.mode==='duo'?.25:.38),6.3*b.r);
    // Stable stations prevent the strip from jumping sides on every bounce.
    const seat=f.balls.findIndex(p=>p.id===b.id);
    const {x,y}=modern?slotStation318(f,b,seat,d.start,players,stations):position(f,b,players,occupied,size,(jackpot?.68:.41)*size);
    occupied.push({x,y,size,height:(modern?.68:.41)*size});
    c.save();
    if(modern&&players.some(t=>Math.abs(t.x-x)<size*.48+t.r&&Math.abs(t.y-y)<size*.22+t.r))c.globalAlpha*=.60;
    c.save();c.setLineDash([1,2]);
    const a=Math.atan2(y-b.y,x-b.x);
    line(c,b.x+Math.cos(a)*b.r,b.y+Math.sin(a)*b.r,x,y,'#ffe997',1.2);c.restore();
    reels(c,b,d,age,x,y,size,options);
    if(modern&&age<84){
      c.save();c.textAlign='center';c.textBaseline='middle';c.lineWidth=2.5;
      c.fillStyle='#fff6af';c.strokeStyle='#37112e';c.font='900 '+size*.093+'px system-ui';
      const label=age>=54&&d.reels[0]!=='?'&&d.reels[0]===d.reels[1]?'리치!':'회전 중';
      c.strokeText(label,x,y-size*.26);c.fillText(label,x,y-size*.26);c.restore();
    }
    if(win){
      c.save();c.textAlign='center';c.textBaseline='middle';
      c.fillStyle='#fff583';c.strokeStyle='#642318';c.lineWidth=3;
      c.font='900 '+size*.122+'px system-ui';
      const label=triple?'TRIPLE!':'GOLDEN FEVER';
      c.strokeText(label,x,y-size*.26,size);c.fillText(label,x,y-size*.26,size);c.restore();
    }
    c.restore();
  }
  return occupied;
}
// Two matching picks light up a pair of short arcs. Four light up a
// golden outer ring. These marks never change the physical radius.
export function focusRing318(c,b){
  // Snapshot picks already exclude dormant levels and awakening. Skip the finisher.
  const count={a:0,b:0,c:0};
  for(const [level,key] of Object.entries(b.signature?.augmentPicks??{}))
    if(level<20&&Object.hasOwn(count,key))count[key]++;
  const focus=Object.keys(count).find(k=>count[k]>=4);
  c.save();
  for(const [i,k] of ['a','b','c'].entries()){
    if(count[k]<2||focus&&focus!==k)continue;
    c.strokeStyle=['#ffb260','#6fdcff','#bfadff'][i];
    c.lineWidth=1.6;
    for(let j=0;j<Math.min(4,count[k]);j++){
      const start=focus?j*half:i*turn/3+j*.57;
      c.beginPath();c.arc(0,0,b.r+1.6,start,start+(focus?1.27:.43));c.stroke();
    }
  }
  if(focus){
    c.strokeStyle='#ffe789';c.lineWidth=.95;
    c.beginPath();c.arc(0,0,b.r+3.2,0,turn);c.stroke();
  }
  c.restore();
}
function slotStation318(f,b,seat,start,players,stations){
  const saved=stations.get(b.id);
  if(saved?.start===start)return saved;
  const used=new Set();
  for(const t of players){
    const spot=stations.get(t.id);
    if(t!==b&&spot&&start-spot.start<126)used.add(spot.index);
  }
  // Reserve a corner per owner, including room for the wider winning frame.
  const size=f.width*(f.mode==='duo'?.30:.435)*1.06;
  const choices=[0,1,2,3].filter(i=>!used.has(i)).map(index=>{
    const x=index>=2?f.width-size*.51:size*.51;
    const y=index%2?f.height-size*.36:size*.36;
    const overlaps=players.filter(p=>Math.abs(p.x-x)<size*.49+p.r&&Math.abs(p.y-y)<size*.32+p.r);
    return {x,y,start,index,cost:10*overlaps.length+Number(index!==(f.mode==='duo'?seat:seat*3))};
  });
  const spot=choices.sort((left,right)=>left.cost-right.cost)[0];
  stations.set(b.id,spot);
  return spot;
}

// One caption for concurrent completions. Seek and rejoin never replay an old line.
export function pantryBanner318(c,players,tick,x,y,width,options){
  const at=Math.max(...players.map(b=>b.four?.pantry?.completed??-Infinity).filter(t=>t<=tick));
  const age=tick-at;
  if(at<=(options.arrivalTick??-1)||age>=89)return;
  const phrase='15번째 재료는 당신입니다',h=width*.15;
  c.save();
  c.globalAlpha*=Math.min(1,(89-age)/16);
  c.fillStyle='rgba(30,0,8,.15)';c.fillRect(x-width/2,y-width/2,width,width);
  c.translate(x,y);
  if(!options.reduced)c.scale(1+Math.max(0,1-age/10)*.09,1);
  c.fillStyle='rgba(33,4,13,.87)';c.fillRect(-width*.47,-h/2,width*.94,h);
  for(const side of [-1,1])line(c,-width*.47,side*h/2,width*.47,side*h/2,'#fe4736',h*.045);
  c.font='1000 '+width*.079+'px system-ui';c.textAlign='center';c.textBaseline='middle';
  c.strokeStyle='#6e0906';c.lineWidth=width*.009;c.fillStyle='#fff2d6';
  c.strokeText(phrase,0,0,width*.88);c.fillText(phrase,0,0,width*.88);
  c.restore();
}
function slot(c,b,d,t,o){
  const {x,y,r}=b,age=t-d.start-84;
  if(b.abilityRevision>=24){
    if(t<d.jackpotUntil){
      c.beginPath();c.arc(x,y,r+6,-half,-half+turn*unit((d.jackpotUntil-t)/180));
      c.strokeStyle='#ffcb34';c.lineWidth=3;c.stroke();
      for(let i=-1;i<2;i++)image(c,b,'slot_star',x+i*r*.72,y-r*(i?1:1.34),r*.78);
    }
    if(t<d.fireUntil)for(let i=0;i<d.fireHits;i++)
      image(c,b,'slot_flame',x-r*1.24,y+(i-.5)*r*.9,r*1.05);
    if(t<d.lightningUntil&&d.lightningHit){
      c.save();polar(c,b,Math.atan2(b.vy,b.vx));
      for(let i=-1;i<2;i++){
        c.beginPath();c.moveTo(-r*.63,i*r*.65);
        c.lineTo(-r*1.48,i*r*.88-.18*r);c.lineTo(-r*1.32,i*r*.9+.15*r);c.lineTo(-r*2.3,i*r*1.05);
        c.strokeStyle='#fbfd6a';c.lineWidth=1.8;c.stroke();
      }
      c.restore();
    }
  }
  if(d.shield>0&&(!d.shieldUntil||d.shieldUntil>t))image(c,b,'slot_gem_shell',x,y,2.84*r,2.84*r,0,.82);
  if(d.jackpotUntil>t||d.lightningUntil>t){
    c.save();polar(c,b,Math.atan2(b.vy,b.vx));
    image(c,b,'slot_speed_arc',-r*1.42,0,r*2.4);c.restore();
  }
  if(d.fireUntil > t || d.jackpotUntil>t){
    image(c,b,'slot_power_glove',x+r*1.08,y+r*.51,1.5*r);
  }
  if(!d.start||age<0||age>=32||!d.grade)return;
  c.save();c.globalAlpha*=unit((32-age)/9);
  if(d.grade==='jackpot')image(c,b,'slot_jackpot_burst',x,y-r*1.26,r*4);
  else if(d.prize==='cherry')image(c,b,'slot_heal_pop',x+r*1.37,y-r*(still(o)?.6:.4+age/28),r*1.62);
  else if(d.grade==='miss'&&!(b.abilityRevision>=24))image(c,b,'slot_star',x-r*1.28,y-r*.6,r);
  c.restore();
}

function link(c,b,target,d,t,o,mirror){
  const dx=target.x-b.x,dy=target.y-b.y,angle=Math.atan2(dy,dx);
  const length=Math.hypot(dx,dy)-target.r-b.r;
  const amount=unit(d.charge/100),hot=d.warnUntil>t,surge=d.flashUntil>t,high=amount>=.65;
  const {x,y,r}=b;
  for(const s of [-1,1]){
    const side=s*(.85+.08*amount);
    image(c,b,'potential_tuft',x+side*r,y-r*.25,r*(.52+amount*.48),r*(.5+amount*.56),
      -s*amount*.56,1,s<0);
  }
  if(surge)image(c,b,'potential_shock_hit',target.x,target.y,target.r*3.46);
  if(length>0){
    c.save();polar(c,b,angle);c.translate(r,mirror?3.4:0);
    if(!high&&!surge){c.setLineDash(mirror?[5,2,1,2]:[3,3]);c.lineDashOffset=still(o)?0:-t*.3;}
    for(const offset of high&&!surge?[-2,2]:[0]){
      line(c,0,offset,length,offset,'#713abb',surge?5:2.8);
      line(c,0,offset,length,offset,hot||surge?'#fff':'#e7dbff',surge?3.2:1.3);
    }
    c.setLineDash([]);
    if(surge)image(c,b,'potential_break_flash',length*.5,0,length*1.18,4*r);
    if(hot||high){
      image(c,b,'potential_arc_node',0,0,1.25*r);
      image(c,b,'potential_arc_node',length,0,1.25*r);
      image(c,b,'potential_spark',length*(still(o)?.5:t%24/24),-4,r*.75);
    }
    if(d.repelUntil>t){
      image(c,b,'potential_repel',length*.25,0,1.6*r);
      image(c,b,'potential_repel',length*.75,0,1.6*r,1.6*r,0,1,true);
    }
    c.restore();
  }
}
function electrode(c,f,b,players,key,white,prefer){
  const r=b.r*.77,step=b.r+r*.58;
  const offsets=[[0,-step],[0,step],[-step,0],[step,0]];
  if(prefer)offsets.reverse();
  for(const [dx,dy] of offsets){
    const x=b.x+dx,y=b.y+dy;
    if(x<r/2||y<r/2||x>f.width-r/2||y>f.height-r/2)continue;
    if(players.some(p=>p!==b&&Math.hypot(x-p.x,y-p.y)<p.r+r/2))continue;
    image(c,b.classId==='sig_potential'?b:players.find(p=>p.classId==='sig_potential'),key,x,y,r);
    if(white){
      c.beginPath();c.arc(x,y,r*.5,0,turn);c.strokeStyle='#fff';c.lineWidth=1.8;c.stroke();
    }
    return;
  }
}

function meteor(c,b,d,t,o){
  const r=b.r;
  if(d.phase==='ignite'){
    for(let i=0;i<3;i++){
      const a=i*turn/3+(still(o)?0:t*.11);
      image(c,b,'meteor_ember',b.x+Math.cos(a)*r,b.y+Math.sin(a)*r,r*.86);
    }
  }
  if(d.phase!=='burst')return;
  c.save();polar(c,b,d.angle);
  if(d.front)image(c,b,'meteor_nose',r*.81,0,1.9*r,2.72*r);
  c.translate(-r,0);
  const len=d.tail*r,hot=d.ult==='b'||d.repeat;
  for(const a of d.split?[-Math.PI/9,Math.PI/9]:[0]){
    c.save();c.rotate(a);
    c.beginPath();c.moveTo(0,0);c.arc(0,0,len,Math.PI-d.half,Math.PI+d.half);c.closePath();
    c.fillStyle=hot?'#ffe67648':'#ff693236';c.fill();
    c.strokeStyle=hot?'#ffefaa9c':'#ffaa6e97';c.lineWidth=.68;c.stroke();
    c.clip();
    // The PNG has transparent padding. Pin its actual root to the rear
    // surface and clip the visible plume to the same cone as the server.
    image(c,b,hot?'meteor_tail_hot':'meteor_tail',0,0,len/.81,2*len*Math.sin(d.half)/.26);
    c.restore();
  }
  c.restore();
}

function daesong(c,b,target,d,t,o){
  const {r,x,y}=b;
  if(t<d.stampUntil){
    // The full crest contains 松. Like the upright core, it is never
    // reflected or spun. The separate seal appears only out on the fist.
    image(c,b,'daesong_crest',target.x,target.y,4.3*r,4.3*r,0,unit((d.stampUntil-t)/4));
  }
  if(d.phase==='chase'){
    c.save();polar(c,b,d.angle);
    image(c,b,'daesong_dash',-r*.7,0,r*3.36);
    if(d.style==='chase'&&!o.low&&!still(o)){
      for(const k of [-1,1])image(c,b,'daesong_pine',-r*(1.42+(t%16)/12),k*r*.9,r*.76);
    }
    c.restore();
  }
}
// Foreground gauntlets have the recorded attack axis, projected distance
// and origin. Leave the face centres legible at very close quarters.
function gauntlets(c,b,d,t,o){
  const {r,x,y}=b;
  const heavy=recent(t,d.heavyAt,9),jab=recent(t,d.jabAt,5);
  if(!heavy&&!jab&&d.phase==='wait')return;
  const wind=d.phase==='windup'&&d.style==='power';
  const handed=d.jabIndex%2?1:-1;
  for(const side of [-1,1]){
    if((heavy||jab)&&side===handed)continue;
    image(c,b,'daesong_guard',x+side*r*(wind?.62:1.08),y+r*(wind?.79:.26),r*1.24,r*1.24,0,1,side>0);
  }
  if(!heavy&&!jab)return;
  const age=t-(heavy?d.heavyAt:d.jabAt);
  const roll=still(o)?0:unit((age-2)/(heavy?7:3));
  const length=d.reach*r*(1-.85*roll);
  const uppercut=heavy&&(d.ult==='b'||d.style==='combo');
  c.save();c.translate(d.launchX,d.launchY);c.rotate(d.angle);
  const size=heavy?2.54*r:2*r;
  const wrist=r+length-size*.71;
  if(wrist>r){
    image(c,b,'daesong_sleeve',(r+wrist)/2,0,1.22*(wrist-r),r*3);
  }
  if(uppercut)image(c,b,'daesong_finish_arc',r+length*.52,.23*r,3.1*r);
  const lift=uppercut?-.28:.02;
  image(c,b,heavy?'daesong_heavy':'daesong_jab',wrist,-Math.sin(lift)*size*.66,size,size,lift,.98);
  c.restore();
  if(heavy&&d.style==='power'){
    image(c,b,'daesong_seal',d.launchX+Math.cos(d.angle)*(r+length*.57),
      d.launchY+Math.sin(d.angle)*(r+length*.57),r*.89);
  }
}

const wallTurn={top:0,right:half,bottom:2*half,left:-half};
function net(c,b,goal,age,o,mirror,lit=false){
  const hit=age!=null;
  if(!goal||hit&&(age<0||age>=28))return;
  c.save();c.translate(goal.x,goal.y);c.rotate(wallTurn[goal.wall]);
  const w=goal.width,depth=1.35*b.r;
  if(hit)c.globalAlpha*=unit((28-age)/14);
  // A shallow projection just inside each wall. Preserve identical post
  // endpoints on the regular and deformed nets. Only depth can change.
  const stretch=hit&&!still(o)?1+.36*Math.sin(Math.PI*unit(age/20)):1;
  const h=depth*stretch/(hit?.46:.26),edge=w*.5;
  image(c,b,hit?'golden_net_hit':'golden_net',0,depth-.13*h,w/.84,h);
  for(const side of [-1,1])image(c,b,'golden_post',edge*side,depth*.5,.86*b.r,depth*1.14,0,1,side===1);
  const color=mirror?'#85dbff':'#ffd86b';
  if(mirror)c.setLineDash([[],[6,2],[2,2],[6,2,1,2]][mirror]||[3,1]);
  line(c,-edge,2,edge,2,lit?'#fffac5':color,lit?4:2);
  if(lit)for(let i=-1;i<=1;i++)line(c,i*w*.3,6,i*w*.3,10,color,2);
  c.setLineDash([]);
  if(hit){
    const px=(goal.wall==='right'||goal.wall==='left'?goal.impactY-goal.y:goal.impactX-goal.x)*
      (goal.wall==='bottom'||goal.wall==='left'?-1:1);
    image(c,b,'golden_goal_pop',px,depth*(still(o)?1.18:1+age/19),b.r*3.72,b.r*3.72,Math.PI);
  }
  c.restore();
}

function football(c,b,target,d,t,o,mirror,trails){
  const w=d.windup;
  const ready=w&&w.targetId===target.id&&w.at<=t&&t<w.until;
  net(c,b,d.goal,null,o,mirror,ready);
  if(ready){
    const a=Math.atan2(target.y-b.y,target.x-b.x);
    const r=b.r,load=still(o)?1:unit((t-w.at)/(w.until-w.at));
    c.save();polar(c,b,a);
    // The boot itself draws after the cores in the masked contact pass.
    c.beginPath();c.ellipse(r,0,r*(.28-load*.13),r*(.34+load*.39),0,0,turn);
    c.fillStyle='#ffe84da0';c.fill();c.strokeStyle='white';c.lineWidth=1.2;c.stroke();
    c.restore();
  }
  if(d.lastGoal)net(c,b,d.lastGoal,t-d.lastGoal.at,o,mirror);
  const shot=d.shot;
  if(!shot||shot.targetId!==target.id||t<shot.at||t>=shot.until)return;
  const age=t-shot.at,r=b.r;
  const color=mirror?'#87e6ff':'#ffe77d';
  const a=Math.atan2(target.y-b.y,target.x-b.x);
  if(age<11&&!shot.oneTouch&&!(b.abilityRevision>=24)){
    c.save();polar(c,b,a);
    const advance=still(o)?.4:unit(age/11);
    image(c,b,'golden_boot',r*(1.19+.17*advance),r*(.52-advance),1.8*r,1.8*r,.3+advance*.82);
    image(c,b,'golden_kick',r,0,2*r,2*r,0,1-age/11);c.restore();
  }
  c.save();c.lineJoin='round';c.strokeStyle=color;c.lineWidth=shot.power?3.7:1.6;
  if(mirror||shot.curve)c.setLineDash(mirror?[4,2]:[2,2]);
  // The path behind the ball is recorded motion, not a prediction toward
  // the mouth of the goal. A seek with no history still has the target.
  const history=trails?.get(target.id)?.filter(p=>p.tick>=shot.at);
  c.beginPath();
  if(history?.length){
    for(const p of history)c.lineTo(p.x,p.y);
  }else if(age<8&&!shot.curve)c.moveTo(shot.startX,shot.startY);
  c.lineTo(target.x,target.y);c.stroke();c.restore();
  const radius=target.r*3.12;
  image(c,b,'golden_shot_mark',target.x,target.y,radius,radius,still(o)?0:t*(mirror?-.054:.042));
  c.save();
  if(mirror)c.setLineDash([3,2]);
  c.beginPath();c.arc(target.x,target.y,target.r*1.48,-half,-half+turn*unit((shot.until-t)/(shot.until-shot.at)));
  c.strokeStyle=color;c.lineWidth=1.3;c.stroke();c.restore();
}

// World-space pass under both cores. A target cannot be hidden behind a
// weapon, a reel or a shot marker. The win is triggered only by the outcome.
export function court315(c,f,players,tick,opts,trails,finishAge){
  if(finishAge!=null){
    if(f.outcome?.reason==='golden_goal'&&finishAge<700){
      for(const b of f.balls){
        const d=b.four;
        if(b.classId==='sig_golden'&&d?.lastGoal?.at===f.tick)net(c,b,d.lastGoal,finishAge*.04,opts,b===f.balls[1]);
      }
    }
    return;
  }
  for(const b of players){
    const d=b.four,target=combatTarget(b,players,d?.windup?.targetId??d?.shot?.targetId);
    if(!d||!target)continue;
    const mirror=target.classId===b.classId&&b.id!==f.balls[0].id;
    c.save();
    switch(b.classId){
      case 'sig_potential':link(c,b,target,d,tick,opts,target.classId===b.classId);break;
      case 'sig_meteor':meteor(c,b,d,tick,opts);break;
      case 'sig_daesong':daesong(c,b,target,d,tick,opts);break;
      case 'sig_slot':slot(c,b,d,tick,opts);break;
      case 'sig_golden':football(c,b,target,d,tick,opts,f.abilityRevision>=24?f.balls.findIndex(p=>p.id===b.id):mirror,trails);break;
    }
    c.restore();
  }
}

function impact(c,b,e,age,o){
  const {r}=b,u=unit(age/14);
  c.save();c.globalAlpha*=1-u*u;
  const angle=Math.atan2(e.ny||0,e.nx||0);
  if(e.type==='wall'&&b.classId==='sig_meteor'&&b.four.phase==='burst'){
    c.translate(e.wallX,e.wallY);c.rotate(angle-half);
    image(c,b,'meteor_wall_splash',0,0,r*3.4);
    if(!o.low)image(c,b,'meteor_rock',r*(.26+u),-r*(.63+u*1.78),r*.72,r*.72,u*turn);
  }else if(e.type==='hit'&&e.damage>0){
    c.translate(e.x,e.y);
    switch(e.kind){
      case 'meteor-front':
        image(c,b,'meteor_crater',0,0,2.9*r,2.9*r,0,.66);
        image(c,b,'meteor_impact',0,0,r*(1.65+u*1.86));break;
      case 'meteor-tail':image(c,b,'meteor_ember',0,-u*r,r*1.12);break;
      case 'daesong-heavy':image(c,b,'daesong_heavy_hit',0,0,r*(2+u),r*(2+u),angle,.85);break;
      case 'daesong-jab':image(c,b,'daesong_jab_hit',0,0,r*2,r*2,angle);break;
    }
  }
  c.restore();
}

// The toe travels through the contact, with both portraits masked. Draw
// it here so charges, domain art and ordinary body auras cannot bury it.
function instep(c,f,b,players,t,o){
  const {windup:w,shot:s}=b.four;
  const prep=w&&w.at<=t&&t<w.until;
  if(!prep&&(!s||s.oneTouch||s.at>t||t-s.at>=13))return;
  const target=combatTarget(b,players,prep?w.targetId:s.targetId);
  if(!target)return;
  const r=b.r,a=Math.atan2(target.y-b.y,target.x-b.x);
  const u=still(o)?.84:unit(prep?(t-w.at)/(w.until-w.at):(t-s.at)/13);
  c.save();
  for(const p of players){
    c.beginPath();c.rect(-10,-10,f.width+20,f.height+20);
    c.moveTo(p.x+p.r*.74,p.y);c.arc(p.x,p.y,p.r*.74,0,turn);c.clip('evenodd');
  }
  polar(c,b,a);
  if(prep){
    image(c,b,'golden_boot',r*(.05-.9*u),r*1.35,2.08*r,2.08*r,-.06+.24*u);
  }else{
    c.globalAlpha*=unit((s.at+13-t)/4);
    image(c,b,'golden_boot',r*(.2+.36*u),r*(1.18-.33*u),2.12*r,2.12*r,-.55-.35*u);
    image(c,b,'golden_kick',r,.12*r,2*r,2*r,0,1-u);
  }
  c.restore();
}
export function contacts315(c,f,players,t,fx,o){
  for(const b of players){
    if(f.abilityRevision>=24&&b.classId==='sig_golden'&&b.four)instep(c,f,b,players,t,o);
    if(b.classId==='sig_daesong'&&b.four){
      c.save();
      for(const p of players){
        c.beginPath();c.rect(0,0,f.width,f.height);c.moveTo(p.x+p.r*.58,p.y);
        c.arc(p.x,p.y,p.r*.58,0,turn);c.clip('evenodd');
      }
      gauntlets(c,b,b.four,t,o);c.restore();
    }
    if(b.classId==='sig_potential'&&b.four){
      const target=combatTarget(b,players);
      if(!target)continue;
      const white=b.four.warnUntil>t||b.four.flashUntil>t;
      electrode(c,f,b,players,'potential_positive',white,false);
      electrode(c,f,target,players,'potential_negative',white,true);
    }
  }
  if(o.effects===false)return;
  for(const e of fx){
    if(!recent(t,e.tick,14)||!(e.type==='wall'||e.type==='hit'))continue;
    const b=players.find(p=>p.id===e.sourceId);
    if(b?.four&&(b.classId==='sig_meteor'||b.classId==='sig_daesong'))impact(c,b,e,t-e.tick,o);
  }
}

// Short state badges share the existing name row, including all four DUO
// rows. Completion speech is emitted there exactly once per playback.
export function status317(c,b,f,right,y,width,small,o){
  if(!(f.abilityRevision>=24)||!b.alive||f.done)return 0;
  const d=b.four,s=b.six,p=b.signature?.phi,t=f.tick;
  let label='',quote=false,accent='#ffdb65';
  if(f.abilityRevision>=28){
    const cue=condition324(b,f,small&&width<115,o.playerId);
    if(!cue)return 0;
    label=cue.text;
    accent=cue.alert?'#ffab93':'#c9ff8e';
  }else if(d?.pantry){
    const done=d.pantry.completed;
    quote=f.abilityRevision<25&&done!=null&&done>(o.arrivalTick??-1)&&t>=done&&t<done+120;
    if(d.pantry.count===13)accent='#ff9b91';
    label=quote?'당신이 15번째 재료입니다':d.pantry.count+'/14';
  }else if(b.classId==='sig_pendulum'&&s?.momentum!=null){
    const peak=t<s.maxUntil;
    label=peak?'최대 ×'+(2-s.maxHits):'▰'.repeat(s.momentum)+'▱'.repeat(4-s.momentum);
    if(peak&&s.maxHits<2||s.momentum===3)accent='#ff956b';
  }else if(b.classId==='sig_eclosion'&&d){
    const n=d.flightEnd>t?d.wings:0;
    accent='#90fff6';
    label=d.phase==='adult'?'◆'.repeat(n)+'◇'.repeat(2-n):d.phase==='shell'?'고치':'유충';
  }else if(b.classId==='sig_golden_spin'){
    label=p?.left&&t<p.until?'회전 ×'+p.left:(t<p?.until?p.points.length:0)+'/4';
  }else if(b.classId==='sig_slot'&&d?.start&&t>=d.start+84&&d.grade){
    const age=t-d.start-84;
    if(age<48){
      label=({miss:'꽝',double:'더블',triple:'트리플',jackpot:'★★★'})[d.grade];
      if(d.grade==='triple'&&d.prize==='cherry'){
        const k=still(o)?0:1-unit(age/29);
        for(let i=0;i<3;i++)image(c,b,'slot_cherry',right-9-13*i*(1+k),y+7-6*k,16);
        return 56;
      }
    }else if(d.jackpotUntil>t)label='★ '+((d.jackpotUntil-t)/60).toFixed(1);
  }
  if(!label)return 0;
  const font=small?11:14;
  c.save();c.font='900 '+font+'px system-ui';c.textAlign='right';c.textBaseline='middle';
  const w=Math.min(c.measureText(label).width+7,f.abilityRevision>=28?Math.max(8,width*.72):width);
  c.fillStyle=quote?'#572121':'#0d1728';c.beginPath();c.roundRect(right-w,y-font*.69,w,font*1.38,3);c.fill();
  c.fillStyle=accent;c.fillText(label,right-3,y,Math.max(4,w-6));c.restore();
  return quote?-1:w+3;
}

// Right-aligned inner part of a combatant's name row. No extra arena height.
export function status315(c,b,f,x,y,width,small,o){
  const d=b.four;
  if(!d||!(f.abilityRevision>=21))return 0;
  const size=small?15:20;
  if(b.classId==='sig_golden'){
    const n=f.outcome?.goals?.[b.id]??d.goals;
    for(let i=0;i<3;i++){
      const px=x+width-(2.5-i)*size;
      const pop=i===2&&n===2&&!still(o)?1+.08*Math.sin(f.tick*.19):1;
      image(c,b,i<n?'golden_pip_goal':'golden_pip_empty',px,y+size/2,size*pop);
      if(i===2&&n===2){
        c.save();c.beginPath();
        for(let j=0;j<5;j++){
          const a=j*turn/5-half;
          c.lineTo(px+size*.44*pop*Math.cos(a),y+size/2+size*.44*pop*Math.sin(a));
        }
        c.closePath();c.strokeStyle='#ffd662';c.lineWidth=1.5;c.stroke();c.restore();
      }
    }
    return size*3+4;
  }
  if(b.classId==='sig_potential'){
    const right=x+width,w=Math.min(width*.66,small?90:127);
    c.save();c.textAlign='right';c.textBaseline='top';
    c.font='bold '+(small?10:13)+'px system-ui';
    c.fillStyle='#c9b4ff';c.fillText('거리 '+Math.round(100*d.distance)+'%',right-.47*w,y+2,w*.52);
    c.fillStyle=d.warnUntil>f.tick?'white':'#ffe772';c.fillText('전하 '+Math.round(d.charge),right,y+2,w*.45);
    c.restore();
    return w+3;
  }
  return 0;
}
