import {domainContains} from '../content/domain-geometry.js';
import {sweptCircleCapsuleTOI,isMotionFrozen} from './hero-contracts.js';

const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const allowed=(a,b,p=b)=>!a.done&&b?.alive&&b.hp>0&&b.domainState?.status==='active'&&a.tick<b.domainState.endsAt&&domainContains(a.domain,b,p);
const budgets=(b,o)=>[...new Set([...(o?.budgetIds??[]),b.awakeningState.root])];
const event=(a,b,c,api,type,kind,extra)=>api.note(a,b,c,type,kind,{domainId:b.domainState.id,awakeningId:b.awakeningState.id,...extra});
function clearBubble(a,o,c,api){const state=o.domainPop;if(!state)return;const b=o.owner;o.vx=state.vx;o.vy=state.vy;o.phase=state.phase;o.warning=state.warning;o.readyAt=state.readyAt;delete o.segments;delete o.domainPop;api.endAwake(a,b,c);}
function clearPuppet(a,o,c,api){const state=o.domainCross;if(!state)return;o.phase=state.phase;o.returning=state.returning;o.hit=state.hit;delete o.segments;delete o.waypoints;delete o.waypoint;delete o.domainCross;o.warning=false;api.endAwake(a,o.owner,c);}

// Existing HP objects are reused. No spawn, replacement, HP refund or lifetime
// extension is necessary to admit these signatures.
export function heroFinisherTimer(a,b,c,api){
 const d=b.domainState,s=b.hero;if(!d||!s)return;
 if(b.classId==='bubble_crafter'&&d.signatureAvailable&&!d.signatureUsed&&allowed(a,b)){
  const o=a.objects.find(o=>o.owner===b&&o.kind==='hero-bubble'&&o.hp>0&&!o.cancelled&&!o.destroyed&&!o.retired&&!o.domainPop&&o.expires>a.tick+18&&allowed(a,b,o));
  if(o&&d.endsAt>a.tick+18&&api.tryAwake(a,b,c,true,true)){
   o.domainPop={domainId:d.id,x:o.x,y:o.y,r:o.r+24,baseR:o.r+12,root:o.rootAttackId,vx:o.vx,vy:o.vy,phase:o.phase,warning:!!o.warning,readyAt:o.readyAt};
   // The public readyAt belongs to the fixed warning; preserve the old field
   // separately so cancellation resumes the original ordinary object.
   o.domainPop.at=a.tick+18;o.phase='pop-warning';o.warning=true;o.readyAt=a.tick+18;o.vx=o.vy=0;
   o.segments=[{x:o.x,y:o.y,x2:o.x,y2:o.y,r:o.domainPop.r}];
   event(a,b,c,api,'domain-finisher-warning','bubble-pop',{objectId:o.id,x:o.x,y:o.y,r:o.domainPop.r,duration:18,rootAttackId:o.rootAttackId});
  }
 }
 if(b.classId!=='ember_pact')return;
 if(d.signatureAvailable&&!d.signatureUsed&&(s.cost??0)>0&&b.hp/b.maxHp<=.35&&d.endsAt>a.tick+18&&allowed(a,b)&&api.tryAwake(a,b,c)){
  s.pactRelease={x:b.x,y:b.y,angle:s.aim,r:55,halfAngle:.55,at:a.tick+18,domainId:d.id,root:b.awakeningState.root+':pact-release'};
  // Ordinary self-payment starts a 90-tick contract. Preserve its remaining
  // time if active; a previously paid, expired contract can use the old T1
  // 120-tick re-entry. Only the added release gets domain provenance.
  if(s.phase!=='contract')api.phase(a,b,c,'contract',120);api.endAwake(a,b,c);
  event(a,b,c,api,'domain-finisher-warning','pact-release',{...s.pactRelease,duration:18,rootAttackId:s.pactRelease.root});
 }
 const release=s.pactRelease;if(!release)return;
 if(!allowed(a,b,release)){delete s.pactRelease;return;}
 if(a.tick<release.at)return;
 api.arc(a,b,c,{kind:'ember-pact-release',origin:release,theta:release.angle,range:release.r,half:release.halfAngle,power:1.3,push:80,attackId:release.root,awake:true,domainId:release.domainId,domainSource:release,heroBudgetIds:[b.awakeningState.root],reactive:true,heroPrimary:false});
 event(a,b,c,api,'domain-finisher-resolve','pact-release',{x:release.x,y:release.y,r:release.r,angle:release.angle,rootAttackId:release.root});delete s.pactRelease;
}

