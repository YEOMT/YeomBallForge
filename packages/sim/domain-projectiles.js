import {domainContains} from '../content/domain-geometry.js';
import {requestHeroSpawn,reflectOwnership,interactionAllowed,sweptCircleCapsuleTOI,isMotionFrozen} from './hero-contracts.js';

// Domain mechanics that alter real, existing projectiles. They never manufacture
// an impact from a shot, a warning, a missed attack or a cosmetic event.
const PROFILES=new Set(['prism','crystal','fuse_bomber','photon_disc','volt_yoyo']);
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const active=(a,b)=>!a.done&&b?.alive&&b.hp>0&&b.domainState?.status==='active'&&a.tick<b.domainState.endsAt;
const allowed=(a,b,p=b)=>active(a,b)&&domainContains(a.domain,b,p);
const root=o=>o.rootAttackId??o.id;
function note(a,b,c,type,extra={}){c.emit(a,type,b.domainState.id,b,null,b.x,b.y,{domainId:b.domainState.id,rootAttackId:b.awakeningState.root,...extra});}
function rotate(o,turn){const speed=Math.hypot(o.vx,o.vy),angle=Math.atan2(o.vy,o.vx)+turn;o.vx=Math.cos(angle)*speed;o.vy=Math.sin(angle)*speed;}
function tag(a,b,o){
  o.domainBase??={r:o.r,power:o.power,push:o.push,maxTargets:o.maxTargets,budgetIds:[...(o.budgetIds??[])],awakeningId:o.awakeningId};
  o.budgetIds=[...new Set([...(o.budgetIds??[]),b.awakeningState.root])];
}
function recordAction(a,b,key){
  const d=b.domainState;d.projectileRoots??=[];
  if(d.projectileRoots.includes(key))return true;
  if(d.actions>=3)return false;
  d.actions++;d.projectileRoots.push(key);return true;
}
function guide(a,b,c){
  const d=b.domainState;if(d.projectileGuide)return d.projectileGuide;
  const theta=b.heading,anchor=d.anchor??b,cx=anchor.x+Math.cos(theta)*38,cy=anchor.y+Math.sin(theta)*38;
  d.projectileGuide={x:cx-Math.sin(theta)*56,y:cy+Math.cos(theta)*56,x2:cx+Math.sin(theta)*56,y2:cy-Math.cos(theta)*56,r:1.5,shape:'line',angle:theta};
  note(a,b,c,'domain-action',{...d.projectileGuide,action:'warning',duration:d.endsAt-a.tick,guide:true});return d.projectileGuide;
}
function crossed(o,g){
  const next={x:o.x+o.vx/60,y:o.y+o.vy/60};
  if(Math.hypot(o.vx,o.vy)<1e-8)return null;
  const t=sweptCircleCapsuleTOI(o,next,g,o.r??0);
  return t<=1?{x:o.x+(next.x-o.x)*t,y:o.y+(next.y-o.y)*t}:null;
}

function prismBefore(a,b,o,c){
  if(o.kind!=='prism'||o.domainRefracted||o.reflected||o.derived||o.creatorId!==b.id)return;
  const g=guide(a,b,c),point=crossed(o,g);if(!point||!allowed(a,b,point)||!recordAction(a,b,root(o)))return;
  // The three original rays keep their count, speed and root. A shared hit set
  // prevents the fanned rays from charging one target repeatedly for one root.
  const d=b.domainState;d.prismHits??=new Map();let shared=d.prismHits.get(root(o));
  if(!shared){shared=new Set();d.prismHits.set(root(o),shared);}
  for(const id of o.hit??[])shared.add(id);o.hit=shared;
  const incoming=delta(Math.atan2(o.vy,o.vx),g.angle),branch=incoming<-.055?-1:incoming>.055?1:0;
  const turn=d.grade>=19?[-.23,.07,.23][branch+1]:.12;
  rotate(o,turn);o.domainRefracted=true;tag(a,b,o);
  note(a,b,c,'domain-deflect',{objectId:o.id,rootAttackId:root(o),x:point.x,y:point.y,turnAngle:turn,branch});
}

