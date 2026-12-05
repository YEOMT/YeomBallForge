// Full, predeclared placement panels for radius17 migration of old prepared
// causal scenes. Includes failed placements; these are not natural rates.
import {createDomainProfileFixture,domainPhysicalState} from './domain-v24-fixtures.mjs';
import {createHeroFinisherFixture} from './domain-v24-finisher-fixtures-heroes.mjs';
import {stepArena} from '../packages/sim/arena.js';
const pose=(b,x,y=b.y)=>Object.assign(b,{x,px:x,y,py:y});
for(const id of ['beam','decoy','thread_puppet','one_punch']){const settings=id==='beam'?[48,50,52,55]:id==='decoy'?[111,112,114]:id==='one_punch'?[[70,120],[100,150],[180,230]]:[[220,265],[230,273],[235,273],[200,250]];
 for(const p of settings){let all=true;const grades=[];for(const level of [18,19,20]){const on=createDomainProfileFixture(id,level),off=createDomainProfileFixture(id,level,{enabled:false});for(const a of [on,off]){const [b,q]=a.balls;if(id==='beam'){q.vy=p;q.cl.speed=p;}else if(id==='decoy'){a.objects.find(o=>o.id==='support-decoy-second').x=p;}else{pose(b,p[0]);pose(q,p[1]);}}
 let changed=false;for(let i=0;i<600&&!on.done&&!off.done;i++){stepArena(on);stepArena(off);changed||=domainPhysicalState(on)!==domainPhysicalState(off);}grades.push(changed);all&&=changed;}
 console.log(JSON.stringify({id,p,grades,all}));}
}
for(const x of [100,105,110,115,120,125,130,140]){const on=createHeroFinisherFixture('thread_puppet'),off=createHeroFinisherFixture('thread_puppet',{enabled:false});for(const a of [on,off])pose(a.balls[1],x);for(let i=0;i<83;i++){stepArena(on);stepArena(off);}console.log(JSON.stringify({id:'puppet-finisher',x,on:on.balls[1].hp,off:off.balls[1].hp}));}
