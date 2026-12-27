import {observePlateLoss} from './moments324.js';
import {allied} from './duo.js';
import {masonShot311} from './mason-walls311.js';
import {deniesMotion} from './unstoppable-v393.js';
import {HEROES,isHero} from '../content/heroes.js';
import {awakeningFor} from '../content/awakening.js';
import {domainDiscBounce,domainYoyoGeometry,domainYoyoRetractTicks,domainBombChainAt} from './domain-projectiles.js';
import {domainHeroCue,domainGulperBody,domainSandStrike,domainHeroPartAfterHit,domainHeroWeapon,domainHeroProxyOptions,domainTurretShot} from './domain-hero-parts.js';
import {domainKineticAim,domainKineticBounce,domainKineticHit,domainKineticInflateStart,domainKineticInflation} from './domain-hero-kinetics.js';
import {domainShapeContains} from '../content/domain-geometry.js';
import {domainSourceAllowed,domainControlDuration,domainRecordControl} from './domains.js';
import {applyDomainAwareSlow} from './domain-control.js';
import {heroFinisherTimer,heroFinisherObject,startPuppetCross} from './domain-hero-finishers.js';
import {domainBurrowTrack,domainBurrowAim,domainCueBankHit,domainCueAim} from './domain-legacy-motion.js';
import {requestHeroSpawn,applyHardControl,isMotionFrozen,queueAtomicSwap,interactionAllowed,firstValidContact,sweptCircleCapsuleTOI} from './hero-contracts.js';
import {burningMultiplier} from './knockout.js';

const PARRY_KINDS=new Set(['body','ragebody','blade','mace','thorn','trinity','saw','punch','greatslash','jab','combo-finish','blaze','dash','shadowdash','ember_pact','tai_chi','sand_regent','scrap_mech','symbiote','burrower','flash_draw','duel_guard','crescent_reaper','hero-fist','wall_runner','balloon_brawler']);
const CUT_KINDS=new Set(['blade','trinity','saw','crescent','triad-crescent','mythic-triad','greatslash','flash_draw','duel_guard','crescent_reaper','hero-disc']);
const TAU=Math.PI*2,clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const rnd=v=>Math.round(v*10)/10;
const own=(a,b,kind)=>a.objects.find(o=>o.owner===b&&o.hero&&(!kind||o.kind===kind)&&!o.cancelled);
const width=(b,n)=>n*(b.trait?.id==='pulse_focus'?1.35:1);
// Flash's blade protrudes half a body radius ahead of its physical circle.
// An inscribed blade can only touch exactly head-on after body separation;
// this front reach gives glancing approaches a real, still narrow hit window.
const dashReach=(b,r)=>Math.max(0,b.r-r)+(b.classId==='flash_draw'?b.r*.5:0);
const dashTip=(b,r)=>{const reach=dashReach(b,r);return {x:b.x+Math.cos(b.hero.aim)*reach,y:b.y+Math.sin(b.hero.aim)*reach};};
const windup=(b,n)=>Math.ceil(n*(b.trait?.id==='pulse_focus'?1.30:1));
const partHP=(b,p)=>b.maxHp*p*(b.trait?.id==='reinforced_parts'?1.3:1);
function wallRoute(a,origin,theta,count,r){let x=origin.x,y=origin.y,dx=Math.cos(theta),dy=Math.sin(theta);const result=[],lo=a.inset+r,hiX=a.width-lo,hiY=a.height-lo;for(let i=0;i<count;i++){const tx=Math.abs(dx)<1e-8?Infinity:((dx>0?hiX:lo)-x)/dx,ty=Math.abs(dy)<1e-8?Infinity:((dy>0?hiY:lo)-y)/dy,travel=Math.max(.01,Math.min(tx>1e-6?tx:Infinity,ty>1e-6?ty:Infinity));if(!Number.isFinite(travel))break;x=clamp(x+dx*travel,lo,hiX);y=clamp(y+dy*travel,lo,hiY);result.push({x,y});if(tx<ty)dx=-dx;else dy=-dy;x+=dx*.001;y+=dy*.001;}return result;}
function motionPath(a,origin,theta,length,maxBounces,r){let x=origin.x,y=origin.y,dx=Math.cos(theta),dy=Math.sin(theta),remaining=length;const points=[],lo=a.inset+r,hiX=a.width-lo,hiY=a.height-lo;for(let i=0;i<=maxBounces;i++){const tx=Math.abs(dx)<1e-8?Infinity:((dx>0?hiX:lo)-x)/dx,ty=Math.abs(dy)<1e-8?Infinity:((dy>0?hiY:lo)-y)/dy,edge=Math.min(tx>1e-6?tx:Infinity,ty>1e-6?ty:Infinity),travel=Math.min(remaining,edge);x=clamp(x+dx*travel,lo,hiX);y=clamp(y+dy*travel,lo,hiY);points.push({x,y});remaining-=travel;if(remaining<=.001)break;if(tx<ty)dx=-dx;else dy=-dy;x+=dx*.001;y+=dy*.001;}return points;}
function note(a,b,c,type,kind,extra={},target=null){c.emit(a,type,kind,b,target,b.x,b.y,extra);}
function root(a,b){return `${a.id}:${b.id}:hero:${++b.hero.serial}`;}
function phase(a,b,c,name,ticks,extra={}){const s=b.hero;s.phase=name;s.until=a.tick+ticks;note(a,b,c,'skill',b.classId,{phase:name,duration:ticks,angle:s.aim,r:extra.r??HEROES[b.classId].range,...extra});}
const OBJECT_AWAKENINGS=new Set(['fuse_bomber','spark_alchemist','bubble_crafter','iceberg_sculptor','magnet_lord','photon_disc','domino_builder','chronarch','trickster','turret_engineer','cue_master','gulper']);
function hasAwake(b){return b.domainState?(b.domainState.signatureRunning&&b.domainState.owned||!!b.hero?.awakeningIntent):b.awakeningState?.status==='active'||!!b.hero?.awakeningIntent;}
function tryAwake(a,b,c,condition=true,approved=false){
  if(b.domainState){const d=b.domainState;if(!condition||!d.signatureAvailable||d.signatureUsed||!domainSourceAllowed(a,b))return false;if(OBJECT_AWAKENINGS.has(b.classId)&&!approved){b.hero.awakeningIntent=true;return true;}b.hero.awakeningIntent=false;d.signatureAvailable=false;d.signatureUsed=true;d.signatureRunning=true;b.awakeningState.actionCount++;note(a,b,c,'domain-finisher',d.id,{awakeningId:b.awakeningState.id,rootAttackId:b.awakeningState.root});return true;}
  const s=b.awakeningState;if(!condition||!awakeningFor(b)||s.used||s.status!=='ready'||a.tick-s.readyAt<18)return false;
  if(OBJECT_AWAKENINGS.has(b.classId)&&!approved){b.hero.awakeningIntent=true;return true;}
  b.hero.awakeningIntent=false;
  s.used=true;s.ready=false;s.status='active';s.activeUntil=a.tick+360;s.startTick=a.tick;s.root=`${a.id}:${b.id}:hero-awakening`;s.actionCount++;s.frozenAttack=b.atk;s.modifiers={};b.awakeningUsed=true;b.awakeningUntil=s.activeUntil;
  a.heroBudgets??=new Map();a.heroBudgets.set(s.root,{attack:b.atk,ownerId:b.id,used:new Map()});
  note(a,b,c,'awakening-start',s.id,{awakeningId:s.id,rootAttackId:s.root,duration:360});return true;
}
function endAwake(a,b,c){if(b.domainState){b.domainState.signatureRunning=false;return;}const s=b.awakeningState;if(s?.status!=='active')return;s.status='spent';s.activeUntil=a.tick-1;b.awakeningUntil=a.tick-1;note(a,b,c,'awakening-end',s.id,{awakeningId:s.id,rootAttackId:s.root,reason:'consumed'});}
function grow(a,b,key,c,amount=1){
  const s=b.hero;if(!s||!b.alive||b.hp<=0||s.seen.includes(key)||s.stage>=2)return;
  s.seen.push(key);if(s.seen.length>64)s.seen.shift();s.progress+=amount;
  const p=HEROES[b.classId],stage=Math.min(2,Math.floor(s.progress/p.goal));
  b.evolution.value=Math.min(s.progress,p.goal*2);b.evolution.max=p.goal*2;
  if(stage>s.stage){s.stage=stage;b.evolution.stage=stage;b.evolution.activations=stage;note(a,b,c,'hero-growth',b.classId,{stage,value:s.progress,max:p.goal*2,rootAttackId:key});}
  if(!b.domainState&&stage===2&&awakeningFor(b)&&b.awakeningState.status==='charging'){const aw=b.awakeningState;aw.ready=true;aw.status='ready';aw.readyAt=a.tick;aw.deadline=a.limitTicks;aw.triggerCount++;note(a,b,c,'awakening-ready',aw.id,{duration:18,awakeningId:aw.id});}
}
export function configureHero(b){if(!isHero(b))return;const p=HEROES[b.classId];b.hero={stage:0,progress:0,goal:p.goal*2,phase:'idle',until:0,next:b.next,serial:0,aim:b.heading,seen:[],parts:[],resource:0,resourceMax:0,baseR:b.r,baseMass:b.cl.mass,baseSpeed:b.cl.speed,regrowAt:0,root:null,queue:[],marks:new Map()};
  if(b.classId==='sand_regent')Object.assign(b.hero,{resource:3,resourceMax:3,recoverAt:90});
  if(b.classId==='scrap_mech')Object.assign(b.hero,{resource:3,resourceMax:3,armorDamage:0});
  if(b.classId==='balloon_brawler')Object.assign(b.hero,{resource:0,resourceMax:100});
  if(b.classId==='tai_chi')Object.assign(b.hero,{resource:0,resourceMax:180});
  if(b.classId==='symbiote')b.hero.parts=[0,1].map(i=>({id:`${b.id}/tentacle-${i}`,hp:partHP(b,.07),maxHp:partHP(b,.07),regrowAt:0,index:i}));
}
function queueSpawn(a,b,c,kind,props,{field=false,count=1,replaceIds=[],onCommit}={}){
  const s=b.hero;if(s.pending)return false;s.pending=true;const requestedAt=a.tick;
  const accepted=requestHeroSpawn(a,b,{key:kind,kind:field?'field':'projectile',count,replaceIds,commit:()=>{
    s.pending=false;if(s.awakeningIntent)tryAwake(a,b,c,true,true);const values=typeof props==='function'?props():Array.from({length:count},()=>({...props}));
    const objects=values.map(v=>{const o={id:'o'+(++a.serial),hero:true,kind,owner:b,creatorId:b.id,damageOwnerId:b.id,field,x:b.x,y:b.y,r:6,born:a.tick,expires:a.tick+120,hit:new Set(),rootAttackId:s.root??root(a,b),...v};if(o.awakeningId&&b.awakeningState.used)o.budgetIds=[...new Set([...(o.budgetIds??[]).filter(Boolean),b.awakeningState.root])];for(const key of ['expires','armAt','launchAt','fuseAt','readyAt','fireAt','chargeAt','nextAt','releaseAt'])if(Number.isFinite(v[key]))o[key]+=a.tick-requestedAt;return o;});
    for(const o of objects)if(o.kind==='hero-cue'&&o.awakeningId){o.waypoints=wallRoute(a,o,s.aim,3,o.r);o.waypoint=0;o.launchAt=a.tick+18;o.warning=true;o.phase='route-warning';o.vx=o.vy=0;}if(onCommit)onCommit(objects);if(kind==='hero-turret-shot'&&objects.some(o=>o.awakeningId))endAwake(a,b,c);for(const o of objects)note(a,b,c,field?'field':'shot',kind,{objectId:o.id,x:o.x,y:o.y,r:o.r,expires:o.expires,rootAttackId:o.rootAttackId,phase:o.phase});return objects;
  },onResult:r=>{if(!r.ok&&r.reason!=='capacity'){s.pending=false;s.awakeningIntent=false;}}});if(!accepted){s.pending=false;s.awakeningIntent=false;}return accepted;
}
function shot(a,b,c,kind,{theta=b.hero.aim,power=.7,speed=270,r=6,origin=b,life=90,tags=['physical','small','reflectable','capturable','absorbable'],onCommit,...extra}={}){
  return queueSpawn(a,b,c,kind,{x:origin.x+Math.cos(theta)*(origin.r??b.r),y:origin.y+Math.sin(theta)*(origin.r??b.r),vx:Math.cos(theta)*speed,vy:Math.sin(theta)*speed,r,power,tags,expires:a.tick+life,maxTargets:b.trait?.id==='pulse_focus'&&['magnet_lord','chronarch','turret_engineer'].includes(b.classId)?2:1,awakeningId:hasAwake(b)?b.awakeningState.id:undefined,budgetIds:hasAwake(b)?[b.awakeningState.root]:[],...extra},{onCommit});
}
function primary(a,b,t,c,kind,power,origin=b,options={}){
  const s=b.hero,attackId=options.attackId??s.root??root(a,b),awake=options.awake??hasAwake(b);
  c.hit(a,b,t,kind,power,origin,{heroPrimary:true,attackId,awakeningId:awake?b.awakeningState.id:undefined,heroBudgetIds:awake?[b.awakeningState.root]:[],...options});
}
function arc(a,b,c,{kind=b.classId,range=HEROES[b.classId].range,half=.55,power=HEROES[b.classId].power,push=80,theta=b.hero.aim,origin=b,cap=3,attackId=b.hero.root,awake=hasAwake(b),...extra}={}){
  const reach=range,halfAngle=half;let count=0;
  for(const t of a.balls.filter(t=>t.alive&&t!==b&&!allied(t,b))){const actual=distance(origin,t)<=reach+t.r&&Math.abs(delta(angle(origin,t),theta))<=halfAngle,ordinary=extra.domainNormal&&!domainSourceAllowed(a,b,t)&&domainShapeContains(extra.domainNormal,t,t.r);if((actual||ordinary)&&count++<cap)primary(a,b,t,c,kind,power,origin,{push,attackId,awake,...extra});}
  damagePartsInArc(a,b,c,origin,reach,halfAngle,theta,power,attackId,awake,extra);
  note(a,b,c,'skill',kind,{x:origin.x,y:origin.y,r:reach,angle:theta,halfAngle,rootAttackId:attackId,miss:count===0,awakeningId:awake?b.awakeningState.id:undefined});return count;
}
function cue(a,b,c,name,ticks=HEROES[b.classId].windup){const s=b.hero,target=c.aimTarget(a,b);s.aim=target?angle(b,target):b.heading;
  if(b.classId==='gulper'&&target){const lead=windup(b,ticks)/60,flight=Math.min(.4,distance(b,target)/250);s.aim=Math.atan2(target.y+target.vy*(lead+flight)-(b.y+b.vy*lead),target.x+target.vx*(lead+flight)-(b.x+b.vx*lead));}
  if(b.classId==='one_punch'&&target){const lead=windup(b,ticks)/60*.75;s.aim=angle(b,{x:clamp(target.x+target.vx*lead,target.r,a.width-target.r),y:clamp(target.y+target.vy*lead,target.r,a.height-target.r)});}
  // Correct the old heading-only draw before its warning begins. Once the
  // warning is visible, its path is locked and still may miss or be intercepted.
  if(b.classId==='flash_draw'){
    const lead=windup(b,ticks)/60+Math.min(.18,distance(b,target??b)/800);
    // Account for the visible windup and a bounded travel time before locking
    // the route. Reflect the estimate at walls; do not home after the cue.
    const fold=(v,lo,hi)=>{const span=hi-lo,n=((v-lo)%(span*2)+span*2)%(span*2);return lo+(n<=span?n:span*2-n);};
    const point=target?{x:fold(target.x+(target.vx+target.kx*.5)*lead,target.r,a.width-target.r),y:fold(target.y+(target.vy+target.ky*.5)*lead,target.r,a.height-target.r)}:b;
    const desired=target?angle(b,point):b.heading,turn=s.stage>=1?1.1:.85;
    s.aim=b.heading+clamp(delta(desired,b.heading),-turn,turn);
  }
  if(b.classId==='wall_runner'&&s.stage>=2&&target){const candidates=[s.aim,s.aim-.2618,s.aim+.2618];s.aim=candidates.sort((x,y)=>segmentDistance(target,b.x,b.y,b.x+Math.cos(x)*70,b.y+Math.sin(x)*70).distance-segmentDistance(target,b.x,b.y,b.x+Math.cos(y)*70,b.y+Math.sin(y)*70).distance)[0];}
  domainKineticAim(a,b,name,c);
  if(b.classId==='domino_builder')s.path=Array.from({length:3},(_,i)=>({x:b.x+Math.cos(s.aim)*(25+i*30),y:b.y+Math.sin(s.aim)*(25+i*30)}));
  if(b.classId==='burrower'){const destination=target?{x:target.x+target.vx*.35,y:target.y+target.vy*.35}:null;if(destination)s.aim=angle(b,destination);s.path=motionPath(a,b,s.aim,Math.min(165,destination?distance(b,destination):165),0,b.r);}
  if(b.classId==='flash_draw'||b.classId==='wall_runner'){tryAwake(a,b,c);const speed=(b.classId==='flash_draw'?400:350)*(b.trait?.id==='stability'?.94:1);s.path=motionPath(a,b,s.aim,speed*(b.classId==='flash_draw'?21:24)/60,hasAwake(b)?2:1,b.r);if(b.classId==='wall_runner'&&hasAwake(b)){const lo=a.inset+b.r,p1={x:clamp(b.x+Math.cos(s.aim)*speed*.2,lo,a.width-lo),y:clamp(b.y+Math.sin(s.aim)*speed*.2,lo,a.height-lo)},sign=Math.sin(s.aim)>0?-1:1;s.path=[p1,{x:clamp(p1.x+Math.cos(s.aim+sign*Math.PI/2)*speed*.2,lo,a.width-lo),y:clamp(p1.y+Math.sin(s.aim+sign*Math.PI/2)*speed*.2,lo,a.height-lo)}];}s.pathIndex=0;}
  s.root=root(a,b);domainHeroCue(a,b,name,c);phase(a,b,c,name,windup(b,ticks),{warning:true,waypoints:s.path});}
