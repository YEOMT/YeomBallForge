import {deniesMotion} from './unstoppable-v393.js';
import {observeFreeze} from './moments324.js';
import {domainContains} from '../content/domain-geometry.js';

const permitted=(a,e,target)=>{const owner=a.index.get(e.ownerId);return !a.done&&owner?.alive&&owner.hp>0&&owner.domainState?.status==='active'&&a.tick<owner.domainState.endsAt&&domainContains(a.domain,owner,target)&&domainContains(a.domain,owner,e.point);};
function applyLayers(a,target,state){
  const ordinary=state.baseUntil>=a.tick;
  target.slowUntil=ordinary?state.baseUntil:-1;
  target.slowFactor=ordinary?state.baseFactor:1;
  for(const e of state.effects){target.slowUntil=Math.max(target.slowUntil,e.until);target.slowFactor=Math.min(target.slowFactor,e.factor);}
}
// Slow timers stay on the simulation clock when armor starts mid-effect.
// Cache the non-hostile component separately so a self-slow is never erased.
export function movementSlow(a,target){
  if(target.slowUntil<a.tick)return 1;
  if(target.hostileSlow!=null&&deniesMotion(a,target,target.hostileSlow,'active-slow')){
    const own=target.personalSlow;
    return own?.until>=a.tick?own.factor:1;
  }
  return target.slowFactor;
}
// Preserve the ordinary slow as a separate layer. Ending an area must never
// remove an earlier (or later) ordinary slow, or retain the area's extra one.
export function applyDomainAwareSlow(a,target,{ticks,factor=.62,domainId,source,point=source,replaceFactor=false,ordinary}){
  if(!(ticks>0))return;
  if(deniesMotion(a,target,source,'slow'))return false;
  if(domainId&&ordinary?.ticks>0)applyDomainAwareSlow(a,target,{...ordinary,source});
  const freezing=source?.classId==='frost'&&(target.slowUntil<a.tick||target.slowFactor>=1)&&factor<1;
  if(target.sig){
    if(source&&source!==target&&source.id!==target.id){
      if(target.hostileSlow==null&&target.slowUntil>=a.tick)
        target.personalSlow={until:target.slowUntil,factor:target.slowFactor};
      target.hostileSlow=source.id;
    }else{
      const prev=target.personalSlow;
      target.personalSlow={until:Math.max(prev?.until??-1,a.tick+ticks),
        factor:replaceFactor||!(prev?.until>=a.tick)?factor:Math.min(factor,prev.factor)};
    }
  }
  let state=target.domainSlows;
  if(domainId){
    if(!source?.domainState||!point)return;
    const e={ownerId:source?.id,domainId,point:{x:point.x,y:point.y},until:Math.min(a.tick+ticks,source.domainState.endsAt-1),factor};
    if(!permitted(a,e,target)||e.until<a.tick)return;
    state??=target.domainSlows={baseUntil:target.slowUntil,baseFactor:target.slowFactor,effects:[]};
    state.effects=state.effects.filter(old=>old.until>=a.tick&&permitted(a,old,target));
    const previous=state.effects.find(old=>old.ownerId===e.ownerId);
    if(previous){e.until=Math.max(e.until,previous.until);e.factor=Math.min(e.factor,previous.factor);state.effects.splice(state.effects.indexOf(previous),1);}
    state.effects.push(e);applyLayers(a,target,state);
    if(freezing)observeFreeze(source,target);
    return;
  }
  if(state){const previous=state.baseUntil>=a.tick?state.baseFactor:1;state.baseUntil=Math.max(state.baseUntil,a.tick+ticks);state.baseFactor=replaceFactor?factor:Math.min(previous,factor);applyLayers(a,target,state);}
  else{target.slowUntil=Math.max(target.slowUntil,a.tick+ticks);target.slowFactor=replaceFactor?factor:Math.min(target.slowFactor,factor);}
  if(freezing)observeFreeze(source,target);
}
export function assignDomainBodyValue(a,b,scope,key,value,ordinary){
  const object=scope==='ball'?b:b[scope],base=ordinary??object[key];object[key]=value;
  if(!(b.domainState?.signatureRunning||b.domainState?.signatureAvailable)||Object.is(value,base))return;
  b.domainBodyEffects??=[];b.domainBodyEffects=b.domainBodyEffects.filter(e=>e.scope!==scope||e.key!==key);
  b.domainBodyEffects.push({scope,key,base,value,last:value});
}
export function reconcileDomainBody(a,b){
  if(!b.domainBodyEffects?.length)return;
  const active=!a.done&&b.alive&&b.hp>0&&b.domainState.status==='active'&&a.tick<b.domainState.endsAt;
  const inside=active&&domainContains(a.domain,b,b),remaining=[];
  for(const e of b.domainBodyEffects){const object=e.scope==='ball'?b:b[e.scope];
    // A later ordinary resize, guard or rage action owns its new value.
    if(!Object.is(object[e.key],e.last))continue;
    if(e.scope==='cl'&&e.key==='mass'&&b.classId==='titan'&&b.state.large)e.base=Math.min(2,1.7*(b.evolution?.effects?.bodyMass??1));
    if(e.scope==='cl'&&e.key==='dashSpeed'&&b.classId==='pendulum')e.base=280*(b.evolution?.effects?.releaseSpeed??1);
    object[e.key]=inside?e.value:e.base;e.last=object[e.key];if(active)remaining.push(e);
  }
  b.domainBodyEffects=remaining;
}
export function reconcileDomainSlows(a){
  for(const target of a.balls){const state=target.domainSlows;if(!state)continue;state.effects=state.effects.filter(e=>e.until>=a.tick&&permitted(a,e,target));applyLayers(a,target,state);if(!state.effects.length)delete target.domainSlows;}
}
