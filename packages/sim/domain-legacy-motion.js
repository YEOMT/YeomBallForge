import {deniesMotion} from './unstoppable-v393.js';
import {domainSourceAllowed} from './domains.js';
import {domainContains,domainShapeContains} from '../content/domain-geometry.js';
import {interactionAllowed} from './hero-contracts.js';

const ids=new Set(['beam','bolt','ninja','elastic','returner','pendulum','reactor','gravity','chain','titan']);
const clamp=(n,l,h)=>Math.max(l,Math.min(h,n));
const turn=(p,angle)=>{const speed=Math.hypot(p.vx,p.vy);p.vx=Math.cos(angle)*speed;p.vy=Math.sin(angle)*speed;};
const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const state=b=>(b.domainState.motion??={smallTravel:0});
const navigationAllowed=(a,b)=>b.domainState?.grade>=19&&domainSourceAllowed(a,b);
export function domainBeamRelease(a,b,ordinaryTargets,c){
  const p=b.domainState?.motion?.beamAxis;if(!p)return;
  b.domainState.motion.beamAxis=null;
  if(!domainSourceAllowed(a,b)||!domainSourceAllowed(a,b,p)||b.domainState.actions>=3)return;
  b.domainState.actions++;
  let count=0;
  for(const q of a.balls){
    if(!q.alive||q===b||ordinaryTargets.includes(q)||!domainContains(a.domain,b,q))continue;
    if(!domainShapeContains(p,q,q.r)||count>=Math.max(0,3-ordinaryTargets.length))continue;
    count++;c.hit(a,b,q,'beam',b.cl.power??1.45,p,{reactive:true,procDepth:1,domainId:b.domainState.id,domainSource:{x:p.x,y:p.y},heroBudgetIds:[b.awakeningState.root],attackId:b.awakeningState.root+':beam:'+p.at,push:75,fromX:p.x,fromY:p.y});
  }
  c.emit(a,'domain-action',b.domainState.id,b,null,p.x,p.y,{...p,domainId:b.domainState.id,rootAttackId:b.awakeningState.root+':beam:'+p.at,action:'resolve',shape:'line',duration:12});
}
export function domainBurrowTrack(a,b){
  const s=b.hero;if(!navigationAllowed(a,b)){s.domainBurrowPrevious=null;return false;}
  const previous=s.domainBurrowPrevious;
  if(previous&&previous.root===s.root&&!(b.teleportedAt>=previous.tick))s.domainBurrowTravel=Math.min(165,(s.domainBurrowTravel??0)+Math.hypot(b.x-previous.x,b.y-previous.y));
  else if(!previous||previous.root!==s.root){s.domainBurrowTravel=0;s.domainBurrowExitAim=null;}
  s.domainBurrowPrevious={x:b.x,y:b.y,tick:a.tick,root:s.root};
  return s.domainBurrowTravel>=50;
}
export function domainBurrowAim(a,b,q,c){
  const s=b.hero,earned=navigationAllowed(a,b)&&s.domainBurrowTravel>=50&&domainContains(a.domain,b,q);
  const maximum=s.stage>=2?.349:earned?.18:0;
  const wanted=Math.atan2(q.y+(earned?q.vy*.12:0)-b.y,q.x+(earned?q.vx*.12:0)-b.x);
  const result=s.aim+clamp(delta(wanted,s.aim),-maximum,maximum);
  if(earned){s.domainBurrowTravel=0;s.domainBurrowExitAim=result;note(a,b,c,'domain-burrow-exit',{angle:result,duration:16});}
  return result;
}
export function domainCueBankHit(a,h,amount,c){
  const b=h.source,o=h.heroEntity;
  if(b?.classId!=='cue_master'||amount<=0||h.kind!=='hero-cue'||!h.heroPrimary||h.reactive||!navigationAllowed(a,b)||!domainContains(a.domain,b,h.target)||o?.owner!==b||o.creatorId!==b.id||!(o.bounces>0))return;
  const s=b.hero;if(s.domainCueEarnedRoot===h.attackId)return;
  s.domainCueEarnedRoot=h.attackId;s.domainCueUntil=a.tick+180;
  note(a,b,c,'domain-cue-aim-ready',{rootAttackId:h.attackId,duration:180});
}
export function domainCueAim(a,b,target,c){
  if(b.classId!=='cue_master')return;
  const s=b.hero;s.domainCueAimApplied=false;
  if(!navigationAllowed(a,b)||!(s.domainCueUntil>=a.tick)||!target||!domainContains(a.domain,b,target))return;
  const origin=a.objects.find(o=>o.owner===b&&o.kind==='hero-cue'&&!o.cancelled&&o.hp>0)??b;
  if(!domainContains(a.domain,b,origin))return;
  const wanted=Math.atan2(target.y+target.vy*.18-origin.y,target.x+target.vx*.18-origin.x);
  // One next-shot correction, locked now. No later homing or extra cue ball.
  s.aim+=clamp(delta(wanted,s.aim),-.2618,.2618);s.domainCueUntil=-1;s.domainCueAimApplied=true;
  note(a,b,c,'domain-cue-fixed-aim',{x:origin.x,y:origin.y,angle:s.aim});
}
function note(a,b,c,kind,extra={}){c.emit(a,'domain-motion',kind,b,null,b.x,b.y,{domainId:b.domainState.id,rootAttackId:b.awakeningState.root,...extra});}

