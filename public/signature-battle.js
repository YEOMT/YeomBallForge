import {four323} from './parts323.js';
// Canvas projections of the public frame only. This module never schedules
// spawns, predicts hits, or consults the student's current inventory.
import {SIGNATURE_CLASSES,SIGNATURE_ARCHIVE,signaturePick,signatureName} from './packages/content/signature-v3.js';
import {progress318} from './packages/content/specialization318.js';
import {partImage,resolveBallVisual} from './visual-assets.js';
import {ULTIMATE_RULES} from './packages/sim/signature-finishers.js';
import {signatureStyle} from './signature-feedback.js';
import {drawCrest,ray,disc,foldBoundary,orbitField} from './signature-ink.js';
import {DOMAIN_TIMING} from './packages/sim/signature-domains.js';
import {auraArt,zoneArt,hiddenPart} from './awakened-visuals.js';
import {five321} from './parts321.js';

const turn=Math.PI*2;
const ink=b=>b.abilityRevision>=5&&b.classId==='muhahan'?'#13639a':
  b.abilityRevision>=5&&b.classId==='gravity'?'#593a78':(SIGNATURE_CLASSES[b.classId]??SIGNATURE_ARCHIVE[b.classId])?.c||'#385379';
const glow=b=>b.abilityRevision>=5&&b.classId==='muhahan'?'#48e7ff':
  b.abilityRevision>=5&&b.classId==='gravity'?'#ffc866':resolveBallVisual(b).accent||'#b0daf8';
