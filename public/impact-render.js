import {effectTier} from './effect-tiers.js';
import {drawParticle} from './particle-sprites.js';

// Small local shapes keep contact readable on a white arena and a phone.
const TAU=Math.PI*2;
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const smooth=(t)=>t*t*(3-2*t);
const inks={
  body:['#26394f','#f2b761'],heavy:['#5a2c20','#f59e42'],wallslam:['#3c4654','#f3a65a'],
  slash:['#273c59','#41c9e2'],blast:['#812a22','#ffc061'],electric:['#34409a','#65dbfa'],
  ice:['#176581','#7ddbea'],organic:['#526528','#b8d466'],pop:['#81415f','#ff9fcb'],
  water:['#176581','#69bde4'],guard:['#17627f','#70d5ec'],absorb:['#28527a','#6bb2f0'],
  summon:['#514186','#c2a0f1'],time:['#4d3882','#c6affc'],space:['#563d79','#d2adde'],
  ko:['#7b2a18','#ffba58'],bounce:['#617184','#aabecd'],dot:['#67758a','#a3adbc'],
};
function stroke(c,x,y,x2,y2,ink,width){
  c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.strokeStyle=ink;c.lineWidth=width;c.stroke();
}
function ring(c,x,y,r,ink,width,start=0,end=TAU){
  c.beginPath();c.arc(x,y,r,start,end);c.strokeStyle=ink;c.lineWidth=width;c.stroke();
}
function splinter(c,x,y,length,width,ink){
  c.beginPath();c.moveTo(x-length*.52,y);c.lineTo(x+length*.25,y-width);
  c.lineTo(x+length*.48,y);c.lineTo(x+length*.25,y+width);c.closePath();
  c.fillStyle=ink;c.fill();
}

const contactTexture={slash:'slash',electric:'spark',space:'twirl',time:'twirl',water:'twirl',guard:'star',absorb:'star'};

function drawMilestone(c,impact,ko,wall,u,dark,light,options){
  const {category,tier,heavy,weight}=impact;
  if(!tier||(category==='body'&&!heavy))return;
  const life=1-u,out=1-life**2;
  const force=ko||heavy?1:.72+weight*.27;
  const spread=(10+tier*3+out*(10+tier*9))*force*(ko?1.25:1);
  const size=(21+weight*15+tier*11+out*18)*force;
  c.save();
  c.globalAlpha=life*.93;
  // Lv.5 shows a short, high-contrast directional crest.
  const radius=spread*.64;
  c.beginPath();c.moveTo(-radius*.44,-radius*.49);c.lineTo(radius*.48,0);
  c.lineTo(-radius*.44,radius*.49);c.strokeStyle=light;c.lineWidth=1.4+life*2.3;
  c.stroke();
  if(!options.low&&options.detail!==false){
    const texture=wall?'scorch':contactTexture[category]||(heavy||ko?'flare':'star');
    drawParticle(c,texture,dark,wall?size*.17:0,0,size,size*(category==='slash'?1.14:.9),.76);
  }
  // Lv.10 adds a separate expanding shock front.
  if(tier>=2){
    c.globalAlpha=life*.78;
    const angle=wall?1.47:1.77;
    ring(c,0,0,spread,dark,1.1+life*2.25,-angle,angle);
    c.globalAlpha=life*.85;
    ring(c,0,0,spread+1.3,light,1.1+life,-angle*.85,angle*.85);
  }
  // Lv.15 leaves a second offset crest and a local etched wake at the wall.
  if(tier>=3&&!options.low&&options.detail!==false){
    c.globalAlpha=life*.59;
    drawParticle(c,wall?'scorch':contactTexture[category]||'star',light,spread*.31,0,size*1.35,size*.96,.85);
    const echoRadius=spread*1.24;
    ring(c,spread*.14,0,echoRadius,light,1.25+life*2.1,-1.27,1.27);
    for(const sign of [-1,1])ring(c,0,0,echoRadius,dark,1.4,sign*1.31-.22,sign*1.31+.22);
  }
  // Lv.20 splits the fast leading edge into short chromatic smears.
  // These rays and the soft stamp are local to the true contact, never a screen filter.
  if(tier===4&&!options.low&&options.detail!==false&&u<.68){
    const reach=spread*1.52;
    c.globalAlpha=(1-u/.68)*.86;
    for(const sign of [-1,1]){
      const y=sign*spread*.64;
      stroke(c,spread*.32,y,reach,y*1.52,dark,2.7);
      stroke(c,spread*.36,y+sign*2.25,reach*.91,y*1.52+sign*2.25,sign<0?'#168da5':'#c04c76',1.8);
      stroke(c,spread*.67,y*.52,reach*.89,y*.63,light,2);
    }
    if(ko||heavy)drawParticle(c,'star',light,spread*.24,0,size*.98,size*.98,.8);
  }
  c.restore();
}