// Each change is conditional on the original weapon's physical state. No new
// targeting roll, global attack multiplier or extension of the eight-second window.
export function tickLegacyMotion(a,b,c){
  if(!ids.has(b.classId))return;const s=state(b),d=b.domainState;
  if(!domainSourceAllowed(a,b)){s.previous=null;return;}
  if(b.classId==='titan'){
    if(!b.state.large&&s.previous&&!(b.teleportedAt>=s.previous.tick))s.smallTravel=Math.min(100,s.smallTravel+Math.hypot(b.x-s.previous.x,b.y-s.previous.y));
    s.previous={x:b.x,y:b.y,tick:a.tick};
  }
  if(b.classId==='chain'&&d.grade>=19&&b.tether){
    const t=b.tether,q=t.target;
    if(q.alive&&t.until-a.tick<=3&&!t.domainReleased&&domainContains(a.domain,b,q)){
      const distance=Math.hypot(q.x-b.x,q.y-b.y);
      if(distance<=b.cl.range*1.35&&!deniesMotion(a,q,b,'chain')){const angle=Math.atan2(q.y-b.y,q.x-b.x);q.kx+=Math.cos(angle)*22;q.ky+=Math.sin(angle)*22;t.domainReleased=true;note(a,b,c,'domain-chain-release',{targetId:q.id,impulse:22});}
    }
  }
}

