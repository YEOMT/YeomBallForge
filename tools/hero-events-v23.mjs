import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {BALL_CATALOG,CONTENT_VERSION} from '../packages/content/balls.js';
import {HERO_IDS} from '../packages/content/heroes.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {heroBudgetUsage} from '../packages/sim/hero-contracts.js';

// Observer-only natural diagnostic. Never primes actors or mutates simulation state.
const source=await sourceFingerprint('.',{directories:['packages']});
const out=process.env.HERO_EVENTS_OUT??'docs/evidence-v2.3/hero-events.json';
const opponents=['mace','captor','crystal','mason','titan'],tiers=[10,5,1],seeds=[101,211];
const started=performance.now(),inc=(obj,key,value=1)=>obj[key]=(obj[key]??0)+value;
const build=(id,classId,tier)=>{const f=BALL_CATALOG.find(x=>x.classId===classId&&x.tier===tier);assert.ok(f,'missing legal form '+classId+' T'+tier);return {id,name:classId,classId,level:20-tier,ballId:f.id,path:f.path,element:f.element};};
const zeroPeak=()=>({field:0,projectile:0,reservedProxyVolumes:0,activeHeroProxyVolumes:0});
const actor=b=>({id:b.id,classId:b.classId,formId:b.ballId??null,events:{},skillEvents:{},positiveBodyHits:0,bodyDamage:0,selfHits:0,selfDamage:0,positivePartHits:0,partDamage:0,partsBroken:0,partsLost:0,partRegrows:0,damageByKind:{},blocks:0,blockedDamage:0,controlStarts:0,controlTicksGranted:0,swaps:0,returns:0,effectiveReturns:0,awakenedBodyHits:0,awakenedBodyDamage:0,growthEvents:[],readyEvents:[],startEvents:[],endEvents:[],stateReadyTransitions:[],growthStateIncrements:0,growthResets:0,maxGrowthStage:0,objectPeak:zeroPeak(),roots:new Set(),partRoots:new Set()});
function condition(b){return {observation:'end of the event tick',hp:b.hp,maxHp:b.maxHp,heroStage:b.hero?.stage??null,progress:b.hero?.progress??null,phase:b.hero?.phase??null,resource:b.hero?.resource??null,resourceMax:b.hero?.resourceMax??null,parts:b.hero?.parts?.map(p=>({hp:p.hp,maxHp:p.maxHp}))??null,readyAt:b.awakeningState?.readyAt??null};}
const compactEvent=e=>Object.fromEntries(['seq','tick','type','kind','rootAttackId','sourceId','targetId','stage','value','max','armor','awakeningId','trigger','reason','duration','defenderId','objectId','damage','hp'].filter(k=>e[k]!==undefined).map(k=>[k,e[k]]));
const records=[],groupMap=new Map(),genericHeroStarts=[];let gaps=0,overflows=0;
for(const hero of HERO_IDS)for(const tier of tiers)for(const opponent of opponents)for(const seed of seeds)for(const swapped of [false,true]){
  const builds=[build('H',hero,tier),build('O',opponent,tier)];if(swapped)builds.reverse();
  const a=createArena(builds,{id:'hero-events-'+records.length,seed,outcomePolicy:'ranking'}),actors=Object.fromEntries(a.balls.map(b=>[b.id,actor(b)])),hash=createHash('sha256'),prior=new Map(a.balls.map(b=>[b.id,{readyAt:b.awakeningState.readyAt,progress:b.hero?.progress??0}]));
  let seq=0,eventCount=0,eventGaps=0;
  while(!a.done){
    stepArena(a);const events=a.tickEvents;assert.ok(Array.isArray(events),'authoritative stream required');
    for(const e of events){if(e.seq!==seq+1)eventGaps+=Math.max(1,e.seq-seq-1);seq=e.seq;eventCount++;hash.update(JSON.stringify(e)+'\n');
      const src=actors[e.sourceId],dst=actors[e.targetId];
      if(e.type==='awakening-start'&&src&&HERO_IDS.includes(src.classId)&&(!e.rootAttackId.endsWith(':hero-awakening')||a.heroBudgets?.get(e.rootAttackId)?.ownerId!==e.sourceId))genericHeroStarts.push({match:a.id,hero:src.classId,tick:e.tick,root:e.rootAttackId});
      if(src){inc(src.events,e.type);if(e.type==='skill')inc(src.skillEvents,e.kind);
        if(e.type==='hit'&&e.damage>0){if(e.sourceId===e.targetId){src.selfHits++;src.selfDamage+=e.damage;}else{src.positiveBodyHits++;src.bodyDamage+=e.damage;src.roots.add(e.rootAttackId);inc(src.damageByKind,e.kind,e.damage);if(e.awakeningId){src.awakenedBodyHits++;src.awakenedBodyDamage+=e.damage;}}}
        if(e.type==='part-hit'&&e.damage>0){src.positivePartHits++;src.partDamage+=e.damage;src.partRoots.add(e.rootAttackId);}
        if(e.type==='part-break'){src.partsBroken++;const defender=actors[e.defenderId??e.targetId];if(defender)defender.partsLost++;}
        if(e.type==='part-regrow')src.partRegrows++;
        if(e.type==='block'&&e.blocked>0){src.blocks++;src.blockedDamage+=e.blocked;}
        if(e.type==='control-start'){src.controlStarts++;src.controlTicksGranted+=e.duration??0;}
        if(e.type==='swap')src.swaps++;
        if(e.type==='return-complete'){src.returns++;if(e.effective)src.effectiveReturns++;}
        if(['hero-growth','evo-activate'].includes(e.type))src.growthEvents.push(compactEvent(e));
        if(e.type==='awakening-ready')src.readyEvents.push({...compactEvent(e),condition:condition(a.index.get(e.sourceId))});
        if(e.type==='awakening-start')src.startEvents.push({...compactEvent(e),triggerEvidence:e.trigger??'NOT AVAILABLE: start event carries no causal trigger',condition:condition(a.index.get(e.sourceId))});
        if(e.type==='awakening-end')src.endEvents.push(compactEvent(e));
      }
      if(dst&&e.type==='hit'&&e.damage>0&&e.kind==='pressure')dst.pressureReceived=(dst.pressureReceived??0)+e.damage;
    }
    const usage=heroBudgetUsage(a);
    for(const b of a.balls){const r=actors[b.id],old=prior.get(b.id),progress=b.hero?.progress??0,readyAt=b.awakeningState.readyAt,u=usage.owners.get(b.id)??{},active=(a.heroProxies??[]).filter(p=>p.owner===b&&b.alive&&p.active&&!p.destroyed&&!p.cancelled&&(p.hp===undefined||p.hp>0)).reduce((n,p)=>n+(p.volumes??1),0);
      r.objectPeak.field=Math.max(r.objectPeak.field,u.field??0);r.objectPeak.projectile=Math.max(r.objectPeak.projectile,u.projectile??0);r.objectPeak.reservedProxyVolumes=Math.max(r.objectPeak.reservedProxyVolumes,u.proxy??0);r.objectPeak.activeHeroProxyVolumes=Math.max(r.objectPeak.activeHeroProxyVolumes,active);
      r.maxGrowthStage=Math.max(r.maxGrowthStage,b.hero?.stage??b.evolution?.stage??0);if(progress>old.progress)r.growthStateIncrements+=progress-old.progress;if(progress<old.progress)r.growthResets++;
      if(readyAt>=0&&readyAt!==old.readyAt)r.stateReadyTransitions.push({tick:a.tick,readyAt,eventSeqs:events.filter(e=>e.sourceId===b.id&&e.type==='awakening-ready').map(e=>e.seq),condition:condition(b)});
      prior.set(b.id,{progress,readyAt});
    }
  }
  for(const b of a.balls){const r=actors[b.id];r.distinctEffectiveBodyRoots=r.roots.size;r.distinctEffectivePartRoots=r.partRoots.size;delete r.roots;delete r.partRoots;
    r.spawnMetrics=a.heroContracts?.stats.has(b.id)?structuredClone(a.heroContracts.stats.get(b.id)):null;
    r.spawnRejectionReasons='NOT AVAILABLE per owner: contract stores reasons only at arena level';
    r.capacityRetryAttempts='NOT AVAILABLE: capacity waits are not counted as rejected requests';
    r.awakeningBudgets=[...(a.heroBudgets?.entries()??[])].filter(([,v])=>v.ownerId===b.id).map(([root,v])=>({root,frozenAttack:v.attack,bodyAndPartActualUsed:Object.fromEntries(v.used),capByTarget:Object.fromEntries([...v.used.keys()].map(id=>[id,Math.min(v.attack*2.75,a.index.get(id).initialMaxHp*.30)]))}));
    r.final={alive:b.alive,hp:b.hp,kills:b.kills,cause:b.cause,eliminatedAt:b.elimTick,heroStage:b.hero?.stage??null,progress:b.hero?.progress??null,awakeningStatus:b.awakeningState.status,awakeningUsed:b.awakeningState.used,awakeningActionCount:b.awakeningState.actionCount,awakeningStateAppliedBodyDamage:b.awakeningState.applied};
  }
  gaps+=eventGaps;overflows+=Number(a.eventOverflow);const record={hero,tier,opponent,seed,swapped,outcome:a.outcome,ticks:a.tick,reason:a.reason,eventCount,eventGaps,eventOverflow:a.eventOverflow,eventStreamSha256:hash.digest('hex'),arenaSpawnRejections:a.heroContracts?.rejections??{},actors};records.push(record);
  const key=hero+'/T'+tier,g=groupMap.get(key)??{hero,tier,matches:0,wins:0,draws:0,bodyHits:0,bodyDamage:0,partHits:0,partDamage:0,partsBroken:0,partsLost:0,skillEvents:0,readyEventMatches:0,readyStateMatches:0,awakenedMatches:0,awakenedBodyEffectiveMatches:0,actualBudgetUsedMatches:0,maxGrowthStage2Matches:0,spawnRequested:0,spawnAccepted:0,spawnCancelled:0,spawnRejected:0,peak:zeroPeak()};const h=actors.H;
  g.matches++;g.wins+=Number(a.outcome?.winnerId==='H');g.draws+=Number(a.outcome?.draw);g.bodyHits+=h.positiveBodyHits;g.bodyDamage+=h.bodyDamage;g.partHits+=h.positivePartHits;g.partDamage+=h.partDamage;g.partsBroken+=h.partsBroken;g.partsLost+=h.partsLost;g.skillEvents+=h.events.skill??0;g.readyEventMatches+=Number(h.readyEvents.length>0);g.readyStateMatches+=Number(h.stateReadyTransitions.length>0);g.awakenedMatches+=Number(h.startEvents.length>0);g.awakenedBodyEffectiveMatches+=Number(h.awakenedBodyHits>0);g.actualBudgetUsedMatches+=Number(h.awakeningBudgets.some(v=>Object.values(v.bodyAndPartActualUsed).some(n=>n>0)));g.maxGrowthStage2Matches+=Number(h.maxGrowthStage===2);
  for(const metric of ['Requested','Accepted','Cancelled','Rejected'])g['spawn'+metric]+=h.spawnMetrics?.[metric.toLowerCase()]??0;for(const k of Object.keys(g.peak))g.peak[k]=Math.max(g.peak[k],h.objectPeak[k]);groupMap.set(key,g);
  if(records.length%280===0)console.log('HERO_EVENTS',records.length+'/1680');
}
assert.equal(records.length,1680);const sourceStable=(await sourceFingerprint('.',{directories:['packages']})).sha256===source.sha256;
const report={version:CONTENT_VERSION,source,sourceStable,status:sourceStable&&!gaps&&!overflows&&!genericHeroStarts.length?'COMPLETE':'INVALID',scope:'Local accelerated natural legal form matches; not hosted performance, browser FPS, or a full-roster balance estimate',methodology:{roster:'28 heroes x T10/T5/T1 x five existing opponents x two seeds x both array orders =1680',seeds,opponents,priming:'NONE: no position, health, growth, timer or budget state writes',events:'Complete authoritative a.tickEvents sequence checked every step; event stream hash per match',positiveBodyHits:'Actual hit events with damage>0 to another body; self and pressure separated. Counted events are not unique attack roots.',parts:'Only actual positive part-hit and part-break events; no part destruction inferred from disappearance',effectActivations:'Raw skill event count by kind; includes warnings/misses and is not labeled successful activation',spawn:'Actual owner contract request/approval/cancellation/terminal rejection counters; retry attempts are not available',proxies:'Contract peak counts reserved collision volumes including inactive reservations. activeHeroProxyVolumes separately counts active living hero proxies; legacy weapon activity has no equivalent public active-proxy list.',growth:'Raw stage events and separately labeled observed positive state deltas; absence of an event is not filled in with invented causal evidence',awakening:'Ready/start/end event traces plus independently observed readyAt transitions. Exact causal trigger NOT AVAILABLE if the event omits it; end-of-tick condition snapshot is observational.',awakeningDamage:'Event body damage attributed to current damage source; owner-root ledger body+parts (including self harm and inherited chains) additionally recorded. They differ after reflections/chains and are not counterfactual incremental benefits.'},n:records.length,genericHeroStartCount:genericHeroStarts.length,genericHeroStarts,eventGaps:gaps,eventOverflowRuns:overflows,elapsedMs:performance.now()-started,groups:[...groupMap.values()],records};
await fs.mkdir(path.dirname(out),{recursive:true});const {groups:groupRows,records:matchRows,...header}=report;await fs.writeFile(out,JSON.stringify(header,null,2).slice(0,-1).trimEnd()+',\n  \"groups\": [\n'+groupRows.map(r=>'    '+JSON.stringify(r)).join(',\n')+'\n  ],\n  \"records\": [\n'+matchRows.map(r=>'    '+JSON.stringify(r)).join(',\n')+'\n  ]\n}\n');console.log(JSON.stringify({out,status:report.status,n:records.length,eventGaps:gaps,overflows,genericHeroStartCount:genericHeroStarts.length,sourceStable,bytes:(await fs.stat(out)).size,elapsedMs:report.elapsedMs}));if(report.status!=='COMPLETE')process.exitCode=1;
