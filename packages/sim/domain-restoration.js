import {domainSourceAllowed} from './domains.js';
import {domainContains} from '../content/domain-geometry.js';

const reversible=['r','power','push','maxTargets','fireIntervalScale','awakeningId','awakeningRoot','budgetIds','mythicRange','mythicPull','currentPower','greaterUntil','upgradeUntil','mythicFinal','refractAt','refractAngle','mythicOneTarget','returnSpeed','turnAt','expires'];
const saved=o=>o.domainBase||o.domainOriginal?{...o.domainOriginal,...o.domainBase}:null;
export function trackDomainObjectUpgrade(o,before,kind=o.kind){
  o.domainBase??=before;
  const keys=[...reversible,...(['wallsegment','lighttrail'].includes(kind)?['x','y','x2','y2']:[])];
  o.domainRestoreKeys=[...new Set([...(o.domainRestoreKeys??[]),...keys.filter(k=>!Object.is(o[k],before[k]))])];
}
export function rememberExistingDomainObject(o){
  const before={};for(const key of [...reversible,'hp','maxHp'])before[key]=o[key];
  return {...before,...o.domainOriginal,...o.domainBase};
}
export function restoreDomainObject(o){
  const base=saved(o);if(!base)return;
  const keys=new Set([...(o.domainRestoreKeys??[]),...reversible.filter(k=>Object.hasOwn(base,k))]);
  for(const key of keys){if(base[key]===undefined)delete o[key];else o[key]=Array.isArray(base[key])?[...base[key]]:base[key];}
  // Temporary durability must not refill damage already suffered by a part.
  if(Number.isFinite(base.maxHp??base.hp)&&Number.isFinite(o.hp)){o.maxHp=base.maxHp??base.hp;o.hp=Math.min(o.hp,o.maxHp);}
  o.domainOriginal=null;o.domainBase=null;o.domainRestoreKeys=null;
}
export function domainFieldValue(a,o,target,key,fallback){
  const base=saved(o);if(!base||domainSourceAllowed(a,o.owner,o)&&domainContains(a.domain,o.owner,target))return o[key]??fallback;
  return base[key]??fallback;
}
export function ordinaryDomainFieldHit(o,range,power,push=0){
  const base=saved(o);if(!base)return {};
  let shape=typeof range==='object'?{...range}:{shape:'circle',x:o.x,y:o.y,r:base.r??range,usesTargetRadius:false};
  if(shape.shape==='line')for(const key of ['x','y','x2','y2'])if(Number.isFinite(base[key]))shape[key]=base[key];
  if(shape.shape==='circle'){
    if(o.kind==='seed')shape.r=o.owner.cl.range*(base.evoRange??o.evoRange??1);
    if(o.kind==='gravity')shape.r=o.owner.cl.coreRange*(base.coreScale??o.coreScale??1);
  }
  return {domainNormal:{...shape,power:base.power??power,push:base.push??push,awakeningId:base.awakeningId,budgetIds:[...(base.budgetIds??[])]}};
}
