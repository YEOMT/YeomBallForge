import fs from 'node:fs/promises';
import path from 'node:path';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {DOMAINS} from '../packages/content/domains.js';
import {stepArena} from '../packages/sim/arena.js';
import {domainTick,domainPrepareHit} from '../packages/sim/domains.js';
import {heroBudgetUsage} from '../packages/sim/hero-contracts.js';
import {createDomainProfileFixture,domainPhysicalState as physical} from './domain-v24-fixtures.mjs';
const source=await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']});
const profiles=process.env.DOMAIN_PROFILES?.split(',')??Object.keys(DOMAINS),rows=[];
const scenario=(id,level,on)=>createDomainProfileFixture(id,level,{enabled:on});
for(const id of profiles)for(const level of [18,19,20]){
  const a=scenario(id,level,true),off=scenario(id,level,false),previous=level>18?scenario(id,level,true):null,b=a.balls[0],events=[],peak={field:0,projectile:0,proxy:0};if(previous)previous.balls[0].domainState.grade=level-1;
  let physicalDifference=false,firstDifference=null,gradeDifference=false,firstGradeDifference=null,finite=true;
  for(let i=0;i<600&&!a.done&&!off.done;i++){
    stepArena(a);stepArena(off);if(previous&&!previous.done)stepArena(previous);for(const e of a.tickEvents)if(e.sourceId===b.id&&e.domainId)events.push({tick:e.tick,type:e.type,kind:e.kind,action:e.action,damage:e.damage,blocked:e.blocked,healing:e.healing,duration:e.duration,root:e.rootAttackId});
    if(physical(a)!==physical(off)){physicalDifference=true;firstDifference??=a.tick;}
    if(previous&&!previous.done&&physical(a)!==physical(previous)){gradeDifference=true;firstGradeDifference??=a.tick;}
    const usage=heroBudgetUsage(a).totals;for(const key of Object.keys(peak))peak[key]=Math.max(peak[key],usage[key]);
    finite&&=a.balls.every(q=>[q.x,q.y,q.r,q.hp,q.vx,q.vy].every(Number.isFinite));
  }
  const reset=scenario(id,level,true),rb=reset.balls[0];reset.tick=1;domainTick(reset,{emit:()=>{}});reset.tick=19;domainTick(reset,{emit:()=>{}});
  const target=reset.balls[1],h={source:rb,target,kind:'domain-test',domainId:rb.domainState.id,heroBudgetIds:[rb.awakeningState.root]};reset.tick=rb.domainState.endsAt;domainTick(reset,{emit:()=>{}});domainPrepareHit(reset,h,rb);
  const normal={source:rb,target,kind:'body',power:1};domainPrepareHit(reset,normal,rb);
  rows.push({profile:id,level,actualLevel:b.level+1,prepared:true,setup:a.demo.setup,started:b.domainState.startTick,ended:b.domainState.status,signatureUsed:b.domainState.signatureUsed,actions:b.domainState.actions,physicalDifference,firstDifference,gradeCounterfactual:previous?{kind:'same legal build, previous domain grade only: synthetic causal diagnostic, not a playable build',physicalDifference:gradeDifference,firstDifference:firstGradeDifference}:null,positiveDomainHits:events.filter(e=>e.type==='hit'&&e.damage>0).length,domainDamage:events.filter(e=>e.type==='hit').reduce((n,e)=>n+e.damage,0),control:b.domainState.control,defense:b.domainState.defense,healing:b.domainState.healing,finite,peak,endBlocksExtra:h.cancelled===true,endKeepsOrdinary:normal.cancelled!==true,events});
}
const after=await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']}),result={generatedAt:new Date().toISOString(),environment:{node:process.version,platform:process.platform,arch:process.arch},kind:'prepared counterfactual diagnostic; not natural activation or classroom observations',source,sourceAfter:after,sourceStable:source.sha256===after.sha256,profiles:profiles.length,rows,summary:{scenes:rows.length,physicalDifference:rows.filter(r=>r.physicalDifference).length,positiveDamage:rows.filter(r=>r.domainDamage>0).length,actualControl:rows.filter(r=>r.control>0).length,finite:rows.every(r=>r.finite),endGates:rows.every(r=>r.endBlocksExtra&&r.endKeepsOrdinary),noObservedDifference:rows.filter(r=>!r.physicalDifference).map(r=>`${r.profile}/Lv.${r.level}`),gradeTransitions:{total:rows.filter(r=>r.gradeCounterfactual).length,observed:rows.filter(r=>r.gradeCounterfactual?.physicalDifference).length,unobserved:rows.filter(r=>r.gradeCounterfactual&&!r.gradeCounterfactual.physicalDifference).map(r=>`${r.profile}/Lv.${r.level}`)},finishers:{used:rows.filter(r=>r.level===20&&r.signatureUsed).length,notObserved:rows.filter(r=>r.level===20&&!r.signatureUsed).map(r=>r.profile)}}};
const out=process.env.DOMAIN_PROFILE_OUT??'docs/evidence-v2.4/domain-profiles-prepared.json';await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({out,sourceStable:result.sourceStable,...result.summary}));

if(!result.sourceStable||!result.summary.finite||!result.summary.endGates||result.summary.noObservedDifference.length)process.exitCode=1;
