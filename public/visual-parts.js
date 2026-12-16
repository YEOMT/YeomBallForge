// Only the owner of an actual snapshot object can supply its skin. The caller
// retains its original Canvas drawing whenever an image is not ready.
import {partImage} from './visual-assets.js';

const TAU = Math.PI * 2;
const point = p => Number.isFinite(p?.x) && Number.isFinite(p?.y);
const radius = r => Number.isFinite(r) && r > 0;
const owns = (o,b) => b?.id != null && b.id === o?.ownerId && point(o) && radius(o.r) &&
  o.x2 == null && o.y2 == null && o.halfAngle == null && o.innerR == null &&
  (o.shape == null || o.shape === 'circle');
const bearing = (b,o) => Math.atan2(o.y-b.y,o.x-b.x);

function stamp(c,image,x,y,r,angle=0) {
  if(!image || !radius(r) || !Number.isFinite(angle))return false;
  c.save();
  try {
    c.translate(x,y);
    if(angle)c.rotate(angle);
    // The art pack leaves a 16 px border around its 224 px designs.
    // Clip also protects the collision outline from diagonal corners.
    const half=r*256/224;
    c.beginPath();c.arc(0,0,r,0,TAU);c.clip();
    // A decoded image may become unavailable during a context reset.
    try {c.drawImage(image,-half,-half,half*2,half*2);}
    catch {return false;}
    return true;
  } finally {c.restore();}
}

function connector(c,o,b,link) {
  // The shaft is decorative and has no damage corridor. Stop at each rim,
  // including when interpolated points are closer than the normal orbit.
  const span=Math.hypot(o.x-b.x,o.y-b.y)-b.r-o.r;
  if(!(span>0))return;
  c.save();
  c.translate(b.x,b.y);c.rotate(bearing(b,o));c.translate(b.r,0);
  c.beginPath();c.moveTo(0,0);c.lineTo(span,0);c.lineWidth=2.2;c.strokeStyle='#494357';c.stroke();
  c.beginPath();c.moveTo(0,-.4);c.lineTo(span,-.4);c.lineWidth=.75;c.strokeStyle='#e5b177';c.stroke();
  if(link){
    const n=Math.min(8,Math.max(1,Math.ceil(span/4)));
    const size=Math.min(2.6,span*.5,span/n*.68);
    for(let i=0;i<n;i++)stamp(c,link,(i+.5)*span/n,0,size,i%2 ? .17 : -.17);
  }
  c.restore();
}

function seed(c,o,b,image) {
  if(!stamp(c,image,o.x,o.y,o.seedStage===2?11:o.seedStage===0?6:Math.min(8,o.r*.29)))return false;
  const col=b.color||'#2d9057';
  c.save();
  c.beginPath();c.arc(o.x,o.y,o.r,0,TAU);
  c.fillStyle=col+'12';c.fill();c.strokeStyle=col+'99';c.lineWidth=.9;c.stroke();
  if(radius(o.dangerR)){
    c.setLineDash([3,3]);c.beginPath();c.arc(o.x,o.y,o.dangerR,0,TAU);
    c.strokeStyle=col+'77';c.lineWidth=.7;c.stroke();
  }
  c.restore();
  return true;
}

function reflector(c,o,b,image) {
  if(!o.ready || !Number.isFinite(o.angle))return false;
  const r=Math.min(4.5,o.r*.21),d=o.r-r;
  if(!stamp(c,image,o.x+Math.cos(o.angle)*d,o.y+Math.sin(o.angle)*d,r))return false;
  // The same authority-facing arc remains visible even with the new crest.
  c.save();c.beginPath();c.arc(o.x,o.y,o.r,o.angle-.99,o.angle+.99);
  c.lineWidth=3;c.strokeStyle=b.color||'#536b8d';c.stroke();c.restore();
  return true;
}

// Called inside the existing HERO path, after drawing the predicted
// cushion bounces and before drawing the part's own HP bar.
export function drawCueBall(c,o,b,load=partImage) {
  return owns(o,b) && b.classId==='cue_master' && o.kind==='hero-cue' &&
    stamp(c,load(b,'cue_ball'),o.x,o.y,o.r);
}

export function drawVisualPart(c,o,b,detached=false,load=partImage) {
  if(!owns(o,b) || o.warning)return false;
  switch(o.kind){
    case 'mace': {
      if(b.classId!=='mace'||(!detached&&(!point(b)||!radius(b.r))))return false;
      if(!stamp(c,load(b,'head'),o.x,o.y,o.r,o.angle))return false;
      if(!detached)connector(c,o,b,load(b,'chain'));
      return true;
    }
    case 'hero-scrap-blade':
      return b.classId==='scrap_mech' && point(b) &&
        stamp(c,load(b,'armor'),o.x,o.y,o.r,bearing(b,o)+Math.PI/2);
    case 'seed':
      return b.classId==='seed' && seed(c,o,b,load(b,o.seedStage===2?'bloom':o.seedStage===0?'seed':'bud'));
    case 'crystal':
      return b.classId==='crystal' && o.ready===true && reflector(c,o,b,load(b,'reflector'));
    case 'crescent':
      return b.classId==='blade' && stamp(c,load(b,'crescent'),o.x,o.y,o.r,o.angle);
    case 'prism':
      return b.classId==='prism' && stamp(c,load(b,'shard'),o.x,o.y,o.r,o.angle);
    case 'familiar':
      if(b.classId!=='summoner')return false;
      c.save();if(b.signature)c.globalAlpha*=.68;
      const painted=stamp(c,load(b,'wisp'),o.x,o.y,o.r);
      c.restore();if(!painted)return false;
      if(b.signature){
        c.save();c.beginPath();c.arc(o.x,o.y,o.r,0,TAU);
        c.strokeStyle='#8cffe19c';c.lineWidth=.78;c.stroke();c.restore();
      }
      if(o.upgraded||o.awakeningId){
        c.save();c.beginPath();c.arc(o.x,o.y,o.r*.92,0,TAU);
        c.strokeStyle='#663da7';c.lineWidth=.8;c.stroke();c.restore();
      }
      return true;
    default:return false;
  }
}

// Short-lived accents at recorded skill coordinates. The arena's existing
// warning shapes and hit events remain the only source of range and damage.
export function drawVisualEventPart(c,e,b,u,load=partImage) {
  if(e?.type!=='skill'||b?.id==null||b.id!==e.sourceId||!point(e)||!(u>=0&&u<1))return false;
  if(b.classId==='seed'&&e.kind==='bloom'&&radius(e.r))
    return stamp(c,load(b,b.signature&&u<.13?'bud':'bloom'),e.x,e.y,
      Math.min(13,e.r*.43)*(!b.signature?1:u<.13?.85-2*u:Math.min(1,.34+u*2.5)));
  if(b.classId==='beam'&&e.kind==='beamcharge'&&b.charge&&radius(e.beamR)&&u<.3)
    return stamp(c,load(b,'pulse'),e.x,e.y,Math.min(8,e.beamR));
  if(b.classId==='portal'&&e.kind==='portal'&&Number.isFinite(e.fromX)&&Number.isFinite(e.fromY)){
    const portal=load(b,'portal');
    if(!stamp(c,portal,e.fromX,e.fromY,10+u*11))return false;
    stamp(c,portal,e.x,e.y,16-u*5);
    return true;
  }
  return false;
}
