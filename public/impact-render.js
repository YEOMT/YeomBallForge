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

export function drawContact(c,e,age,options){
  const impact=e.feedback;
  if(!['hit','wall','ko'].includes(e.type)||e.type==='hit'&&!(e.damage>0))return false;
  if(!impact||e.kind==='pressure')return true;
  const {category,heavy,weight,direction,normalized}=impact;
  const ko=e.type==='ko',wall=e.type==='wall'||category==='wallslam',bounce=e.type==='wall';
  const life=ko?400:wall?310:heavy?240:145;
  if(age>=life||bounce&&normalized<.23)return true;
  const u=clamp(age/life,0,1),out=1-(1-u)**2,fade=1-u;
  const [dark,light]=inks[category]||inks.body;
  const x=bounce?(e.wallX??e.x):e.x,y=bounce?(e.wallY??e.y):e.y;
  c.save();c.translate(x,y);c.rotate(direction+(wall?Math.PI:0));
  if(options.reduced||category==='dot'){
    c.globalAlpha=fade*.7;
    ring(c,0,0,ko?13:category==='dot'?3:6+5*weight,dark,ko?2:1.2);
    c.restore();return true;
  }
  if((ko||heavy)&&u<.23){
    // A brief light core with a dark edge replaces any full-screen white flash.
    c.globalAlpha=.92*(1-u/.23);
    splinter(c,0,0,ko?22:13+weight*8,ko?6:3.5,dark);
    splinter(c,0,0,ko?16:10+weight*6,ko?3.5:2,light);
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
  const count=options.low?(ko?4:2):ko?12:heavy?8:4;
  for(let i=0;i<count;i++){
    const jitter=((Math.imul((e.seq||0)+1,i+17)>>>0)%13)/13;
    const angle=ko?i*TAU/count:(i/(count-1)-.5)*(wall?2.6:2.05);
    const distance=3+out*(ko?24:7+weight*12)*(1+jitter*.62);
    c.save();c.rotate(angle);c.globalAlpha=fade*(heavy||ko?.9:.7);
    if(wall||ko||category==='heavy')splinter(c,distance,0,3+fade*(ko?7:5),1+fade*.75,i%3?dark:light);
    else stroke(c,distance,0,distance+fade*(4+weight*4),0,i%2?dark:light,.8+fade);
    c.restore();
  }
  c.restore();return true;
}

export function drawWake(c,points,b,tick,intensity,options){
  if(!points?.length||options.reduced||intensity<=0)return;
  c.save();c.lineCap='round';
  const tail=options.low?points.slice(-1):points;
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
    }
    previous=p;
  }
  c.restore();
}

export function hitPose(hit,recoil,now,reduced){
  const power=hit?clamp(1-(now-hit.at)/hit.duration,0,1):0;
  if(reduced)return {power,angle:0,rotation:0,x:0,y:0,sx:1,sy:1,flash:power**3*.37};
  const reaction=power*power,angle=hit?.direction??0;
  const kick=recoil?clamp(1-(now-recoil.at)/150,0,1)**2*recoil.amount:0;
  const progress=1-power;
  // One damped overshoot releases the contact squash into a brief stretch.
  const spring=power?(reaction-Math.sin(smooth(progress)*Math.PI)*power*.5):0;
  return {
    power,angle,rotation:(hit?.turn??0)*Math.sin(progress*Math.PI)*power,
    x:Math.cos(angle)*reaction*2-Math.cos(recoil?.direction??0)*kick,
    y:Math.sin(angle)*reaction*2-Math.sin(recoil?.direction??0)*kick,
    sx:1-spring*(hit?.squash??0)+kick*.016,
    sy:1+spring*(hit?.stretch??0)-kick*.013,
    flash:power**4*.56,
  };
}
