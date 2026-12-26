import {four323} from './parts323.js';
// Local paint only. The renderer never changes a frame, collider or timer.
import {effectImage,partImage} from './visual-assets.js';
import {five315} from './parts315.js';
import {five321} from './parts321.js';
const turn=Math.PI*2;
const still=opts=>opts.low||opts.reduced;

// Old recordings do not contain a per-ball art version. Annotate a display
// copy (including the last frame used by the KO scene), never the archive.
export function withArtRevision(frame){
  if(frame.rulesetId!=='signature-v3')return frame;
  return {...frame,balls:frame.balls.map(b=>({...b,abilityRevision:frame.abilityRevision??1}))};
}

function stamp(c,img,r,alpha,rotation=0){
  if(!img||!(r>0&&alpha>0))return;
  c.save();c.globalAlpha*=alpha;
  if(rotation)c.rotate(rotation);
  c.drawImage(img,-r,-r,r*2,r*2);c.restore();
}

// Called inside the authoritative ownership clip, translated to zone centre.
export function zoneArt(c,b,width,height,tick,opts,opening=false){
  if(['sig_pure_basic','sig_rebound'].includes(b.classId)||!(b.abilityRevision>=3)||!b.signature?.zone)return;
  // Their moving targets are identified by the separate live silhouettes.
  if(b.abilityRevision>=5&&['gravity','muhahan'].includes(b.classId))return;
  const side=b.signature.awakeningPick==='a'?1:-1;
  if((five321.has(b.classId)||four323.has(b.classId))){
    stamp(c,effectImage(b,'domain_symbol'),Math.min(width,height)*.47,opening?.5:.31);
    return;
  }
  stamp(c,effectImage(b,'domain_symbol'),Math.min(width*.48,height*.42)*(opening?1:.92),
    (opening?.38:(still(opts)?.15:.20)*Math.min(.85,opts.adornment??1))*(side<0?.86:1),still(opts)||b.classId==='sig_daesong'?0:side*tick*.0018);
}

export function auraArt(c,b,tick,opts){
  if(['sig_pure_basic','sig_rebound'].includes(b.classId)||!(b.abilityRevision>=3)||b.level<15||!b.signature)return;
  const s=b.signature;
  const compact=still(opts),r=b.r*1024/896;
  if(b.abilityRevision>=5&&b.classId==='muhahan'){
    c.save();c.strokeStyle='#47ddff';c.lineWidth=1.1;
    for(const sign of [-1,1]){
      const x=sign*(r+2);
      c.beginPath();c.moveTo(x-sign*4,-10);c.lineTo(x,-7);
      c.lineTo(x,7);c.lineTo(x-sign*4,10);c.stroke();
    }
    c.restore();
  }else stamp(c,effectImage(b,'aura'),(five321.has(b.classId)||four323.has(b.classId))?1.68*b.r:five315.has(b.classId)?2.1*b.r:r*166/98*.92,
    Math.min(.88,opts.adornment??1)*(s.zone ? .68:b.level===19 ? .45:.32)*(compact ? .7:1),compact?0:tick*(s.awakeningPick==='b'?-.009:.009));
  // The charge itself is not a cast. The server stores the most recent
  // release so a missed packet/seek resumes the same phase without stacking.
  const age=tick-s.releasedAt;
  if(b.level!==19||!Number.isFinite(s.releasedAt)||!s.ultimateId||!(age>=0&&age<25))return;
  const fade=Math.min(1,(25-age)/12);
  if((five321.has(b.classId)||four323.has(b.classId))){
    stamp(c,effectImage(b,'ultimate_overlay'),2.72*b.r,fade*(compact?.56:.91));
    return;
  }
  stamp(c,effectImage(b,'ultimate_overlay'),five315.has(b.classId)?2.1*b.r:r*156/98,fade*(compact ? .53:.92),
    compact||b.classId==='sig_daesong'?0:(s.augmentPicks?.[20]==='b'?-1:1)*age*.034);
}

function fist(c,b,angle,dx,dy,r,compact){
  const arm=partImage(b,'coil'),glove=partImage(b,'fist');
  const length=Math.hypot(dx,dy);
  // Keep the elastic arm out of the owner's face. A coil only bridges an
  // existing server segment or joins the caster to a detached glove.
  if(length>2&&arm){
    const thick=Math.min(12,r*.95),end=Math.max(0,length-r*.45);
    c.save();c.translate(-dx,-dy);c.rotate(angle);
    c.globalAlpha*=compact ? .76:.94;
    c.drawImage(arm,-end*19/218,-thick/2,end*256/218,thick);
    c.restore();
  }
  if(!glove)return;
  c.save();c.rotate(angle);
  if(!compact&&length>r*2){
    c.save();c.translate(-r*.57,0);
    stamp(c,glove,r*.80,.18);c.restore();
  }
  stamp(c,glove,r*1.08,1);c.restore();
}

// Called in object coordinates after its real warning/footprint was drawn.
// The caller suppresses warnings, expired objects and out-of-zone pixels.
export function hiddenPart(c,o,b,tick,opts){
  const line=Number.isFinite(o.x2)&&Number.isFinite(o.y2);
  const x=line?o.x2-o.x:0,y=line?o.y2-o.y:0;
  const compact=still(opts);
  if(b.classId==='gomu_pirate'&&o.part==='fist'){
    const dx=line?x:o.x-b.x,dy=line?y:o.y-b.y;
    const angle=Math.hypot(dx,dy)>1?Math.atan2(dy,dx):o.angle||0;
    c.save();c.translate(x,y);
    fist(c,b,angle,dx,dy,Math.min(o.r,32),compact);
    c.restore();return;
  }
  if(b.classId!=='muhahan'||!['pull','push','barrier'].includes(o.part))return;
  const part=partImage(b,o.part);
  if(!part)return;
  const inward=o.part==='pull',barrier=o.part==='barrier';
  const k=compact||barrier?1:((tick-o.readyAt)%20)/20;
  const scale=compact||barrier?1:inward?1-.32*k:.68+.32*k;
  c.save();
  if(line){
    // A line has two real endpoints. Keep the sign within the capsule.
    const t=inward?1-k:k;
    c.translate(x*t,y*t);
  }
  stamp(c,part,o.r*scale,barrier ? .74:compact ? .45:.62,
    compact||barrier?0:(inward?-1:1)*tick*.052);
  c.restore();
}

export function confirmedBurst(c,e,b,age,opts){
  if(!(b?.abilityRevision>=3)||b.classId!=='gomu_pirate'||e.type!=='hit'||
    !(e.damage>0&&e.abilityId&&age>=0&&age<154)||!Number.isFinite(e.x+e.y))return;
  const img=partImage(b,'burst');
  if(!img)return;
  const k=age/154;
  c.save();c.translate(e.x,e.y);
  stamp(c,img,b.r*(still(opts) ? .88:.65+.68*k),(1-k)*(still(opts) ? .45:.88),
    Math.atan2(e.ny||0,e.nx||0));
  c.restore();
}