function crystalSignal(a,b,e,c){
  const d=b.domainState;
  if(e.type!=='block'||e.kind!=='crystal'||!(e.blocked>0)||e.procDepth>0||e.domainId||!allowed(a,b,e)||d.actions>=3||d.crystalPending||a.tick<d.nextAction||d.projectileRoots?.includes(e.rootAttackId))return;
  const normal=Number.isFinite(e.nx)?Math.atan2(e.ny,e.nx):b.heading;
  const x=e.x,y=e.y,half=18,shape={x:x-Math.sin(normal)*half,y:y+Math.cos(normal)*half,x2:x+Math.sin(normal)*half,y2:y-Math.cos(normal)*half,r:2,shape:'line',angle:normal};
  d.crystalPending=true;
  const accepted=requestHeroSpawn(a,b,{key:'domain-crystal-'+e.rootAttackId,kind:'field',count:1,commit:()=>{
    d.crystalPending=false;if(!allowed(a,b,shape)||!recordAction(a,b,e.rootAttackId))return [];
    d.nextAction=a.tick+120;
    const o={...shape,kind:'domain-crystal',domainProjectileField:true,domainId:d.id,owner:b,creatorId:b.id,damageOwnerId:b.id,field:true,born:a.tick,readyAt:a.tick+18,expires:Math.min(d.endsAt,a.tick+108),warning:true,used:false,rootAttackId:b.awakeningState.root+':crystal:'+d.actions,causalRootId:e.rootAttackId};
    note(a,b,c,'domain-action',{...shape,action:'warning',duration:18,rootAttackId:o.rootAttackId});return [o];
  },onResult:r=>{if(!r.ok)d.crystalPending=false;}});
  if(!accepted)d.crystalPending=false;
}
function crystalBefore(a,o,c){
  if(o.field||!interactionAllowed('reflect',o))return;
  const end={x:o.x+(o.vx??0)/60,y:o.y+(o.vy??0)/60};
  const mirrors=a.objects.filter(m=>m.domainProjectileField&&m.kind==='domain-crystal'&&!m.used&&!m.cancelled&&a.tick>=m.readyAt&&a.tick<m.expires&&m.owner!==o.owner&&allowed(a,m.owner,m))
    .map(m=>({m,t:sweptCircleCapsuleTOI(o,end,m,o.r??0)})).filter(x=>x.t<=1).sort((p,q)=>p.t-q.t||String(p.m.id).localeCompare(String(q.m.id)));
  for(const {m,t} of mirrors){
    const b=m.owner,point={x:o.x+(end.x-o.x)*t,y:o.y+(end.y-o.y)*t};if(!allowed(a,b,point))continue;
    // A mirror behind a body or weapon part cannot steal an earlier contact.
    const earlier=[...a.balls.filter(q=>q.alive&&q!==o.owner&&q.hero?.phase!=='burrow'),...(a.heroProxies??[]).filter(p=>p.active&&p.hp>0&&p.owner!==o.owner)]
      .some(q=>sweptCircleCapsuleTOI(o,end,q,o.r??0)<t-1e-8);
    if(earlier)return;
    const nx=Math.cos(m.angle),ny=Math.sin(m.angle),dot=o.vx*nx+o.vy*ny;
    if(Math.abs(dot)<1e-8||!reflectOwnership(o,b))continue;
    tag(a,b,o);o.vx-=2*dot*nx;o.vy-=2*dot*ny;o.x=point.x+Math.sign(-dot)*nx*.05;o.y=point.y+Math.sign(-dot)*ny*.05;
    m.used=true;m.expires=a.tick+1;
    if(b.domainState.grade>=19){
      // Reuse this already admitted field for one narrow, warned shard fan.
      // Its damage retains the reflected attack's entire budget ancestry.
      m.fan={x:point.x,y:point.y,angle:Math.atan2(o.vy,o.vx),r:52,halfAngle:.14,at:a.tick+18,root:root(o),budgetIds:[...o.budgetIds]};m.expires=Math.min(b.domainState.endsAt,a.tick+19);
      note(a,b,c,'domain-action',{...m.fan,shape:'sector',action:'warning',duration:18,rootAttackId:root(o),budgetIds:undefined});
    }
    note(a,b,c,'domain-reflect',{objectId:o.id,creatorId:o.creatorId,damageOwnerId:o.damageOwnerId,rootAttackId:root(o),causalRootId:m.causalRootId,x:point.x,y:point.y,angle:Math.atan2(o.vy,o.vx)});break;
  }
}

