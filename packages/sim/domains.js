import {DOMAINS,DOMAIN_RULES as R,domainFor} from '../content/domains.js';
import {domainBounds,domainContains,domainOwnerAt,domainShapeContains,distanceToDomainSegment} from '../content/domain-geometry.js';
import {requestHeroSpawn,cancelHeroIntent,applyHardControl,interactionAllowed,sweptCircleCapsuleTOI} from './hero-contracts.js';
import {profileDomainShape,profileDomainAccepted,profileDomainTick,profileDomainSignal,profileDomainObject} from './domain-profile-actions.js';
import {tickLegacyMotion,signalLegacyMotion,shapeLegacyMotion,objectLegacyMotion} from './domain-legacy-motion.js';
import {domainProjectileBefore,domainProjectileSignal,domainProjectileTick} from './domain-projectiles.js';
import {domainHeroPartSignal} from './domain-hero-parts.js';
import {reconcileDomainSlows,reconcileDomainBody} from './domain-control.js';
import {restoreDomainObject} from './domain-restoration.js';
export {domainPolygon,domainOwnerAt} from '../content/domain-geometry.js';
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const live=b=>b?.alive&&b.hp>0;
const note=(a,b,c,type,extra={})=>c.emit(a,type,b.domainState.id,b,null,b.x,b.y,{domainId:b.domainState.id,awakeningId:b.awakeningState.id,rootAttackId:b.awakeningState.root,...extra});
export function configureDomains(a){
  const sides=[...a.balls].sort((p,q)=>p.x-q.x||p.tie-q.tie);
  for(const b of a.balls){const def=domainFor(b);b.domainState={id:def?.domainId??null,grade:b.level+1,status:def?'charging':'locked',bonus:0,lastBonus:-30,seen:[],actions:0,nextAction:0,signatureAvailable:false,signatureRunning:false,signatureUsed:false,side:sides.indexOf(b)===0?'left':'right',rank:b.tie,anchor:null,startTick:-1,endsAt:-1,warningAt:-1,owned:false,defense:0,control:0,healing:0,contacts:0};Object.assign(b.awakeningState,{domainId:def?.domainId??null,name:def?.name??'',status:def?'charging':'locked',ready:false,used:false,reason:def?'생존 시간과 실제 고유 행동으로 충전':'Lv.18 합법 폼 필요'});}
  a.domain={revision:0,mode:a.mode,bounds:domainBounds(a),regions:[]};a.domainKey='';
}
export function domainActive(a,b){return live(b)&&b.domainState?.status==='active'&&a.tick<b.domainState.endsAt&&!a.done;}
export function domainSourceAllowed(a,b,point=b){return domainActive(a,b)&&domainContains(a.domain,b,point);}
export function refreshDomains(a,c){
  if(c)for(const b of a.balls)if(!live(b)&&['active','warning'].includes(b.domainState?.status))end(a,b,c,'ko');
  const regions=a.balls.filter(b=>domainActive(a,b)).map(b=>({ownerId:b.id,domainId:b.domainState.id,profileId:b.classId,level:b.level+1,anchor:b.domainState.anchor,rank:b.domainState.rank,side:b.domainState.side,startedAt:b.domainState.startTick,endsAt:b.domainState.endsAt})).sort((p,q)=>p.rank-q.rank);
  const bounds=domainBounds(a),key=a.mode+':'+regions.map(r=>r.ownerId).join('|');
  if(a.domainKey!==key){a.domainKey=key;a.domain={revision:(a.domain?.revision??0)+1,mode:a.mode,bounds,regions};if(c)c.emit(a,'domain-partition','domain-partition',null,null,a.width/2,a.height/2,{revision:a.domain.revision,owners:regions.map(r=>r.ownerId),mode:a.mode,bounds});}
  else a.domain.bounds=bounds;
  for(const b of a.balls){b.domainState.owned=domainSourceAllowed(a,b);reconcileDomainBody(a,b);}
  reconcileDomainSlows(a);
  for(const q of [...a.balls,...a.objects]){const x=q.heroControl?.domainExtension;if(!x)continue;const owner=a.index.get(x.ownerId);if(owner&&(!domainSourceAllowed(a,owner,q)||!domainSourceAllowed(a,owner,x.source)))clearDomainControl(a,owner,c,q);}
}
function end(a,b,c,reason){const d=b.domainState,s=b.awakeningState;if(!['active','warning'].includes(d.status))return;d.status=reason==='elapsed'?'spent':'cancelled';d.signatureAvailable=d.signatureRunning=false;s.status=d.status;s.ready=false;s.modifiers={};s.queue=[];s.activeUntil=a.tick-1;b.awakeningUntil=a.tick-1;if(d.signatureUsed){if(['mace','greatsword','combo','reactor','saw'].includes(b.classId))b.next=Math.max(b.next,a.tick+72);if(b.classId==='saw')b.state.overheatUntil=Math.max(b.state.overheatUntil??0,a.tick+72);if(b.classId==='reactor'){b.state.coolUntil=a.tick+72;b.state.heat=0;}}if(a.heroContracts?.pending.get(b.id)?.key.startsWith('domain-'))cancelHeroIntent(a,b.id,'domain-ended');if(b.hero)b.hero.awakeningIntent=false;clearDomainControl(a,b,c);for(const o of a.objects)if(o.domainId===d.id&&o.owner===b)o.cancelled=true;note(a,b,c,reason==='elapsed'?'domain-end':'domain-cancel',{reason,startedAt:d.startTick,endsAt:d.endsAt,applied:s.applied});}
export function domainTick(a,c){
  // Commit every ready owner before recalculating geometry or processing attacks.
  const starting=[];
  for(const b of a.balls){const d=b.domainState,s=b.awakeningState;if(!d||d.status==='locked')continue;
    if(!live(b)||a.done){end(a,b,c,a.done?'match-ended':'ko');continue;}
    if(d.status==='active'&&a.tick>=d.endsAt)end(a,b,c,'elapsed');
    if(d.status==='charging'&&a.tick+d.bonus>=R.chargeTicks){d.status=s.status='warning';s.ready=true;s.readyAt=d.warningAt=a.tick;s.triggerCount++;note(a,b,c,'domain-ready',{gauge:1});note(a,b,c,'domain-warning',{duration:R.warningTicks});}
    if(d.status==='warning'&&a.tick-d.warningAt>=R.warningTicks)starting.push(b);
    if(d.status==='active'&&d.grade===20&&!d.signatureUsed&&a.tick-d.startTick>=R.finisherTick&&!d.signatureAvailable){d.signatureAvailable=true;note(a,b,c,'domain-finisher-ready',{duration:d.endsAt-a.tick});}
  }
  for(const b of starting){const d=b.domainState,s=b.awakeningState;d.status=s.status='active';d.startTick=a.tick;d.endsAt=a.tick+R.durationTicks;d.anchor={x:b.x,y:b.y};s.ready=false;s.used=true;s.startTick=a.tick;s.activeUntil=d.endsAt;s.root=`${a.id}:${b.id}:domain`;s.frozenAttack=b.atk;s.modifiers={};b.awakeningUsed=true;b.awakeningUntil=d.endsAt;const grade=d.grade-18;a.heroBudgets??=new Map();a.heroBudgets.set(s.root,{attack:b.atk,ownerId:b.id,domainId:d.id,coefficient:R.coefficients[grade],hpFraction:R.hpFractions[grade],totalCap:a.mode==='rumble'?b.atk*R.coefficients[grade]*3:Infinity,used:new Map(),reserved:new Map()});note(a,b,c,'domain-start',{duration:R.durationTicks,grade:d.grade,anchor:d.anchor});}
  refreshDomains(a,c);
  for(const b of a.balls){profileDomainTick(a,b);tickLegacyMotion(a,b,c);}
  domainProjectileTick(a,c);
  for(const b of a.balls){const d=b.domainState;if(d?.deferredEvent&&!a.heroContracts?.pending.has(b.id)){const e=d.deferredEvent;d.deferredEvent=null;if(domainActive(a,b)&&a.tick-e.queuedAt<=120)domainSignal(a,b,e,c);}}
}
export function domainFinish(a,c){for(const b of a.balls)end(a,b,c,'match-ended');refreshDomains(a,c);}
function clearDomainControl(a,b,c,target=null){
  for(const q of target?[target]:[...a.balls,...a.objects]){const s=q.heroControl,x=s?.domainExtension;if(!x||x.ownerId!==b.id)continue;
    if(s.ownerId===b.id&&s.until===x.end&&a.tick<x.end){const until=Math.max(a.tick,x.baseEnd);s.until=until;const interval=s.intervals.find(i=>i.start===x.start&&i.end===x.end);if(interval)interval.end=until;if(s.immune.time===x.end+120)s.immune.time=until+120;b.domainState.control=Math.max(0,b.domainState.control-(x.end-until));if(c)note(a,b,c,'domain-control-end',{targetId:q.id,until,removedTicks:x.end-until});}
    delete s.domainExtension;
  }
}
export function domainRecordControl(a,b,target,control,granted){
  if(!control.domainId||granted<=control.baseDuration)return false;
  target.heroControl.domainExtension={ownerId:b.id,start:a.tick,end:a.tick+granted,baseEnd:a.tick+control.baseDuration,source:control.source};return true;
}
export function domainMelee(a,b,liveBalls,c){
  const d=b.domainState;
  if(b.classId!=='vampire'||d.grade<19||!domainSourceAllowed(a,b)||!(d.bloodWidthReadyAt<=a.tick&&a.tick<d.bloodWidthUntil)||(d.bloodWidthUses??0)>=3)return;
  for(const q of liveBalls){
    if(q===b||!live(q)||q.hero?.phase==='burrow'||!domainContains(a.domain,b,q)||(b.immunity.get('body/'+q.id)??0)>a.tick)continue;
    const distance=Math.hypot(q.x-b.x,q.y-b.y),theta=Math.atan2(q.y-b.y,q.x-b.x),delta=Math.atan2(Math.sin(theta-b.heading),Math.cos(theta-b.heading));
    if(distance<=b.r+q.r||distance>b.r+q.r+6||Math.abs(delta)>.6)continue;
    d.bloodWidthUntil=0;d.bloodWidthUses=(d.bloodWidthUses??0)+1;b.immunity.set('body/'+q.id,a.tick+36);
    const root=b.awakeningState.root+':earned-melee:'+d.bloodWidthUses;
    c.hit(a,b,q,'body',b.cl.bodyPower,b,{reactive:true,procDepth:1,domainId:d.id,domainSource:{x:b.x,y:b.y},heroBudgetIds:[b.awakeningState.root],attackId:root,push:0,reasonTags:['domain','earned-melee']});
    note(a,b,c,'domain-action',{action:'resolve',shape:'sector',x:b.x,y:b.y,r:b.r+6,angle:b.heading,halfAngle:.6,rootAttackId:root,duration:12});break;
  }
}
function shapeFor(a,b,e,def){
  const angle=e.angle??Math.atan2(e.ny??Math.sin(b.heading),e.nx??Math.cos(b.heading)),grade=b.domainState.grade,origin={x:e.x??b.x,y:e.y??b.y};
  const o=a.objects.find(o=>o.id===e.objectId);if(o){origin.x=o.x;origin.y=o.y;}
  let shape=def.shape,r=def.r,x=origin.x,y=origin.y,x2=x+Math.cos(angle)*Math.max(38,Math.abs(def.push)),y2=y+Math.sin(angle)*Math.max(38,Math.abs(def.push));
  if(['path','slash','beam','recoil','thread','return','roots'].includes(def.family)){x=e.sourceX??b.x;y=e.sourceY??b.y;x2=origin.x+Math.cos(angle)*(def.family==='beam'?155:70);y2=origin.y+Math.sin(angle)*(def.family==='beam'?155:70);}
  if(def.family==='swap'&&e.from?.left&&e.to?.left){x=e.from.left.x;y=e.from.left.y;x2=e.to.left.x;y2=e.to.left.y;}
  if(def.family==='time'){x=o?.x??x;y=o?.y??y;shape='sector';}
  const result={shape,x,y,x2,y2,r,innerR:shape==='ring'?r*.57:0,angle:angle+(def.family==='time'&&grade>=19?(b.domainState.actions%2?1:-1)*Math.PI/3:0),halfAngle:def.family==='wall'?Math.PI*.5:def.family==='time'?Math.PI*.34:.55,lineR:shape==='line'?r:undefined};
  if(def.family==='time'&&o){result.angle=(o.angle??b.hero?.aim??angle)+(grade>=19&&b.domainState.actions>0?(b.domainState.actions%2?1:-1)*Math.PI/3:0);o.domainNeedleAngle=result.angle;}
  if(grade>=19&&['slash','swap','roots','thread'].includes(def.family)){const dx=x2-x,dy=y2-y,length=Math.hypot(dx,dy)||1,cx=def.family==='swap'?x2:(x+x2)/2,cy=def.family==='swap'?y2:(y+y2)/2;result.segments=[{x,y,x2,y2,r},{x:cx-dy/length*22,y:cy+dx/length*22,x2:cx+dy/length*22,y2:cy-dx/length*22,r:r*.8}];}
  if(grade>=19&&['wall','ice','sand','hook'].includes(def.family)){result.angle=angle+(e.nx??1)*(def.family==='hook'?-.35:.35);result.halfAngle=.42;}
  if(def.family==='wall')result.angle=Math.atan2(-(e.ny??0),-(e.nx??1))+(grade>=19?.25:0);
  return shapeLegacyMotion(a,b,e,profileDomainShape(a,b,e,result));
}
function prerequisite(a,b,e,def){
  if(b.classId==='mace'&&(!e.wallContact||!e.wallFullyCharged))return false;
  if(def.prerequisite==='wall'&&a.tick-(b.domainState.lastWall??-999)>180)return false;
  if(def.prerequisite==='poison'){const q=a.index.get(e.targetId);if(!q||![...q.dots.values()].some(d=>d.owner===b&&d.kind==='poison'&&d.stacks>=2))return false;}
  if(def.prerequisite==='rage'&&b.rage<25)return false;
  if(def.prerequisite==='large'&&!b.state.large)return false;
  if(def.family==='scrap'&&(b.hero?.resource??3)>=3)return false;
  if(def.family==='tentacle'&&!b.hero.parts.some(p=>p.hp>0))return false;
  if(def.family==='bank'&&!(a.objects.find(o=>o.rootAttackId===e.rootAttackId)?.bounces>0))return false;
  if(def.family==='swap'&&!e.success)return false;
  return true;
}
export function domainSignal(a,b,e,c){
  const d=b?.domainState,def=DOMAINS[b?.classId];if(!d||!def||!live(b))return;
  const projectileHandled=domainProjectileSignal(a,b,e,c);
  const partHandled=domainHeroPartSignal(a,b,e,c);
  if(domainSourceAllowed(a,b))profileDomainSignal(a,b,e,c);
  if(e.domainId||e.awakeningId||String(e.kind).startsWith('domain-'))return;
  if(e.type==='wall')d.lastWall=a.tick;
  const defenseForm=['morph','cards'].includes(b.classId)&&e.type==='block'&&e.kind===b.classId;
  const kinds=def.actionKinds.includes(e.kind)||defenseForm,valid=e.type==='hit'?e.damage>0&&e.targetId!==b.id&&!['pressure','poison','burn'].includes(e.kind):e.type==='block'?e.blocked>0:['swap','control-start'].includes(e.type);
  if(d.status==='charging'&&valid&&!(e.procDepth>0)&&kinds&&a.tick-d.lastBonus>=R.bonusInterval&&!d.seen.includes(e.rootAttackId)){d.bonus=Math.min(R.bonusCap,d.bonus+R.bonusTicks);d.lastBonus=a.tick;d.seen.push(e.rootAttackId);if(d.seen.length>32)d.seen.shift();}
  if(projectileHandled||partHandled)return;
  signalLegacyMotion(a,b,e,c);
  if(b.classId==='beam')return; // Its real charged beam owns the width test.
  const eventSourceAllowed=domainSourceAllowed(a,b,{x:e.x,y:e.y})||b.classId==='portal'&&e.kind==='portal'&&domainSourceAllowed(a,b,{x:e.fromX,y:e.fromY});
  if(!eventSourceAllowed||e.type!==def.trigger&&!defenseForm||!kinds||e.type==='hit'&&!valid||e.type==='block'&&!valid||!prerequisite(a,b,e,def))return;
  if(d.actions>=def.repeatLimit||a.tick<d.nextAction||d.pending||d.effectRoots?.includes(e.rootAttackId))return;
  if(a.heroContracts?.pending.has(b.id)){d.deferredEvent??={...e,sourceX:b.x,sourceY:b.y,queuedAt:a.tick};return;}
  const shape=shapeFor(a,b,e,def);if(!domainContains(a.domain,b,shape))return;
  if(def.family==='time'){
    const field=a.objects.find(o=>o.id===e.objectId&&o.owner===b&&o.kind==='hero-time-field');if(!field)return;
    field.domainNeedleAngle=shape.angle;field.domainControlGrade=d.grade;field.domainControlRoot=b.awakeningState.root;d.actions++;d.nextAction=a.tick+R.actionInterval;d.effectRoots??=[];d.effectRoots.push(e.rootAttackId);
    note(a,b,c,'domain-action',{...shape,action:'warning',rootAttackId:e.rootAttackId,duration:Math.max(1,field.readyAt-a.tick),reusedObjectId:field.id});return;
  }
  d.pending=true;const requestedAt=a.tick,causalRootId=e.rootAttackId;
  const accepted=requestHeroSpawn(a,b,{key:'domain-'+causalRootId,kind:'field',count:1,commit:()=>{
    d.pending=false;if(!domainActive(a,b)||!domainContains(a.domain,b,shape)||!prerequisite(a,b,e,def))return [];
    profileDomainAccepted(a,b,e,shape);
    if(shape.consumeSmallTravel)b.domainState.motion.smallTravel=0;
    d.actions++;d.nextAction=a.tick+R.actionInterval;d.effectRoots??=[];d.effectRoots.push(causalRootId);const attackId=`${b.awakeningState.root}:environment:${d.actions}`;
    const heavy=['wall','edge','fist','ice'].includes(def.family),push=['cold','blood','time','roots'].includes(def.family)?0:heavy?def.push:clamp(def.push,-30,30);
    const o={domain:true,domainId:d.id,kind:'domain-hazard',owner:b,field:true,...shape,born:a.tick,readyAt:a.tick+def.warningTicks,expires:a.tick+def.warningTicks+(shape.defensive?18:1),warning:true,rootAttackId:attackId,causalRootId,budgetIds:[b.awakeningState.root],power:heavy?.54:['orbit','thread','roots'].includes(def.family)?.24:.38,push,defenseFamily:def.family};
    if(d.grade>=19&&def.family==='wall'){const theta=shape.angle+Math.PI;b.kx+=Math.cos(theta)*32;b.ky+=Math.sin(theta)*32;}
    note(a,b,c,'domain-action',{...shape,action:'warning',rootAttackId:attackId,causalRootId,duration:def.warningTicks,requestedAt});return [o];
  },onResult:r=>{if(!r.ok)d.pending=false;}});if(!accepted)d.pending=false;
}
export function advanceDomainObject(a,o,liveBalls,expired,c){
  if(!o.domain)return false;const b=o.owner,def=DOMAINS[b.classId];
  if(!domainActive(a,b)||o.cancelled||a.tick>=o.expires){expired.add(o);return true;}
  if(a.tick<o.readyAt)return true;
  if(!domainContains(a.domain,b,o)){expired.add(o);return true;}
  if(o.requiredObjectId&&!a.objects.some(p=>p.id===o.requiredObjectId&&!p.cancelled&&(p.hp==null||p.hp>0)&&p.expires>a.tick)||o.requiredPartId&&!b.hero?.parts.some(p=>p.id===o.requiredPartId&&p.hp>0)){note(a,b,c,'domain-action',{action:'cancel',rootAttackId:o.rootAttackId,reason:'part-destroyed'});expired.add(o);return true;}
  o.warning=false;let affected=0;
  if(o.healMark){
    if(domainContains(a.domain,b,b)&&domainShapeContains(o,b)&&b.hp>0){a.healing??=[];a.healing.push({ball:b,amount:o.earnedHeal,kind:'domain-lifesteal',attackId:o.rootAttackId});}
    note(a,b,c,'domain-action',{...o,owner:undefined,budgetIds:undefined,action:'resolve',rootAttackId:o.rootAttackId,duration:12});expired.add(o);return true;
  }
  if(o.defensive){
    const shot=a.objects.find(p=>!p.field&&!p.cancelled&&p.owner!==b&&p.power>0&&!p.awakeningId&&!p.budgetIds?.length&&interactionAllowed('absorb',p)&&domainContains(a.domain,b,p)&&domainShapeContains(o,p,p.r));
    if(!shot&&a.tick+1<o.expires)return true;
    if(shot){const value=Math.min(shot.power*shot.owner.atk,b.awakeningState.frozenAttack*.35);shot.power=Math.max(0,shot.power-value/shot.owner.atk);if(!shot.power)shot.cancelled=true;b.domainState.defense+=value;note(a,b,c,'domain-block',{objectId:shot.id,blocked:value,rootAttackId:o.rootAttackId});}
    note(a,b,c,'domain-action',{...o,owner:undefined,budgetIds:undefined,action:'resolve',rootAttackId:o.rootAttackId,duration:12});expired.add(o);return true;
  }
  if(o.returnShot){
    requestHeroSpawn(a,b,{key:'domain-return-'+o.rootAttackId,kind:'projectile',count:1,commit:()=>{
      if(!domainSourceAllowed(a,b,o))return [];const theta=Math.atan2(o.y2-o.y,o.x2-o.x),p={owner:b,kind:'domain-return',field:false,x:o.x,y:o.y,vx:Math.cos(theta)*270,vy:Math.sin(theta)*270,r:5,power:.45,push:22,born:a.tick,expires:Math.min(a.tick+48,b.domainState.endsAt),hit:new Set(),maxTargets:1,reflected:1,tags:['physical','small'],rootAttackId:o.rootAttackId,budgetIds:o.budgetIds,domainId:o.domainId,awakeningId:b.awakeningState.id};note(a,b,c,'domain-action',{...o,owner:undefined,budgetIds:undefined,action:'return-shot',rootAttackId:o.rootAttackId,duration:18});return[p];}});
    expired.add(o);return true;
  }
  for(const q of liveBalls.filter(q=>q!==b&&live(q)).sort((p,q)=>p.tie-q.tie)){
    if(affected>=(o.maxTargets??3))break;if(!domainContains(a.domain,b,q)||!domainShapeContains(o,q,q.r))continue;
    const contact=domainEffectContact(a,b,o,q);if(!contact)continue;
    if(def.family==='time'){const control={duration:Math.min(b.domainState.grade>=19?12:9,b.domainState.endsAt-a.tick),baseDuration:0,domainId:o.domainId,source:{x:o.x,y:o.y}},granted=applyHardControl(a,q,{duration:control.duration,family:'time',ownerId:b.id});if(domainRecordControl(a,b,q,control,granted))b.domainState.control+=granted;if(granted)note(a,b,c,'domain-control',{targetId:q.id,duration:granted,rootAttackId:o.rootAttackId});}
    else c.hit(a,b,q,o.finisherKind??'domain-'+def.family,o.power,o,{push:o.push,...(o.pushDirection!=null?{nx:Math.cos(o.pushDirection),ny:Math.sin(o.pushDirection)}:{}),slowTicks:def.family==='cold'||o.bind?Math.min(18,Math.max(0,b.domainState.endsAt-a.tick-1)):0,slowFactor:.82,reactive:true,procDepth:1,domainId:o.domainId,domainSource:contact,awakeningId:b.awakeningState.id,attackId:o.rootAttackId,heroBudgetIds:o.budgetIds,reasonTags:['domain',def.family]});
    affected++;
  }
  // Fields redirect only explicitly eligible ordinary projectiles. Ownership,
  // fuse, lifetime and awakening lineage never change.
  if(['metal','refraction','current','force'].includes(def.family))for(const p of a.objects.filter(p=>!p.field&&p.owner!==b&&!p.domainTurned&&domainContains(a.domain,b,p)&&domainShapeContains(o,p,p.r)).slice(0,3)){
    if(def.family==='metal'&&!interactionAllowed('magnet',p)||p.awakeningId)continue;
    const speed=Math.hypot(p.vx,p.vy),current=Math.atan2(p.vy,p.vx),limit=b.domainState.grade>=19?.24:.16;
    const wanted=Math.atan2(o.y-p.y,o.x-p.x)+(o.polarity==='repel'?Math.PI:0),delta=Math.atan2(Math.sin(wanted-current),Math.cos(wanted-current)),turn=def.family==='metal'?clamp(delta,-limit,limit):limit,theta=current+turn;
    p.vx=Math.cos(theta)*speed;p.vy=Math.sin(theta)*speed;p.domainTurned=true;affected++;note(a,b,c,'domain-deflect',{objectId:p.id,turnAngle:turn,polarity:o.polarity??'attract',rootAttackId:o.rootAttackId});
  }
  note(a,b,c,'domain-action',{...o,owner:undefined,budgetIds:undefined,action:'resolve',affected,rootAttackId:o.rootAttackId,duration:12});expired.add(o);return true;
}
function domainEffectContact(a,b,o,q){
  const segments=o.segments??(o.shape==='line'?[o]:null);if(!segments)return {x:o.x,y:o.y};
  for(const s of segments){const dx=s.x2-s.x,dy=s.y2-s.y,n=dx*dx+dy*dy,t=n?clamp(((q.x-s.x)*dx+(q.y-s.y)*dy)/n,0,1):0,p={x:s.x+dx*t,y:s.y+dy*t};if(Math.hypot(q.x-p.x,q.y-p.y)<=s.r+q.r&&domainContains(a.domain,b,p))return p;}
  return null;
}
export function domainPrepareHit(a,h,origin){
  const roots=[...(h.heroBudgetIds??h.projectile?.budgetIds??[])],explicit=h.awakeningRoot??h.projectile?.awakeningRoot;
  if(explicit&&a.heroBudgets?.has(explicit)&&!roots.includes(explicit))roots.push(explicit);
  const creator=a.index.get(h.projectile?.creatorId)??h.source,marked=h.awakeningId??h.projectile?.awakeningId;
  if(!roots.length&&marked&&creator?.awakeningState?.id===marked&&a.heroBudgets?.has(creator.awakeningState.root))roots.push(creator.awakeningState.root);
  const ledgers=roots.map(id=>a.heroBudgets?.get(id)).filter(l=>l?.domainId),ledger=ledgers.find(l=>l.ownerId===h.source?.id)??ledgers.at(-1);
  if(!h.domainId&&!ledger)return;
  const owner=ledger?a.index.get(ledger.ownerId):h.source,point=h.domainSource??origin;
  if(!domainSourceAllowed(a,owner,point)||!domainContains(a.domain,owner,h.target)){
    const p=h.projectile,base=h.domainNormal??p?.domainOriginal??p?.domainBase;
    if(base){
      // Existing melee/proxy attacks retain their original contact geometry at
      // a border. Only the added reach/path belongs to the domain ledger.
      if(h.domainNormal){if(!domainShapeContains(base,h.target,base.usesTargetRadius===false?0:h.target.r)){h.cancelled=true;return;}}
      else {const radius=(base.r??p.r)+h.target.r,path={x:p.x,y:p.y,x2:p.x+(p.vx??0)/60,y2:p.y+(p.vy??0)/60};if(distanceToDomainSegment(h.target,path)>radius){h.cancelled=true;return;}}
      const inherited=[...(base.budgetIds??[])],original=inherited.map(id=>a.heroBudgets?.get(id)).filter(l=>l?.domainId).at(-1),originalOwner=original&&a.index.get(original.ownerId);
      if(original&&(!domainSourceAllowed(a,originalOwner,point)||!domainContains(a.domain,originalOwner,h.target))){h.cancelled=true;return;}
      h.power=base.power??h.power;h.push=base.push??0;const ordinarySlow=base.slowTicks!=null?{ticks:base.slowTicks,factor:base.slowFactor??.62}:h.domainOrdinarySlow;if(ordinarySlow){h.slowTicks=ordinarySlow.ticks;h.slowFactor=ordinarySlow.factor;}h.awakeningId=base.awakeningId;h.awakeningRoot=originalOwner?.awakeningState.root;h.heroBudgetIds=inherited;h.domainId=original?.domainId;h.domainFallback=!original;return;
    }
    h.cancelled=true;return;
  }
  h.domainId=owner.domainState.id;h.heroBudgetIds=[...new Set([...roots,owner.awakeningState.root])];
}
// Modify an existing object's trajectory rather than spawning duplicate attacks.
// Cosmetic silhouettes use these same radii and coordinates. Leaving territory
// restores ordinary damage/geometry; the physical direction is not teleported.
export function domainObjectBefore(a,o,c){
  domainDefenseBefore(a,o,c);
  if(o.cancelled)return;
  domainProjectileBefore(a,o,c);
  objectLegacyMotion(a,o,c);
  if(o.domain)return;const b=o.owner,d=b?.domainState;if(!d?.id)return;
  const eligible=domainSourceAllowed(a,b,o),grade=d.grade;
  if(!eligible){restoreDomainObject(o);return;}
  profileDomainObject(a,o,c);
  if(b.classId==='summoner'&&o.kind==='familiar'){
    if(d.signatureRunning&&o.greaterUntil>=a.tick)return;
    o.domainOriginal??={r:o.r,fireIntervalScale:o.fireIntervalScale??1,budgetIds:o.budgetIds,awakeningId:o.awakeningId};
    // Stay on an actual bounded arc around the owner. The old integrator adds
    // .055 next, so this correction changes the real firing origin.
    const target=c.aimTarget?.(a,b,185,o);o.domainOrbitAim??=target?Math.atan2(target.y-b.y,target.x-b.x):b.heading;
    o.angle=Math.sin((a.tick-d.startTick)/35)*.72+o.domainOrbitAim-.055;
    o.r=grade>=19?9:8;
    if(grade>=19)o.fireIntervalScale=(Math.floor((a.tick-d.startTick)/72)%2)?1.25:.75;
  }
  if(b.classId==='cannon'&&['wave','cannon'].includes(o.kind)&&a.tick-(d.lastWall??-999)<180){
    o.domainOriginal??={r:o.r,power:o.power,push:o.push,maxTargets:o.maxTargets,budgetIds:o.budgetIds,awakeningId:o.awakeningId};
    o.r=o.domainOriginal.r*1.12;o.budgetIds=[b.awakeningState.root];o.awakeningId=b.awakeningState.id;
    if(grade>=19&&!o.domainRebounded){const nx=o.x+o.vx/60,ny=o.y+o.vy/60,lo=a.inset+o.r,hitX=nx<lo||nx>a.width-lo,hitY=ny<lo||ny>a.height-lo;if(hitX||hitY){if(hitX)o.vx=-o.vx;if(hitY)o.vy=-o.vy;o.maxTargets=1;o.domainRebounded=true;note(a,b,c,'domain-rebound',{objectId:o.id,x:o.x,y:o.y,rootAttackId:o.rootAttackId});}}
  }
}
function domainDefenseBefore(a,p,c){
  if(p.field||p.cancelled||!(p.power>0)||p.awakeningId||p.budgetIds?.length||!interactionAllowed('absorb',p))return;
  const next={x:p.x+(p.vx??0)/60,y:p.y+(p.vy??0)/60};
  const fields=a.objects.filter(f=>f.domain&&f.defensive&&!f.cancelled&&f.owner!==p.owner&&a.tick>=f.readyAt&&a.tick<f.expires&&domainSourceAllowed(a,f.owner,f));
  for(const f of fields){
    if(f.requiredObjectId&&!a.objects.some(o=>o.id===f.requiredObjectId&&o.hp>0&&!o.cancelled&&o.expires>a.tick))continue;
    const t=f.shape==='line'?sweptCircleCapsuleTOI(p,next,f,p.r):domainShapeContains(f,p,p.r)?0:Infinity;if(t>1)continue;
    const point={x:p.x+(next.x-p.x)*t,y:p.y+(next.y-p.y)*t};if(!domainContains(a.domain,f.owner,point))continue;
    if(a.balls.some(q=>q.alive&&q!==p.owner&&q.hero?.phase!=='burrow'&&sweptCircleCapsuleTOI(p,next,q,p.r)<t-1e-8))continue;
    const value=Math.min(p.power*p.owner.atk,f.owner.awakeningState.frozenAttack*.35);p.power=Math.max(0,p.power-value/p.owner.atk);if(!p.power)p.cancelled=true;
    f.owner.domainState.defense+=value;f.cancelled=true;
    note(a,f.owner,c,'domain-block',{objectId:p.id,blocked:value,x:point.x,y:point.y,rootAttackId:f.rootAttackId});
    note(a,f.owner,c,'domain-action',{...f,owner:undefined,budgetIds:undefined,action:'resolve',rootAttackId:f.rootAttackId,duration:12});break;
  }
}
export function domainSnapshot(a){return {...a.domain,regions:a.domain.regions.map(r=>{const b=a.index.get(r.ownerId),d=b?.domainState,guide=d?.projectileGuide??(b?.classId==='beam'&&b.charge?d.motion?.beamAxis:null),storage=b?.classId==='gulper'&&b.hero.resource>0?d.foodPositions:undefined,palm=b?.classId==='sand_regent'&&b.hero.phase==='windup'?d.sandPalm:undefined;return {...r,...(guide?{guide:{...guide}}:{}),...(storage?{storage:storage.map(p=>({x:p.x,y:p.y}))}:{}),...(palm?{palm:{x:palm.x,y:palm.y,angle:palm.angle,r:palm.r,halfAngle:palm.halfAngle}}:{})};})};}
export function domainControlDuration(a,b,field,target,base){
  // The old Lv20 field asks for15, but only9 ticks belong to its ordinary
  // action. Its extra6 must obey the same boundary/end rules as grade19.
  if(field.awakeningId)base=Math.min(base,9);
  if(b.classId!=='chronarch'||!domainSourceAllowed(a,b,field)||!domainContains(a.domain,b,target))return {duration:base};
  if(!field.domainControlRoot)return {duration:base};
  field.domainNeedleAngle??=Math.atan2(field.y-b.y,field.x-b.x)+(b.domainState.grade>=19?(b.domainState.actions%2?1:-1)*Math.PI/3:0);
  const shape={shape:'sector',x:field.x,y:field.y,r:38,angle:field.domainNeedleAngle,halfAngle:Math.PI/3};
  if(!domainShapeContains(shape,target))return {duration:base};
  const duration=Math.max(base,Math.min(b.domainState.grade>=19?15:12,b.domainState.endsAt-a.tick));
  return duration>base?{duration,baseDuration:base,domainId:b.domainState.id,source:{x:field.x,y:field.y}}:{duration:base};
}
export function prepareDomainDemo(a,{both=true}={}){for(const b of both?a.balls:a.balls.slice(0,1))if(b.domainState.status==='charging'){b.domainState.bonus=R.chargeTicks;b.domainState.prepared=true;}a.demo??={};a.demo.domainPrepared=true;return a;}