export function drawContact(c,e,age,options){
  const impact=e.feedback;
  if(!['hit','wall','ko','part-hit'].includes(e.type)||['hit','part-hit'].includes(e.type)&&!(e.damage>0))return false;
  if(!impact||e.kind==='pressure')return true;
  const {category,heavy,weight,direction,normalized,tier}=impact;
  const ko=e.type==='ko',wall=e.type==='wall'||category==='wallslam',bounce=e.type==='wall';
  const life=(ko?440:wall?290:heavy?238:145)+(bounce?0:tier*(wall?34:19));
  if(age>=life||bounce&&normalized<.23)return true;
  const u=clamp(age/life,0,1),out=1-(1-u)**2,fade=1-u;
  const [dark,light]=inks[category]||inks.body;
  const x=bounce?(e.wallX??e.x):e.x,y=bounce?(e.wallY??e.y):e.y;
  c.save();c.translate(x,y);c.rotate(direction+(wall?Math.PI:0));
  if(options.reduced||category==='dot'){
    c.globalAlpha=fade*.74;
    ring(c,0,0,ko?13:category==='dot'?3:6+5*weight,dark,ko?2:1.2);
    c.restore();return true;
  }
  if(!bounce)drawMilestone(c,impact,ko,wall,u,dark,light,options);
  if((ko||heavy)&&u<.26){
    // A brief light core with a dark edge replaces any full-screen white flash.
    c.globalAlpha=.95*(1-u/.26);
    splinter(c,0,0,(ko?23:14+weight*8)+tier*2,ko?6:3.5,dark);
    splinter(c,0,0,(ko?17:10+weight*6)+tier*1.5,ko?3.5:2,light);
  }
  c.globalAlpha=fade*.81;
  if(wall){
    // All wall debris moves inward. The crack remains at the recorded contact.
    c.beginPath();c.moveTo(0,-12);c.lineTo(4,-6);c.lineTo(0,0);
    c.lineTo(6,6);c.lineTo(2,13);c.strokeStyle=dark;c.lineWidth=bounce?1:1.8;c.stroke();
    ring(c,0,0,3+out*(bounce?12:25),dark,fade*1.6+.5,-Math.PI/2,Math.PI/2);
  }else if(category==='slash'){
    const reach=6+out*17;
    stroke(c,-reach*.36,-reach,reach*.24,reach,dark,fade*3+.6);
    stroke(c,-reach*.36+2,-reach,reach*.24+2,reach,light,fade*1.9+.5);
    if(heavy&&!options.low)stroke(c,-reach*.36-2,-reach,reach*.24-2,reach,'#e8708f',fade*1.4);
  }else if(category==='electric'){
    const reach=6+out*12;
    c.beginPath();c.moveTo(0,-reach);c.lineTo(3,-3);c.lineTo(-4,0);
    c.lineTo(4,5);c.lineTo(1,reach);c.strokeStyle=dark;c.lineWidth=fade*1.6+.6;c.stroke();
  }else{
    const reach=4+out*(ko?38:heavy?26:9);
    c.save();c.scale(category==='blast'||ko?1:1.28,.75);
    ring(c,0,0,reach,dark,(ko?2.6:heavy?2:1.3)*fade+.45);
    if((ko||heavy)&&!options.low)ring(c,0,0,reach*.69,light,fade*2+.4);
    c.restore();
  }
  const count=options.low?(ko?4:2):ko?12:heavy?8+Math.min(3,tier):4;
  for(let i=0;i<count;i++){
    const jitter=((Math.imul((e.seq||0)+1,i+17)>>>0)%13)/13;
    const angle=ko?i*TAU/count:(i/(count-1)-.5)*(wall?2.6:2.05);
    const distance=3+out*(ko?24:7+weight*12)*(1+jitter*.62);
    const px=Math.cos(angle)*distance,py=Math.sin(angle)*distance;
    c.globalAlpha=fade*(heavy||ko?.9:.7);
    if(wall||ko||category==='heavy'){
      c.beginPath();c.moveTo(px+Math.cos(angle)*5*fade,py+Math.sin(angle)*5*fade);
      c.lineTo(px-Math.sin(angle)*1.7,py+Math.cos(angle)*1.7);
      c.lineTo(px-Math.cos(angle)*2,py-Math.sin(angle)*2);
      c.closePath();c.fillStyle=i%3?dark:light;c.fill();
    }else{
      const streak=fade*(4+weight*4);
      stroke(c,px,py,px+Math.cos(angle)*streak,py+Math.sin(angle)*streak,i%2?dark:light,.8+fade);
    }
  }
  c.restore();return true;
}

