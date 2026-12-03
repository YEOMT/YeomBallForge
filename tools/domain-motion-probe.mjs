import {createDemoArena} from '../packages/sim/demo.js';
import {stepArena} from '../packages/sim/arena.js';
import {prepareDomainDemo} from '../packages/sim/domains.js';
import {setupMotionFixture} from './domain-v24-fixtures-motion.mjs';
for(const id of ['chain','pendulum','titan'])for(const level of [18,19,20]){
  const a=createDemoArena(id,{awakening:true,signatureFixture:true,level,seed:24077});a.limitTicks=600;prepareDomainDemo(a,{both:false});setupMotionFixture(a,id,level);const rows=[];
  while(!a.done){stepArena(a);for(const e of a.tickEvents)if(e.domainId&&(['hit','domain-action','domain-motion'].includes(e.type)))rows.push({tick:e.tick,type:e.type,kind:e.kind,action:e.action,damage:e.damage,affected:e.affected,x:e.x,y:e.y,angle:e.angle,target:{x:a.balls[1].x,y:a.balls[1].y}});}
  console.log(JSON.stringify({id,level,rows,actions:a.balls[0].domainState.actions}));
}
