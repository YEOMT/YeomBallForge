import {domainContains} from '../content/domain-geometry.js';
const IDS=new Set(['turret_engineer','scrap_mech','symbiote','gulper','sand_regent']);
const allowed=(a,b,p=b)=>!a.done&&b?.alive&&b.hp>0&&b.domainState?.status==='active'&&a.tick<b.domainState.endsAt&&domainContains(a.domain,b,p);
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const note=(a,b,c,type,extra={})=>c.emit(a,type,b.domainState.id,b,null,b.x,b.y,{domainId:b.domainState.id,rootAttackId:b.hero.root,...extra});
function provenance(b,p){return {domainId:b.domainState.id,domainSource:{x:p.x,y:p.y},heroBudgetIds:[b.awakeningState.root]};}

// These profiles use their real resource bank, durable part, or existing object.
// Returning true prevents an unrelated generic damage field from duplicating it.
export function domainHeroPartSignal(a,b,e,c){
  if(!IDS.has(b?.classId))return false;
  if(b.classId==='gulper'&&allowed(a,b)&&e.type==='block'&&e.kind==='hero-gulp'&&e.captured&&b.hero.resource>0){
    const d=b.domainState;d.foodRoots??=[];if(d.foodRoots.includes(e.rootAttackId))return true;
    d.foodRoots.push(e.rootAttackId);d.foodRoots=d.foodRoots.slice(-2);
    const food=a.objects.find(o=>o.id===e.objectId),point={x:food?.x??e.x,y:food?.y??e.y};d.foodPositions??=[];d.foodPositions.push(point);d.foodPositions=d.foodPositions.slice(-2);
    note(a,b,c,'domain-storage',{rootAttackId:e.rootAttackId,stored:b.hero.resource,points:d.foodPositions.map(p=>({...p})),duration:Math.max(0,(b.hero.spitDeadline??a.tick)-a.tick)});
  }
  return true;
}
export function domainHeroCue(a,b,name,c){
  if(!allowed(a,b))return;const s=b.hero,d=b.domainState;
  if(b.classId==='sand_regent'&&name==='windup'){const ultimateEligible=d.grade===20&&d.signatureAvailable&&!d.signatureUsed&&s.resource===3;d.sandPalm={root:s.root,x:b.x,y:b.y,angle:s.aim,stored:s.resource,r:ultimateEligible?83:64,halfAngle:s.stage>=1?.66:.6,ultimateEligible};}
  if(b.classId==='gulper'&&name==='spit-warning'&&d.grade>=19&&s.resource===2&&d.foodRoots?.length===2){
    const p=d.foodPositions.at(-1),side=Math.sign((p.x-b.x)*Math.sin(s.aim)-(p.y-b.y)*Math.cos(s.aim))||1;
    s.aim+=side*.18;s.domainFedAim=s.aim;
    note(a,b,c,'domain-release-path',{angle:s.aim,stored:2,points:d.foodPositions.map(p=>({...p})),duration:18});
  }
}
export function domainGulperBody(a,b,ordinary){
  if(b.hero.resource<=0){if(b.domainState){b.domainState.foodRoots=[];b.domainState.foodPositions=[];}return ordinary;}
  if(!allowed(a,b))return ordinary;
  const s=b.hero,n=Math.min(2,s.resource);
  return {r:s.baseR*(1+n*.10),mass:s.baseMass*(1+n*.13),speed:s.baseSpeed*(1-n*.04)};
}
export function domainSandStrike(a,b,c,cost){
  if(!allowed(a,b))return {};const d=b.domainState,s=b.hero,palm=d.sandPalm;
  if(!palm||palm.root!==s.root||!allowed(a,b,palm))return {};
  d.sandSpent={root:s.root,amount:cost,refunded:false};
  // The hand's real warning position stays fixed while the body moves. The
  // second grade earns one of its spent grains back only after applied damage.
  return {origin:{x:palm.x,y:palm.y},theta:palm.angle,...provenance(b,palm),domainNormal:{shape:'sector',x:b.x,y:b.y,r:cost===3?83:64,angle:s.aim,halfAngle:s.stage>=1?.66:.6,power:cost===3?1.6:1.1,push:180,budgetIds:cost===3?[b.awakeningState.root]:[],awakeningId:cost===3?b.awakeningState.id:undefined}};
}
export function domainHeroPartAfterHit(a,h,amount,c){
  const b=h.source;if(!(amount>0)||!b?.hero||h.target===b||h.reactive||!h.heroPrimary||!allowed(a,b,h.domainSource??h.heroEntity??b)||!allowed(a,b,h.target))return;
  const d=b.domainState;
  if(b.classId==='sand_regent'&&h.kind==='sand_regent'&&d.grade>=19){
    const paid=d.sandSpent;
    if(paid?.root===h.attackId&&paid.amount>=2&&!paid.refunded){paid.refunded=true;b.hero.resource=Math.min(3,b.hero.resource+1);note(a,b,c,'domain-resource-return',{resource:b.hero.resource,returned:1,spent:paid.amount,rootAttackId:h.attackId});}
  }
  if(b.classId==='scrap_mech'&&h.kind==='scrap_mech'&&h.heroEntity?.domainPartIndex!=null){
    const i=h.heroEntity.domainPartIndex,p=d.scrapParts?.[i];if(p&&i<3-b.hero.resource)p.effectiveRoot=h.attackId;
  }
}
export function domainHeroWeapon(a,b,index,ordinary,c){
  if(!allowed(a,b))return ordinary;const d=b.domainState,s=b.hero;
  if(b.classId==='symbiote'){
    const part=s.parts[index];if(!part||part.hp<=0)return ordinary;
    const chosen=s.parts.findIndex(p=>p.hp>0),active=s.phase==='tentacle'&&s.side===index;
    if(!active)return ordinary;
    const advanced=d.grade>=19&&index===chosen,t=(a.tick%36)/36,theta=ordinary.theta+Math.sin(t*Math.PI)*(advanced?.45:.22),reach=ordinary.reach;
    const p={...ordinary,x:b.x+Math.cos(theta)*reach,y:b.y+Math.sin(theta)*reach,domainMechanic:true,domainPartIndex:index,domainNormal:{shape:'circle',...ordinary,budgetIds:d.signatureRunning?[b.awakeningState.root]:[],awakeningId:d.signatureRunning?b.awakeningState.id:undefined}};
    return allowed(a,b,p)?p:ordinary;
  }
  if(b.classId==='scrap_mech'){
    if(index>=Math.min(2,3-s.resource))return ordinary;
    d.scrapParts??=[];const part=d.scrapParts[index]??={effectiveRoot:null,recovered:false};d.scrapParts[index]=part;
    const phase=((a.tick-d.startTick)%90)/90,minimum=b.r+6,reach=minimum+(ordinary.reach-minimum)*(.5+.5*Math.cos(phase*Math.PI*2));
    const theta=ordinary.theta+Math.sin(phase*Math.PI*2)*.32,p={...ordinary,x:b.x+Math.cos(theta)*reach,y:b.y+Math.sin(theta)*reach,domainMechanic:true,domainPartIndex:index,domainNormal:{shape:'circle',...ordinary,budgetIds:d.signatureRunning?[b.awakeningState.root]:[],awakeningId:d.signatureRunning?b.awakeningState.id:undefined}};
    if(!allowed(a,b,p))return ordinary;
    if(part.effectiveRoot&&!part.recovered&&reach<=b.r+7){part.recovered=true;d.scrapAdvancedIndex??=index;note(a,b,c,'domain-part-return',{partIndex:index,rootAttackId:part.effectiveRoot,armor:s.resource});}
    if(d.grade>=19&&part.recovered&&d.scrapAdvancedIndex===index){p.r=5;p.x2=p.x+Math.cos(theta+Math.PI/2)*14;p.y2=p.y+Math.sin(theta+Math.PI/2)*14;p.lineR=5;}
    return p;
  }
  return ordinary;
}
export function domainHeroProxyOptions(a,b,p,{power,push}={}){return p?.domainMechanic&&allowed(a,b,p)?{...provenance(b,p),heroEntity:p,domainNormal:{...p.domainNormal,power,push}}:{};}
export function domainTurretShot(a,b,turret,props,c){
  if(!allowed(a,b,turret)||turret.hp<=0||turret.owner!==b||turret.kind!=='hero-turret'||!(turret.shotHits>0))return props;
  const d=b.domainState,advanced=d.grade>=19&&turret.growth>=1,side=(turret.shots??0)%2?1:-1,theta=props.theta+(advanced?side*.12:0),origin={x:turret.x+Math.cos(props.theta)*7-Math.sin(props.theta)*(advanced?side*6:0),y:turret.y+Math.sin(props.theta)*7+Math.cos(props.theta)*(advanced?side*6:0),r:turret.r};
  if(!allowed(a,b,origin))return props;
  const baseIds=b.domainState.signatureRunning?[b.awakeningState.root]:[];
  return {...props,theta,origin,budgetIds:[b.awakeningState.root],domainBase:{r:props.r,power:props.power,push:props.push??0,maxTargets:props.maxTargets,budgetIds:baseIds,awakeningId:b.domainState.signatureRunning?b.awakeningState.id:undefined},onCommit:objects=>{turret.shots=(turret.shots??0)+1;turret.angle=theta;props.onCommit?.(objects);note(a,b,c,'domain-barrel',{objectId:turret.id,shotId:objects[0]?.id,angle:theta,x:origin.x,y:origin.y,barrel:advanced?side:0,growth:turret.growth});}};
}