export function signalLegacyMotion(a,b,e,c){
  if(!ids.has(b.classId)||!domainSourceAllowed(a,b))return;
  const s=state(b),d=b.domainState;
  if(b.classId==='beam'&&e.type==='skill'&&e.kind==='beamcharge'&&d.actions<3){
    const r=(e.beamR??b.cl.beamR??9)+3,range=e.r??b.cl.range??310;
    s.beamAxis={shape:'line',x:e.x,y:e.y,x2:e.x+Math.cos(e.angle)*range,y2:e.y+Math.sin(e.angle)*range,angle:e.angle,r,range,at:a.tick};
    c.emit(a,'domain-action',d.id,b,null,e.x,e.y,{...s.beamAxis,domainId:d.id,rootAttackId:e.rootAttackId,action:'warning',shape:'line',duration:Math.max(1,b.next-a.tick)});
  }
  if(['bolt','ninja'].includes(b.classId)&&e.type==='skill'&&['dash','shadowdash'].includes(e.kind))s.dash={x:e.x,y:e.y,angle:e.angle,at:a.tick,until:b.dashUntil,turned:false};
  if(b.classId==='bolt'&&d.grade>=19&&e.type==='wall'&&s.dash&&!s.dash.turned&&a.tick<=s.dash.until){
    // One short, deterministic turn along the contacted wall; it never tracks
    // an opponent. The normal integrator still applies the 425 speed ceiling.
    const angle=Math.atan2(b.vy,b.vx),sign=(e.nx||-e.ny)*(s.dash.angle>=0?1:-1);
    turn(b,angle+sign*.32);s.dash.turned=true;b.dashUntil=Math.min(b.dashUntil,a.tick+9);
    note(a,b,c,'domain-dash-wall-turn',{angle:Math.atan2(b.vy,b.vx),duration:b.dashUntil-a.tick});
  }
  if(b.classId==='beam'&&e.type==='skill'&&e.kind==='beam'&&d.grade>=19){
    b.kx-=Math.cos(e.angle)*28;b.ky-=Math.sin(e.angle)*28;note(a,b,c,'domain-beam-recoil',{angle:e.angle,impulse:28});
  }
  if(b.classId==='elastic'&&e.type==='hit'&&e.kind==='punch'&&e.damage>0){
    const q=a.index.get(e.targetId);if(!q||!domainContains(a.domain,b,q))return;
    const angle=Math.atan2(q.y-b.y,q.x-b.x);s.punch={x:b.x,y:b.y,angle,returnedAt:a.tick+18};
    b.kx-=Math.cos(angle)*18;b.ky-=Math.sin(angle)*18;note(a,b,c,'domain-punch-recoil',{angle,impulse:18});
  }
  if(b.classId==='elastic'&&d.grade>=19&&e.type==='skill'&&e.kind==='punchcharge'&&s.punch&&a.tick>=s.punch.returnedAt){
    // A narrower, longer fixed follow-up warning is locked now, never on hit.
    if(b.state.punchAim){b.state.punchAim.domainLong=true;e.r=(b.cl.range??90)*1.12;e.halfAngle=.32;s.punch=null;note(a,b,c,'domain-punch-return-ready',{angle:e.angle,r:e.r});}
  }
  if(b.classId==='pendulum'&&e.type==='skill'&&e.kind==='swing-release'&&b.state.swing){
    const p=b.state.swing;s.release={x:b.x,y:b.y,angle:p.angle+Math.PI/2};
    if(d.grade>=19){b.kx-=Math.sin(p.angle)*34;b.ky+=Math.cos(p.angle)*34;note(a,b,c,'domain-swing-inertia',{angle:p.angle+Math.PI/2,impulse:34});}
  }
  if(b.classId==='reactor'&&e.type==='skill'&&e.kind==='salvo-fired'){
    b.kx-=Math.cos(b.aim)*14;b.ky-=Math.sin(b.aim)*14;note(a,b,c,'domain-salvo-recoil',{angle:b.aim,impulse:14});
  }
}

export function shapeLegacyMotion(a,b,e,shape){
  if(!ids.has(b.classId))return shape;const d=b.domainState,s=state(b),q=a.index.get(e.targetId);
  const angle=e.angle??(q?Math.atan2(q.y-b.y,q.x-b.x):b.aim??b.heading);
  const line=(x,y,x2,y2,r)=>({shape:'line',x,y,x2,y2,r,lineR:r,angle:Math.atan2(y2-y,x2-x)});
  if(b.classId==='beam')return line(e.x,e.y,e.endX??e.x+Math.cos(angle)*b.cl.range,e.endY??e.y+Math.sin(angle)*b.cl.range,e.r??b.cl.beamR??7);
  if(['bolt','ninja'].includes(b.classId)&&s.dash){
    const p=s.dash,lo=a.inset+b.r,dx=Math.cos(p.angle),dy=Math.sin(p.angle);
    // The warned dash line is fixed on launch, independently of a body hit.
    // Stop at the first physical wall; Lv19's later turn never retargets it.
    const travel=b.classId==='bolt'?Math.max(0,Math.min(425,Math.hypot(b.vx,b.vy))*(p.until-p.at)/60):0;
    const wallX=Math.abs(dx)<1e-8?Infinity:((dx>0?a.width-lo:lo)-p.x)/dx,wallY=Math.abs(dy)<1e-8?Infinity:((dy>0?a.height-lo:lo)-p.y)/dy;
    const reach=Math.max(0,Math.min(travel,wallX,wallY));
    const result=b.classId==='bolt'?line(p.x,p.y,p.x+dx*reach,p.y+dy*reach,6):line(p.x,p.y,e.x,e.y,5);
    if(b.classId==='ninja'&&d.grade>=19&&e.damage>0){const ux=Math.cos(p.angle),uy=Math.sin(p.angle);result.segments=[{...result},{x:e.x-uy*24,y:e.y+ux*24,x2:e.x+uy*24,y2:e.y-ux*24,r:4}];}
    return result;
  }
  if(b.classId==='elastic'&&s.punch){const p=s.punch;return line(p.x,p.y,e.x,e.y,6);}
  if(b.classId==='returner'){
    const o=a.objects.find(p=>p.owner===b&&p.returnShield&&p.rootAttackId===e.rootAttackId);
    if(o)return line(o.x,o.y,b.x,b.y,6);
  }
  if(b.classId==='pendulum'&&s.release)return line(s.release.x,s.release.y,e.x,e.y,5);
  if(b.classId==='reactor')return line(b.x,b.y,b.x-Math.cos(b.aim)*65,b.y-Math.sin(b.aim)*65,5);
  if(b.classId==='gravity'){const o=a.objects.find(p=>p.id===e.objectId);if(o)return {...shape,x:o.x,y:o.y,r:Math.min(38,o.r),shape:'circle'};}
  if(b.classId==='chain'&&q)return line(b.x,b.y,q.x,q.y,4);
  if(b.classId==='titan'){
    const charged=d.grade>=19&&s.smallTravel>=55;

    return {...shape,shape:'sector',x:b.x,y:b.y,angle,r:charged?65:48,halfAngle:charged?.4:.6,consumeSmallTravel:charged};
  }
  return shape;
}