function fuseBefore(a,b,o,c){
  if(o.kind!=='hero-bomb'||o.creatorId!==b.id||o.domainFuseSeen||o.phase==='spent'||a.tick<o.launchAt)return;
  const g=guide(a,b,c),point=crossed(o,g);if(!point||!allowed(a,b,point)||!recordAction(a,b,root(o)))return;
  o.domainFuseSeen=true;
  // Existing bombs, fuse, self-damage and chain provenance remain authoritative.
  // Lv19 announces an ordered pair instead of detonating the pair simultaneously.
  const candidates=a.objects.filter(p=>p.kind==='hero-bomb'&&p.owner===b&&p.creatorId===b.id&&!p.retired&&!p.cancelled&&p.phase!=='spent'&&allowed(a,b,p)&&!p.domainFusePlan)
    .sort((p,q)=>(p===o?-1:q===o?1:Math.hypot(p.x-o.x,p.y-o.y)-Math.hypot(q.x-o.x,q.y-o.y))||String(p.id).localeCompare(String(q.id)))
    .slice(0,b.domainState.grade>=19?2:1);
  for(let i=0;i<candidates.length;i++){
    const p=candidates[i],at=a.tick+30+i*12;
    // A nearly expired bomb is left entirely ordinary. Domain never postpones
    // its natural fuse and never hides an early explosion behind a later cue.
    if(p.fuseAt<=at||p.expires<=at)continue;
    p.domainFusePlan={at,root:root(o),domainRoot:b.awakeningState.root,order:i,ownerId:b.id};
    note(a,b,c,'domain-action',{action:'warning',shape:'circle',x:p.x,y:p.y,r:b.r*3,duration:at-a.tick,objectId:p.id,rootAttackId:root(p),causalRootId:root(o),fuseOrder:i});
  }
}

export function domainProjectileBefore(a,o,c){
  if(o.cancelled||o.retired||o.field||isMotionFrozen(a,o))return;
  crystalBefore(a,o,c);
  const b=o.owner;if(!allowed(a,b,o))return;
  if(b.classId==='prism')prismBefore(a,b,o,c);
  if(b.classId==='fuse_bomber')fuseBefore(a,b,o,c);
}
export function domainProjectileSignal(a,b,e,c){
  if(!PROFILES.has(b?.classId))return false;
  if(b.classId==='crystal')crystalSignal(a,b,e,c);
  if(b.classId==='volt_yoyo'&&e.type==='hit'&&e.kind==='volt_yoyo'&&e.damage>0&&e.targetId!==b.id&&b.hero.effectiveTipRoot===e.rootAttackId&&b.hero.root===e.rootAttackId&&allowed(a,b,e)&&allowed(a,b,a.index.get(e.targetId))){
    const y=b.domainState.yoyo;if(y?.root===e.rootAttackId&&!y.hit){y.hit=true;note(a,b,c,'domain-recovery-ready',{rootAttackId:e.rootAttackId,objectId:b.id+':yoyo',duration:Math.max(0,b.hero.until-a.tick)});}
  }
  return true;
}
export function domainProjectileTick(a,c){
  for(const b of a.balls){
    if(active(a,b)&&['prism','fuse_bomber'].includes(b.classId))guide(a,b,c);
    if(!active(a,b)&&b.domainState?.yoyo)b.domainState.yoyo=null;
  }
  for(const o of a.objects){
    if(o.domainProjectileField){
      if(!allowed(a,o.owner,o)||a.tick>=o.expires)o.cancelled=true;else o.warning=a.tick<o.readyAt;
      const f=o.fan;
      if(f&&!o.cancelled&&a.tick>=f.at){
        const b=o.owner;let affected=0;
        for(const q of a.balls.filter(q=>q!==b&&q.alive&&q.hp>0).sort((p,q)=>p.tie-q.tie)){
          if(affected>=3)break;
          if(!allowed(a,b,q)||Math.hypot(q.x-f.x,q.y-f.y)>f.r+q.r||Math.abs(delta(Math.atan2(q.y-f.y,q.x-f.x),f.angle))>f.halfAngle)continue;
          c.hit(a,b,q,'domain-crystal-shards',.18,f,{reactive:true,procDepth:1,push:0,domainId:b.domainState.id,domainSource:f,attackId:f.root,heroBudgetIds:f.budgetIds,reasonTags:['domain','reflection']});affected++;
        }
        note(a,b,c,'domain-action',{...f,shape:'sector',action:'resolve',duration:12,affected,rootAttackId:f.root,budgetIds:undefined});o.fan=null;o.cancelled=true;
      }
    }
    const plan=o.domainFusePlan;if(!plan)continue;
    const b=a.index.get(plan.ownerId);
    if(!allowed(a,b,o)||o.cancelled||o.retired||o.phase==='spent'){delete o.domainFusePlan;continue;}
    if(a.tick>=plan.at){
      if(o.phase==='armed'&&o.owner===b){o.fuseAt=Math.min(o.fuseAt,a.tick);tag(a,b,o);note(a,b,c,'domain-action',{action:'resolve',objectId:o.id,rootAttackId:root(o),causalRootId:plan.root,shape:'circle',x:o.x,y:o.y,r:b.r*3,duration:12,fuseOrder:plan.order});}
      delete o.domainFusePlan;
    }
  }
  a.objects=a.objects.filter(o=>!o.domainProjectileField||!o.cancelled);
}

