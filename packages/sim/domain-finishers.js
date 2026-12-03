import {domainSourceAllowed} from './domains.js';
import {requestHeroSpawn} from './hero-contracts.js';

const WARNING=24;
const note=(a,b,c,extra)=>c.emit(a,'domain-action',b.domainState.id,b,null,extra.x,extra.y,{domainId:b.domainState.id,awakeningId:b.awakeningState.id,rootAttackId:b.awakeningState.root,...extra});
const line=(p,angle,half,r=5)=>({x:p.x-Math.cos(angle)*half,y:p.y-Math.sin(angle)*half,x2:p.x+Math.cos(angle)*half,y2:p.y+Math.sin(angle)*half,r});
export function oldestDomainSeed(a,b){
  return a.objects.filter(o=>o.kind==='seed'&&o.owner===b&&!o.cancelled&&o.expires>a.tick+WARNING&&domainSourceAllowed(a,b,o)).sort((p,q)=>p.born-q.born||(p.id<q.id?-1:p.id>q.id?1:0))[0];
}
export function armOldestDomainSeed(a,b,c){
  const o=oldestDomainSeed(a,b);if(!o)return false;
  const s=b.awakeningState;
  o.domainSeedFinisher={x:o.x,y:o.y,r:(b.cl.range??35)*1.28,readyAt:a.tick+WARNING,root:s.root,domainId:b.domainState.id};
  s.seedFinalId=o.id;s.seedFinalArmedAt=a.tick;
  note(a,b,c,{...o.domainSeedFinisher,shape:'circle',action:'warning',duration:WARNING,reusedObjectId:o.id});return true;
}
export function resolveDomainSeed(a,o,c,expired){
  const f=o.domainSeedFinisher,b=o.owner;if(!f)return false;
  if(!domainSourceAllowed(a,b,f)||!domainSourceAllowed(a,b,o)||o.expires<=a.tick){delete o.domainSeedFinisher;return false;}
  if(a.tick<f.readyAt)return false;
  // Reuse the real oldest seed and its original bloom; never create another
  // seed or extend its life. The ordinary bloom survives a boundary fallback.
  const ordinaryDue=a.tick>=o.born+b.cl.armTicks&&c.nearby(a,o,b.cl.triggerRange,b,1).length>0;
  const base=ordinaryDue?{...o,awakeningId:undefined,awakeningRoot:undefined,budgetIds:[]}:undefined;
  const bloom={...o,x:f.x,y:f.y,domainBase:base,mythicRange:f.r,awakeningId:b.awakeningState.id,awakeningRoot:f.root,rootAttackId:f.root,budgetIds:[f.root]};
  c.pulse(a,b,'bloom',bloom,f.r,b.cl.power,b.cl.maxTargets);
  note(a,b,c,{...f,shape:'circle',action:'resolve',duration:12,reusedObjectId:o.id});expired.add(o);delete o.domainSeedFinisher;return true;
}
export function domainLegacyFinisherSignal(a,b,e,c){
  if(e.type!=='skill'||!['portal','rewind'].includes(b.classId)||e.kind!==b.classId||!b.domainState?.signatureRunning||b.awakeningState.finalGeometryQueued)return;
  const point={x:e.x,y:e.y};if(!domainSourceAllowed(a,b,point)||a.tick+WARNING>=b.domainState.endsAt)return;
  const angle=Math.atan2(e.y-e.fromY,e.x-e.fromX);
  const shape=b.classId==='portal'?{shape:'line',...point,r:5,segments:[line(point,angle,32),line(point,angle+Math.PI/2,32)]}:{shape:'ring',...point,r:51,innerR:25};
  const kind=b.classId==='portal'?'mythic-exit-cross':'mythic-rewind-echo',s=b.awakeningState;
  const accepted=requestHeroSpawn(a,b,{key:'domain-final-'+b.id,kind:'field',count:1,commit:()=>{
    if(!domainSourceAllowed(a,b,point)||a.tick+WARNING>=b.domainState.endsAt)return [];
    const field={...shape,owner:b,kind:'domain-hazard',domain:true,field:true,domainId:b.domainState.id,finisherKind:kind,born:a.tick,readyAt:a.tick+WARNING,expires:a.tick+WARNING+1,warning:true,power:b.classId==='portal'?.24:.32,push:b.classId==='portal'?50:0,maxTargets:2,rootAttackId:s.root,budgetIds:[s.root]};
    note(a,b,c,{...shape,action:'warning',duration:WARNING,finisherKind:kind});return[field];
  }});
  if(accepted)s.finalGeometryQueued=true;
}