export function drawWake(c,points,b,tick,intensity,options){
  if(!points?.length||options.reduced||intensity<=0)return;
  c.save();c.lineCap='round';
  const tail=options.low?points.slice(-1):points;
  const tier=effectTier(b.level);
  let previous=b;
  for(let i=tail.length-1;i>=0;i--){
    const p=tail[i],age=tick-p.tick;
    if(age<=0||age>10)continue;
    const fade=(1-age/10)*intensity;
    c.globalAlpha=fade*.32;
    stroke(c,p.x,p.y,previous.x,previous.y,b.color,b.r*(.34+fade*.45));
    if(!options.low&&age>=2){
      c.globalAlpha=fade*.45;
      ring(c,p.x,p.y,b.r*(.36+fade*.48),b.color,1,0,TAU);
      if(tier>=3&&intensity>.8){
        c.globalAlpha=fade*.21;
        const side=Math.atan2(previous.y-p.y,previous.x-p.x)+Math.PI/2;
        const dx=Math.cos(side)*b.r*.55,dy=Math.sin(side)*b.r*.55;
        stroke(c,p.x+dx,p.y+dy,previous.x+dx,previous.y+dy,b.color,1.6);
      }
    }
    previous=p;
  }
  c.restore();
}

export function hitPose(hit,recoil,now,reduced){
  const power=hit?clamp(1-(now-hit.at)/hit.duration,0,1):0;
  if(reduced)return {power,angle:0,rotation:0,x:0,y:0,sx:1,sy:1,flash:power**3*.37};
  const reaction=power*power,angle=hit?.direction??0;
  const kick=recoil?clamp(1-(now-recoil.at)/170,0,1)**2*recoil.amount:0;
  const progress=1-power;
  // One damped overshoot releases the contact squash into a brief stretch.
  const spring=power?(reaction-Math.sin(smooth(progress)*Math.PI)*power*.76):0;
  return {
    power,angle,rotation:(hit?.turn??0)*Math.sin(progress*Math.PI)*power,
    x:Math.cos(angle)*reaction*2-Math.cos(recoil?.direction??0)*kick,
    y:Math.sin(angle)*reaction*2-Math.sin(recoil?.direction??0)*kick,
    sx:1-spring*(hit?.squash??0)+kick*.016,
    sy:1+spring*(hit?.stretch??0)-kick*.013,
    flash:power**4*(hit?.heavy?.72:.49),
  };
}
