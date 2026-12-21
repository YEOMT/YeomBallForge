// All timing, geometry and attribution come from the server frame. No private timers.
import {partImage,coreImage,resolveBallVisual,effectImage} from './visual-assets.js';
import {blast} from './new311-parts.js';
const turn=Math.PI*2,up=-turn/4;
const within=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const mix=(x,y,t)=>x+(y-x)*t;
function icon(c,img,x,y,w,alpha=1){
  if(!img)return;
  c.save();c.globalAlpha*=alpha;c.drawImage(img,x-w/2,y-w/2,w,w);c.restore();
}
function arc(c,x,y,r,color,width=1.5,from=up,span=turn){
  c.beginPath();c.arc(x,y,r,from,from+Math.max(0,span));c.lineWidth=width;c.strokeStyle=color;c.stroke();
}
function tag(c,frame,x,y,text,color){
  c.save();c.font='bold 13px system-ui';c.textAlign='center';c.textBaseline='middle';
  const lines=text.split('\n'),h=10+8*(lines.length-1);
  const w=Math.min(frame.width/2-5,Math.max(...lines.map(line=>c.measureText(line).width))/2+6);
  x=within(x,w+5,frame.width-w-5);y=within(y,h+4,frame.height-h-4);
  c.fillStyle='#081120ed';c.beginPath();c.roundRect(x-w,y-h,w*2,h*2,6);c.fill();
  c.fillStyle=color;
  lines.forEach((line,i)=>c.fillText(line,x,y+16*i-h+10,w*2-12));
  c.restore();
}
function shadow(c,b,d,next,t,tick,f){
  if(d.state==='broken'){
    tag(c,f,b.x,b.y+b.r+14,'재형성 '+Math.ceil((d.until-tick)/60),'#c7cfed');return;
  }
  if(d.state==='fusion'){
    icon(c,partImage(b,'twin_shadow_fusion_clasp'),b.x,b.y+b.r*.78,b.r*1.2);
    tag(c,f,b.x,b.y-b.r-12,'합체 '+Math.ceil((d.until-tick)/60),'#fff2c9');return;
  }
  const u=d.id===next?.id&&d.state===next.state?t:0;
  const x=mix(d.x,next?.x??d.x,u),y=mix(d.y,next?.y??d.y,u),r=d.r;
  const echo=d.state==='echo',returning=tick>=d.returnAt;
  if(returning){
    c.save();c.setLineDash([4,7]);c.strokeStyle='#74f5ec80';c.beginPath();c.moveTo(x,y);c.lineTo(b.x,b.y);c.stroke();c.restore();
  }
  c.save();
  const w=r*2/(resolveBallVisual(b).bodyDiameter||.84);
  icon(c,coreImage(b),x,y,w,echo?.21:.76);
  c.beginPath();c.arc(x,y,r,0,turn);c.fillStyle=echo?'#6a70a824':'#26fff246';c.fill();
  if(echo||b.teamId)c.setLineDash([3,4]);
  arc(c,x,y,r+1,b.teamId?(b.teamId==='A'?'#69ddff':'#ff967b'):echo?'#929bba':'#54efe1');
  if(!echo)arc(c,x,y,r+4,'#c4fff9',2,up,d.hp*turn);
  c.restore();
  if(d.flash>0&&tick-d.flash<14){
    icon(c,partImage(b,'twin_shadow_guard_seam'),x,y,r*2.75);
    tag(c,f,x,y-r-12,'수호','#a6fff1');
  }else if(echo)tag(c,f,x,y-r-12,'잔영','#bfc7dd');
}
function aim(c,b,d,tick,f){
  for(const o of d.circles){
    if(tick>=o.until)continue;
    const {x,y,r}=o,armed=tick>=o.from;
    const color=armed?'#ffc44a':'#fff2ce';
    c.save();c.setLineDash(armed?[]:[5,5]);
    arc(c,x,y,r,'#120e16a1',armed?5:3);arc(c,x,y,r,color,armed?2.4:1);
    c.setLineDash([]);
    for(let i=0;i<4;i++)arc(c,x,y,r+3,color,2.6,turn*(i+.5)/4-.15,.30);
    if(f.abilityRevision>=24){
      for(let i=0;i<4;i++){
        const k=i*turn/4;
        c.beginPath();c.moveTo(x+Math.cos(k)*r*.32,y+Math.sin(k)*r*.32);
        c.lineTo(x+Math.cos(k)*(r+6),y+Math.sin(k)*(r+6));
        c.strokeStyle=color;c.lineWidth=armed?2.7:.9;c.stroke();
      }
      if(armed)arc(c,x,y,r/3,'#fff7b0',1);
    }
    if(armed)arc(c,x,y,r-4,'#fff6d8',1.6,up,turn*(o.until-tick)/(o.until-o.from));
    c.restore();
  }
  if(d.ready>tick&&!d.circles.length)tag(c,f,b.x,b.y+b.r+13,'장전 '+((d.ready-tick)/60).toFixed(1),'#ffc44a');
  const s=d.trace;
  if(!s||tick<s.tick||tick-s.tick>=14)return;
  c.save();c.globalAlpha*=1-(tick-s.tick)/15;
  c.beginPath();c.moveTo(s.x,s.y);c.lineTo(s.endX,s.endY);c.strokeStyle=s.blocked?'#7be2ed':'#ffbe3a';c.lineWidth=4;c.stroke();
  c.strokeStyle='#fffaec';c.lineWidth=1.4;c.stroke();
  if(f.abilityRevision>=24){
    const angle=Math.atan2(s.endY-s.y,s.endX-s.x),u=(tick-s.tick)/14;
    const x=s.x+Math.cos(angle)*b.r,y=s.y+Math.sin(angle)*b.r;
    icon(c,partImage(b,'shooter_hit_star'),x,y,30-18*u);
    arc(c,s.endX,s.endY,4+10*u,s.blocked?'#85fbff':'#ffc46f',2.5);
    if(s.bullseye&&!s.blocked){
      const v=f.balls.find(p=>p.id!==b.id&&Math.hypot(p.x-s.endX,p.y-s.endY)<p.r+4);
      const offset=(v?.r||16)+19;
      tag(c,f,v?.x??s.endX,(v?.y??s.endY)+((v?.y??s.endY)<offset+18?1:-1)*offset,'정조준','#fff393');
    }
  }
  if(s.blocked)tag(c,f,s.endX,s.endY-12,'차단','#9cecff');
  else icon(c,partImage(b,'shooter_hit_star'),s.endX,s.endY,s.index===2?43:35);
  c.restore();
}
// Two players can complete the recipe at once. Reserve a different strip for
// each announcement, checking the interpolated bodies, not spawn positions.
function announcement(f,side,occupied){
  let best,quality=-Infinity;
  const x=f.width/2;
  for(let offset=41;offset<=f.height-41;offset+=2){
    const y=side===1?offset:f.height-offset;
    const clearance=Math.min(...f.balls.map(p=>Math.abs(p.y-y)-p.r-12));
    const free=occupied.every(box=>Math.abs(box.y-y)>box.height/2+12);
    const score=Math.min(2,clearance)-(free?0:100);
    if(score>quality){quality=score;best=y;}
    if(score>=2)break;
  }
  occupied.push({x,y:best,size:168,height:21});
  return best;
}
function tongs(c,x,y,angle,opening){
  c.save();c.translate(x,y);c.rotate(angle);
  for(const side of [-1,1]){
    c.beginPath();c.moveTo(-8,0);c.lineTo(4,opening*side);c.lineTo(9,(opening-2)*side);
    c.lineCap='round';c.strokeStyle='#5a1d15';c.lineWidth=4.5;c.stroke();
    c.strokeStyle='#ffe2aa';c.lineWidth=2;c.stroke();
  }
  c.restore();
}
function pantry(c,b,d,next,t,tick,f,enemy,occupied){
  const live=f.abilityRevision>=24;
  if(live&&d.markId)enemy=f.balls.find(p=>p.id===d.markId&&p.alive&&p.id!==b.id);
  const last=live&&d.count===13,angle=-Math.PI/4;
  if(last||live&&d.count===12&&tick-d.last<24&&(tick-d.last)%12<6){
    arc(c,b.x,b.y,b.r+4,last?'#ff4734':'#ffa953',3);
    if(last)tongs(c,b.x+(b.r+7)*.7,b.y-(b.r+7)*.7,angle,7);
  }
  const keys=Object.keys(resolveBallVisual(b).parts).filter(k=>k.startsWith('ingredient_'));
  const side=b.teamId?(b.teamId==='A'?1:-1):f.balls[0].id===b.id?1:-1;
  const muted=b.teamId&&b.id!==f.viewerId&&!last;
  const accent=side===1?'#ffda72':'#80e7ff';
  c.save();
  if(muted)c.globalAlpha*=.38;
  for(const [id,x,y] of d.items){
    const item=next?.items.find(i=>i[0]===id);
    const px=item?mix(x,item[1],t):x,py=item?mix(y,item[2],t):y;
    const radius=muted?5:11;
    c.beginPath();c.arc(px,py,radius,0,turn);c.fillStyle='#081328bc';c.fill();
    if(live){
      c.save();const index=f.balls.findIndex(p=>p.id===b.id);
      c.setLineDash([[],[4,2],[2,2],[6,2,1,2]][index]||[]);
      arc(c,px,py,radius,last?'#ff4734':accent,last?3:d.guide===id?2.5:1);c.restore();
      if(d.guide===id&&tick<d.guideFrom&&tick>=d.guideFrom-18)
        arc(c,px,py,radius+3,'#fff8b3',2+Math.sin((d.guideFrom-tick)*.55));
    }else arc(c,px,py,radius,accent,d.guide===id?2.5:1);
    icon(c,partImage(b,keys[id]),px,py,radius*1.91);
    if(!muted&&d.guide===id)arc(c,px,py,15,'#fffbd7',2);
  }
  c.restore();
  const y=side===1?18:f.height-18;
  const start=f.width/2-118;
  if(!live&&!b.teamId)for(let i=0;i<14;i++){
    const x=start+i*15,active=(d.mask>>i)&1;
    c.fillStyle=active?'#483630':'#181d2a';c.fillRect(x-7,y-7,14,14);
    if(active)icon(c,partImage(b,keys[i]),x,y,15);
    if(tick-d.last<14&&(d.fresh>>i)&1)arc(c,x,y,9,accent,2);
  }
  if(!live&&!b.teamId)tag(c,f,start+233,y,d.count+'/14',accent);
  else if(!live&&!muted)tag(c,f,b.x,b.y+b.r+13,d.count+'/14',accent);
  const hot=f.abilityRevision>=21,age=tick-d.completed;
  if(d.completed!=null&&age>=0&&(hot||age<66)){
    if(live&&age<33){
      c.save();c.translate(b.x,b.y);c.rotate(.48);
      c.globalAlpha*=1-age/33;
      for(let i=-3;i<=3;i++){
        const y=i*b.r/3,x=Math.sqrt((b.r+9)**2-y*y);
        c.beginPath();c.moveTo(-x,y);c.lineTo(x,y);c.strokeStyle='#ff9929';c.lineWidth=2.4;c.stroke();
      }
      c.restore();
    }
    if(hot){
      arc(c,b.x,b.y,b.r+2,'#ff3926',2);
      for(let i=0;i<6;i++){
        const start=tick*.036+i*turn/6;
        arc(c,b.x,b.y,b.r+4,'#ffd955',2,start,.56);
      }
    }
    if(!live&&age<(hot?120:66)){
      icon(c,effectImage(b,'domain_symbol'),b.x,b.y,b.r*4,.34);
      const dual=hot&&enemy?.four?.pantry?.completed!=null;
      icon(c,partImage(b,'daldong_complete_seal'),dual?b.x+(b.x<enemy.x?1:-1)*b.r:b.x,dual?b.y:b.y-b.r-12,b.r*2);
      const rows=[y+side*37,y+side*66,y+side*93];
      const banner=hot?announcement(f,side,occupied):rows.find(row=>f.balls.every(p=>Math.abs(p.y-row)>p.r+15));
      const phrase=hot?'당신이 15번째 재료입니다':'열네 가지는 다 넣었고…\n마지막 재료는 너다!';
      tag(c,f,f.width/2,banner??rows[0],phrase,accent);
    }
    if(enemy){
      if(live&&d.firstSmash>0&&tick>=d.firstSmash&&tick<d.firstSmash+16){
        const k=Math.atan2(enemy.y-b.y,enemy.x-b.x);
        tongs(c,b.x+(b.r+9)*Math.cos(k),b.y+(b.r+9)*Math.sin(k),k,Math.max(2,9-(tick-d.firstSmash)));
      }
      const dual=hot&&enemy.four?.pantry?.completed!=null;
      const outside=enemy.x<b.x?-1:1;
      const edge=enemy.x+outside*(enemy.r+16);
      const tx=dual?within(edge<13||edge>f.width-13?enemy.x-outside*(enemy.r+16):edge,13,f.width-13):enemy.x;
      const ty=dual?enemy.y:enemy.y>enemy.r+38?enemy.y-enemy.r-17:enemy.y+enemy.r+17;
      if(hot)occupied.push({x:tx,y:ty,size:32,height:18});
      icon(c,partImage(b,'daldong_last_ingredient_mark'),tx,ty,34);
      c.save();c.font='bold 13px system-ui';c.textAlign='center';c.textBaseline='middle';
      c.lineWidth=3;c.strokeStyle='#4e1920';c.fillStyle='#fff3c9';
      c.strokeText('15',tx,ty);c.fillText('15',tx,ty);c.restore();
    }
  }
}
export function drawFour(c,b,enemy,tick,frame,next,t,occupied=[]){
  const d=b.four;
  if(!d)return;
  c.save();
  if(d.shadow)shadow(c,b,d.shadow,next?.four?.shadow,t,tick,frame);
  if(d.pantry)pantry(c,b,d.pantry,next?.four?.pantry,t,tick,frame,enemy,occupied);
  if(d.scope)aim(c,b,d.scope,tick,frame);
  if(d.max){
    for(let i=0;i<d.max;i++){
      const k=up+(i-(d.max-1)/2)*.38;
      arc(c,b.x,b.y,b.r+5,'#291522',6,k-.14,.28);
      arc(c,b.x,b.y,b.r+5,i<d.heat?'#ffbe70':'#76657a',3.4,k-.13,.26);
    }
    if(d.heat)arc(c,b.x,b.y,b.r*.79,'rgba(255,245,202,'+d.heat/d.max+')',2,up-.74,.78);
  }
  c.restore();
}
// The terminal frame is frozen. Use the existing finish clock, never a second event or sound.
export function terminalCue(c,f,age,opts){
  if(age>=240)return;
  for(const b of f.balls){
    const burst=b.six?.blast;
    if(burst?.at===f.tick)blast(c,b,burst,age,opts.low||opts.reduced||opts.effects===false);
    if(b.four?.scope?.trace?.tick===f.tick)aim(c,b,{...b.four.scope,circles:[],ready:0},f.tick+age*.06,f);
    if(b.six?.burst?.at===f.tick)icon(c,partImage(b,'spore_bloom'),b.six.burst.x,b.six.burst.y,b.six.burst.r*2,1-age/240);
  }
}
