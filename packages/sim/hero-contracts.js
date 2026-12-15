import {deniesMotion} from './unstoppable-v393.js';
// Small deterministic contracts shared by hero mechanics. No wall-clock time,
// network state or cosmetic settings may participate in authoritative decisions.
export const HERO_LIMITS = Object.freeze({field:30,projectile:120,proxy:120,fieldOwner:3,projectileOwner:6,proxyOwner:4,retryTicks:6,intentTicks:120,controlWindow:180,controlTicks:18,controlImmunity:120,swapImmunity:30});
const idOf = x => x?.owner?.id ?? x?.ownerId;
const alive = x => x && x.alive !== false && (x.hp === undefined || x.hp > 0);
const validEntity = (a,x) => !x.cancelled && !x.destroyed && (x.expires === undefined || x.expires > a.tick) && (x.hp === undefined || x.hp > 0);
function hash(s){let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;}
function state(a){return a.heroContracts??=( {pending:new Map(),swaps:[],serial:0,stats:new Map(),rejections:{},swapsResolved:0} );}
function metric(a,owner){const s=state(a);if(!s.stats.has(owner))s.stats.set(owner,{requested:0,accepted:0,rejected:0,cancelled:0,maxWait:0,acceptedByKind:{}});return s.stats.get(owner);}
function reject(a,request,reason){const s=state(a);s.rejections[reason]=(s.rejections[reason]??0)+1;metric(a,request.owner.id).rejected++;request.onResult?.({ok:false,reason,requestId:request.id});}
function orderedOwners(a){const ids=a.balls.filter(alive).map(b=>b.id).sort();if(!ids.length)return [];const offset=(hash(a.seed??a.id)+a.tick)%ids.length;return ids.slice(offset).concat(ids.slice(0,offset));}
function category(o){return o.field?'field':'projectile';}
function legacyProxyCount(b){if(!alive(b)||b.hero||!b.cl?.orbit)return 0;return b.classId==='trinity'?3:['ring','magnet'].includes(b.classId)?2:1;}
export function heroBudgetUsage(a){
  const totals={field:0,projectile:0,proxy:0},owners=new Map();
  const add=(owner,kind,n)=>{if(!owners.has(owner))owners.set(owner,{field:0,projectile:0,proxy:0});totals[kind]+=n;owners.get(owner)[kind]+=n;};
  for(const o of a.objects??[])if(validEntity(a,o))add(idOf(o),category(o),1);
  for(const p of a.heroProxies??[])if(validEntity(a,p)&&alive(p.owner??a.index?.get(p.ownerId)))add(idOf(p),'proxy',Math.max(1,p.volumes??p.colliders?.length??1));
  for(const b of a.balls)add(b.id,'proxy',legacyProxyCount(b));
  return {totals,owners};
}
// The caller reserves a whole attack (e.g. both bombs) and spends its resource
// only inside commit. Retries preserve the original intent and never re-roll it.
export function requestHeroSpawn(a,owner,request){
  const s=state(a),kind=request?.kind,count=request?.count??1,volumes=request?.volumes??count;
  if(a.done||!alive(owner))return false;
  if(!['field','projectile','proxy'].includes(kind)||!Number.isInteger(count)||count<1||count>HERO_LIMITS[kind+'Owner']||!Number.isInteger(volumes)||volumes<count||(kind==='proxy'&&volumes>HERO_LIMITS.proxyOwner)||typeof request.commit!=='function')return false;
  const existing=s.pending.get(owner.id);if(existing)return existing.key===request.key;
  const r={...request,owner,kind,count,volumes,id:`${a.id}:intent:${++s.serial}`,born:a.tick,next:a.tick,expires:a.tick+HERO_LIMITS.intentTicks,replaceIds:[...new Set(request.replaceIds??[])]};
  s.pending.set(owner.id,r);metric(a,owner.id).requested++;return true;
}
export function cancelHeroIntent(a,ownerId,reason='cancelled'){
  const s=state(a),r=s.pending.get(ownerId);if(!r)return false;s.pending.delete(ownerId);metric(a,ownerId).cancelled++;r.onResult?.({ok:false,reason,requestId:r.id});return true;
}
export function flushHeroSpawns(a){
  const s=a.heroContracts;if(!s?.pending.size)return;
  const order=orderedOwners(a),rank=new Map(order.map((id,i)=>[id,i]));
  for(const r of [...s.pending.values()]){metric(a,r.owner.id).maxWait=Math.max(metric(a,r.owner.id).maxWait,a.tick-r.born);if(a.done||!alive(r.owner))cancelHeroIntent(a,r.owner.id,a.done?'finished':'owner-dead');else if(a.tick>=r.expires){s.pending.delete(r.owner.id);reject(a,r,'expired');}}
  const initial=heroBudgetUsage(a),queue=[...s.pending.values()].filter(r=>a.tick>=r.next);
  queue.sort((x,y)=>Number((initial.owners.get(x.owner.id)?.[x.kind]??0)>0)-Number((initial.owners.get(y.owner.id)?.[y.kind]??0)>0)||(rank.get(x.owner.id)??999)-(rank.get(y.owner.id)??999));
  for(const r of queue){
    if(!s.pending.has(r.owner.id))continue;
    const usage=heroBudgetUsage(a),list=r.kind==='proxy'?(a.heroProxies??=[]):a.objects;
    const replaced=list.filter(o=>r.replaceIds.includes(o.id));
    if(replaced.some(o=>idOf(o)!==r.owner.id||(r.kind!=='proxy'&&category(o)!==r.kind))){s.pending.delete(r.owner.id);reject(a,r,'foreign-replacement');continue;}
    const old=replaced.filter(o=>validEntity(a,o)).reduce((n,o)=>n+(r.kind==='proxy'?(o.volumes??o.colliders?.length??1):1),0),needed=r.kind==='proxy'?r.volumes:r.count;
    const total=usage.totals[r.kind]-old+needed,own=(usage.owners.get(r.owner.id)?.[r.kind]??0)-old+needed;
    if(total>HERO_LIMITS[r.kind]||own>HERO_LIMITS[r.kind+'Owner']){r.next=a.tick+HERO_LIMITS.retryTicks;continue;}
    const created=r.commit({tick:a.tick,requestId:r.id});
    if(!Array.isArray(created)||created.length!==r.count||created.some(o=>!o||idOf(o)&&idOf(o)!==r.owner.id)||r.kind==='proxy'&&created.reduce((n,o)=>n+(o.volumes??o.colliders?.length??1),0)!==r.volumes){s.pending.delete(r.owner.id);reject(a,r,'invalid-commit');continue;}
    for(const o of replaced){const i=list.indexOf(o);if(i>=0)list.splice(i,1);}
    for(const o of created){o.id??=`o${++a.serial}`;o.owner??=r.owner;o.born??=a.tick;if(r.kind!=='proxy')o.field=r.kind==='field';list.push(o);}
    s.pending.delete(r.owner.id);const m=metric(a,r.owner.id);m.accepted++;m.maxWait=Math.max(m.maxWait,a.tick-r.born);m.acceptedByKind[r.kind]=(m.acceptedByKind[r.kind]??0)+1;r.onResult?.({ok:true,requestId:r.id,objects:created});
  }
  return heroBudgetUsage(a);
}
export function heroContractMetrics(a){const s=state(a);return {owners:Object.fromEntries([...s.stats].map(([id,m])=>[id,{...m,acceptedByKind:{...m.acceptedByKind}}])),rejections:{...s.rejections},pending:s.pending.size,usage:heroBudgetUsage(a).totals,swapsResolved:s.swapsResolved};}

