// Small, local accents from public v3 snapshots. They never supply damage,
// schedule future attacks, move a collider or consume the simulation RNG.
import {partImage,coreImage} from './visual-assets.js';

const tau=2*Math.PI;
function ink(c,color,w=1){c.strokeStyle=color;c.lineWidth=w;c.stroke();}
function path(c,points,color,w){
  c.beginPath();c.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
  ink(c,color,w);
}
function arc(c,r,start,end,color,w){
  c.beginPath();c.arc(0,0,r,start,end);ink(c,color,w);
}

export function drawInfall(c,r,tick,expiry){
  const closing=Math.max(0,1-(expiry-tick)/11);
  c.save();c.rotate(-.48);c.scale(1,.66);
  for(let i=0;i<6;i++){
    const t=(tick*.035+i/6)%1;
    const radius=r*(.93-.73*t)*(1-.58*closing);
    c.save();c.rotate(i*2.4+t*2.7);
    c.globalAlpha*=.86*Math.sin(t*Math.PI);
    c.beginPath();c.moveTo(radius,0);
    c.quadraticCurveTo(radius*1.03,-7,radius*1.08,-12);
    ink(c,i%2?'#ffeab6':'#d5adff',1.85);
    c.restore();
  }
  c.restore();
}

// Entrance and exit are two disjoint local projections. A warning shows only
// the opening, never an attack line between the points.
export function drawGate(c,e,b,tick,opts){
  if(!b?.signature||b.classId!=='portal'||e.type!=='skill'||
    !['portal','portal-warning'].includes(e.kind)||!Number.isFinite(e.x+e.y))return false;
  const warning=e.kind==='portal-warning';
  const u=(tick-e.tick)/(warning?e.duration:13);
  if(!(u>=0&&u<1))return true;
  const still=opts.low||opts.reduced,img=partImage(b,'portal');
  function gate(x,y,entry){
    c.save();c.translate(x,y);
    c.globalAlpha*=warning?.46:(1-u)*.95;
    const size=b.r*(warning?.6+.46*u:1.3);
    c.rotate(entry?-.36:.36);
    c.scale(still?.78:warning?.27+.4*u:entry?.85-.7*u:.44+u*.7,1);
    if(img)c.drawImage(img,-size,-size,2*size,2*size);
    arc(c,size*.86,.34,5.9,entry?'#8ae7ff':'#fda8ff',1.8);
    if(!warning&&!still){
      c.rotate((entry?-1:1)*u);
      for(let i=0;i<3;i++){
        c.rotate(tau/3);c.strokeStyle='#ffe4ff';
        c.strokeRect(size*(entry?1-.6*u:.7+.5*u),-2,3,3);
      }
    }
    c.restore();
  }
  if(!warning&&Number.isFinite(e.fromX+e.fromY))gate(e.fromX,e.fromY,true);
  gate(e.x,e.y,false);
  if(warning){
    c.save();c.translate(e.x,e.y);c.setLineDash([3,3]);
    arc(c,e.r,0,tau,'#e894fac7',1);c.restore();
  }
  return true;
}

export function beforeCore(c,b,tick,events,options){
  if(!b.signature||options.effects===false)return;
  const still=options.reduced||options.low;
  if(b.classId==='portal'&&!still){
    const warning=events.findLast(e=>e.sourceId===b.id&&e.kind==='portal-warning');
    const until=warning&&warning.tick+warning.duration-tick;
    const age=tick-b.teleportedAt;
    if(until>0&&until<6)c.scale(.35+.65*until/6,1);
    else if(b.teleportedAt>0&&age>=0&&age<8)c.scale(.5+.5*Math.min(1,age/5),1+.13*(1-age/8));
  }
  if(b.charge&&(b.classId==='bolt'||b.classId==='beam')){
    c.save();c.rotate(b.aim||0);
    const pulse=still?0:Math.sin(tick*.43);
    if(b.classId==='bolt'){
      path(c,[b.r,0,b.r+27,0],'#ffed7dbd',.85);
      for(let i=0;i<2;i++){
        c.beginPath();c.ellipse(b.r+1+i*4,0,1.5,5+i*2+pulse,0,0,tau);ink(c,'#fff293',1.15);
      }
    }else{
      for(const sign of [-1,1])path(c,[b.r+6,sign*(9+pulse),b.r+2,sign*4,b.r+2,0],'#71f6ff',1.65);
      c.beginPath();c.ellipse(b.r+3,0,2.2,4+pulse*.75,0,0,tau);ink(c,'#f5ffff',1.1);
    }
    c.restore();
  }
}

function shard(c,size,color){
  c.beginPath();c.moveTo(-size,0);c.lineTo(1,-1.6);c.lineTo(size*.55,0);
  c.lineTo(0,1.6);c.closePath();c.fillStyle=color;c.fill();
}

