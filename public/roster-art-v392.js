// Paint only server snapshots and settled events. No targeting or hit tests.
import {partImage,resolveBallVisual} from './visual-assets.js';

const tau=2*Math.PI;
const still=opts=>opts.low||opts.reduced||opts.effects===false;
const clamp=x=>Math.min(1,Math.max(0,x));
function arc(c,r,start,length,color,width){
  c.beginPath();c.arc(0,0,r,start,start+length);
  c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function stamp(c,b,key,diameter){
  const image=partImage(b,key),anchor=resolveBallVisual(b).anchors?.[key];
  if(!image||!anchor)return false;
  const size=diameter*anchor.scale;
  c.drawImage(image,-anchor.pivot[0]*size,-anchor.pivot[1]*size,size,size);
  return true;
}

// A short warning may fit entirely between two low-bandwidth frames.
// Reconstruct just that interval from the same recorded prepare event.
export function recordedAim(b,tick,events){
  const spin=b.classId==='sig_golden_spin';
  if(!b.signature||!spin&&b.classId!=='sig_vampire')return b;
  const key=spin?'spinAim':'fangAim';
  if(b.signature[key]||!events?.length)return b;
  const kind=spin?'spin-charge':'fang-warning';
  const note=events.findLast(e=>e.sourceId===b.id&&e.kind===kind&&e.type==='skill'&&
    e.phase==='prepare'&&e.tick<=tick&&tick<e.until);
  return note?{...b,signature:{...b.signature,[key]:note}}:b;
}

// The outer trim rotates with stored travel, while the face tilts by
// less than ten degrees. Telegraph direction is the locked server angle.
export function drawSpin(c,b,tick,opts){
  const s=b.signature,aim=s?.spinAim,r=b.r;
  if(b.classId!=='sig_golden_spin'||!s||!(r>0))return 0;
  const warning=aim&&tick<aim.until&&Number.isFinite(aim.angle);
  const energy=clamp(s.spinCharge??0);
  const motion=!still(opts),angle=motion?energy*tau+tick*.051:0;
  c.save();c.translate(b.x,b.y);
  if(b.abilityRevision<19&&(warning||energy>=.6&&opts.effects!==false&&!opts.low)){
    c.save();c.globalAlpha*=warning?.95:.46;
    // G06 already contains the exact golden rectangle with a clear center.
    stamp(c,b,'golden_ratio',r*(warning?5.1:4.5));
    c.restore();
  }
  if(energy>0&&opts.effects!==false){
    c.lineCap='round';
    for(const turn of [0,Math.PI]){
      const start=angle+turn;
      arc(c,r+2.4,start,energy*2.65,'#4A3212',2.7);
      arc(c,r+2.4,start,energy*2.65,'#FFDF64',1.4);
      arc(c,r+2.4,start+energy*2.65-.11,.11,'#FCFFCF',2);
    }
  }
  if(warning){
    c.rotate(aim.angle);
    c.beginPath();c.moveTo(r+4,-4);c.lineTo(r+14,0);c.lineTo(r+4,4);c.closePath();
    c.fillStyle='#FFF197';c.fill();c.lineWidth=1;c.strokeStyle='#764715';c.stroke();
  }
  c.restore();
  return motion?Math.sin(angle)*.16*energy:0;
}

// Use the recorded wall point as a knot instead of cutting across a
// bounce. Do not leave the ball hanging for a packet after a paid hit.
function segment(o,next,from,to,tick,events){
  let a=o,b=next,t0=from,t1=to;
  for(const e of events){
    if(e.tick<=from||e.tick>to||e.sourceId!==o.ownerId||e.rootAttackId!==o.rootAttackId||
        e.objectId!=null&&e.objectId!==o.id||!Number.isFinite(e.x+e.y))continue;
    if(e.kind==='steelball-impact'&&e.damage>0&&!next){
      if(tick>=e.tick)return;
      if(e.tick<t1||!b){b=e;t1=e.tick;}
    }
    if(e.kind!=='steelball-wall')continue;
    if(e.tick<=tick&&e.tick>=t0){a=e;t0=e.tick;}
    else if(e.tick>tick&&e.tick<=t1){b=e;t1=e.tick;}
  }
  if(!b||t1<=t0)return a;
  const t=clamp((tick-t0)/(t1-t0));
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
}
export function drawSteelball(c,b,o,next,from,to,tick,events,opts){
  if(b?.classId!=='sig_golden_spin'||o.ownerId!==b.id||o.kind!=='steelball'||
     !(o.r>0)||!Number.isFinite(o.x+o.y+o.angle)||tick>=o.expires||tick<o.born)return;
  const pos=segment(o,next,from,to,tick,events);
  if(!pos)return;
  const delta=Number.isFinite(next?.angle)?next.angle-o.angle:0;
  // spin is cumulative (not wrapped to π); shortest-angle interpolation
  // would reverse the texture during a 5–12 tick packet interval.
  const angle=o.angle+delta*clamp((tick-from)/(to-from||1));
  c.save();c.translate(pos.x,pos.y);
  if(o.dir&&!still(opts)){
    c.save();c.rotate(o.heading);c.beginPath();c.moveTo(-4,0);
    c.lineTo(-14,0);c.lineTo(-24,o.dir*5);c.strokeStyle='#ffdf80bd';c.lineWidth=1.6;c.stroke();c.restore();
  }
  if(!opts.reduced)c.rotate(angle);
  if(!stamp(c,b,o.upgraded?'steelball_transcend':'steelball',2*o.r)){
    // A missing part still has a real, visible footprint.
    c.beginPath();c.arc(0,0,o.r,0,tau);c.fillStyle='#688D31';c.fill();
    arc(c,o.r*.61,0,4.6,'#FFE276',1.45);
  }
  arc(c,o.r,0,tau,o.upgraded?'#FFF5A4':'#D2F798',.75);
  if(!still(opts)){
    arc(c,o.r+1.5,0,2.15,'#FFD556',.95);
    arc(c,o.r+1.5,Math.PI,2.15,'#F5FBC3',.95);
  }
  c.restore();
}

export function drawSpinEvent(c,e,age,opts){
  if(opts.effects===false||age<0||!Number.isFinite(e.x+e.y)||!e.rootAttackId)return;
  const paid=e.type==='hit'&&e.damage>0&&['steelball-impact','spin-echo','spin-body-hit'].includes(e.kind);
  const bounce=e.type==='skill'&&e.kind==='steelball-wall';
  const release=e.type==='skill'&&e.kind==='steelball-release';
  if(!paid&&!bounce&&!release)return;
  const t=age/(paid?245:128);
  if(t>=1)return;
  const quiet=still(opts);
  c.save();c.translate(e.x,e.y);c.lineCap='round';c.globalAlpha*=1-t;
  if(paid){
    const size=quiet?16:13+9*t;
    c.rotate((quiet?0:t*4.5)*(e.spinSign??1));
    // One open spiral, never a second marker for the amount of damage.
    c.beginPath();
    const n=quiet?14:30;
    for(let i=0;i<=n;i++){
      const u=i/n,angle=u*tau*1.42,r=(.33+u*.78)*size;
      const x=Math.cos(angle)*r,y=Math.sin(angle)*r;
      if(i)c.lineTo(x,y);else c.moveTo(x,y);
    }
    c.strokeStyle='#624016';c.lineWidth=3.1;c.stroke();
    c.strokeStyle='#FFEF86';c.lineWidth=1.6;c.stroke();
  }else{
    arc(c,quiet?7:4+t*9,0,tau,bounce?'#D9FF82':'#FFDE6A',1.25);
  }
  c.restore();
}

const fangHalfAngle=35*Math.PI/180;
// Only the origin follows the caster. Angle and range remain locked to
// the server warning, even if the victim crosses behind the attacker.
export function drawFangAim(c,b,tick,opts){
  const s=b.signature,aim=s?.fangAim;
  if(b.classId!=='sig_vampire'||!s||!(b.r>0))return;
  c.save();c.translate(b.x,b.y);
  if(s.frenzy&&opts.effects!==false){
    const width=still(opts)?1.7:1.7+.55*Math.sin(tick*.22);
    for(const a of [-1.5,1.5])arc(c,b.r+3,a-.72,1.44,'#FF4776',width);
  }
  if(aim&&tick<aim.until&&aim.range>0&&Number.isFinite(aim.angle+aim.range)){
    const r=aim.range,h=fangHalfAngle;
    c.rotate(aim.angle);
    c.beginPath();c.moveTo(0,0);c.arc(0,0,r,-h,h);c.closePath();
    c.fillStyle=aim.ult?'#FF356044':'#ED215528';c.fill();
    c.strokeStyle=aim.ult?'#FFB4C6':'#FF6487';c.lineWidth=1.15;c.stroke();
    for(const side of [-1,1]){
      c.save();c.rotate(side*.19);
      c.beginPath();c.moveTo(r-1,-3);c.lineTo(r-8,0);c.lineTo(r-1,3);c.closePath();
      c.fillStyle='#FFEBEA';c.fill();c.restore();
    }
  }
  c.restore();
}

export function drawFangHit(c,e,age,opts){
  if(e.type!=='hit'||e.kind!=='fang-impact'||!(e.damage>0)||!e.rootAttackId||
      !Number.isFinite(e.x+e.y)||age<0||age>=184||opts.effects===false)return;
  const t=age/184,spread=still(opts)?5:4+Math.max(0,1-t*3)*8;
  c.save();c.translate(e.x,e.y);c.rotate(Math.atan2(e.ny||0,e.nx||1));
  c.globalAlpha*=1-t;
  for(const side of [-1,1]){
    c.save();c.scale(1,side);c.translate(0,spread);
    c.beginPath();c.moveTo(-7,6);c.quadraticCurveTo(-1,4,4,-5);c.lineTo(5,6);c.closePath();
    c.lineWidth=2.4;c.strokeStyle='#A71243';c.stroke();c.fillStyle='#FFF0DF';c.fill();
    c.restore();
  }
  c.restore();
}

// A single bat, two poses. Both ends of the return path belong to the
// settled receipt. Neither a later position nor the live HP is consulted.
export function drawLeech(c,e,b,age,opts){
  if(b?.classId!=='sig_vampire'||e.sourceId!==b.id||e.type!=='heal'||e.kind!=='vampire-heal'||
     e.phase!=='resolve'||!e.rootAttackId||!(e.healAmount>0&&e.actualDamage>0)||
     !Number.isFinite(e.fromX+e.fromY+e.endX+e.endY)||opts.effects===false||age<0||age>=420)return;
  const t=age/420,quiet=still(opts);
  const dx=e.endX-e.fromX,dy=e.endY-e.fromY,len=Math.max(1,Math.hypot(dx,dy));
  const bend=Math.min(24,len*.35)*4*t*(1-t)*(dx<0?-1:1);
  const x=quiet?e.endX:e.fromX+t*dx+dy/len*bend;
  const y=quiet?e.endY:e.fromY+t*dy-dx/len*bend;
  const key=quiet||Math.floor(age/62)%2===0?'bat_open':'bat_closed';
  c.save();c.translate(x,y);
  c.globalAlpha*=Math.min(1,(1-t)*5);
  if(quiet||t>.63){
    arc(c,quiet?12:4+8*(1-t)/.37,0,tau,'#74F6B8',1.35);
  }
  stamp(c,b,key,24);
  c.restore();
}
