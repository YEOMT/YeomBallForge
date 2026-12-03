// Prepared diagnostic scenarios, never called by live or ranked rooms.
import {setupMotionFixture} from './domain-v24-fixtures-motion.mjs';
import {setupHeroFixture} from './domain-v24-fixtures-heroes.mjs';
import {setupLegacySupportFixture} from './domain-v24-fixtures-legacy-support.mjs';
import {setupLegacyContactFixture} from './domain-v24-fixtures-legacy-contact.mjs';
import {createDemoArena} from '../packages/sim/demo.js';
import {prepareDomainDemo} from '../packages/sim/domains.js';
export function setupDomainProfileFixture(a,id,level){
  for(const setup of [setupMotionFixture,setupHeroFixture,setupLegacySupportFixture,setupLegacyContactFixture])if(setup(a,id,level))return a;
  return a;
}
export function createDomainProfileFixture(id,level,{enabled=true,seed=24077}={}){
  const a=createDemoArena(id,{awakening:true,signatureFixture:true,level,seed});
  if(a.balls[0].level+1!==level)throw Error('Fixture level mismatch');
  setupDomainProfileFixture(a,id,level);a.limitTicks=600;prepareDomainDemo(a,{both:false});
  if(!enabled){const b=a.balls[0];b.domainState.status='locked';b.awakeningState.status='locked';b.awakeningState.ready=false;}
  return a;
}
export function domainPhysicalState(a){return JSON.stringify({balls:a.balls.map(b=>[b.x,b.y,b.r,b.vx,b.vy,b.kx,b.ky,b.hp,b.heroControl?.until??0,b.hero?.resource,b.hero?.phase,b.hero?.until,b.hero?.aim]),objects:a.objects.filter(o=>!o.domain&&!o.domainProjectileField&&o.kind!=='domain-return').map(o=>[o.kind,o.x,o.y,o.r,o.vx,o.vy,o.power,o.hp,o.returning,o.fuseAt,o.expires]).sort(),parts:(a.heroProxies??[]).filter(p=>p.active).map(p=>[p.kind,p.x,p.y,p.x2,p.y2,p.r,p.hp]).sort()});}