export function startPuppetCross(a,o,c,api){
 const b=o.owner,d=b.domainState;if(!d?.signatureAvailable||d.signatureUsed||!allowed(a,b)||!allowed(a,b,o)||o.hp<=0||o.cancelled||o.destroyed||!o.returning)return false;
 const thread=a.heroProxies?.find(p=>p.owner===b&&p.kind==='hero-puppet-thread'&&p.active&&p.cutAt!==a.tick);if(!thread)return false;
 const angle=b.hero.aim,ux=Math.cos(angle),uy=Math.sin(angle),vx=-uy,vy=ux,margin=o.r+19;
 const center={x:clamp(b.x+ux*38,a.inset+margin,a.width-a.inset-margin),y:clamp(b.y+uy*38,a.inset+margin,a.height-a.inset-margin)};
 const point=(along,side)=>({x:clamp(center.x+ux*along+vx*side,a.inset+o.r,a.width-a.inset-o.r),y:clamp(center.y+uy*along+vy*side,a.inset+o.r,a.height-a.inset-o.r)});
 const route=[point(-18,-18),point(18,18),point(-18,18),point(18,-18)];
 const travel=route.reduce((n,p,i)=>n+distance(i?route[i-1]:o,p),0),required=18+Math.ceil(travel/5)+2;
 if(d.endsAt<=a.tick+required||o.expires<=a.tick+required||route.some(p=>!allowed(a,b,p)))return false;
 if(!api.tryAwake(a,b,c))return false;
 o.domainCross={domainId:d.id,at:a.tick+18,root:o.rootAttackId+':domain-cross',route,index:0,hitDefenders:new Set(),phase:o.phase,returning:o.returning,hit:o.hit};
 o.hit=new Set();o.phase='cross-warning';o.warning=true;o.readyAt=a.tick+18;o.returning=false;o.waypoints=route;o.waypoint=0;
 o.segments=[{...route[0],x2:route[1].x,y2:route[1].y,r:o.r},{...route[2],x2:route[3].x,y2:route[3].y,r:o.r}];
 event(a,b,c,api,'domain-finisher-warning','puppet-cross',{objectId:o.id,segments:o.segments,duration:18,rootAttackId:o.domainCross.root});return true;
}