function ring(c,r,color,width=1){
  c.beginPath();c.arc(0,0,r,0,turn);c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function path(c,x,y,x2,y2,color,width=1){
  c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function clip(c,z){
  c.beginPath();c.rect(z.left,z.top??0,z.right-z.left,z.bottom-(z.top??0));c.clip();
}
export function signatureLabel(b,tick,refined=false){
  const s=b.signature;
  if(!s)return '';
  const domain=signaturePick(b.classId,'domain',s.awakeningPick);
  const final=signaturePick(b.classId,20,s.augmentPicks?.[20]);
  if(['sig_pure_basic','sig_rebound'].includes(b.classId)){
    if(final&&b.level>=19){
      if(b.classId==='sig_pure_basic'&&b.abilityRevision>=24)
        return final.name+' · '+(b.superArmor?.active&&tick<b.superArmor.untilTick?'슈퍼아머':'빈틈');
      return '초월(상시) · '+final.name;
    }
    if(domain&&b.level>=15)return '각성(상시) · '+domain.name;
    if(b.classId==='sig_rebound'&&b.four)return '열기 '+b.four.heat+'/'+b.four.max+' · 벽 반사';
    return '패시브 · 고유 공격 없음';
  }
  if(final&&b.classId.startsWith('sig_')&&s.ultimateAt!=null){
    if(tick<s.castUntil)return '초월 준비 · '+final.name;
    if(s.charged)return '초월 대기 · '+final.name;
    if(s.releasedAt>=s.ultimateAt&&tick-s.releasedAt<48)return '초월 발동 · '+final.name;
  }else if(final&&s.ultimateAt!=null&&tick<=s.castUntil){
    const preparing=tick<s.ultimateAt+ULTIMATE_RULES.windup;
    return (preparing?'초월 준비 · ':'초월 발동 · ')+(refined?signatureStyle(final.id)?.move:final.name);
  }
  if(domain&&s.status==='warning')return '각성 준비 · '+domain.name;
  if(domain&&s.zone)return domain.name+' · '+((s.zone.until-tick)/60).toFixed(1)+'초';
  const levels=Object.keys(s.augmentPicks||{}),last=levels.at(-1);
  const pick=signaturePick(b.classId,last,s.augmentPicks?.[last]);
  if(pick&&!final&&pick.classId.startsWith('sig_'))return pick.name;
  if(refined&&pick)return (final?'초월 · ':pick.name+' · ')+(signatureStyle(pick.id)?.contactLabel||pick.summary);
  return final?'초월 · '+final.name:pick?pick.name+' · '+pick.summary:'';
}
// Recorded names belong to the match, even after a new name table ships.
export function combatName(b){
  return b.ballName||(b.signature?signatureName(b.classId,b.level):null);
}
export function loadoutLabel(b,width=Infinity){
  const label=abilityLabel(b,width),bulk=b.signature?.finalBulkPick;
  return label&&bulk&&b.prestige===3?label+(width<195?' 체':' · 체급 ')+bulk.toUpperCase():label;
}
function abilityLabel(b,width){
  const s=b.signature,c=SIGNATURE_CLASSES[b.classId]??SIGNATURE_ARCHIVE[b.classId];
  if(!s||!c)return '';
  const picks=s.augmentPicks||{};
  const passive=['sig_pure_basic','sig_rebound'].includes(b.classId);
  const lane=b.abilityRevision>=25&&progress318(picks).focus?.toUpperCase();
  const line=lane?lane+' 특화':Object.keys(picks).filter(k=>k<20).map(k=>picks[k]).join('').toUpperCase();
  const zone=s.awakeningPick?.toUpperCase(),final=picks[20]?.toUpperCase();
  if(width<195){
    // An inset replay can be narrower than the student arena. Keep the
    // core choice, domain and finisher visible even with the longest name.
    const key=picks[15]?15:picks[9]?9:Object.keys(picks).filter(k=>k<20).at(-1);
    const milestone=lane?lane+'특화':key?key+picks[key].toUpperCase():'';
    const tiny=width<126;
    return [milestone,zone?(tiny?'각':passive?'각성':'영역')+zone:'',final?(tiny?'초':'초월')+final:''].filter(Boolean).join(' ');
  }
  if(passive)return [line,zone?'각성(상시) '+zone:'',final?(b.classId==='sig_pure_basic'&&b.abilityRevision>=24?'초월(6초 주기) ':'초월(상시) ')+final:''].filter(Boolean).join(' · ');
  return [line,zone?'영역 '+zone:'',final?'초월 '+final:''].filter(Boolean).join(' · ');
}
// Gradients are defined in local drawing units. Keep only the last
// gradient per half and caster, even when replaying many different builds.
const paints=new WeakMap();
function paint(c,slot,key,build){
  let slots=paints.get(c);
  if(!slots){slots=new Map();paints.set(c,slots);}
  let cached=slots.get(slot);
  if(cached?.key!==key){
    cached={key,gradient:build()};slots.set(slot,cached);
  }
  return cached.gradient;
}
export function drawSignatureGround(c,f,options){
  for(const b of f.balls){
    const s=b.signature,z=s?.zone;
    if(!z||['sig_pure_basic','sig_rebound'].includes(b.classId))continue;
    const col=ink(b),width=z.right-z.left,top=z.top??0,height=z.bottom-top,clock=options.reduced?0:f.tick;
    c.save();clip(c,z);
    if(f.mode==='duo')c.globalAlpha*=.65;
    c.fillStyle=paint(c,b.slot??(z.left?'right':'left'),col+'-'+z.left+'-'+z.right,()=>{
      const grad=c.createLinearGradient(z.left,0,z.right,0);
      grad.addColorStop(0,col+'23');grad.addColorStop(.5,col+'09');grad.addColorStop(1,col+'23');
      return grad;
    });
    c.save();c.globalAlpha*=.8*Math.min(1,(options.adornment??1)/.85);
    c.fillRect(z.left,top,width,height);c.restore();
    if(f.mode!=='duo'){
      c.fillStyle=col;c.fillRect(z.left,top,width,1.8);c.fillRect(z.left,z.bottom-1.8,width,1.8);
    }
    c.translate(z.x,z.y);
    if(f.abilityRevision>=2){
      // The expansion into a vacated half keeps the original clock.
      const opening=!options.reduced&&f.tick-(z.until-DOMAIN_TIMING.duration)<21;
      if(options.effects!==false||(five321.has(b.classId)||four323.has(b.classId)))zoneArt(c,b,width,height,clock,options,opening);
      drawCrest(c,b,width,height,col,opening,options.adornment);
    }else if(!options.low){
      c.rotate(clock*.002);
      if(s.awakeningPick==='a'){
        c.setLineDash([8,4,1,4]);ring(c,width*.36,col+'38',1.5);
        for(let i=0;i<6;i++){c.rotate(turn/6);path(c,-9,-width*.32,9,-width*.32,col+'40',1);}
      }else{
        for(let i=0;i<4;i++){
          c.rotate(turn/4);
          path(c,0,-width*.37,width*.37,0,col+'40');
          path(c,0,-width*.28,width*.28,0,col+'24',2);
        }
      }
    }
    c.restore();
    if(z.left>0&&!b.teamId){
      path(c,z.left,0,z.left,z.bottom,'#b1c8d9b8',1.8);
      c.save();c.setLineDash([5,3]);path(c,z.left,0,z.left,z.bottom,'#142439bf',.8);c.restore();
    }
  }
}

export function drawSignatureAura(c,b,tick,options,refined=false){
  const s=b.signature;
  if(!s||b.level<4||['sig_pure_basic','sig_rebound'].includes(b.classId))return;
  const r=b.r,bright=glow(b),col=ink(b),angle=options.reduced?0:tick*.023;
  if(options.effects===false)return;
  c.save();
  auraArt(c,b,tick,options);
  if(refined&&s.status==='warning'){
    // During warmup the arena ownership can still change. Mark the caster,
    // not a predicted zone.
    c.setLineDash(s.awakeningPick==='a'?[6,3]:[1.5,2.5]);
    ring(c,r+7,col,1.55);c.setLineDash([]);
  }
  if(s.shield>.1)ring(c,r+4,'#097da6',1.1);
  if(s.status==='active'||b.level===19){
    const wide=(b.level===19?10:6)*.79;
    c.save();c.globalAlpha*=Math.min(.88,options.adornment??1);
    c.fillStyle=paint(c,b.classId,bright+col+r+'/'+wide,()=>{
      const g=c.createRadialGradient(0,0,r,0,0,r+wide);
      g.addColorStop(0,bright+'af');g.addColorStop(1,col+'00');return g;
    });
    c.fillRect(-r-wide,-r-wide,(r+wide)*2,(r+wide)*2);c.restore();
  }
  c.rotate(angle);
  c.setLineDash(b.level<9?[4,8]:[10,2,2,2]);
  ring(c,r+1.35,b.level===19?'#975613':col,1);
  if(b.level>=15){
    c.setLineDash([]);
    const count=b.level===19?5:s.awakeningPick==='a'?3:4;
    c.beginPath();
    for(let i=0;i<count;i++){
      c.rotate(turn/count);
      c.moveTo(0,-r-5);c.lineTo(1.65,-r-2);c.lineTo(-1.65,-r-2);c.closePath();
    }
    c.fillStyle=b.level===19?'#ffca53':bright;c.fill();c.strokeStyle='#152340';c.lineWidth=.48;c.stroke();
  }
  // Charge belongs to the caster. Target geometry is rendered separately
  // only for objects that actually exist on the server.
  const elapsed=tick-s.ultimateAt;
  if(b.abilityRevision>=9&&b.classId.startsWith('sig_')&&s.ultimateId&&s.releasedAt!=null){
    const age=tick-s.releasedAt;
    if(age>=0&&age<19){
      const t=age/19,n={a:3,b:4,c:6}[s.augmentPicks[20]]||3;
      c.save();c.setLineDash([]);c.globalAlpha*=1-t;
      for(let i=0;i<n;i++){
        c.rotate(turn/n);
        const radius=r+3+(options.reduced?1:10*t);
        path(c,radius,-3,radius+4,0,'#ffe797',1.75);
        path(c,radius,3,radius+4,0,bright,1.75);
      }
      c.restore();
    }
  }
  if(b.abilityRevision>=10&&s.ultimateId&&s.charged){
    // Static marks persist only on a confirmed server charge. Waiting for
    // contact is not another windup and must not signal an imminent hit.
    c.setLineDash([]);
    for(let i=0;i<4;i++){
      c.rotate(turn/4);
      path(c,r+1,0,r+4,0,'#482854',2.5);
      path(c,r+1,0,r+4,0,'#ffe898',1.4);
    }
  }else if(s.ultimateId&&elapsed>=0&&elapsed<ULTIMATE_RULES.windup){
    const k=options.reduced?1:elapsed/ULTIMATE_RULES.windup;
    const reach=r+7+8*(1-k);
    c.setLineDash([]);
    ring(c,reach,'#482854',1.9);ring(c,reach,'#ffe898',1.05);
    c.rotate(-angle-1.57);
    c.beginPath();c.arc(0,0,r+5,0,turn*k);
    c.strokeStyle=col;c.lineWidth=2.4;c.stroke();
    for(let i=0;i<4;i++){
      c.rotate(turn/4);
      path(c,reach+1,0,reach+5,0,'#743b17',1.5);
    }
  }
  c.restore();
}
export function drawSignatureObject(c,o,b,tick,options,refined=false){
  if(!b||tick>=o.expires||o.domainId&&!b.signature?.zone)return;
  const col=ink(b),light=glow(b),warning=tick<o.readyAt,final=o.priority===3;
  const motion=options.low||options.reduced?0:tick;
  c.save();
  if(o.domainId)clip(c,b.signature.zone);
  c.translate(o.x,o.y);
  const r=o.r;
  const style=refined&&signatureStyle(o.abilityId);
  if(style){
    const cheap=options.low||options.reduced;
    const expanded=b.abilityRevision>=3&&['muhahan','gomu_pirate'].includes(b.classId);
    if(b.abilityRevision>=5&&b.classId==='muhahan'){
      foldBoundary(c,o,warning,motion);
      c.restore();return;
    }
    if(Number.isFinite(o.x2)&&Number.isFinite(o.y2)){
      c.save();ray(c,o,style,col,!warning,motion,cheap);c.restore();
    }else{
      if(b.abilityRevision>=5&&b.classId==='gravity')orbitField(c,o,warning,motion);
      else disc(c,o,style,col,!warning,motion,cheap);
      const img=!expanded&&o.part&&partImage(b,o.part);
      if(img&&(!warning||o.kind==='drop'||o.kind==='sky-hammer'||o.kind==='fruit')){
        c.rotate(['crescent','shard','ember','spark','hook','armor'].includes(o.part)?o.angle||0:0);
        const size=Math.min(r,final?32:19);
        // Fade only the overlap with the owner. A detached attacker needs its silhouette.
        if(['summoner','seed','scrap_mech'].includes(b.classId)){
          const separation=Math.hypot(o.x-b.x,o.y-b.y);
          c.globalAlpha*=separation<b.r+size*.35?.48:.96;
        }
        if(warning)c.globalAlpha=.46;
        c.drawImage(img,-size,-size,size*2,size*2);
      }else if(!warning&&r<12){
        c.beginPath();c.arc(0,0,r*.56,0,turn);c.fillStyle=col;c.fill();
        ring(c,r*.38,'#ffffffdb',.85);
      }
    }
    if(expanded&&!warning)hiddenPart(c,o,b,tick,options);
    c.restore();return;
  }
  if(Number.isFinite(o.x2)&&Number.isFinite(o.y2)){
    const dx=o.x2-o.x,dy=o.y2-o.y;
    c.lineCap='round';
    path(c,0,0,dx,dy,col+(warning?'16':final?'50':'33'),r*2);
    if(warning)c.setLineDash([5,3]);
    path(c,0,0,dx,dy,warning?col:col+'d4',warning?1.2:final?4.2:2.2);
    if(!warning)path(c,0,0,dx,dy,'#fffde7',final?1.7:.8);
    if(!options.low){
      const phase=motion?motion%24/24:.5;
      c.translate(dx*phase,dy*phase);
      c.rotate(Math.atan2(dy,dx));
      path(c,-3,-3,1,0,col,1.2);path(c,-3,3,1,0,col,1.2);
    }
  }else{
    if(warning)c.setLineDash([4,2]);
    c.beginPath();c.arc(0,0,r,0,turn);
    c.fillStyle=col+(warning?'13':r>22?'26':'64');c.fill();
    c.strokeStyle=col+(warning?'d0':'bb');c.lineWidth=final?1.55:.95;c.stroke();
    c.setLineDash([]);
    if(!warning&&r>16&&!options.low){
      c.rotate(motion*.035);
      c.setLineDash([r*.5,3]);ring(c,r*.78,light+'c0',1.1);c.setLineDash([]);
      c.rotate(-motion*.035);
    }
    if(warning){
      ring(c,Math.min(4,r*.35),col,.84);
      if(!options.reduced)ring(c,r+Math.min(o.readyAt-tick,12)*.5,col+'52',.75);
    }else{
      const img=o.part&&partImage(b,o.part);
      if(img){
        const size=Math.min(r*1.08,17);
        if(['crescent','shard','ember','spark','hook','armor'].includes(o.part))c.rotate(o.angle);
        c.drawImage(img,-size,-size,size*2,size*2);
      }else if(r<=22){
        c.beginPath();c.arc(0,0,r*.66,0,turn);c.fillStyle=col;c.fill();ring(c,r*.46,'#ffffffdb',.9);
      }
    }
  }
  c.restore();
}