// Freeze the movement integrator, never zero/restore velocities. New impulses
// remain in their normal bounded velocity accumulators, with no release burst.
export function applyHardControl(a,target,{duration,family='time',ownerId=null}={}){
  if(a.done||!alive(target)||!Number.isInteger(duration)||duration<=0)return 0;
  if(deniesMotion(a,target,ownerId,family))return 0;
  const s=target.heroControl??={until:-1,intervals:[],immune:{}};
  s.intervals=s.intervals.filter(x=>x.end>a.tick-HERO_LIMITS.controlWindow);
  if(s.until>a.tick||(s.immune[family]??-1)>a.tick)return 0;
  const used=s.intervals.reduce((n,x)=>n+Math.max(0,Math.min(a.tick,x.end)-Math.max(a.tick-HERO_LIMITS.controlWindow,x.start)),0);
  const granted=Math.max(0,Math.min(duration,HERO_LIMITS.controlTicks-used));if(!granted)return 0;
  s.until=a.tick+granted;s.ownerId=ownerId;s.family=family;s.intervals.push({start:a.tick,end:s.until});s.immune[family]=s.until+HERO_LIMITS.controlImmunity;return granted;
}
export const isMotionFrozen=(a,target)=>alive(target)&&(target.heroControl?.until??-1)>a.tick&&
  !deniesMotion(a,target,target.heroControl.ownerId,'active-control');

