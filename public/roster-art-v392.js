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

// The outer trim rotates with stored travel, while the face tilts by
// less than ten degrees. Telegraph direction is the locked server angle.
export function drawSpin(c,b,tick,opts){
  const s=b.signature,aim=s?.spinAim,r=b.r;
  if(b.classId!=='sig_golden_spin'||!s||!(r>0))return 0;
  const warning=aim&&tick<aim.until&&Number.isFinite(aim.angle);
  const energy=clamp(s.spinCharge??0);
  const motion=!still(opts),angle=motion?energy*tau+tick*.051:0;
  c.save();c.translate(b.x,b.y);
  if(warning||energy>=.6&&opts.effects!==false&&!opts.low){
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