export function heroFinisherObject(a,o,live,c,api){
 const b=o.owner;
 if(o.domainPop){
  const p=o.domainPop;
  if(o.hp<=0||o.destroyed||o.cancelled||o.retired||a.tick>=o.expires||!allowed(a,b,p)){clearBubble(a,o,c,api);return false;}
  o.x=p.x;o.y=p.y;if(a.tick<p.at)return true;
  const ids=budgets(b,o),normal={shape:'circle',x:p.x,y:p.y,r:p.baseR,power:.7,push:90,budgetIds:o.budgetIds??[],awakeningId:o.awakeningId},defenders=new Set();
  const candidates=live.filter(q=>q!==b&&distance(q,p)<=p.r+q.r&&(allowed(a,b,q)||distance(q,p)<=p.baseR+q.r)).sort((x,y)=>distance(x,p)-distance(y,p)||x.tie-y.tie).slice(0,3);
  for(const q of candidates){defenders.add(q.id);api.entityHit(a,o,q,c,1.25,120,{domainId:p.domainId,domainSource:p,domainNormal:normal,attackId:p.root,heroBudgetIds:ids,awakeningId:b.awakeningState.id,awake:true,reactive:true,heroPrimary:false});}
  for(const part of [...a.objects,...(a.heroProxies??[])]){
   if(part===o||!part.hero||part.hp<=0||part.owner===b||!part.owner?.alive||distance(part,p)>p.r+part.r)continue;
   if(!defenders.has(part.owner.id)&&defenders.size>=3)continue;
   const inside=allowed(a,b,part);if(!inside&&distance(part,p)>p.baseR+part.r)continue;
   defenders.add(part.owner.id);api.partDamage(a,part,b,inside?1.25:.7,p.root,c,inside?ids:o.budgetIds??[],p);
  }
  event(a,b,c,api,'domain-finisher-resolve','bubble-pop',{objectId:o.id,x:p.x,y:p.y,r:p.r,rootAttackId:p.root});o.retired=true;clearBubble(a,o,c,api);return true;
 }
 if(!o.domainCross)return false;
 const x=o.domainCross;
 if(o.hp<=0||o.destroyed||o.cancelled||o.retired||a.tick>=o.expires||!allowed(a,b,o)||distance(o,b)>65+1e-6){clearPuppet(a,o,c,api);return false;}
 if(a.tick<x.at)return true;
 o.warning=false;o.phase='cross-strike';if(isMotionFrozen(a,o))return true;
 const point=x.route[x.index],prev={x:o.x,y:o.y},length=distance(o,point),travel=Math.min(5,length);
 if(length>0){o.x+=(point.x-o.x)*travel/length;o.y+=(point.y-o.y)*travel/length;}
 // Only the two diagonal passes attack. Moving to/between them is not damage.
 if(x.index===1||x.index===3){
  const contacts=[];for(const q of live)if(q!==b&&!x.hitDefenders.has(q.id)&&allowed(a,b,q)){const toi=sweptCircleCapsuleTOI(prev,o,q,o.r);if(toi<=1)contacts.push({entity:q,owner:q,toi,body:true});}
  for(const part of [...a.objects,...(a.heroProxies??[])])if(part!==o&&part.hero&&part.hp>0&&part.owner!==b&&part.owner?.alive&&!x.hitDefenders.has(part.owner.id)&&allowed(a,b,part)){const toi=sweptCircleCapsuleTOI(prev,o,part,o.r);if(toi<=1)contacts.push({entity:part,owner:part.owner,toi,body:false});}
  contacts.sort((p,q)=>p.toi-q.toi||p.owner.tie-q.owner.tie);
  for(const hit of contacts){if(x.hitDefenders.has(hit.owner.id)||x.hitDefenders.size>=3)continue;x.hitDefenders.add(hit.owner.id);const ids=budgets(b,o);
   if(hit.body)api.entityHit(a,o,hit.entity,c,1.5,120,{attackId:x.root,domainId:x.domainId,domainSource:o,heroBudgetIds:ids,awakeningId:b.awakeningState.id,awake:true,reactive:true,heroPrimary:false});
   else api.partDamage(a,hit.entity,b,1.5,x.root,c,ids,o);
  }
 }
 if(length<=5+1e-8){x.index++;o.waypoint=x.index;if(x.index>=x.route.length){event(a,b,c,api,'domain-finisher-resolve','puppet-cross',{objectId:o.id,rootAttackId:x.root,hitTargets:x.hitDefenders.size});o.retired=true;clearPuppet(a,o,c,api);}}
 return true;
}

export function pactReleaseProxy(a,b){const p=b.hero?.pactRelease;return p&&a.tick<p.at&&allowed(a,b,p)?{kind:'hero-pact-release',shape:'sector',x:p.x,y:p.y,r:p.r,angle:p.angle,halfAngle:p.halfAngle,domainId:p.domainId,warning:true,expires:p.at}:null;}