export function objectLegacyMotion(a,o,c){
  const b=o.owner;if(!ids.has(b?.classId))return;if(!domainSourceAllowed(a,b,o)){o.domainReturnUntil=-1;return;}
  const d=b.domainState;
  if(b.classId==='reactor'&&d.grade>=19&&o.kind==='missile'&&!o.domainFocused){
    // The already warned salvo axis is fixed. Narrow each original missile,
    // preserving its speed, fuse, ownership, root and number of projectiles.
    const angle=Math.atan2(o.vy,o.vx);turn(o,b.aim+delta(angle,b.aim)*.55);o.domainFocused=true;
    note(a,b,c,'domain-salvo-focus',{objectId:o.id,angle:Math.atan2(o.vy,o.vx)});
  }
  if(b.classId==='returner'&&d.grade>=19&&o.returnShield&&o.wallReflected&&o.returning&&!o.domainReturnCorrected){
    const base=Math.atan2(b.y-o.y,b.x-o.x),t=c.nearby(a,o,100,b,1).find(q=>domainContains(a.domain,b,q));
    if(t){o.domainReturnAngle=base+clamp(delta(Math.atan2(t.y-o.y,t.x-o.x),base),-.24,.24);o.domainReturnUntil=a.tick+6;}
    o.domainReturnCorrected=true;note(a,b,c,'domain-shield-correction',{objectId:o.id,angle:o.domainReturnAngle??base,duration:t?6:0});
  }
  if(b.classId==='gravity'&&o.kind==='gravity'){
    const radius=Math.min(38,o.r),allowed=p=>domainContains(a.domain,b,p)&&Math.hypot(p.x-o.x,p.y-o.y)<=radius;
    for(const q of c.nearby(a,o,radius,b,3).filter(allowed)){
      if(deniesMotion(a,q,b,'gravity-core'))continue;
      const [nx,ny]=c.unit(o.x-q.x,o.y-q.y);q.vx+=nx*.7;q.vy+=ny*.7;
      if(d.grade>=19){const outward=-(q.kx*nx+q.ky*ny);if(outward>0){q.kx+=nx*Math.min(1.5,outward*.06);q.ky+=ny*Math.min(1.5,outward*.06);}}
    }
    for(const p of a.objects.filter(p=>!p.field&&p.owner!==b&&!p.awakeningId&&interactionAllowed('magnet',p)&&allowed(p)).slice(0,3)){
      const wanted=Math.atan2(o.y-p.y,o.x-p.x),current=Math.atan2(p.vy,p.vx);turn(p,current+clamp(delta(wanted,current),-.012,.012));
    }
    if(a.tick%30===0)note(a,b,c,'domain-gravity-core',{objectId:o.id,x:o.x,y:o.y,r:radius});
  }
}