// Called at the actual wall-bounce, after the normal physical reflection.
export function domainDiscBounce(a,o,c){
  const b=o.owner;if(b?.classId!=='photon_disc'||o.kind!=='hero-disc'||o.creatorId!==b.id||o.returning||o.waypoints||o.domainDiscBent||!(o.bounces>0)||!allowed(a,b,o)||!recordAction(a,b,root(o)))return;
  o.domainDiscBent=true;tag(a,b,o);
  const normal=Math.atan2(o.vy,o.vx),home=Math.atan2(b.y-o.y,b.x-o.x),turn=clamp(delta(home,normal),b.domainState.grade>=19?-.26:-.12,b.domainState.grade>=19?.26:.12);
  rotate(o,turn);note(a,b,c,'domain-deflect',{objectId:o.id,rootAttackId:root(o),x:o.x,y:o.y,turnAngle:turn,returnPath:true});
}

export function domainYoyoGeometry(a,b,{length,theta},c){
  const s=b.hero,d=b.domainState,ordinary={x:clamp(b.x+Math.cos(theta)*length,a.inset+6,a.width-a.inset-6),y:clamp(b.y+Math.sin(theta)*length,a.inset+6,a.height-a.inset-6)};
  if(b.classId!=='volt_yoyo'||!['extend','retract'].includes(s?.phase)||!allowed(a,b))return ordinary;
  if(!d.yoyo||d.yoyo.root!==s.root){
    if(s.phase!=='extend'||!recordAction(a,b,s.root))return ordinary;
    d.yoyo={root:s.root,anchor:{x:b.x,y:b.y},angle:s.aim,hit:false};
    note(a,b,c,'domain-action',{action:'warning',shape:'line',x:b.x,y:b.y,x2:b.x+Math.cos(s.aim)*65,y2:b.y+Math.sin(s.aim)*65,r:2,duration:48,rootAttackId:s.root,guide:true});
  }
  const y=d.yoyo,curve=d.grade>=19&&y.hit&&s.phase==='retract'?.28*Math.sin(clamp(length/65,0,1)*Math.PI):0;
  const point={x:y.anchor.x+Math.cos(y.angle+curve)*length,y:y.anchor.y+Math.sin(y.angle+curve)*length};
  if(!allowed(a,b,point))return ordinary;
  return {...point,domainId:d.id,heroBudgetIds:[b.awakeningState.root],domainSource:point,domainNormal:{shape:'circle',...ordinary,r:20,usesTargetRadius:false,power:.7*(b.trait?.id==='quick_return'?.85:1),push:60,budgetIds:d.signatureRunning?[b.awakeningState.root]:[],awakeningId:d.signatureRunning?b.awakeningState.id:undefined}};
}
export function domainYoyoRetractTicks(a,b,base){
  const y=b.domainState?.yoyo;
  return allowed(a,b)&&b.domainState.grade>=19&&y?.root===b.hero.root&&y.hit?Math.max(18,base-6):base;
}
export function domainBombChainAt(a,bomb,ordinaryAt){
  const plan=bomb.domainFusePlan,b=plan&&a.index.get(plan.ownerId);
  return plan&&allowed(a,b,bomb)?Math.max(ordinaryAt,plan.at):ordinaryAt;
}