const CONTACT_PRIORITY=Object.freeze({cut:0,capture:1,reflect:2,clash:3,part:4,body:5});
// Unknown/missing tags deny by default. Ownership changes only on reflection.
export function interactionAllowed(action,entity){
  const tags=new Set(Array.isArray(entity?.tags)?entity.tags:[]);
  if(!tags.size)return false;
  const awakened=Boolean(entity.awakeningId||entity.awakeningBudgetId||entity.awakeningBudgets?.length||entity.budgetIds?.length);
  if(action==='magnet')return tags.has('metal')&&!tags.has('anchored')&&!awakened;
  if(action==='cut')return tags.has('cuttable');
  if(action==='clash')return tags.has('clashable')&&tags.has('physical');
  if(action==='reflect')return tags.has('reflectable')&&!tags.has('anchored')&&(entity.reflected??0)<1&&(entity.lineageDepth??0)<1;
  if(action==='wall')return !tags.has('anchored')&&(tags.has('reflectable')||tags.has('clashable'));
  if(action==='absorb')return tags.has('absorbable')&&(entity.reflected??0)<1&&(entity.lineageDepth??0)<1;
  if(action==='captureOrbit')return tags.has('capturable')&&!awakened&&(entity.reflected??0)<1&&(entity.lineageDepth??0)<1&&!tags.has('body')&&!tags.has('beam');
  if(action==='capture')return tags.has('capturable')&&tags.has('small')&&!awakened&&(entity.reflected??0)<1&&(entity.lineageDepth??0)<1&&!tags.has('beam')&&!tags.has('body');
  return false;
}
export function firstValidContact(candidates){return candidates.filter(c=>c.valid!==false&&Number.isFinite(c.toi)&&c.toi>=0&&c.toi<=1).sort((a,b)=>a.toi-b.toi||(CONTACT_PRIORITY[a.action]??99)-(CONTACT_PRIORITY[b.action]??99)||String(a.id).localeCompare(String(b.id)))[0]??null;}
export function reflectOwnership(entity,newOwner){if(!interactionAllowed('reflect',entity)||!alive(newOwner))return false;entity.creatorId??=idOf(entity);entity.damageOwnerId=newOwner.id;entity.owner=newOwner;entity.reflected=(entity.reflected??0)+1;entity.lineageDepth=(entity.lineageDepth??0)+1;return true;}

// Earliest contact of a moving circle with a stationary finite capsule. Work in
// the capsule's local frame: the middle strip and both round ends form its exact
// Minkowski sum. This is continuous collision, not end-position overlap.
export function sweptCircleCapsuleTOI(start,end,capsule,radius=0){
  const x2=capsule.x2??capsule.endX??capsule.x,y2=capsule.y2??capsule.endY??capsule.y;
  const r=radius+(capsule.lineR??capsule.r??0);
  if(![start.x,start.y,end.x,end.y,capsule.x,capsule.y,x2,y2,r,radius].every(Number.isFinite)||r<0||radius<0)return Infinity;
  const dx=end.x-start.x,dy=end.y-start.y,sx=x2-capsule.x,sy=y2-capsule.y,len=Math.hypot(sx,sy),eps=1e-10;
  let best=Infinity;
  const circle=(cx,cy)=>{const ox=start.x-cx,oy=start.y-cy,c=ox*ox+oy*oy-r*r;if(c<=eps){best=0;return;}const aa=dx*dx+dy*dy;if(aa<=eps)return;const bb=2*(ox*dx+oy*dy),disc=bb*bb-4*aa*c;if(disc<-eps)return;const t=(-bb-Math.sqrt(Math.max(0,disc)))/(2*aa);if(t>=-eps&&t<=1+eps)best=Math.min(best,Math.max(0,Math.min(1,t)));};
  circle(capsule.x,capsule.y);if(len<=eps)return best;circle(x2,y2);
  const ux=sx/len,uy=sy/len,ox=start.x-capsule.x,oy=start.y-capsule.y;
  const along=ox*ux+oy*uy,across=-ox*uy+oy*ux,va=dx*ux+dy*uy,vc=-dx*uy+dy*ux;
  if(along>=0&&along<=len&&Math.abs(across)<=r+eps)return 0;
  if(Math.abs(vc)>eps)for(const side of [-r,r]){const t=(side-across)/vc,q=along+t*va;if(t>=-eps&&t<=1+eps&&q>=-eps&&q<=len+eps)best=Math.min(best,Math.max(0,Math.min(1,t)));}
  return best;
}