function cool(a,b,c,ticks=HEROES[b.classId].cooldown){b.hero.phase='idle';b.hero.next=a.tick+ticks;b.hero.until=0;}
const finisherApi={tryAwake,endAwake,note,phase,arc,entityHit,partDamage};
function nextAction(a,b,c){
  const s=b.hero,p=HEROES[b.classId],t=a.tick,target=c.nearby(a,b,Infinity,b,1)[0];s.aim=target?angle(b,target):b.heading;s.root=root(a,b);
  domainCueAim(a,b,target,c);
  switch(b.classId){
    case 'fuse_bomber':{const awake=tryAwake(a,b,c);queueSpawn(a,b,c,'hero-bomb',()=>Array.from({length:awake?1:2},(_,i)=>({x:b.x+Math.cos(s.aim)*18,y:b.y+Math.sin(s.aim)*18,vx:Math.cos(s.aim+(i?-.18:.18))*150,vy:Math.sin(s.aim+(i?-.18:.18))*150,r:awake?10:7,power:awake?1.6:.65,phase:'created',armAt:t+i*18+12,launchAt:t+i*18,fuseAt:t+i*18+(awake?114:96),expires:t+i*18+130,bounces:0,chainDepth:0,chainCount:0,attackCap:awake?1.6:1.1,tags:['physical'],budgetIds:awake?[b.awakeningState.root]:[],awakeningId:awake?b.awakeningState.id:undefined})),{count:awake?1:2,onCommit:()=>cool(a,b,c)});break;}
    case 'spark_alchemist':{tryAwake(a,b,c);queueSpawn(a,b,c,'hero-powder',{x:clamp(b.x+Math.cos(s.aim)*38,b.r,a.width-b.r),y:clamp(b.y+Math.sin(s.aim)*38,b.r,a.height-b.r),r:hasAwake(b)?48:width(b,42),phase:'powder',halfAngle:hasAwake(b)?Math.PI:s.stage>=1?.8:Math.PI,readyAt:t+windup(b,36),expires:t+windup(b,36)+120,power:hasAwake(b)?1.7:1,angle:s.aim,awakeningId:hasAwake(b)?b.awakeningState.id:undefined,budgetIds:hasAwake(b)?[b.awakeningState.root]:[]},{field:true,onCommit:()=>{s.igniteAt=a.tick+windup(b,36);cool(a,b,c);}});break;}
    case 'ember_pact':{if(b.hp/b.maxHp<.4||(s.cost??0)>=.12){cue(a,b,c,'horn-ready',18);break;}const cost=Math.min(b.maxHp*.04,b.hp-1);b.hp-=cost;s.cost=(s.cost??0)+.04;note(a,b,c,'cost','ember-pact',{hpCost:cost});phase(a,b,c,'contract',90);break;}
    case 'tai_chi':case 'sand_regent':case 'one_punch':case 'duel_guard':case 'gulper':case 'burrower':case 'flash_draw':case 'domino_builder':case 'balloon_brawler':
      if(b.classId==='sand_regent'&&s.resource<2){s.next=t+6;break;}
      if(b.classId==='one_punch'){phase(a,b,c,'charging',p.cooldown);break;}
      if(b.classId==='gulper'){s.ateThisMouth=false;s.mouthAim=s.aim;phase(a,b,c,'mouth',36);s.spitAt=t+36+windup(b,18);break;}
      if(b.classId==='duel_guard'){phase(a,b,c,'guard',13);s.parried=false;break;}
      if(b.classId==='balloon_brawler'){tryAwake(a,b,c);s.cycleAt=t;s.aim=target?angle(b,target):b.heading;s.leaks=0;domainKineticInflateStart(a,b,c);phase(a,b,c,'inflate',hasAwake(b)?30:48);break;}
      cue(a,b,c,b.classId==='burrower'?'burrow-warning':b.classId==='flash_draw'?'draw-warning':'windup');break;
    case 'bubble_crafter':case 'iceberg_sculptor':case 'cue_master':{
      if(own(a,b)){if(b.classId==='cue_master'){const o=own(a,b);o.vx=Math.cos(s.aim)*300;o.vy=Math.sin(s.aim)*300;o.rootAttackId=s.root;if(s.stage>=2&&!s.domainCueAimApplied){const target=c.nearby(a,o,Infinity,b,1)[0];if(target){const th=Math.atan2(o.vy,o.vx)+clamp(delta(angle(o,target),Math.atan2(o.vy,o.vx)),-.2618,.2618),speed=Math.hypot(o.vx,o.vy);o.vx=Math.cos(th)*speed;o.vy=Math.sin(th)*speed;}}o.lastImpulseActor=b.id;o.ownerPropelled=true;o.hit.clear();o.shotAt=t;
        if(a.sig){o.bounces=0;delete o.bankTick;delete o.bankPoints;}tryAwake(a,b,c,true,true);if(hasAwake(b)){o.waypoints=wallRoute(a,o,s.aim,3,o.r);o.waypoint=0;o.launchAt=t+18;o.warning=true;o.phase='route-warning';o.vx=o.vy=0;}else{o.waypoints=undefined;}o.awakeningId=hasAwake(b)?b.awakeningState.id:undefined;o.budgetIds=hasAwake(b)?[b.awakeningState.root]:[];o.attackCap=hasAwake(b)?1.8:2.4;
        // A fresh root reuses the surviving cue. Publish that actual
        // re-launch with the same signal as the original committed field.
        if(a.sig&&!o.warning)note(a,b,c,'field','hero-cue',{objectId:o.id,rootAttackId:s.root,x:o.x,y:o.y,r:o.r,expires:o.expires});
      }cool(a,b,c);break;}
      if(b.classId!=='bubble_crafter')tryAwake(a,b,c);const bubble=b.classId==='bubble_crafter',ice=b.classId==='iceberg_sculptor',hp=partHP(b,bubble?.08:ice?.12:.14);
      queueSpawn(a,b,c,bubble?'hero-bubble':ice?'hero-ice':'hero-cue',{x:b.x+Math.cos(s.aim)*31,y:b.y+Math.sin(s.aim)*31,r:bubble?Math.min(27.3,b.r*1.8):ice?(hasAwake(b)?10:16):10,lineR:ice&&hasAwake(b)?10:undefined,length:ice&&hasAwake(b)?48:undefined,angle:s.aim,vx:Math.cos(s.aim)*(bubble?55:220),vy:Math.sin(s.aim)*(bubble?55:220),hp,maxHp:hp,mass:bubble?1+(s.stage>=1?.3:0):ice?1.5:1.15,expires:t+(bubble?108:ice?168:420),solid:!bubble,tags:['physical','cuttable',...(ice?['ice']:[])],power:p.power,bounces:0,ownerPropelled:true,lastImpulseActor:b.id,attackCap:hasAwake(b)?1.8:2.4,awakeningId:hasAwake(b)?b.awakeningState.id:undefined,budgetIds:hasAwake(b)?[b.awakeningState.root]:[]},{field:true,onCommit:()=>cool(a,b,c)});break;}
    case 'magnet_lord':{tryAwake(a,b,c);queueSpawn(a,b,c,'hero-magnetic-field',{r:65,phase:'polarity',expires:t+60,angle:s.aim,turns:new Map(),awakeningId:hasAwake(b)?b.awakeningState.id:undefined},{field:true,onCommit:()=>{s.metalAt=a.tick+windup(b,18);cool(a,b,c);}});break;}
    case 'photon_disc':if(!own(a,b)){tryAwake(a,b,c);shot(a,b,c,'hero-disc',{r:7,speed:280,power:.6,life:hasAwake(b)?168:150,launchAt:hasAwake(b)?t+18:t,warning:hasAwake(b),phase:hasAwake(b)?'route-warning':'out',tags:['energy','reflectable','absorbable'],returning:false,bounces:0,waypoints:hasAwake(b)?wallRoute(a,b,s.aim,2,7):undefined,waypoint:0,attackCap:hasAwake(b)?1.7:1.2,hitCount:new Map(),hitEver:false});cool(a,b,c);}break;
    case 'volt_yoyo':phase(a,b,c,'extend',48);s.tipHits=new Map();s.effectiveTipRoot=null;break;
    case 'scrap_mech':if(s.stage===2&&b.hp/b.maxHp<=.3&&b.domainState.scrapParts?.some(p=>p?.recovered)&&tryAwake(a,b,c)){phase(a,b,c,'drill',108);}else cool(a,b,c);break;
    case 'symbiote':if(s.parts.every(p=>p.hp>0)&&tryAwake(a,b,c))phase(a,b,c,'roar-warning',30);else {s.side=(s.side??0)^1;phase(a,b,c,'tentacle',36);}break;
    case 'crescent_reaper':tryAwake(a,b,c);phase(a,b,c,'reap',72);break;
    case 'infinity_adept':queueSpawn(a,b,c,'hero-space-barrier',{r:58,energy:s.demoExhaust?0:3,phase:'barrier',expires:t+60,seen:new Set(),inside:new Set(a.balls.filter(q=>distance(q,b)<58).map(q=>q.id)),releaseAt:t+48+windup(b,18)-18},{field:true,onCommit:()=>cool(a,b,c)});break;
    case 'chronarch':{tryAwake(a,b,c);const q=target??b;queueSpawn(a,b,c,'hero-time-field',{angle:s.aim,x:q.x+q.vx*(s.stage>=1?.25:0),y:q.y+q.vy*(s.stage>=1?.25:0),r:42,warning:true,readyAt:t+30,expires:t+30+(hasAwake(b)?15:9),phase:'warning',held:[],awakeningId:hasAwake(b)?b.awakeningState.id:undefined,budgetIds:hasAwake(b)?[b.awakeningState.root]:[]},{field:true,onCommit:()=>{s.needleAt=a.tick+windup(b,12);cool(a,b,c);}});break;}
    case 'room_surgeon':queueSpawn(a,b,c,'hero-room-zone',{r:82,x:b.x,y:b.y,warning:true,readyAt:t+windup(b,27),expires:t+windup(b,27)+24,phase:'warning',targetId:target?.id},{field:true,onCommit:()=>cool(a,b,c)});break;
    case 'trickster':{tryAwake(a,b,c);queueSpawn(a,b,c,'hero-spring',{x:b.x+Math.cos(b.heading)*24,y:b.y+Math.sin(b.heading)*24,r:19,phase:'spring',attackCap:hasAwake(b)?1.7:1.2,expires:t+150,angle:s.aim,awakeningId:hasAwake(b)?b.awakeningState.id:undefined,budgetIds:hasAwake(b)?[b.awakeningState.root]:[]},{field:true,onCommit:()=>cool(a,b,c)});break;}
    case 'turret_engineer':if(!own(a,b)){const hp=partHP(b,.15);queueSpawn(a,b,c,'hero-turret',{r:12,hp,maxHp:hp,solid:true,anchored:true,tags:['physical','metal','cuttable','anchored'],expires:t+300,fireAt:t+windup(b,12),chargeAt:t,phase:'charge',growth:s.demoTurret?2:0,shotHits:s.demoTurret?4:0,shots:0},{field:true,onCommit:()=>cool(a,b,c)});}else cool(a,b,c,6);break;
    case 'thread_puppet':if(!own(a,b)){const hp=partHP(b,.12);queueSpawn(a,b,c,'hero-puppet',{r:10,hp,maxHp:hp,tags:['physical','cuttable'],expires:t+420,phase:'out',returning:false,travel:0,power:.5,summon:true,hitCount:new Map(),angle:s.aim,hitEver:false},{field:true,onCommit:()=>cool(a,b,c)});}else cool(a,b,c,6);break;
    case 'wall_runner':s.wallReady=true;s.next=t+6;break;
  }
}
export function heroTimer(a,b,c){if(!b.hero)return false;const s=b.hero,p=HEROES[b.classId],t=a.tick;
  heroFinisherTimer(a,b,c,finisherApi);
  if(s.pullRecords){for(const pull of s.pullRecords){const q=a.index.get(pull.id);if(!q?.alive||deniesMotion(a,q,b,'reaper'))continue;if(t<pull.until){const th=angle(q,b)+.35;q.kx+=Math.cos(th)*4/q.cl.mass;q.ky+=Math.sin(th)*4/q.cl.mass;}else if(t===pull.until&&s.stage>=2){const th=angle(b,q)+.45;q.kx+=Math.cos(th)*30/q.cl.mass;q.ky+=Math.sin(th)*30/q.cl.mass;}}s.pullRecords=s.pullRecords.filter(p=>p.until>=t);}
  if(p.budget.proxies&&!s.proxyReserved&&!s.pending){s.pending=true;const accepted=requestHeroSpawn(a,b,{key:'weapons',kind:'proxy',count:p.budget.proxies,commit:()=>{s.pending=false;s.proxyReserved=true;return Array.from({length:p.budget.proxies},(_,i)=>({id:b.id+'/hero-proxy-'+i,hero:true,owner:b,volumes:1,r:1,x:b.x,y:b.y,active:false,kind:'hero-weapon',index:i}));}});if(!accepted)s.pending=false;return true;}
  if(s.igniteAt>0&&t>=s.igniteAt){const powder=own(a,b,'hero-powder');if(!powder||shot(a,b,c,'hero-spark',{theta:angle(b,powder),power:.35,speed:240,tags:['energy'],igniteId:powder.id}))s.igniteAt=0;}
  if(s.metalAt>0&&t>=s.metalAt&&shot(a,b,c,'hero-metal',{tags:['physical','metal','small','reflectable','capturable','absorbable'],speed:260}))s.metalAt=0;
  if(s.needleAt>0&&t>=s.needleAt&&shot(a,b,c,'hero-needle',{tags:['physical','metal','small','reflectable','capturable','absorbable'],speed:200}))s.needleAt=0;
  if(b.classId==='sand_regent'&&s.resource<3&&t>=s.recoverAt){s.resource++;s.recoverAt=t+90;}
  for(const part of s.parts)if(part.hp<=0&&t>=part.regrowAt){part.hp=part.maxHp;note(a,b,c,'part-regrow','hero-tentacle',{objectId:part.id,hp:part.hp,maxHp:part.maxHp});}
  if(b.classId==='gulper'&&s.phase==='idle'&&s.resource>0&&t>=(s.spitDeadline??Infinity))cue(a,b,c,'spit-warning',18);
  if(s.phase==='idle'){if(t>=s.next&&!s.pending)nextAction(a,b,c);return true;}
  if(t<s.until)return true;
  switch(b.classId){
    case 'ember_pact':if(s.phase==='contract'){if(hasAwake(b))arc(a,b,c,{power:1.3,range:55});endAwake(a,b,c);phase(a,b,c,'folded',36);}else if(s.phase==='horn-ready'){arc(a,b,c,{power:.65,range:38});cool(a,b,c);}else cool(a,b,c);break;
    case 'tai_chi':{const awake=tryAwake(a,b,c,s.resource>=s.resourceMax);arc(a,b,c,{theta:awake?(s.storedAim??s.aim):s.aim,power:awake?1.4:.6+Math.min(1,s.resource/180)*.4,push:90+s.resource*.6,half:s.stage>=1?1.1:.55,range:awake?70:50});if(s.stage>=2){b.kx-=Math.cos(s.aim)*45;b.ky-=Math.sin(s.aim)*45;}s.resource=0;s.storedImpulse=0;endAwake(a,b,c);cool(a,b,c);break;}
    case 'sand_regent':{if(s.resource<2){cool(a,b,c,6);break;}const awake=tryAwake(a,b,c,s.resource===3&&b.domainState.sandPalm?.root===s.root&&b.domainState.sandPalm.ultimateEligible),cost=awake?3:2;s.resource-=cost;s.recoverAt=t+90;arc(a,b,c,{range:awake?83:64,power:awake?1.6:1.1,push:180,half:(s.stage>=1?.66:.6),...domainSandStrike(a,b,c,cost)});endAwake(a,b,c);cool(a,b,c);break;}
    case 'one_punch':if(s.phase==='charging'){tryAwake(a,b,c);cue(a,b,c,'fist-warning',27);}else if(s.phase==='fist-warning'){arc(a,b,c,{kind:'hero-fist',power:hasAwake(b)?2.2:1.8,range:hasAwake(b)?88:82,push:hasAwake(b)?285:240,half:width(b,s.stage>=1?.44:.4),heroAttackCap:hasAwake(b)?2.2:2});if(s.stage>=2)arc(a,b,c,{kind:'hero-fist-shock',origin:{x:b.x+Math.cos(s.aim)*70,y:b.y+Math.sin(s.aim)*70},range:12,half:Math.PI,power:.2,push:55,reactive:true,heroAttackCap:hasAwake(b)?2.2:2});b.kx-=Math.cos(s.aim)*(s.stage>=1?60:40);b.ky-=Math.sin(s.aim)*(s.stage>=1?60:40);endAwake(a,b,c);phase(a,b,c,'folded',60);}else cool(a,b,c,1);break;
    case 'volt_yoyo':if(s.phase==='extend'){s.retractTicks=domainYoyoRetractTicks(a,b,s.stage>=1?24:30);phase(a,b,c,'retract',s.retractTicks);}else if(s.phase==='retract'){returned(a,b,c,'yoyo',s.effectiveTipRoot===s.root);if(tryAwake(a,b,c,s.effectiveTipRoot===s.root&&b.domainState.endsAt-t>=30)){s.yoyoStrikeOrigin={x:b.x,y:b.y};s.yoyoStrikeAim=s.aim;phase(a,b,c,'head-warning',18,{r:72,warning:true});}else{endAwake(a,b,c);cool(a,b,c,Math.round(42*(b.trait?.id==='quick_return'?.65:1)));}}else if(s.phase==='head-warning'){phase(a,b,c,'head-strike',12);s.tipHits=new Map();}else{endAwake(a,b,c);cool(a,b,c,60);}break;
    case 'scrap_mech':endAwake(a,b,c);s.spentDrill=true;cool(a,b,c);break;
    case 'domino_builder':{tryAwake(a,b,c);queueSpawn(a,b,c,'hero-domino',{x:b.x+Math.cos(s.aim)*25,y:b.y+Math.sin(s.aim)*25,r:width(b,22),angle:s.aim,phase:'fall',waypoints:s.path,index:0,nextAt:t,expires:t+36,attackCap:hasAwake(b)?1.7:1.2,hitCount:new Map(),awakeningId:hasAwake(b)?b.awakeningState.id:undefined,budgetIds:hasAwake(b)?[b.awakeningState.root]:[]},{field:true,onCommit:()=>cool(a,b,c)});break;}
    case 'symbiote':if(s.phase==='roar-warning')phase(a,b,c,'cross-swing',18);else {s.regrowExtra=30;endAwake(a,b,c);cool(a,b,c,36);}break;
    case 'gulper':if(s.phase==='mouth'){if(s.resource===1&&t<(s.spitDeadline??0)){cool(a,b,c);break;}cue(a,b,c,'spit-warning',18);}else {tryAwake(a,b,c,s.resource===2);shot(a,b,c,'hero-spit',{power:hasAwake(b)?1.7:s.resource?1.05:.6,r:width(b,s.resource?11:6),ateFood:s.resource>0,speed:250,tags:['physical','small','reflectable','capturable','absorbable'],onCommit:()=>{const recoil=s.stage>=2?85:45;b.kx-=Math.cos(s.aim)*recoil;b.ky-=Math.sin(s.aim)*recoil;s.resource=0;s.spitDeadline=0;resize(a,b,s.baseR,s.baseMass,s.baseSpeed);endAwake(a,b,c);cool(a,b,c);}});}break;
    case 'burrower':if(s.phase==='burrow-warning'){tryAwake(a,b,c);if(hasAwake(b))arc(a,b,c,{power:.65,range:28,half:Math.PI});s.start={x:b.x,y:b.y};s.correctedBurrow=false;phase(a,b,c,'burrow',33);b.vx=Math.cos(s.aim)*300;b.vy=Math.sin(s.aim)*300;}else if(s.phase==='burrow'){arc(a,b,c,{power:hasAwake(b)?.95:.9,range:width(b,32),half:Math.PI,push:s.stage?105:70});endAwake(a,b,c);phase(a,b,c,'recovery',39);}else cool(a,b,c);break;
    case 'flash_draw':if(s.phase==='draw-warning'){tryAwake(a,b,c);s.dashHits=new Set();s.bounces=0;phase(a,b,c,'draw',21);b.vx=Math.cos(s.aim)*400;b.vy=Math.sin(s.aim)*400;}else if(s.phase==='draw'){if(s.stage>=2)arc(a,b,c,{power:.25,range:35,theta:s.aim+Math.PI,half:.3,heroAttackCap:hasAwake(b)?1.8:1.55});endAwake(a,b,c);phase(a,b,c,'recovery',39);}else cool(a,b,c);break;
    case 'duel_guard':if(s.phase==='guard'){if(s.parried)tryAwake(a,b,c);arc(a,b,c,{power:hasAwake(b)?1.7:s.parried?1.2:.65,range:s.stage>=1?55:50,push:s.parried?90:35,half:.35,reactive:s.parried,heroTraitPrimary:s.parried});if(s.stage>=2&&s.parried){b.kx+=Math.cos(s.aim+Math.PI/2)*55;b.ky+=Math.sin(s.aim+Math.PI/2)*55;}endAwake(a,b,c);phase(a,b,c,'exposed',30);}else cool(a,b,c);break;
    case 'crescent_reaper':endAwake(a,b,c);cool(a,b,c,24);break;
    case 'balloon_brawler':if(s.phase==='inflate'){s.resource=0;s.dashHits=new Set();phase(a,b,c,'air-dash',24);b.vx=Math.cos(s.aim)*350;b.vy=Math.sin(s.aim)*350;resize(a,b,s.baseR,s.baseMass,s.baseSpeed);}else if(s.phase==='air-dash'){if(s.stage>=2){b.kx-=Math.cos(s.aim)*45;b.ky-=Math.sin(s.aim)*45;}resize(a,b,hasAwake(b)?s.baseR*.85:s.baseR,s.baseMass,s.baseSpeed);endAwake(a,b,c);phase(a,b,c,'recovery',36);}else {resize(a,b,s.baseR,s.baseMass,s.baseSpeed);cool(a,b,c,Math.max(1,p.cooldown-(t-(s.cycleAt??t))));}break;
    case 'wall_runner':if(s.phase==='wall-run'){cue(a,b,c,'jump-warning',15);}else if(s.phase==='jump-warning'){tryAwake(a,b,c);s.triangleTurned=false;phase(a,b,c,'jump',24);s.dashHits=new Set();b.vx=Math.cos(s.aim)*360;b.vy=Math.sin(s.aim)*360;}else {if(s.stage>=1){b.kx-=Math.sin(s.aim)*45;b.ky+=Math.cos(s.aim)*45;}endAwake(a,b,c);cool(a,b,c);}break;
    default:cool(a,b,c);
  }return true;
}
function resize(a,b,r,mass,speed){b.r=r;b.cl.mass=mass;b.cl.speed=speed;b.x=clamp(b.x,a.inset+r,a.width-a.inset-r);b.y=clamp(b.y,a.inset+r,a.height-a.inset-r);}
function returned(a,b,c,kind,effective,attackId=b.hero.root){note(a,b,c,'return-complete',kind,{rootAttackId:attackId,effective});if(effective&&kind!=='yoyo')grow(a,b,attackId+':return',c);}
function entityHit(a,o,t,c,power=o.power,push=50,extra={}){
  if(o.hit?.has(t.id))return false;o.hit?.add(t.id);
  const b=o.owner;primary(a,b,t,c,o.kind,power,o,{attackId:o.rootAttackId,push,projectile:o.field?undefined:o,heroEntity:o,heroPrimary:!(o.chainDepth>0||o.kind==='hero-spring'||o.kind==='hero-ice'&&!o.ownerPropelled),reactive:o.chainDepth>0||o.kind==='hero-spring'||o.kind==='hero-ice'&&!o.ownerPropelled,summon:!!o.summon,heroBudgetIds:o.budgetIds??[],heroAttackCap:o.attackCap,awakeningId:o.awakeningId,awake:!!o.awakeningId,...extra});return true;
}
function allowedDamage(a,b,defender,amount,ids=[]){
  if(amount<=0)return 0;let value=amount;
  for(const id of ids){const budget=a.heroBudgets?.get(id);if(!budget)continue;const cap=Math.min(budget.attack*(budget.coefficient??2.75),(defender.initialMaxHp??defender.maxHp)*(budget.hpFraction??.30)),used=(budget.used.get(defender.id)??0)+(budget.reserved?.get(defender.id)??0);const total=[...budget.used.values(),...(budget.reserved?.values()??[])].reduce((n,x)=>n+x,0);value=Math.min(value,Math.max(0,cap-used),Math.max(0,(budget.totalCap??Infinity)-total));}
  return value;
}
function spendDamage(a,defender,value,ids=[]){for(const id of ids){const budget=a.heroBudgets?.get(id);if(budget)budget.used.set(defender.id,(budget.used.get(defender.id)??0)+value);}}
export function heroDamageBudget(a,h,amount,spend=false){const ids=h.heroBudgetIds??h.projectile?.budgetIds??[];let n=allowedDamage(a,h.source,h.target,amount,ids);if(h.heroAttackCap){a.heroAttackDamage??=new Map();const key=h.attackId+'/'+h.target.id;n=Math.min(n,Math.max(0,h.heroAttackCap*h.source.atk-(a.heroAttackDamage.get(key)??0)));if(spend){a.heroAttackDamage.set(key,(a.heroAttackDamage.get(key)??0)+n);h.heroAttackReservation={key,amount:n};}}if(spend){h.heroReserved=n;h.heroBudgetIds=ids;for(const id of ids){const budget=a.heroBudgets?.get(id);if(budget){budget.reserved??=new Map();budget.reserved.set(h.target.id,(budget.reserved.get(h.target.id)??0)+n);}}}return n;}
function budgetForAttack(a,o,t,power){return power;}
function partDamage(a,part,attacker,power,attackId,c,budgetIds=[],origin=attacker,alreadyScaled=false){
  if(part?.partRef)part=part.partRef;
  if(!part||part.hp<=0||part.owner===attacker||allied(part.owner,attacker)||!part.owner?.alive)return false;const ledgers=budgetIds.map(id=>a.heroBudgets?.get(id)).filter(l=>l?.domainId),domainLedger=ledgers.find(l=>l.ownerId===attacker.id)??ledgers.at(-1);if(domainLedger){const owner=a.index.get(domainLedger.ownerId);if(!domainSourceAllowed(a,owner,part)||!domainSourceAllowed(a,owner,origin))return false;}
  part.damageRoots??=new Map();if(part.damageRoots.get(attackId)===a.tick)return true;part.damageRoots.set(attackId,a.tick);if(part.damageRoots.size>64)part.damageRoots.delete(part.damageRoots.keys().next().value);
  const defender=part.owner,raw=power*attacker.atk*(attacker.trait?.id==='reinforced_parts'?.94:1)*(alreadyScaled?1:burningMultiplier(a)),value=Math.min(part.hp,allowedDamage(a,attacker,defender,raw,budgetIds));
  part.hp-=value;spendDamage(a,defender,value,budgetIds);note(a,attacker,c,'part-hit',part.kind??'hero-part',{x:part.x,y:part.y,objectId:part.id,domainId:domainLedger?.domainId,damage:value,hp:part.hp,maxHp:part.maxHp,rootAttackId:attackId,defenderId:defender.id},defender);
  if(value>0){a.heroPartClaims??=new Map();a.heroPartClaims.set(attackId+'/'+defender.id,a.tick);if(a.heroPartClaims.size>1024)for(const [key,tick]of a.heroPartClaims)if(a.tick-tick>600)a.heroPartClaims.delete(key);}
  if(part.hp<=0){part.destroyed=true;part.regrowAt=a.tick+120+(defender.hero?.regrowExtra??0);note(a,attacker,c,'part-break',part.kind??'hero-part',{x:part.x,y:part.y,objectId:part.id,rootAttackId:attackId},defender);if(defender.classId==='turret_engineer'){defender.hero.stage=0;defender.hero.progress=0;defender.evolution.stage=0;defender.hero.next=a.tick+120;}if(['cue_master','thread_puppet'].includes(defender.classId))defender.hero.next=a.tick+120;}
  return value>0;
}
function damagePartsInArc(a,b,c,origin,range,half,theta,power,attackId,awake,extra={}){
  if(CUT_KINDS.has(b.classId))for(const p of a.heroProxies??[])if(p.active&&p.kind==='hero-puppet-thread'&&p.owner!==b&&!allied(p.owner,b)){const near=segmentDistance(origin,p.x,p.y,p.x2,p.y2),point={x:p.x+(p.x2-p.x)*near.t,y:p.y+(p.y2-p.y)*near.t};if(near.distance<=range+(p.lineR??2)&&Math.abs(delta(angle(origin,point),theta))<=half)cutThread(a,p,b,attackId,c);}
  for(const p of [...a.objects,...(a.heroProxies??[])])if(p.hero&&p.hp>0&&p.owner!==b&&!allied(p.owner,b)){
    let from=origin,reach=range,halfAngle=half,aim=theta,damage=power,budgets=extra.heroBudgetIds??(awake?[b.awakeningState.root]:[]);
    if(extra.domainId&&!domainSourceAllowed(a,b,p)){const normal=extra.domainNormal;if(!normal||!domainShapeContains(normal,p,p.r))continue;from=normal;reach=normal.r;halfAngle=normal.halfAngle;aim=normal.angle;damage=normal.power??power;budgets=normal.budgetIds??[];}
    if(distance(from,p)>reach+p.r||Math.abs(delta(angle(from,p),aim))>halfAngle)continue;
    const body=p.owner;if(distance(from,body)-body.r<distance(from,p)-p.r&&Math.abs(delta(angle(from,body),aim))<=halfAngle)continue;
    partDamage(a,p,b,damage,attackId,c,budgets,from);
  }
}
function segmentDistance(p,x,y,x2,y2){const dx=x2-x,dy=y2-y,n=dx*dx+dy*dy,t=n?clamp(((p.x-x)*dx+(p.y-y)*dy)/n,0,1):0;return {distance:Math.hypot(p.x-x-dx*t,p.y-y-dy*t),t};}
function cutThread(a,thread,attacker,attackId,c){const puppet=own(a,thread.owner,'hero-puppet');if(!puppet||thread.cutAt===a.tick)return false;thread.cutAt=a.tick;thread.active=false;puppet.cancelled=true;puppet.destroyed=true;thread.owner.hero.next=a.tick+120;note(a,attacker,c,'part-break','hero-puppet-thread',{x:(thread.x+thread.x2)/2,y:(thread.y+thread.y2)/2,objectId:thread.id,rootAttackId:attackId,defenderId:thread.owner.id,cut:true},thread.owner);return true;}
export function heroCutWeapon(a,b,w,c){if(!a.hasHeroes||!CUT_KINDS.has(w.kind))return;for(const p of a.heroProxies??[])if(p.active&&p.kind==='hero-puppet-thread'&&p.owner!==b&&!allied(p.owner,b)){const start={x:w.px??w.x,y:w.py??w.y},end={x:w.x,y:w.y},cut=sweptCircleCapsuleTOI(start,end,p,w.r),body=sweptCircleCapsuleTOI(start,end,{x:p.owner.x,y:p.owner.y,r:p.owner.r},w.r);if(cut<=1&&cut<=body)cutThread(a,p,b,w.id??b.id+'/cut/'+a.tick,c);}}
// A projectile hits the first tangible part before a later body; one impact is consumed once.
export function heroProjectilePart(a,o,x,y,c){
  if(!a.hasHeroes)return false;
  if(o.cancelled)return true;
  const candidates=[];
  const toi=(p,r)=>{const dx=x-o.x,dy=y-o.y,fx=o.x-p.x,fy=o.y-p.y,aa=dx*dx+dy*dy,cc=fx*fx+fy*fy-r*r;if(cc<=0)return 0;if(!aa)return Infinity;const bb=2*(fx*dx+fy*dy),disc=bb*bb-4*aa*cc;return disc<0?Infinity:(-bb-Math.sqrt(disc))/(2*aa);};
  for(const q of a.balls)if(q.alive&&q!==o.owner&&!allied(q,o.owner)&&q.hero?.phase!=='burrow'){
    candidates.push({id:q.id,action:'body',toi:toi(q,q.r+o.r),entity:q});
    if(q.classId==='gulper'&&q.hero.phase==='mouth'&&!q.hero.ateThisMouth&&q.hero.resource<2&&interactionAllowed('capture',o)&&Math.abs(delta(angle(q,o),q.hero.aim))<(q.hero.stage>=1?.8:.6))candidates.push({id:q.id,action:'capture',toi:toi(q,q.r+o.r+8),entity:q});
  }
  for(const f of a.objects)if(f.kind==='hero-space-barrier'&&f.owner!==o.owner&&!allied(f.owner,o.owner)&&f.energy>0&&!f.seen.has(o.id)&&distance(o,f)>f.r&&Math.hypot(x-f.x,y-f.y)<=f.r&&interactionAllowed('capture',o)){
    o.vx*=.6;o.vy*=.6;f.energy--;f.seen.add(o.id);grow(a,f.owner,f.rootAttackId+':'+o.id,c);note(a,f.owner,c,'skill','hero-barrier-slow',{objectId:o.id,energy:f.energy});
  }
  for(const p of [...a.objects,...(a.heroProxies??[])])if(p!==o&&p.hero&&p.hp>0&&p.owner!==o.owner&&!allied(p.owner,o.owner)&&p.owner.alive)candidates.push({id:p.id,action:'part',toi:p.x2!=null?sweptCircleCapsuleTOI({x:o.x,y:o.y},{x,y},p,o.r):toi(p,p.r+o.r),entity:p});
  if(CUT_KINDS.has(o.kind))for(const p of a.heroProxies??[])if(p.active&&p.kind==='hero-puppet-thread'&&p.owner!==o.owner&&!allied(p.owner,o.owner))candidates.push({id:p.id,action:'cut',toi:sweptCircleCapsuleTOI({x:o.x,y:o.y},{x,y},p,o.r),entity:p});
  const first=firstValidContact(candidates);if(!first||first.action==='body')return false;
  if(first.action==='cut'){cutThread(a,first.entity,o.owner,o.rootAttackId??o.id,c);o.retired=true;return true;}
  if(first.action==='capture'){const eater=first.entity;eater.hero.resource++;eater.hero.resourceMax=2;eater.hero.ateThisMouth=true;if(!eater.hero.spitDeadline)eater.hero.spitDeadline=a.tick+240;o.cancelled=true;note(a,eater,c,'block','hero-gulp',{captured:true,objectId:o.id,creatorId:o.creatorId,damageOwnerId:o.damageOwnerId,rootAttackId:o.rootAttackId});return true;}
  partDamage(a,first.entity,o.owner,o.power,o.rootAttackId??o.id,c,o.budgetIds??[],o);o.retired=true;return true;
}
function solidBounce(a,o,from){const candidates=a.objects.filter(p=>p!==o&&!p.cancelled&&(p.solid||p.kind==='wallsegment'));for(const p of candidates){const toi=sweptCircleCapsuleTOI(from,o,p,o.r);if(toi>1)continue;const contact={x:from.x+(o.x-from.x)*toi,y:from.y+(o.y-from.y)*toi},near=segmentDistance(contact,p.x,p.y,p.x2??p.x,p.y2??p.y),cx=p.x+((p.x2??p.x)-p.x)*near.t,cy=p.y+((p.y2??p.y)-p.y)*near.t,th=Math.atan2(contact.y-cy,contact.x-cx),nx=Math.cos(th),ny=Math.sin(th),inward=o.vx*nx+o.vy*ny;if(inward>=0)continue;o.x=contact.x+nx*.05;o.y=contact.y+ny*.05;o.vx-=2*inward*nx;o.vy-=2*inward*ny;o.bounces=(o.bounces??0)+1;return true;}return false;}
function reflectEdge(a,o){let bounce=false;const lo=a.inset+o.r,right=a.width-lo,bottom=a.height-lo;if(o.x<lo||o.x>right){o.vx*=-1;bounce=true;}if(o.y<lo||o.y>bottom){o.vy*=-1;bounce=true;}o.x=clamp(o.x,lo,right);o.y=clamp(o.y,lo,bottom);if(bounce)o.bounces=(o.bounces??0)+1;return bounce;}
function explode(a,o,c){if(o.phase==='spent')return;o.phase='spent';const b=o.owner,awake=!!o.awakeningId,range=awake?b.r*4:b.r*3*(o.bounces&&b.hero.stage>=1?1.1:1);let n=0;
  for(const t of a.balls.filter(t=>t.alive&&distance(t,o)<=range+t.r).sort((u,v)=>distance(u,o)-distance(v,o)||u.tie-v.tie).slice(0,3)){
    const power=budgetForAttack(a,o,t,o.power*(t===b?.5:1));if(power>0){entityHit(a,o,t,c,power,(o.bounces&&b.hero.stage>=2?1.2:1)*140,{heroSelf:t===b,heroPrimary:t!==b});n++;}}
  const causal=o.causalRootId??o.rootAttackId;a.heroChains??=new Map();if(!a.heroChains.has(causal))a.heroChains.set(causal,{ids:new Set([o.id]),linked:0,at:a.tick});const chain=a.heroChains.get(causal);
  for(const other of a.objects)if(other!==o&&other.kind==='hero-bomb'&&other.phase==='armed'&&distance(o,other)<=range+other.r&&(o.chainDepth??0)<2&&chain.linked<2&&!chain.ids.has(other.id)){other.fuseAt=Math.min(other.fuseAt,domainBombChainAt(a,other,a.tick+9));other.chainDepth=(o.chainDepth??0)+1;other.causalRootId=causal;other.budgetIds=[...new Set([...(other.budgetIds??[]),...(o.budgetIds??[])])].slice(0,3);chain.ids.add(other.id);chain.linked++;}
  if(a.heroChains.size>128)for(const [key,v]of a.heroChains)if(a.tick-v.at>300)a.heroChains.delete(key);
  note(a,b,c,'skill','hero-bomb-explode',{x:o.x,y:o.y,r:range,rootAttackId:o.rootAttackId,causalRootId:o.causalRootId,damageOwnerId:o.damageOwnerId,awakeningId:o.awakeningId,hitCount:n});o.retired=true;if(awake)endAwake(a,b,c);
}
export function heroObject(a,o,live,expired,c){if(!o.hero)return false;const b=a.index.get(o.creatorId)??o.owner,s=b.hero,t=a.tick;if(!s){expired.add(o);return true;}
  if(heroFinisherObject(a,o,live,c,finisherApi))return true;
  if(o.cancelled||o.retired||o.destroyed&&o.kind!=='hero-bubble'){expired.add(o);return true;}
  const armedBomb=o.kind==='hero-bomb'&&o.phase==='armed';if(!o.owner.alive&&!armedBomb){expired.add(o);return true;}
  const motionFrozen=isMotionFrozen(a,o);
  if(['hero-disc','hero-cue'].includes(o.kind)&&o.launchAt){if(t<o.launchAt){o.warning=true;return true;}o.warning=false;o.phase='out';o.launchAt=0;}
  switch(o.kind){
    case 'hero-bomb':if(t<o.launchAt)break;if(t>=o.armAt)o.phase='armed';if(!motionFrozen){o.x+=o.vx/60;o.y+=o.vy/60;}reflectEdge(a,o);for(const q of live)if(distance(o,q)<o.r+q.r){const theta=angle(q,o),speed=Math.min(260,Math.hypot(o.vx,o.vy)+Math.hypot(q.vx,q.vy)*.15);o.vx=Math.cos(theta)*speed;o.vy=Math.sin(theta)*speed;o.x=q.x+Math.cos(theta)*(o.r+q.r);o.y=q.y+Math.sin(theta)*(o.r+q.r);o.lastImpulseActor=q.id;}if(t>=o.fuseAt&&o.phase==='armed')explode(a,o,c);break;
    case 'hero-powder':{
      if(s.stage>=2&&t>=o.readyAt-15&&t<o.readyAt)for(const q of c.nearby(a,o,o.r,b,3)){if(deniesMotion(a,q,b,'ignition'))continue;const th=angle(q,o);q.kx+=Math.cos(th)*1.8/q.cl.mass;q.ky+=Math.sin(th)*1.8/q.cl.mass;}
      if(o.ignited){if(o.awakeningId){o.innerR??=o.r*.52;o.ignitedAt??=t;const outer=t-o.ignitedAt>=15;if(!o.innerDone||outer&&!o.outerDone){for(const q of c.nearby(a,o,o.r+30,b,30).filter(q=>distance(q,o)<=o.r+q.r&&(outer?distance(q,o)+q.r>=o.innerR:distance(q,o)<=o.innerR+q.r)).slice(0,3))entityHit(a,o,q,c,o.power,85);o.phase=outer?'outer-fire':'inner-fire';note(a,b,c,'skill','hero-ignition',{x:o.x,y:o.y,r:outer?o.r:o.innerR,innerR:outer?o.innerR:0,rootAttackId:o.rootAttackId});if(outer){o.outerDone=true;o.retired=true;endAwake(a,b,c);}else{o.innerDone=true;o.warning=true;}}}else{for(const q of c.nearby(a,o,o.r,b,3).filter(q=>Math.abs(delta(angle(o,q),o.angle))<=(o.halfAngle??Math.PI)))entityHit(a,o,q,c,o.power,85);note(a,b,c,'skill','hero-ignition',{x:o.x,y:o.y,r:o.r,rootAttackId:o.rootAttackId});o.retired=true;endAwake(a,b,c);}}break;}
    case 'hero-magnetic-field':{if(o.awakeningId&&t-o.born<24){o.warning=true;break;}if(o.awakeningId&&o.reversed)break;o.warning=false;o.polarity=o.awakeningId||s.stage>=1&&t-o.born>=30?'repel':'attract';let changed=0;for(const p of a.objects){if(changed>=3)break;if(p===o||p.field||!interactionAllowed('magnet',p)||distance(o,p)>o.r)continue;const used=o.turns.get(p.id)??0;const turnCap=Math.PI*(s.stage>=1&&!o.awakeningId&&t-o.born<30?12.5:25)/180;if(used>=turnCap)continue;const targetAngle=angle(p,o)+(o.awakeningId||s.stage>=1&&t-o.born>=30?Math.PI:0),th=Math.atan2(p.vy,p.vx),turn=clamp(delta(targetAngle,th),o.awakeningId?-.4363:-.025,o.awakeningId?.4363:.025),actual=Math.min(Math.abs(turn),turnCap-used)*Math.sign(turn),speed=Math.hypot(p.vx,p.vy);if(Math.abs(actual)<.0035)continue;p.vx=Math.cos(th+actual)*speed;p.vy=Math.sin(th+actual)*speed;o.turns.set(p.id,used+Math.abs(actual));if(p.owner!==b&&!allied(p.owner,b))grow(a,b,o.rootAttackId+':'+p.id,c);changed++;note(a,b,c,'skill','hero-magnet-bend',{objectId:p.id,turnAngle:actual,damageOwnerId:p.owner.id});}if(changed<3)for(const q of live){if(changed>=3)break;if(q===b||q.hero||!['ring','mace','trinity','saw'].includes(q.classId)||distance(o,q)>o.r||q.awakeningState?.status==='active'||o.turns.has('orbit/'+q.id))continue;const turn=clamp(delta(angle(q,o),q.angle),-.20944,.20944);q.angle+=turn;q.previousAngle=(q.previousAngle??q.angle)+turn;o.turns.set('orbit/'+q.id,Math.abs(turn));changed++;grow(a,b,o.rootAttackId+':orbit/'+q.id,c);note(a,b,c,'skill','hero-magnet-bend',{objectId:q.id,turnAngle:turn,orbit:true});}if(s.stage>=2&&!o.accelerated&&t-o.born>=30){const p=a.objects.find(p=>p.kind==='hero-metal'&&p.creatorId===b.id);if(p){const factor=Math.min(1.15,300/Math.max(1,Math.hypot(p.vx,p.vy)));p.vx*=factor;p.vy*=factor;}o.accelerated=true;}if(o.awakeningId){o.reversed=true;for(const p of a.objects)if(p.kind==='hero-metal'&&p.creatorId===b.id)p.returning=true;note(a,b,c,'skill','hero-polarity-reverse',{r:o.r});}break;}
    case 'hero-bubble':case 'hero-ice':case 'hero-cue':{
      const banks=o.bounces??0;
      if(o.waypoints&&o.waypoint<o.waypoints.length){const point=o.waypoints[o.waypoint],th=angle(o,point);o.vx=Math.cos(th)*330;o.vy=Math.sin(th)*330;if(a.sig&&o.kind==='hero-cue'){
        // Aim until this tick really reaches the wall. Only the physical rebound below counts.
        if(!motionFrozen&&distance(o,point)<330/60)o.waypoint++;
      }else if(distance(o,point)<7){o.waypoint++;o.bounces++;}}
      const from={x:o.x,y:o.y};if(!motionFrozen){o.x+=o.vx/60;o.y+=o.vy/60;}
      if(a.mason311)masonShot311(a,o,from.x,from.y,o.x,o.y);
      if(o.kind!=='hero-bubble')solidBounce(a,o,from);if(o.length){o.angle=Math.atan2(o.vy,o.vx);o.x2=o.x+Math.cos(o.angle)*o.length;o.y2=o.y+Math.sin(o.angle)*o.length;}const bounced=reflectEdge(a,o);if(bounced){o.vx*=s.stage>=2?.99:.9;o.vy*=s.stage>=2?.99:.9;if(o.kind==='hero-ice'&&s.stage>=1){const speed=Math.hypot(o.vx,o.vy),th=Math.atan2(o.vy,o.vx)+.09;o.vx=Math.cos(th)*speed;o.vy=Math.sin(th)*speed;}}
      if(a.sig&&o.kind==='hero-cue'&&o.bounces>banks){
        o.bounces=banks+Number(o.bankTick!==t);
        o.bankPoints=[...(o.bankPoints??[]).slice(-2),{x:o.x,y:o.y}];
        o.bankTick=t;
        c.emit(a,'skill','cue-bank',b,null,o.x,o.y,{count:o.bounces,rootAttackId:o.rootAttackId});
      }
      const speed=Math.hypot(o.vx,o.vy);for(const q of live)if(o.x2!=null?segmentDistance(q,o.x,o.y,o.x2,o.y2).distance<=q.r+o.r:distance(q,o)<=q.r+o.r){const closest=o.x2!=null?segmentDistance(q,o.x,o.y,o.x2,o.y2):{t:0},center={x:o.x+((o.x2??o.x)-o.x)*closest.t,y:o.y+((o.y2??o.y)-o.y)*closest.t},th=angle(center,q),overlap=Math.max(0,q.r+o.r-distance(q,center));const fixed=deniesMotion(a,q,b,o.kind);
        if(!fixed){q.x+=Math.cos(th)*overlap*.5;q.y+=Math.sin(th)*overlap*.5;}
        o.x-=Math.cos(th)*overlap*(fixed?1:.5);o.y-=Math.sin(th)*overlap*(fixed?1:.5);
        if(!fixed){const impulse=Math.max(0,(o.vx-q.vx)*Math.cos(th)+(o.vy-q.vy)*Math.sin(th));q.kx+=Math.cos(th)*Math.min(100,impulse*.45*o.mass)/q.cl.mass;q.ky+=Math.sin(th)*Math.min(100,impulse*.45)/q.cl.mass;}
        if(q!==b&&!allied(q,b)&&o.kind==='hero-bubble'&&!(o.pushAt?.get(q.id)>t)){o.pushAt??=new Map();o.pushAt.set(q.id,t+36);grow(a,b,o.rootAttackId+':push',c);}
        if(q!==b&&!allied(q,b)&&o.kind!=='hero-bubble'&&speed>90&&(o.nextHit?.get(q.id)??0)<=t){o.nextHit??=new Map();o.nextHit.set(q.id,t+36);o.hit.delete(q.id);entityHit(a,o,q,c,budgetForAttack(a,o,q,o.awakeningId?1.8:o.power),a.sig&&o.kind==='hero-cue'&&b.level>=15&&o.bounces>=3?132:120);if(o.awakeningId&&o.kind==='hero-ice')o.retired=true;if(o.awakeningId&&o.kind==='hero-cue')endAwake(a,b,c);}
        if(Math.hypot(q.vx,q.vy)>speed*.75){o.vx+=q.vx*.25;o.vy+=q.vy*.25;o.lastImpulseActor=q.id;o.ownerPropelled=q===b;}}
      o.vx*=.995;o.vy*=.995;if(o.length){const lo=a.inset+o.r;o.x2=o.x+Math.cos(o.angle)*o.length;o.y2=o.y+Math.sin(o.angle)*o.length;const dx=Math.max(0,lo-Math.min(o.x,o.x2))+Math.min(0,a.width-lo-Math.max(o.x,o.x2)),dy=Math.max(0,lo-Math.min(o.y,o.y2))+Math.min(0,a.height-lo-Math.max(o.y,o.y2));o.x+=dx;o.x2+=dx;o.y+=dy;o.y2+=dy;}
      if(o.kind==='hero-bubble'&&(t>=o.expires||o.hp<=0)){for(const q of c.nearby(a,o,o.r+12+30,b,30).filter(q=>distance(q,o)<=o.r+12+q.r).slice(0,3))entityHit(a,o,q,c,.7,90);if(s.stage>=2){b.kx-=Math.cos(angle(b,o))*50;b.ky-=Math.sin(angle(b,o))*50;}o.retired=true;endAwake(a,b,c);}break;}
    case 'hero-domino':if(t>=o.nextAt){o.halfAngle=o.index===2&&(s.stage>=2||o.awakeningId)?(o.awakeningId?.85:.65):Math.PI;o.hitCount??=new Map();for(const q of c.nearby(a,o,o.r+30,b,30).filter(q=>distance(q,o)<=o.r+q.r&&Math.abs(delta(angle(o,q),o.angle))<=o.halfAngle).slice(0,3)){const n=o.hitCount.get(q.id)??0;if(n>=2)continue;o.hitCount.set(q.id,n+1);o.hit.delete(q.id);entityHit(a,o,q,c,budgetForAttack(a,o,q,o.awakeningId&&o.index===2?1.1:.6),o.index===1&&s.stage?135:90);}note(a,b,c,'skill','hero-domino-fall',{x:o.x,y:o.y,r:o.r,index:o.index,angle:o.angle,rootAttackId:o.rootAttackId});if(++o.index===3){o.retired=true;endAwake(a,b,c);}else{o.x+=Math.cos(o.angle)*30;o.y+=Math.sin(o.angle)*30;o.nextAt=t+11;if(o.index===2&&(s.stage>=2||o.awakeningId))o.r*=1.3;}}break;
    case 'hero-space-barrier':if(!o.aimLocked&&t>=o.releaseAt-windup(b,18)){const target=c.aimTarget(a,b);s.aim=target?angle(b,target):b.heading;o.angle=s.aim;o.aimLocked=true;o.warning=true;note(a,b,c,'skill','hero-space-release-warning',{r:width(b,65),angle:s.aim,halfAngle:.55,duration:o.releaseAt-t,warning:true});}if(s.stage>=1&&o.energy>0){o.polarity=t-o.born<30?'attract':'repel';for(const q of c.nearby(a,o,o.r+12,b,3)){const d=distance(q,o);if(Math.abs(d-o.r)>12||deniesMotion(a,q,b,'space'))continue;const th=angle(q,o)+(o.polarity==='repel'?Math.PI:0);q.kx+=Math.cos(th)*2/q.cl.mass;q.ky+=Math.sin(th)*2/q.cl.mass;}}for(const q of live){const inside=distance(q,o)<=o.r;if(q===b)continue;if(inside&&!o.inside.has(q.id)&&!o.seen.has(q.id)&&o.energy>0){applyDomainAwareSlow(a,q,{ticks:15,factor:.55,source:b});o.energy--;o.seen.add(q.id);grow(a,b,o.rootAttackId+':'+q.id,c);}if(inside)o.inside.add(q.id);else o.inside.delete(q.id);}if(o.energy<=0&&!o.compressed){o.compressed=true;if(tryAwake(a,b,c)){o.releaseAt=t+18;o.expires=t+19;note(a,b,c,'skill','hero-space-compress',{r:o.r,duration:18,warning:true});}}if(t===o.releaseAt){arc(a,b,c,{range:width(b,65),power:hasAwake(b)?1.6:s.stage>=2?1:.7,push:hasAwake(b)?150:85});endAwake(a,b,c);}break;
    case 'hero-time-field':if(o.warning&&t>=o.readyAt){o.warning=false;o.phase='held';for(const q of c.nearby(a,o,o.r,b,2)){const control=domainControlDuration(a,b,o,q,o.awakeningId?15:9),duration=applyHardControl(a,q,{duration:control.duration,ownerId:b.id});if(duration){if(domainRecordControl(a,b,q,control,duration)){b.domainState.control+=duration;if(!o.domainResolved){o.domainResolved=true;note(a,b,c,'domain-action',control.domainId,{action:'resolve',domainId:control.domainId,rootAttackId:o.rootAttackId,shape:'sector',x:o.x,y:o.y,r:38,angle:o.domainNeedleAngle,halfAngle:Math.PI/3,duration:12});}note(a,b,c,'domain-control',control.domainId,{targetId:q.id,duration,rootAttackId:o.rootAttackId,domainId:control.domainId});}o.held.push(q.id);grow(a,b,o.rootAttackId,c);note(a,b,c,'control-start','hero-time',{targetId:q.id,duration,expires:t+duration},q);}}
      for(const p of a.objects.filter(p=>!p.field&&p.owner!==b&&!allied(p.owner,b)&&distance(p,o)<o.r&&!p.awakeningId).slice(0,2)){const control=domainControlDuration(a,b,o,p,o.awakeningId?15:9),duration=applyHardControl(a,p,{duration:control.duration,ownerId:b.id});if(domainRecordControl(a,b,p,control,duration)){b.domainState.control+=duration;note(a,b,c,'domain-control',control.domainId,{targetId:p.id,duration,rootAttackId:o.rootAttackId,domainId:control.domainId});}}}
      if(t>=o.expires){if(s.stage>=2||o.awakeningId)for(const q of c.nearby(a,o,o.r,b,2))entityHit(a,o,q,c,o.awakeningId?1:.4,55);for(const id of o.held)note(a,b,c,'control-end','hero-time',{targetId:id});endAwake(a,b,c);}break;
    case 'hero-room-zone':if(o.phase==='warning'&&t>=o.readyAt){o.phase='swap';const enemy=a.index.get(o.targetId),q=enemy&&distance(enemy,o)<=o.r?enemy:s.stage>=2?a.objects.find(p=>p.owner!==b&&!allied(p.owner,b)&&!p.field&&distance(p,o)<=o.r&&interactionAllowed('captureOrbit',p)):enemy,from={x:b.x,y:b.y};const result=r=>{tryAwake(a,b,c,r.ok);o.phase='cut';o.warning=true;o.readyAt=t+(hasAwake(b)?15:9);o.expires=o.readyAt+1;o.x=from.x;o.y=from.y;o.angle=q?angle(from,q):s.aim;if(s.stage>=1&&q){o.angle+=clamp(delta(Math.atan2(q.vy,q.vx),o.angle),-.2618,.2618);}o.swapped=r.ok;o.x2=hasAwake(b)&&r.ok?r.to.left.x:o.x+Math.cos(o.angle)*55;o.y2=hasAwake(b)&&r.ok?r.to.left.y:o.y+Math.sin(o.angle)*55;o.lineR=width(b,5);o.awakeningId=hasAwake(b)?b.awakeningState.id:undefined;o.budgetIds=hasAwake(b)?[b.awakeningState.root]:[];note(a,b,c,r.ok?'swap':'skill','hero-room-cut',{x:o.x,y:o.y,angle:o.angle,duration:o.readyAt-t,success:r.ok,from:r.from,to:r.to});};if(!q||distance(b,o)>o.r||distance(q,o)>o.r)result({ok:false});else queueAtomicSwap(a,b,b,q,{range:o.r*2,onResult:result});}else if(o.phase==='cut'&&t>=o.readyAt){for(const q of c.nearby(a,o,o.x2!=null?Math.hypot(o.x2-o.x,o.y2-o.y)+30:55,b,3))if(segmentDistance(q,o.x,o.y,o.x2??o.x+Math.cos(o.angle)*55,o.y2??o.y+Math.sin(o.angle)*55).distance<=q.r+width(b,5)){entityHit(a,o,q,c,o.awakeningId?1.5:.9,65);}o.retired=true;endAwake(a,b,c);}break;
    case 'hero-spring':if(o.phase==='spring'){const q=c.nearby(a,o,o.r,b,1)[0];if(q){const pushAngle=s.stage>=1?(q.x<a.width/2?Math.PI:0):o.angle;entityHit(a,o,q,c,.35,180,{nx:Math.cos(pushAngle),ny:Math.sin(pushAngle)});o.phase='anvil';o.kind='hero-anvil';o.x=clamp(q.x+q.vx*.45,a.inset+o.r,a.width-a.inset-o.r);o.y=clamp(q.y+q.vy*.45,a.inset+o.r,a.height-a.inset-o.r);o.warning=true;o.readyAt=t+windup(b,27);o.expires=o.readyAt+1;o.firstTarget=q.id;o.hit.clear();o.r=width(b,o.awakeningId?37:26);note(a,b,c,'skill','hero-anvil',{x:o.x,y:o.y,r:o.r,duration:o.readyAt-t,warning:true});}}break;
    case 'hero-anvil':if(t>=o.readyAt){for(const q of c.nearby(a,o,o.r,b,3)){const added=o.domainOriginal&&distance(q,o)>o.domainOriginal.r;entityHit(a,o,q,c,o.awakeningId?1.35:.85,145,added?{domainId:b.domainState.id,domainSource:{x:o.x,y:o.y},heroBudgetIds:[b.awakeningState.root],reactive:true,heroPrimary:false}:{});}if(s.stage>=2){b.kx-=Math.cos(angle(b,o))*65;b.ky-=Math.sin(angle(b,o))*65;}o.retired=true;endAwake(a,b,c);}break;
    case 'hero-turret':{
      if(t>=o.fireAt&&!s.pending){const q=c.nearby(a,o,210,b,1)[0];if(q&&a.objects.filter(p=>p.owner===b&&p.kind==='hero-turret-shot').length<2){s.aim=o.lockedAim??angle(o,q);o.angle=s.aim;const awake=o.growth>=2&&tryAwake(a,b,c);if(awake&&!o.overcharge){o.overcharge=true;o.fireAt=t+36;note(a,b,c,'skill','hero-turret-charge',{x:o.x,y:o.y,r:10,duration:36});break;}shot(a,b,c,'hero-turret-shot',domainTurretShot(a,b,o,{origin:o,theta:s.aim,power:hasAwake(b)?1.6:.35,speed:280,r:hasAwake(b)?9:4,tags:['physical','metal','small','reflectable','capturable','absorbable'],summon:true,turretId:o.id,maxTargets:(o.growth>=1?2:1)+(b.trait?.id==='pulse_focus'?1:0)},c));o.fireAt=t+48+(hasAwake(b)?60:0);o.chargeAt=o.fireAt-windup(b,12);endAwake(a,b,c);}else o.fireAt=t+6;}
      if(t>=o.chargeAt&&o.lockedAt!==o.chargeAt){const q=c.nearby(a,o,210,b,1)[0];if(q){o.lockedAim=angle(o,q)+(o.growth>=2?.06:0);o.angle=o.lockedAim;}o.lockedAt=o.chargeAt;}o.warning=t>=o.chargeAt&&t<o.fireAt;break;}
    case 'hero-puppet':{
      const q=c.nearby(a,o,100,b,1)[0],max=65;const prev={x:o.x,y:o.y};if(o.returning){const th=angle(o,b)+(s.stage>=2?.3:0),speed=s.stage>=1?220:180;if(!motionFrozen){o.x+=Math.cos(th)*speed/60;o.y+=Math.sin(th)*speed/60;}if(distance(o,b)<b.r+o.r){returned(a,b,c,'puppet',o.hitEver,o.rootAttackId);if(startPuppetCross(a,o,c,finisherApi))break;else{o.retired=true;s.next=t+Math.round(42*(b.trait?.id==='quick_return'?.65:1));}}}
      else{const th=q?angle(o,q):s.aim;if(!motionFrozen){o.x+=Math.cos(th)*180/60;o.y+=Math.sin(th)*180/60;}if(distance(o,b)>max||t-o.born>65){o.returning=true;if(s.stage>=2)o.hit.clear();}}
      if(distance(o,b)>max){const th=angle(b,o);o.x=b.x+Math.cos(th)*max;o.y=b.y+Math.sin(th)*max;}
      for(const target of live)if(target!==b&&c.swept(prev.x,prev.y,o.x,o.y,target,o.r+target.r)&&!o.hit.has(target.id)){entityHit(a,o,target,c,.5*(b.trait?.id==='quick_return'?.85:1),50);}
      break;}
    case 'hero-puppet-arm':o.x=b.x+Math.cos(s.aim)*50;o.y=b.y+Math.sin(s.aim)*50;o.warning=t<o.readyAt;if(t>=o.readyAt&&o.phase==='arm-warning'){o.phase='arm';for(const q of c.nearby(a,o,o.r+14,b,2))entityHit(a,o,q,c,1.5,165);}if(t>=o.expires)endAwake(a,b,c);break;
    default:{
      const oldX=o.x,oldY=o.y;if(o.kind==='hero-metal'&&o.returning){const th=angle(o,b),speed=Math.hypot(o.vx,o.vy);o.vx=Math.cos(th)*speed;o.vy=Math.sin(th)*speed;if(distance(o,b)<b.r+o.r){o.retired=true;break;}}
      if(o.kind==='hero-disc'&&o.waypoints&&!o.returning){const point=o.waypoints[o.waypoint];if(point){const th=angle(o,point);o.vx=Math.cos(th)*280;o.vy=Math.sin(th)*280;if(distance(o,point)<=6){o.waypoint++;o.bounces++;if(o.waypoint>=o.waypoints.length)o.returning=true;}}}
      if(o.kind==='hero-disc'&&o.returning){if(!o.returnHitsReset){o.hit.clear();o.returnHitsReset=true;}const home=o.owner,th=angle(o,home)+(s.stage>=2?.22:0),speed=290;o.vx=Math.cos(th)*speed;o.vy=Math.sin(th)*speed;if(distance(o,home)<=home.r+o.r+5){if(home===b){returned(a,b,c,'disc',o.bouncedHit,o.rootAttackId);s.next=t+Math.round(40*(b.trait?.id==='quick_return'?.65:1));}o.retired=true;endAwake(a,b,c);break;}}
      if(!motionFrozen){o.x+=o.vx/60;o.y+=o.vy/60;}
      if(o.kind==='hero-disc'){const bounce=solidBounce(a,o,{x:oldX,y:oldY})||reflectEdge(a,o);if(bounce)domainDiscBounce(a,o,c);if(bounce&&o.bounces===1&&s.stage>=1){const q=c.nearby(a,o,Infinity,b,1)[0];if(q){const th=Math.atan2(o.vy,o.vx),turn=clamp(delta(angle(o,q),th),-.1745,.1745),speed=Math.hypot(o.vx,o.vy);o.vx=Math.cos(th+turn)*speed;o.vy=Math.sin(th+turn)*speed;}}if(o.bounces>=2||t-o.born>95)o.returning=true;if(o.returning&&!o.returnHitsReset){o.hit.clear();o.returnHitsReset=true;}}
      else if(o.x<a.inset||o.x>a.width-a.inset||o.y<a.inset||o.y>a.height-a.inset){o.retired=true;break;}
      if(o.kind==='hero-spark'){const powder=a.objects.find(p=>p.id===o.igniteId&&p.owner===b&&!p.cancelled);if(powder&&segmentDistance(powder,oldX,oldY,o.x,o.y).distance<powder.r+o.r){powder.ignited=true;o.retired=true;break;}}
      if(heroProjectilePart(a,{...o,x:oldX,y:oldY},o.x,o.y,c)){o.retired=true;break;}
      for(const q of live){if(q===o.owner||allied(q,o.owner)||q.hero?.phase==='burrow'||!c.swept(oldX,oldY,o.x,o.y,q,o.r+q.r))continue;
        if(o.kind==='hero-disc'){const n=o.hitCount.get(q.id)??0;if(n>=2||o.hit.has(q.id))continue;o.hitCount.set(q.id,n+1);entityHit(a,o,q,c,budgetForAttack(a,o,q,o.power*(b.trait?.id==='quick_return'?.85:1)),80,{heroBounces:o.bounces});}
        else if(!o.hit.has(q.id)){entityHit(a,o,q,c,o.power*(o.hit.size?.65:1),o.push??50);if(o.hit.size>=o.maxTargets){o.retired=true;break;}}
      }
      break;
    }
  }
  if(t>=o.expires||o.cancelled||o.retired||o.hp<=0){expired.add(o);if(o.awakeningId)endAwake(a,b,c);if(o.kind==='hero-turret'){s.stage=0;s.progress=0;s.next=Math.max(s.next,t+120);}if(['hero-cue','hero-puppet'].includes(o.kind)&&o.hp<=0)s.next=t+120;}
  return true;
}
export function heroMove(a,b,c){const s=b.hero;if(!s)return false;const t=a.tick;
  if(b.classId==='balloon_brawler'&&s.phase==='inflate'){if(s.until-t===12){const q=c.aimTarget(a,b),turn=s.stage>=1?.70:.52;if(q){const desired=angle(b,{x:clamp(q.x+q.vx*.20,q.r,a.width-q.r),y:clamp(q.y+q.vy*.20,q.r,a.height-q.r)});s.aim+=clamp(delta(desired,s.aim),-turn,turn);}note(a,b,c,'skill','balloon_brawler',{phase:'inflate',angle:s.aim,duration:12,warning:true});}s.resource=Math.round(100*(1-(s.until-t)/(hasAwake(b)?30:48)));const r=s.baseR*domainKineticInflation(a,b,1+(hasAwake(b)?.4:.25)*clamp(s.resource/100,0,1));resize(a,b,r,s.baseMass*1.05,s.baseSpeed*.85);}
  if(b.classId==='gulper'){
    const body=domainGulperBody(a,b,{r:s.baseR*(1+s.resource*.08),mass:s.baseMass*(1+s.resource*.10),speed:s.baseSpeed*(1-s.resource*.04)});resize(a,b,body.r,body.mass,body.speed);
    // A bounded mouth turn follows an approaching edible object, not its owner.
    // It never changes the locked spit warning or captures rear/forbidden shots.
    if(s.phase==='mouth'&&!s.ateThisMouth&&s.resource<2){
      const incoming=a.objects.filter(o=>o.owner!==b&&!o.field&&!o.cancelled&&interactionAllowed('capture',o)&&distance(b,o)<120&&
        (b.x-o.x)*(o.vx||0)+(b.y-o.y)*(o.vy||0)>0&&Math.abs(delta(angle(b,o),s.aim))<1.25).sort((p,q)=>distance(b,p)-distance(b,q))[0];
      if(incoming){const turn=clamp(delta(angle(b,incoming),s.aim),-.06,.06),candidate=s.aim+turn;s.aim=(s.mouthAim??s.aim)+clamp(delta(candidate,s.mouthAim??s.aim),-.55,.55);}
    }
  }
  if(['draw-warning','jump-warning','fist-warning'].includes(s.phase))return true;
  if(['draw','burrow','air-dash','jump'].includes(s.phase)){
    if(['draw','jump','burrow'].includes(s.phase)&&s.path?.length){let point=s.path[s.pathIndex];if(point&&distance(b,point)<.05&&s.pathIndex<s.path.length-1)point=s.path[++s.pathIndex];if(point)s.aim=angle(b,point);}
    const earnedExit=s.phase==='burrow'&&domainBurrowTrack(a,b);
    if(s.phase==='burrow'&&(s.stage>=2||earnedExit)&&s.until-t===16&&!s.correctedBurrow){const q=c.aimTarget(a,b);if(q)s.aim=domainBurrowAim(a,b,q,c);s.correctedBurrow=true;s.path=motionPath(a,b,s.aim,80,0,b.r);s.pathIndex=0;note(a,b,c,'skill','hero-burrow-path',{angle:s.aim,r:80,duration:16});}
    const speed=(s.phase==='burrow'?300:s.phase==='draw'?400:350)*(b.trait?.id==='stability'?.94:1);b.vx=Math.cos(s.aim)*speed;b.vy=Math.sin(s.aim)*speed;
    const factor=Math.min(1,425/Math.max(1,Math.hypot(b.vx+b.kx,b.vy+b.ky))),next={x:b.x+(b.vx+b.kx)*factor/60,y:b.y+(b.vy+b.ky)*factor/60};
    const obstruction=s.phase==='burrow'&&a.objects.some(o=>o.owner!==b&&(o.solid||o.kind==='wallsegment')&&sweptCircleCapsuleTOI(b,next,o,b.r)<=1);
    if(obstruction)s.until=t;else{const point=['draw','jump','burrow'].includes(s.phase)?s.path?.[s.pathIndex]:null;if(point&&distance(b,point)<=distance(b,next)){b.x=point.x;b.y=point.y;if(s.pathIndex<s.path.length-1){s.pathIndex++;s.bounces=(s.bounces??0)+1;if(s.phase==='draw'){c.tacticWall?.(a,b,c.emit);domainKineticBounce(a,b,c);}}else s.until=t;}else{b.x=next.x;b.y=next.y;}}
    const lo=a.inset+b.r,right=a.width-lo,bottom=a.height-lo;let bounce=false;
    if(b.x<lo||b.x>right){s.aim=Math.PI-s.aim;bounce=true;}if(b.y<lo||b.y>bottom){s.aim=-s.aim;bounce=true;}if(bounce){c.tacticWall?.(a,b,c.emit);s.bounces=(s.bounces??0)+1;if(s.phase==='draw'&&s.bounces>(hasAwake(b)?2:1))s.until=t;}
    b.x=clamp(b.x,lo,right);b.y=clamp(b.y,lo,bottom);if(bounce)domainKineticBounce(a,b,c);return true;
  }
  if(b.classId==='wall_runner'){
    const lo=a.inset+b.r,right=a.width-lo,bottom=a.height-lo;
    if(s.phase==='idle'&&s.wallReady&&(b.x<=lo+3||b.x>=right-3||b.y<=lo+3||b.y>=bottom-3)){s.wall=b.x<=lo+3?'left':b.x>=right-3?'right':b.y<=lo+3?'top':'bottom';s.wallSign=['left','right'].includes(s.wall)?Math.sign(b.vy)||1:Math.sign(b.vx)||1;s.root=root(a,b);s.corners=0;s.wallReady=false;phase(a,b,c,'wall-run',42);}
    if(s.phase==='wall-run'){
      const previousCorners=s.corners;
      if(['left','right'].includes(s.wall)){b.x=s.wall==='left'?lo:right;b.y=clamp(b.y+s.wallSign*210/60*(b.trait?.id==='stability'?.94:1),lo,bottom);if(b.y===lo||b.y===bottom){if(s.corners++)s.until=t;else{s.wall=b.y===lo?'top':'bottom';s.wallSign=b.x===lo?1:-1;}}}
      else {b.y=s.wall==='top'?lo:bottom;b.x=clamp(b.x+s.wallSign*210/60*(b.trait?.id==='stability'?.94:1),lo,right);if(b.x===lo||b.x===right){if(s.corners++)s.until=t;else{s.wall=b.x===lo?'left':'right';s.wallSign=b.y===lo?1:-1;}}}if(s.corners>previousCorners)domainKineticBounce(a,b,c);return true;
    }
  }
  return false;
}
export function heroContact(a,b,target,c){const s=b.hero;if(!s)return false;
  if(['burrow','wall-run'].includes(s.phase))return true;
  if(['draw','air-dash','jump'].includes(s.phase)){
    // A body collision does not expand the blade/path to the larger v2.5
    // body radius. A narrow miss may still cause ordinary contact damage.
    if(['draw','jump'].includes(s.phase)){const radius=width(b,HEROES[b.classId].attackWidth??6),tip=dashTip(b,radius);if(!c.swept(b.px,b.py,tip.x,tip.y,target,radius+target.r))return false;}
    s.dashHits??=new Set();if(s.dashHits.has(target.id))return true;s.dashHits.add(target.id);
    primary(a,b,target,c,b.classId,hasAwake(b)?1.6:HEROES[b.classId].power,b,{push:160,heroAttackCap:b.classId==='flash_draw'?(hasAwake(b)?1.8:1.55):undefined});return true;
  }
  return false;
}
export function heroDefend(a,h,damage,c){if(!a.hasHeroes)return null;const b=h.target,s=b.hero;if(h.heroSelf||h.source===b)return null;
  if(a.heroPartClaims?.has(h.attackId+'/'+b.id))return 0;
  if(h.source&&!h.reactive&&!h.projectile&&!h.field){const origin={x:h.fromX??h.source.x,y:h.fromY??h.source.y},parts=[...a.objects,...(a.heroProxies??[])].filter(p=>p.hero&&p.owner===b&&p.hp>0&&distance(origin,p)-p.r<distance(origin,b)-b.r&&segmentDistance(p,origin.x,origin.y,b.x,b.y).distance<p.r+4).sort((p,q)=>distance(origin,p)-distance(origin,q));if(parts[0]&&partDamage(a,parts[0],h.source,damage/h.source.atk,h.attackId,c,h.heroBudgetIds??[],origin,true))return 0;}
  if(!s)return null;const front=-(Math.cos(b.heading)*h.nx+Math.sin(b.heading)*h.ny),direct=!h.reactive&&!h.projectile&&!h.field;let reduction=0;
  if(b.classId==='tai_chi'&&front>.25&&!h.reactive&&a.tick-b.blockedAt>=24){reduction=damage*.12*(b.trait?.id==='guard_riposte'?.85:1);if(h.push>40){const saved=Math.min(180-s.resource,h.push*.45);s.resource+=saved;if(h.push>(s.storedImpulse??0)){s.storedImpulse=h.push;s.storedAim=Math.atan2(-h.ny,-h.nx);}h.push-=saved;grow(a,b,h.attackId+':momentum',c);}b.blockedAt=a.tick;}
  // A committed sand-hand warning reserves two grains. Spending them on an
  // incidental block used to cancel the advertised strike repeatedly.
  if(b.classId==='sand_regent'&&front>.25&&!h.reactive&&s.resource>(s.phase==='windup'?2:0)&&a.tick-b.blockedAt>=24){reduction=damage*.35*(b.trait?.id==='guard_riposte'?.85:1);s.resource--;s.recoverAt=a.tick+90;b.blockedAt=a.tick;grow(a,b,h.attackId+':guard',c);}
  if(b.classId==='scrap_mech'&&!h.reactive)reduction=damage*s.resource*.03;
  if(b.classId==='duel_guard'&&s.phase==='guard'&&!s.parried&&direct&&PARRY_KINDS.has(h.kind)&&front>Math.cos(35*Math.PI/180)){reduction=damage*.45*(b.trait?.id==='guard_riposte'?.85:1);s.parried=true;s.until=a.tick+1;grow(a,b,h.attackId+':parry',c);}
  if(reduction>0){b.blocked+=reduction;c.tacticBlock(a,b,h,reduction,c.emit);note(a,b,c,'block',b.classId,{blocked:reduction,rootAttackId:h.attackId},h.source);}
  return damage-reduction;
}
export function heroAfterHit(a,h,amount,c){for(const id of h.heroBudgetIds??[]){const budget=a.heroBudgets?.get(id);if(budget){budget.reserved?.set(h.target.id,Math.max(0,(budget.reserved.get(h.target.id)??0)-(h.heroReserved??0)));budget.used.set(h.target.id,(budget.used.get(h.target.id)??0)+amount);}}if(h.heroAttackReservation){const r=h.heroAttackReservation;a.heroAttackDamage.set(r.key,(a.heroAttackDamage.get(r.key)??0)-r.amount+amount);}if(amount<=0)return;const b=h.source,s=b?.hero,target=h.target;
  domainCueBankHit(a,h,amount,c);
  if(s&&target!==b&&!h.heroSelf){
    const id=b.classId,kind=h.kind;
    domainHeroPartAfterHit(a,h,amount,c);
    domainKineticHit(a,h,amount,c);
    const entity=h.heroEntity,owned=entity?.owner===b&&entity.creatorId===b.id;
    if(owned&&id==='trickster'&&kind==='hero-spring')entity.springHitTarget=target.id;
    if(owned&&h.heroPrimary&&!h.reactive){
      if(id==='domino_builder'&&kind==='hero-domino'){
        entity.effectiveHits??=new Map();const count=(entity.effectiveHits.get(target.id)??0)+1;entity.effectiveHits.set(target.id,count);
        if(count===2)grow(a,b,h.attackId+':combo',c);
      }
      if(id==='room_surgeon'&&kind==='hero-room-zone'&&entity.swapped)grow(a,b,h.attackId+':swap-cut',c);
      if(id==='trickster'&&kind==='hero-anvil'&&entity.springHitTarget===target.id)grow(a,b,h.attackId+':anvil',c);
      if(id==='thread_puppet'&&kind==='hero-puppet')entity.hitEver=true;
      if(id==='photon_disc'&&kind==='hero-disc'){entity.hitEver=true;if(h.heroBounces>0)entity.bouncedHit=true;}
    }
    if(id==='volt_yoyo'&&kind==='volt_yoyo'&&h.heroPrimary&&!h.reactive&&h.heroGrowthKey){s.effectiveTipRoot=h.attackId;grow(a,b,h.heroGrowthKey,c);}
    if(kind==='hero-spit'&&h.heroEntity?.ateFood)grow(a,b,h.attackId,c);
    if(s.stage>=2&&id==='ember_pact'&&!s.seen.includes(h.attackId+':recoil')){s.seen.push(h.attackId+':recoil');b.kx-=h.nx*45;b.ky-=h.ny*45;}
    if((s.stage>=1&&['tai_chi','burrower'].includes(id)||s.stage>=2&&id==='sand_regent')&&!deniesMotion(a,target,b,'tangent')){target.kx-=h.ny*35;target.ky+=h.nx*35;}
    if(id==='crescent_reaper'){s.pullRecords??=[];if(!s.pullRecords.some(p=>p.id===target.id))s.pullRecords.push({id:target.id,until:a.tick+9,root:h.attackId});}
    // Ignition's skill event is visual; only the powder's applied primary body hit grows it.
    if(id==='spark_alchemist'&&kind==='hero-powder'&&h.heroPrimary&&!h.reactive&&!h.derived&&h.heroEntity?.ignited&&h.heroEntity.owner===b&&!(h.heroEntity.chainDepth>0))grow(a,b,h.attackId,c);
    if(['hero-bomb','hero-metal','hero-fist'].includes(kind)||h.heroPrimary&&['ember_pact','tai_chi','sand_regent','symbiote','burrower','flash_draw','duel_guard','crescent_reaper','infinity_adept','wall_runner','balloon_brawler'].includes(id))grow(a,b,h.attackId,c);
    if(kind==='hero-ice'&&h.heroEntity?.ownerPropelled)grow(a,b,h.attackId,c);
    if(kind==='hero-cue'&&h.heroEntity?.bounces>0)grow(a,b,h.attackId,c);
    if(kind==='hero-turret-shot'){const turret=a.objects.find(o=>o.id===h.projectile?.turretId&&o.hp>0);if(turret&&!turret.hitRoots?.has(h.attackId)){turret.hitRoots??=new Set();turret.hitRoots.add(h.attackId);turret.shotHits++;turret.growth=Math.min(2,Math.floor(turret.shotHits/2));grow(a,b,h.attackId,c);}}
  }
  const ts=target.hero;if(ts&&h.source&&h.source!==target&&!h.reactive&&!h.heroSelf){
    if(target.classId==='scrap_mech'){ts.armorDamage+=amount;const lost=Math.min(3,Math.floor(ts.armorDamage/(target.maxHp*.10)));if(3-ts.resource<lost){observePlateLoss(target,ts.resource-(3-lost));ts.resource=3-lost;ts.progress=lost===3?2:lost;ts.stage=lost===3?2:1;target.evolution.stage=ts.stage;note(a,target,c,'hero-growth','scrap_mech',{stage:ts.stage,armor:ts.resource});if(!target.domainState&&ts.stage===2&&awakeningFor(target)&&target.awakeningState.status==='charging'){target.awakeningState.status='ready';target.awakeningState.ready=true;target.awakeningState.readyAt=a.tick;target.awakeningState.deadline=a.limitTicks;}}}
    if(target.classId==='balloon_brawler'&&ts.phase==='inflate'&&++ts.leaks>=2)ts.until=a.tick+1;
  }
}
export function heroWeapons(a,b,c){const s=b.hero;if(!s)return;const proxies=(a.heroProxies??[]).filter(p=>p.owner===b);const t=a.tick;
  for(const p of proxies){p.active=false;p.warning=false;p.x2=p.y2=undefined;p.hp=p.maxHp=undefined;p.partRef=undefined;p.tipReach=undefined;p.domainMechanic=false;p.domainPartIndex=undefined;p.domainNormal=undefined;}
  if(isMotionFrozen(a,b)||!b.alive)return;
  const put=(i,kind,x,y,r,extra={})=>{const p=proxies[i];if(!p)return null;Object.assign(p,{kind,x,y,r,active:true,px:p.x,py:p.y,...extra});return p;};
  const test=(p,power,push=60,interval=36)=>{if(!p)return;const shared=['scrap_mech','ember_pact'].includes(b.classId)?b.classId:p.id;for(const q of a.balls.filter(q=>q.alive&&q!==b&&!allied(q,b))){const actual=(p.x2!=null?segmentDistance(q,p.x,p.y,p.x2,p.y2).distance:distance(p,q))<=p.r+q.r,ordinary=p.domainNormal&&!domainSourceAllowed(a,b,q)&&domainShapeContains(p.domainNormal,q,q.r);if((actual||ordinary)&&(s.marks.get(shared+'/'+q.id)??0)<=t){s.marks.set(shared+'/'+q.id,t+interval);primary(a,b,q,c,b.classId,power,p,{push,heroEntity:p,...domainHeroProxyOptions(a,b,p,{power,push})});}}};
  switch(b.classId){
    case 'symbiote':for(let i=0;i<2;i++){const part=s.parts[i];part.owner=b;part.kind='hero-tentacle';if(part.hp<=0)continue;const cross=s.phase==='cross-swing'&&hasAwake(b),active=s.phase==='tentacle'&&s.side===i||cross,length=s.phase==='roar-warning'||cross?60:active?48*(s.stage>=1?1.1:1):24,theta=s.aim+(i?1:-1)*(cross?.9*(2*(s.until-t)/18-1):s.phase==='roar-warning'?.9:.5),g=domainHeroWeapon(a,b,i,{x:b.x+Math.cos(theta)*length,y:b.y+Math.sin(theta)*length,r:7,theta,reach:length},c);Object.assign(part,{x:g.x,y:g.y,r:g.r});const tip=put(i*2,'hero-tentacle-tip',g.x,g.y,g.r,{...g,hp:part.hp,maxHp:part.maxHp,partRef:part});put(i*2+1,'hero-tentacle-body',b.x,b.y,3,{x2:g.x,y2:g.y,lineR:3,hp:part.hp,maxHp:part.maxHp,partRef:part});if(active)test(tip,cross?.8:.6,s.stage>=2&&i===0?-55:55,36);}break;
    case 'ember_pact':if(s.phase==='contract')for(let i=0;i<2;i++){const theta=s.aim+(i?1:-1)*(s.stage>=1?.55:.4);test(put(i,'hero-horn',b.x+Math.cos(theta)*31,b.y+Math.sin(theta)*31,7),1.2,95,36);}break;
    case 'scrap_mech':if(s.phase==='drill'){test(put(0,'hero-drill',b.x+Math.cos(s.aim)*42,b.y+Math.sin(s.aim)*42,11,{angle:s.aim}),1.5,180,120);break;}if(!s.spentDrill){const n=Math.min(2,3-s.resource);for(let i=0;i<n;i++){const theta=b.angle+i*Math.PI,reach=b.cl.orbit??35,g=domainHeroWeapon(a,b,i,{x:b.x+Math.cos(theta)*reach,y:b.y+Math.sin(theta)*reach,r:7,theta,reach},c);const p=put(i,'hero-scrap-blade',g.x,g.y,g.r,g);test(p,.65,90,36);}}break;
    case 'volt_yoyo':{
      if(['extend','retract'].includes(s.phase)){const remaining=s.until-t,len=s.phase==='extend'?65*(1-remaining/48):65*remaining/(s.retractTicks??(s.stage>=1?24:30)),theta=s.aim+(s.stage>=2&&s.phase==='retract'?.4*Math.sin(remaining/30*Math.PI):0),geometry=domainYoyoGeometry(a,b,{length:len,theta},c),x=clamp(geometry.x,a.inset+6,a.width-a.inset-6),y=clamp(geometry.y,a.inset+6,a.height-a.inset-6);const p=put(0,'hero-yoyo-head',x,y,6);for(const q of a.balls.filter(q=>q.alive&&q!==b&&!allied(q,b)&&(distance(p,q)<=20||geometry.domainNormal&&!domainSourceAllowed(a,b,q)&&domainShapeContains(geometry.domainNormal,q,0))).slice(0,3)){const n=s.tipHits.get(q.id)??0;if(n>=2||(s.marks.get(q.id)??0)>t)continue;s.tipHits.set(q.id,n+1);s.marks.set(q.id,t+30);primary(a,b,q,c,'volt_yoyo',.7*(b.trait?.id==='quick_return'?.85:1),p,{push:60,heroGrowthKey:s.root+':'+n,...(geometry.domainId?{domainId:geometry.domainId,heroBudgetIds:geometry.heroBudgetIds,domainSource:{x,y},domainNormal:geometry.domainNormal}:{})});}}
      else if(s.phase==='head-warning')put(0,'hero-yoyo-head',s.yoyoStrikeOrigin.x,s.yoyoStrikeOrigin.y,7,{warning:true,angle:s.yoyoStrikeAim,expires:s.until});
      else if(s.phase==='head-strike'&&hasAwake(b)){const length=72*clamp(1-(s.until-t)/12,0,1),x=clamp(s.yoyoStrikeOrigin.x+Math.cos(s.yoyoStrikeAim)*length,a.inset+7,a.width-a.inset-7),y=clamp(s.yoyoStrikeOrigin.y+Math.sin(s.yoyoStrikeAim)*length,a.inset+7,a.height-a.inset-7),p=put(0,'hero-yoyo-head',x,y,7);if(p)for(const q of c.nearby(a,p,7+30,b,3))if(distance(p,q)<=p.r+q.r&&!s.tipHits.has('finisher/'+q.id)){s.tipHits.set('finisher/'+q.id,1);primary(a,b,q,c,'volt_yoyo',1.15,p,{push:90,heroGrowthKey:s.root+':finisher',domainId:b.domainState.id,domainSource:p,heroBudgetIds:[b.awakeningState.root]});}}
      break;
    }
    case 'crescent_reaper':if(s.phase==='reap'){const theta=b.angle+(s.stage>=1?.2618*(1-(s.until-t)/72):0),reach=b.cl.orbit??48;const p=put(0,'hero-reaper-tip',b.x+Math.cos(theta)*reach,b.y+Math.sin(theta)*reach,hasAwake(b)?10:7);test(p,hasAwake(b)?1.6:.9,-80,72);}break;
    case 'flash_draw':case 'wall_runner':if(['draw-warning','jump-warning'].includes(s.phase)){const radius=width(b,HEROES[b.classId].attackWidth??6);put(0,'hero-path',b.x,b.y,radius,{warning:true,waypoints:s.path,angle:s.aim,expires:s.until,tipReach:b.classId==='flash_draw'?dashReach(b,radius):undefined});}else if(['draw','jump'].includes(s.phase)){const radius=width(b,HEROES[b.classId].attackWidth??6),tip=dashTip(b,radius);put(0,'hero-draw-path',b.px,b.py,radius,{x2:tip.x,y2:tip.y,lineR:radius});for(const q of a.balls)if(q.alive&&q!==b&&!allied(q,b)&&!s.dashHits.has(q.id)&&c.swept(b.px,b.py,tip.x,tip.y,q,radius+q.r)){s.dashHits.add(q.id);primary(a,b,q,c,b.classId,hasAwake(b)?1.6:HEROES[b.classId].power,b,{push:150,heroAttackCap:b.classId==='flash_draw'?(hasAwake(b)?1.8:1.55):undefined});}}break;
    case 'thread_puppet':{const o=own(a,b,'hero-puppet');if(o)put(0,'hero-puppet-thread',b.x,b.y,2,{x2:o.x,y2:o.y,lineR:2,tags:['cuttable']});break;}
    case 'duel_guard':if(s.phase==='guard')put(0,'hero-guard',b.x,b.y,b.r+12,{angle:b.heading,halfAngle:35*Math.PI/180,ready:!s.parried});break;
    default:if(s.phase.includes('warning')||s.phase==='windup'){const kind=b.classId==='one_punch'?'hero-fist':b.classId==='sand_regent'?'hero-sand-hand':'hero-path',palm=b.classId==='sand_regent'&&domainSourceAllowed(a,b)&&b.domainState.sandPalm?.root===s.root?b.domainState.sandPalm:null;put(0,kind,palm?.x??b.x,palm?.y??b.y,palm?.r??(b.classId==='one_punch'?(hasAwake(b)?88:82):HEROES[b.classId].range),{angle:palm?.angle??s.aim,halfAngle:palm?.halfAngle??(b.classId==='sand_regent'?(s.stage>=1?.66:.6):b.classId==='one_punch'?width(b,s.stage>=1?.44:.4):width(b,.3)),warning:true,expires:s.until});}
  }
  if(s.marks.size>64)for(const [key,until]of s.marks)if(until<t)s.marks.delete(key);
}
export function heroResource(a,b){const s=b.hero;if(!s)return null;const names={tai_chi:'흐름',sand_regent:'모래',scrap_mech:'장갑',gulper:'포만',balloon_brawler:'공기'};return {name:names[b.classId]??'준비',value:names[b.classId]?s.resource:Math.max(0,Math.min(100,100*(1-(s.until-a.tick)/Math.max(1,HEROES[b.classId].cooldown)))),max:s.resourceMax||100,ready:s.phase!=='idle'};}
export function heroSnapshot(b){const s=b.hero;if(!s)return undefined;return {stage:s.stage,progress:s.progress,goal:s.goal,phase:s.phase,resource:s.resource,resourceMax:s.resourceMax,telegraphUntil:s.until,waypoints:s.path,pathIndex:s.pathIndex,parts:s.parts.map(p=>({id:p.id,hp:rnd(p.hp),maxHp:rnd(p.maxHp),regrowAt:p.regrowAt}))};}
export function primeHero(a,b,c){if(!b.hero)return false;grow(a,b,'demo-precondition',c,HEROES[b.classId].goal*2);if(b.classId==='tai_chi')b.hero.resource=180;if(b.classId==='gulper')b.hero.resource=2;if(b.classId==='scrap_mech'){b.hero.resource=0;b.hp=b.maxHp*.25;}if(b.classId==='ember_pact')b.hp=b.maxHp*.3;b.hero.next=24;return true;}