// A layer on the existing FX list. Ignore chip damage, field ticks, unearned
// blocks and generic body hits. Contact receipts already merged by ImpactTrack
// must not be replayed when a matching independent receipt is also present.
export function impactMotif(c,e,b,age,opts){
  if(!b?.signature||!(age>=0&&age<185)||opts.low||opts.reduced||
    !Number.isFinite(e.x+e.y)||e.feedback?.light||e.kind==='wallslam'||e.kind==='bomb-blast')return;
  const job=b.classId,unit=age/185;
  const paid=e.type==='hit'&&e.damage>0||e.contact?.paid&&e.kind!=='body';
  const block=e.type==='block'&&e.blocked>0;
  const kick=e.type==='wall'&&job==='crimson';
  const collapse=e.type==='skill'&&job==='gravity'&&e.kind==='collapse';
  if(!kick&&!paid&&!block&&!collapse)return;
  c.save();c.translate(kick?e.wallX??e.x:e.x,kick?e.wallY??e.y:e.y);
  c.globalAlpha*=1-unit*unit;
  c.rotate(Math.atan2(e.ny??0,e.nx??1));
  c.lineCap='round';c.lineJoin='round';
  const d=4+13*unit;
  if(block&&job==='hourglass'){
    c.rotate(unit*1.8);
    path(c,[0,-6,0,0,4,1],'#f6cd7e',1.3);
    for(let i=0;i<4;i++){c.rotate(tau/4);c.fillStyle='#fee3a2';c.fillRect(0,-9,1.7,1.7);}
  }else if(block&&job==='crystal'){
    path(c,[-2,-9,2,-4,-1,1,3,4,-2,9],'#8dfff7',1.7);
    path(c,[-1,1,-6,3,-7,6],'#d8fffc',1.1);
  }else if(!block)switch(job){
    case 'crimson':
      if(kick)c.rotate(Math.PI);
      for(let i=-1;i<=1;i++){
        c.save();c.rotate(.82*i);c.translate(kick?d*.65:d,0);
        shard(c,6-2*Math.abs(i),i?'#ff692d':'#ffe066');c.restore();
      }
      break;
    case 'frost':
      if(!e.feedback?.fracture){arc(c,5,-1.2,1.2,'#abf5ff',1);break;}
      for(let i=0;i<5;i++){
        c.rotate(tau/5);c.save();c.translate(d,0);shard(c,i%2?4:7,i%2?'#63e6ff':'#d4ffff');c.restore();
      }
      break;
    case 'bolt':
      path(c,[0,-d,3,-6,-3,-3,1,0,-2,4,4,7,0,d],unit<.35?'#fffcbb':'#ffdd4c',1.9);
      break;
    case 'mace':
      // The weapon struck at this surface point, not the caster's centre.
      arc(c,3+d*.5,-1.16,1.16,'#ffab5e',2.65);
      for(const i of [-1,1])path(c,[-1,i*3,-7,i*(3+d*.56)],'#ffe7ab',1.4);
      break;
    case 'seed':
      for(let i=0;i<3;i++){
        c.rotate(tau/3);c.beginPath();c.ellipse(d,1,3,1.6,.5,0,tau);
        c.fillStyle=i?'#fb88af':'#c8ff7e';c.fill();
      }
      break;
    case 'blade':
      c.rotate(.29);c.beginPath();c.moveTo(-3,-14+unit*12);
      c.quadraticCurveTo(3,0,-3,12+unit*4);ink(c,'#ebe2ff',1.85);
      break;
    case 'portal':
      for(const i of [-1,1]){
        c.rotate(Math.PI);c.strokeStyle='#efa0ff';c.strokeRect(d*.75,-3,4,4);
      }
      break;
    case 'summoner':
      for(const i of [-1,0,1])path(c,[-d*.6,i*3+2,0,i*3,4,i*3-3],'#90ffda',1.2);
      break;
    case 'crystal':
      for(const side of [-1,1]){
        c.save();c.rotate(.67*side);c.translate(d,0);shard(c,5.6,'#95ffe7');c.restore();
      }
      break;
    case 'beam':
      c.beginPath();c.ellipse(d*.3,0,2.4,d*.83,0,0,tau);ink(c,'#c8f8ff',1.5);break;
    case 'cue_master':
      c.setLineDash([4,2]);arc(c,3+d*.44,-1.42,1.42,'#ffdf78',1.8);break;
    case 'scrap_mech':
      for(const side of [-1,1])path(c,[-6,side*d,-1,side*d*.64,-1,side*2],'#80efff',2.2);
      break;
    case 'prism':
      for(const [i,color] of ['#ffc06e','#6cf2fa','#ffa9e9'].entries()){
        c.save();c.rotate((i-1)*.68);c.translate(d,0);shard(c,5,color);c.restore();
      }
      break;
    case 'gravity':
      if(collapse){
        c.scale(1,.48);arc(c,2+(1-unit)*12,0,tau,'#ffce87',1.3);
      }else if(e.kind==='collapse'||e.impulse>0){
        for(let i=0;i<3;i++){c.rotate(tau/3);path(c,[3,0,d+4,0],'#ffe08b',1.65);}
      }
      break;
    case 'hourglass':
      for(const i of [-1,0,1])path(c,[-d,i*2.6,5-i*2,i*2.6],'#ffda96',1.2);break;
    case 'gomu_pirate':
      // The impact puck folds back along the confirmed contact normal.
      c.translate(-d*.74,0);c.scale(.58+unit*.46,1-.3*unit);
      arc(c,7,-1.15,1.15,'#ffbf86',2.4);break;
    case 'muhahan':
      for(const i of [-1,1])path(c,[d*.7,i*9,d*.7,i*5,d*.42,i*3],'#9afaff',1.3);break;
  }
  c.restore();
}

export function drawReturn(c,b,previous,tick,opts){
  if(!b?.signature||b.classId!=='hourglass'||!previous||opts.low||opts.reduced||
    !Number.isFinite(b.teleportedAt)||b.teleportedAt<=previous.tick||tick<b.teleportedAt)return;
  const from=previous.balls.find(x=>x.id===b.id),img=coreImage(b);
  if(!img||!from||Math.hypot(from.x-b.x,from.y-b.y)<1)return;
  c.save();c.globalAlpha*=.29;
  c.drawImage(img,from.x-b.r,from.y-b.r,b.r*2,b.r*2);
  c.restore();
}