function overlapsSolid(p,r,o){
  if(!o.solid&&o.kind!=='wallsegment')return false;
  if(Number.isFinite(o.x2??o.endX)&&Number.isFinite(o.y2??o.endY))return sweptCircleCapsuleTOI(p,p,o,r)===0;
  if(o.width&&o.height){const x=Math.max(o.x-o.width/2,Math.min(o.x+o.width/2,p.x)),y=Math.max(o.y-o.height/2,Math.min(o.y+o.height/2,p.y));return Math.hypot(p.x-x,p.y-y)<r;}
  return Math.hypot(p.x-o.x,p.y-o.y)<r+(o.r??0);
}
export function legalHeroPosition(a,entity,point,excluded=[]){
  const r=entity.r??0,inset=a.inset??0;if(!Number.isFinite(point.x)||!Number.isFinite(point.y)||point.x-r<inset||point.y-r<inset||point.x+r>a.width-inset||point.y+r>a.height-inset)return false;
  if(a.balls.some(b=>alive(b)&&b!==entity&&!excluded.includes(b)&&Math.hypot(point.x-b.x,point.y-b.y)<r+b.r))return false;
  return !(a.objects??[]).some(o=>validEntity(a,o)&&o!==entity&&overlapsSolid(point,r,o));
}
export function queueAtomicSwap(a,source,left,right,options={}){
  if(a.done||!alive(source)||!alive(left)||!alive(right)||left===right)return false;
  const s=state(a);if(s.swaps.some(x=>x.source.id===source.id))return false;
  s.swaps.push({source,left,right,options,tick:a.tick});return true;
}
export function flushAtomicSwaps(a,{isLegal=legalHeroPosition}={}){
  const s=a.heroContracts;if(!s?.swaps.length)return;
  const rank=new Map(orderedOwners(a).map((id,i)=>[id,i])),swaps=s.swaps.splice(0).sort((a,b)=>(rank.get(a.source.id)??999)-(rank.get(b.source.id)??999));
  for(const q of swaps){const {source,left,right,options}=q;let reason=null;
    if(a.done||q.tick!==a.tick||!alive(source)||!alive(left)||!alive(right))reason='inactive';
    else if(deniesMotion(a,left,source,'swap')||deniesMotion(a,right,source,'swap'))reason='super-armor';
    else if((left.relocatedUntil??-1)>a.tick||(right.relocatedUntil??-1)>a.tick||left.teleportedAt===a.tick||right.teleportedAt===a.tick)reason='immune';
    else if(Math.hypot(left.x-right.x,left.y-right.y)>(options.range??Infinity))reason='range';
    let chosen=null;const from={left:{x:left.x,y:left.y},right:{x:right.x,y:right.y}};
    if(!reason){const d=Math.min(left.r??0,right.r??0)*.35,offsets=[[0,0],[d,0],[-d,0],[0,d],[0,-d],[d,d],[-d,d],[d,-d]];
      for(const [dx,dy]of offsets){const lp={x:right.x+dx,y:right.y+dy},rp={x:left.x-dx,y:left.y-dy};if(Math.hypot(lp.x-rp.x,lp.y-rp.y)<(left.r??0)+(right.r??0))continue;if(isLegal(a,left,lp,[right])&&isLegal(a,right,rp,[left])){chosen={left:lp,right:rp};break;}}
      if(!chosen)reason='no-landing';
    }
    if(reason){options.onResult?.({ok:false,reason,from});continue;}
    for(const [key,b]of [['left',left],['right',right]]){b.x=b.px=chosen[key].x;b.y=b.py=chosen[key].y;b.teleportedAt=a.tick;b.relocatedUntil=a.tick+HERO_LIMITS.swapImmunity;}
    left.immunity?.set('body/'+right.id,a.tick+HERO_LIMITS.swapImmunity);right.immunity?.set('body/'+left.id,a.tick+HERO_LIMITS.swapImmunity);
    s.swapsResolved++;options.onResult?.({ok:true,from,to:chosen});
  }
}
