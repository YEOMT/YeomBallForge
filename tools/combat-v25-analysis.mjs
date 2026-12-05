import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {sourceFingerprint} from './source-fingerprint.mjs';
import assert from 'node:assert/strict';
const root=path.resolve(process.env.V25_TARGET_ROOT??'.');
// This tool executes only the shared simulator/content; transport and browser
// changes cannot affect these matches. Hash the actual dependency boundary.
const source=await sourceFingerprint(root,{directories:['packages'],excludeDirectories:['packages/replay']});
const load=p=>import(pathToFileURL(path.join(root,p)));
const [{CLASSES},{BALL_CATALOG,CONTENT_VERSION},{createArena,stepArena,RULESET_VERSION},{compatibleTraits}]=await Promise.all([
  load('packages/content/classes.js'),load('packages/content/balls.js'),load('packages/sim/index.js'),load('packages/content/traits.js')]);
const suite=process.env.BALANCE_SUITE??'grid',out=process.env.BALANCE_OUT??'artifacts/v25-balance.json';
const heroIds=['fuse_bomber','spark_alchemist','ember_pact','tai_chi','bubble_crafter','iceberg_sculptor','magnet_lord','photon_disc','volt_yoyo','sand_regent','scrap_mech','domino_builder','symbiote','gulper','burrower','flash_draw','duel_guard','crescent_reaper','infinity_adept','chronarch','room_surgeon','trickster','turret_engineer','thread_puppet','one_punch','cue_master','wall_runner','balloon_brawler'];
const seeds=process.env.BALANCE_HELD_OUT==='1'?[1201,1423,1621,1831,2011,2221,2437,2677]:[101,211,307,401,503,601,701,809],profiles=Object.keys(CLASSES).filter(id=>id!=='basic'&&(suite!=='legacy-grid'||!heroIds.includes(id)));
const reps=['mace','trinity','tide','beam','bolt','frost','summoner','star'];
const fixture=(id,p,tier=5,extra={})=>{const f=BALL_CATALOG.find(f=>f.classId===p&&f.tier===tier);return {id,name:p,classId:p,level:20-tier,ballId:f?.id,path:f?.path,element:f?.element??CLASSES[p].element,...extra};};
const cases=[];
function add(label,a,b,tierA=5,tierB=5,s=seeds,extra={}){for(const seed of s)for(const swapped of [false,true])cases.push({label,a,b,tierA,tierB,seed,swapped,...extra});}
if(['all','compat'].includes(suite)){
  const old=JSON.parse(await fs.readFile(path.join(root,'docs/v2.1-combat-analysis.json'),'utf8'));
  for(const m of old.matches)cases.push({...m,label:'compat/'+m.label,fixedPositions:true,synthetic:m.a==='basic'&&m.tierA<19||m.b==='basic'&&m.tierB<19||m.label.startsWith('element-'),
    ...(m.label==='element-advantage'?{elementA:'fire',elementB:'nature'}:m.label==='element-disadvantage'?{elementA:'water',elementB:'lightning'}:{})});
}
if(['all','grid','legacy-grid'].includes(suite))for(let i=0;i<profiles.length;i++)for(let j=i+1;j<profiles.length;j++)add('legal-t5',profiles[i],profiles[j]);
if(suite==='validation'){
  const panel=new Set(['mace','blade','chronarch','room_surgeon','summoner','cannon','sand_regent','scrap_mech','pendulum','balloon_brawler','chain','symbiote']);
  for(let i=0;i<profiles.length;i++)for(let j=i+1;j<profiles.length;j++)if(panel.has(profiles[i])||panel.has(profiles[j]))add('held-out-lv16',profiles[i],profiles[j],5,5,seeds.slice(0,2));
}
if(suite==='patch-grid'){
  const affected=(process.env.BALANCE_AFFECTED??'gulper').split(',');
  assert.ok(affected.every(id=>profiles.includes(id)),'unknown affected profile');
  for(let i=0;i<profiles.length;i++)for(let j=i+1;j<profiles.length;j++)if(affected.includes(profiles[i])||affected.includes(profiles[j]))add('legal-t5',profiles[i],profiles[j]);
}
if(suite==='hero-depth'){
  for(const p of heroIds){
    assert.ok(CLASSES[p],p+' missing');
    add('hero-t10',p,'mace',10,10);add('hero-t5',p,'mace',5,5);
    for(const tier of [3,5])add('hero-t1-vs-tier',p,p,1,tier);
    for(const trait of compatibleTraits(p))for(const tier of [10,5,1])add('hero-trait',p,p,tier,tier,seeds,{traitA:trait.id});
    add('hero-mirror',p,p,5,5);
  }
}
// Development screening only; the release report uses the complete legal grid.
if(suite==='hero-screen')for(const p of heroIds)for(const r of ['blade','mace','summoner','star','captor','titan','decoy','current'])add('hero-screen',p,r,5,5,[101,211]);
if(['all','deep'].includes(suite)){
  const deepSeeds=Array.from({length:100},(_,i)=>1009+i*7919);
  for(const [a,b] of [['summoner','mace'],['summoner','trinity'],['summoner','tide'],['summoner','beam'],['summoner','star'],['summoner','captor'],['beam','tide'],['bolt','frost'],['vampire','thorn'],['decoy','sniper'],['phoenix','rewind'],['mimic','reactor']])add('deep',a,b,5,5,deepSeeds);
}
if(['all','tiers'].includes(suite))for(const p of profiles)for(const tier of [3,5])add('t1-vs-tier',p,p,1,tier);
if(['all','traits'].includes(suite))for(const p of reps)for(const trait of compatibleTraits(p))add('trait',p,p,5,5,seeds,{traitA:trait.id});
if(['all','traits'].includes(suite))for(const [a,b] of [['crimson','thorn'],['tide','crimson'],['bolt','tide'],['frost','bolt']]){
  add('element-default',a,b);add('element-neutral-control',a,b,5,5,seeds,{elementA:'neutral',elementB:'neutral',synthetic:true});
}
if(suite==='traits')for(const p of profiles)for(const q of ['mace','blade','chronarch','room_surgeon'])for(const tier of [5,3]){
  add('legal-both-traits',p,q,tier,tier,seeds.slice(0,2),{traitA:compatibleTraits(p)[0].id,traitB:compatibleTraits(q)[0].id});
}
if(['all','extended'].includes(suite)){
  for(const p of profiles)add('mirror',p,p);
  for(const p of reps){add('t10-vs-t5',p,p,10,5);for(const trait of compatibleTraits(p))add('t1-trait',p,p,1,1,seeds,{traitA:trait.id});}
  for(let i=0;i<reps.length;i++)for(let j=i+1;j<reps.length;j++)add('t1-cross',reps[i],reps[j],1,1);
  add('early-legal','basic','basic',20,19);for(const p of new Set(BALL_CATALOG.filter(f=>f.tier===18).map(f=>f.classId)))add('early-legal','basic',p,19,18);
}
if(suite==='selected'){
  const pairs=JSON.parse(await fs.readFile(process.env.BALANCE_PAIRS_FILE,'utf8'));
  if(!Array.isArray(pairs)||pairs.some(p=>!Array.isArray(p)||p.length!==2||p.some(id=>!profiles.includes(id))))throw new Error('Selected pairs must be legal profile ID pairs');
  for(const [a,b] of pairs)add('deep-selected',a,b,5,5,Array.from({length:100},(_,i)=>1009+i*7919));
}
const domainReps=['mace','blade','chronarch','room_surgeon','summoner','cannon','sand_regent','scrap_mech'];
if(suite==='domains')for(const p of profiles)for(const tier of [3,2,1])for(const opponent of domainReps.slice(0,4))add('natural-domain',p,opponent,tier,tier,seeds.slice(0,2));
if(suite==='levels'){
  add('early-legal','basic','basic',20,19);
  for(const p of new Set(BALL_CATALOG.filter(f=>f.tier===18).map(f=>f.classId)))add('early-legal','basic',p,19,18);
  for(const level of [11,15,16,17,18,19,20])for(let i=0;i<domainReps.length;i++)for(let j=i;j<domainReps.length;j++)add('same-level',domainReps[i],domainReps[j],21-level,21-level,seeds.slice(0,2));
  for(const p of profiles){add('mirror',p,p,5,5);for(const [lo,hi]of [[15,19],[17,18],[18,19],[19,20]])add('same-profile-growth',p,p,21-lo,21-hi,seeds.slice(0,2));}
}
// Preregistered before inspecting v2.4 outcomes. These are mechanism/element
// hypotheses, not labels assigned after measuring favorable win percentages.
const levelPairs={
  neutral:[['mace','greatsword'],['cannon','reactor'],['sniper','beam'],['tide','crystal'],['seed','mycelium'],['idol','storm'],['returner','mason'],['chain','pendulum'],['combo','berserk'],['prism','magnet'],['current','thermal'],['flash_draw','wall_runner']],
  favorable:[['crimson','thorn'],['thermal','mycelium'],['bolt','tide'],['magnet','frost'],['tide','crimson'],['cannon','thermal'],['mace','bolt'],['pendulum','magnet'],['thorn','mace'],['seed','titan'],['mycelium','sand_regent'],['ember_pact','seed']],
};
levelPairs.unfavorable=levelPairs.favorable.map(([a,b])=>[b,a]);
if(suite==='level-gap')for(const [group,pairs]of Object.entries(levelPairs))for(const [a,b]of pairs){
  const s=Array.from({length:100},(_,i)=>1009+i*7919);
  add('gap-'+group,a,b,6,2,s);add('control-same-level-'+group,a,b,6,6,seeds);add('control-boundary-'+group,a,b,4,3,seeds);
}
if(suite==='extremes')for(const pair of [['blade','balloon_brawler'],['summoner','pendulum'],['chain','ember_pact'],['symbiote','one_punch'],['mace','summoner'],['crystal','cannon']])add('extreme-preregistered',...pair,5,5,Array.from({length:100},(_,i)=>1009+i*7919));
// Prespecified component controls: same production build, seed and two array
// orders, changing exactly one exposed local-only tuning parameter at a time.
if(suite==='ablation')for(const p of [...domainReps,'one_punch','flash_draw','tai_chi','balloon_brawler','infinity_adept','pendulum','rewind','phoenix'])for(const q of ['mace','blade','chronarch','room_surgeon'])for(const [variant,combatTuning]of Object.entries({production:{},radius15:{radius:15},burningOff:{burning:false},directOff:{directScale:1}}))add('ablation-'+variant,p,q,5,5,seeds.slice(0,2),{combatTuning});
if(!cases.length)throw new Error('No balance cases selected');
const shardCount=Number(process.env.BALANCE_SHARDS??1),shardIndex=Number(process.env.BALANCE_SHARD_INDEX??0);
assert.ok(Number.isInteger(shardCount)&&shardCount>0&&Number.isInteger(shardIndex)&&shardIndex>=0&&shardIndex<shardCount,'invalid shard');
const groupKey=m=>[m.label,m.a,m.b,m.tierA,m.tierB,m.traitA??''].join('/');
const groupOrder=new Map();for(const m of cases)if(!groupOrder.has(groupKey(m)))groupOrder.set(groupKey(m),groupOrder.size);
const selectedCases=cases.filter(m=>groupOrder.get(groupKey(m))%shardCount===shardIndex);
const wilson=(wins,n)=>{if(!n)return [0,1];const z=1.95996398454,p=wins/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,r=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [c-r,c+r].map(x=>+x.toFixed(4));};
const quantile=(xs,q)=>xs.length?xs[Math.min(xs.length-1,Math.floor(xs.length*q))]:null;
const groups=new Map(),profileRows=new Map(),records=[],started=performance.now();
let rootReviewCount=0,rootReviewMax=0;
for(const [i,m] of selectedCases.entries()){
  const builds=[fixture('A',m.a,m.tierA,{...(m.elementA?{element:m.elementA}:{}),traitId:m.traitA}),fixture('B',m.b,m.tierB,{...(m.elementB?{element:m.elementB}:{}),traitId:m.traitB})];
  if(m.swapped)builds.reverse();
  const a=createArena(builds,{seed:m.seed,id:'balance-'+i,outcomePolicy:'ranking',...(m.combatTuning?{combatTuning:m.combatTuning}:{})});
  if(m.fixedPositions)a.balls.forEach((b,j)=>Object.assign(b,{x:j?225:65,y:109,px:j?225:65,py:109}));
  let last=0,attackDamage=0,pressureDamage=0,selfDamage=0,eventGaps=0,firstEvolution=null,firstReady=null,firstAwakening=null,firstAwakeningHit=null,lastTickDamage=[],skillEvents=0;
  const domainEvents={},domainStarts={},domainDamage={},domainControls={},domainActiveDamage={},domainEnds={},survivedDeadline=new Set();
  const actionEvidence={};
  const density={bodyHits:0,abilityHits:0,explicitMisses:0,pressureEvents:0,burningStarts:0,preBurnDamage:0,burningDamage:0,wallHits:0};
  const damageByKind={};
  const roots=new Map(),evos=new Set(),ready=new Set(),awakened=new Set(),effective=new Set(),activeAwakenings=new Set(),blockedDuringAction=new Map();
  while(!a.done){
    stepArena(a);const batch=a.tickEvents??a.events,events=[];for(let j=batch.length-1;j>=0&&batch[j].seq>last;j--)events.push(batch[j]);if(events.length&&events.at(-1).seq>last+1)eventGaps+=events.at(-1).seq-last-1;last=a.seq;
    for(const e of events.reverse()){
      if(e.type==='burning-start')density.burningStarts++;
      if(e.kind==='pressure'&&e.type==='hit')density.pressureEvents++;
      if(e.miss===true)density.explicitMisses++;
      if(e.type==='hit'&&e.damage>0&&e.sourceId&&e.sourceId!==e.targetId&&a.index.has(e.targetId)){
        density[e.kind==='body'?'bodyHits':'abilityHits']++;
        density[e.tick<1800?'preBurnDamage':'burningDamage']+=e.damage;
        if(e.kind==='wallslam')density.wallHits++;
      }
      if(e.sourceId){
        const m=actionEvidence[e.sourceId]??={positiveHits:0,reflectedHits:0,wallHits:0,partBreaks:0,explicitMisses:0,warnedActions:0,damageAfterOwnDomainEnded:0};
        if(e.type==='hit'&&e.damage>0&&e.targetId!==e.sourceId){m.positiveHits++;m.reflectedHits+=Number(Boolean(e.reflected));m.wallHits+=Number(e.kind==='wallslam');if(domainEnds[e.sourceId]&&e.tick>=domainEnds[e.sourceId].tick)m.damageAfterOwnDomainEnded+=e.damage;}
        m.partBreaks+=Number(e.type==='part-break');m.explicitMisses+=Number(e.miss===true);m.warnedActions+=Number(e.warning===true||e.type==='domain-action'&&e.action==='warning');
      }
      if(e.type?.startsWith('domain-'))domainEvents[e.type]=(domainEvents[e.type]??0)+1;
      if(e.type==='domain-start'){domainStarts[e.sourceId]=e.tick;activeAwakenings.add(e.sourceId);awakened.add(e.sourceId);firstAwakening??=e.tick;}
      if(e.type==='domain-ready'){firstReady??=e.tick;ready.add(e.sourceId);}
      if(e.type==='domain-control'&&e.duration>0)domainControls[e.sourceId]=(domainControls[e.sourceId]??0)+e.duration;
      if(e.type==='domain-end'||e.type==='domain-cancel'){domainEnds[e.sourceId]={tick:e.tick,reason:e.reason};activeAwakenings.delete(e.sourceId);}
      if(e.type==='awakening-start')activeAwakenings.add(e.sourceId);
      if(e.type==='block'&&e.blocked>0&&activeAwakenings.has(e.sourceId))blockedDuringAction.set(e.sourceId,(blockedDuringAction.get(e.sourceId)??0)+e.blocked);
      if(e.type==='awakening-end')activeAwakenings.delete(e.sourceId);
      if(e.type==='hit'&&e.damage>0){
        if(e.domainId)domainDamage[e.sourceId]=(domainDamage[e.sourceId]??0)+e.damage;
        if(activeAwakenings.has(e.sourceId))domainActiveDamage[e.sourceId]=(domainActiveDamage[e.sourceId]??0)+e.damage;
        damageByKind[e.kind]=(damageByKind[e.kind]??0)+e.damage;
        if(e.kind==='pressure')pressureDamage+=e.damage;else if(e.sourceId===e.targetId)selfDamage+=e.damage;else attackDamage+=e.damage;
        if(lastTickDamage[0]?.tick!==e.tick)lastTickDamage=[];lastTickDamage.push({tick:e.tick,kind:e.kind,targetId:e.targetId,sourceId:e.sourceId});
        if(e.kind!=='pressure'&&e.sourceId&&a.index.has(e.targetId)){const key=e.rootAttackId+'/'+e.targetId,target=a.index.get(e.targetId),ratio=(roots.get(key)??0)+e.damage/(target.initialMaxHp??target.maxHp);roots.set(key,ratio);}
        if(e.awakeningId){firstAwakeningHit??=e.tick;effective.add(e.sourceId);}
      }
      if(e.type==='skill')skillEvents++;
      if(e.type==='evo-activate'||e.type==='hero-growth'){firstEvolution??=e.tick;evos.add(e.sourceId);}
      if(e.type==='part-hit'&&e.damage>0&&a.index.has(e.defenderId)){const key=e.rootAttackId+'/'+e.defenderId,target=a.index.get(e.defenderId);roots.set(key,(roots.get(key)??0)+e.damage/(target.initialMaxHp??target.maxHp));}
      if(e.type==='awakening-ready'){firstReady??=e.tick;ready.add(e.sourceId);}
      if(e.type==='awakening-start'){firstAwakening??=e.tick;awakened.add(e.sourceId);}
      if(e.type==='awakening-hit'&&e.damage>0){firstAwakeningHit??=e.tick;effective.add(e.sourceId);}
    }
    if(a.tick>=978)for(const b of a.balls)if(b.alive)survivedDeadline.add(b.id);
  }
  const eliminated=a.balls.filter(b=>!b.alive),deadIds=new Set(eliminated.map(b=>b.id)),pressureKill=eliminated.some(b=>b.cause==='pressure'),sameTickAttack=lastTickDamage.some(e=>e.kind!=='pressure'&&e.sourceId!==e.targetId&&deadIds.has(e.targetId)),sameTickSelf=lastTickDamage.some(e=>e.sourceId===e.targetId&&deadIds.has(e.targetId)),sameTickPressure=lastTickDamage.some(e=>e.kind==='pressure'&&deadIds.has(e.targetId));
  const ending=a.outcome?.void?'void':a.outcome?.reason==='decision_double_ko'?'double-ko-decision':a.outcome?.reason==='decision_time'?'limit-adjudication':a.outcome?.reason==='ko'?(sameTickSelf?(sameTickAttack?'attack-self-mixed-ko':'self-ko'):'natural-ko'):a.tick>=a.limitTicks?'limit-adjudication':a.outcome?.draw?'simultaneous-draw':pressureKill?(sameTickAttack||sameTickSelf?'pressure-mixed-ko':'pressure-ko'):sameTickSelf?(sameTickAttack?'attack-self-mixed-ko':'self-ko'):a.tick>=a.pressureTick?(sameTickPressure?'post-pressure-mixed-attack-ko':'post-pressure-attack-ko'):'natural-ko';
  if(a.combatVersion==='2.5.0'){assert.equal(pressureDamage,0);assert.equal(density.pressureEvents,0);assert.equal(a.outcome.draw,false);assert.ok(['A','B'].includes(a.outcome.winnerId));assert.ok(a.tick<=2400);assert.ok(density.burningStarts<=1);}
  const maxRoot=Math.max(0,...roots.values());if(maxRoot>.25)rootReviewCount++;rootReviewMax=Math.max(rootReviewMax,maxRoot);
  const row={label:m.label,a:m.a,b:m.b,tierA:m.tierA,tierB:m.tierB,seed:m.seed,swapped:m.swapped,synthetic:Boolean(m.synthetic),noTraitControl:!m.traitA||!m.traitB,traitA:m.traitA,traitB:m.traitB,winner:a.outcome?.winnerId,draw:Boolean(a.outcome?.draw),seconds:a.tick/60,ending,
    reason:a.outcome?.reason??null,tieRule:a.outcome?.tieRule??null,rawDoubleKO:a.balls.every(b=>b.hp<=0),pressureDamage,attackDamage,density,effectiveHostileRatio:Object.fromEntries(a.balls.map(b=>[b.id,b.decisionLedger?.effective??b.effective])),pressureShare:pressureDamage/(attackDamage+pressureDamage||1),selfDamage,eventGaps,actionEvidence,heroBudgets:a.heroContracts?{owners:Object.fromEntries(a.heroContracts.stats),rejections:a.heroContracts.rejections}:null,maxRootRatio:maxRoot,firstEvolution,firstReady,firstAwakening,firstAwakeningHit,evolved:[...evos],ready:[...ready],awakened:[...awakened],effective:[...effective],skillEvents,damageByKind,
    domain:{events:domainEvents,starts:domainStarts,damage:domainDamage,control:domainControls,damageDuringActive:domainActiveDamage,ends:domainEnds,survivedTimeGuarantee:[...survivedDeadline],owners:a.balls.filter(b=>b.domainState?.id).map(b=>({id:b.id,status:b.domainState.status,grade:b.domainState.grade,startTick:b.domainState.startTick,warningAt:b.domainState.warningAt,actions:b.domainState.actions,contacts:b.domainState.contacts,defense:b.domainState.defense,healing:b.domainState.healing,control:b.domainState.control,signatureUsed:b.domainState.signatureUsed,elimTick:b.elimTick}))},
    awakening:a.balls.filter(b=>b.awakeningState?.id).map(b=>({id:b.id,status:b.awakeningState.status,triggerCount:b.awakeningState.triggerCount,starts:b.awakeningState.actionCount,appliedDamage:b.awakeningState.applied,healing:b.awakeningState.healing,blockedDuringAction:blockedDuringAction.get(b.id)??0,startTick:b.awakeningState.startTick??null}))};
  records.push(row);
  const key=[m.label,m.a,m.b,m.tierA,m.tierB,m.traitA??''].join('/'),g=groups.get(key)??{label:m.label,a:m.a,b:m.b,tierA:m.tierA,tierB:m.tierB,traitA:m.traitA,synthetic:!!m.synthetic,n:0,wins:0,draws:0,times:[],pressure:0,endings:{},readyA:0,activatedA:0,effectiveA:0,damageByKind:{},awakeningDamageA:0,awakeningHealingA:0,awakeningBlockedA:0,activationTicksA:[]};
  for(const [kind,damage] of Object.entries(damageByKind))g.damageByKind[kind]=(g.damageByKind[kind]??0)+damage;
  g.actionEvidence??={A:{},B:{}};for(const id of ['A','B'])for(const [name,value]of Object.entries(actionEvidence[id]??{}))g.actionEvidence[id][name]=(g.actionEvidence[id][name]??0)+value;
  g.damageDuringOwnDomain??={A:0,B:0};for(const id of ['A','B'])g.damageDuringOwnDomain[id]+=domainActiveDamage[id]??0;
  const aw=row.awakening.find(b=>b.id==='A');if(aw){g.awakeningDamageA+=aw.appliedDamage??0;g.awakeningHealingA+=aw.healing??0;g.awakeningBlockedA+=aw.blockedDuringAction??0;if(aw.startTick!=null)g.activationTicksA.push(aw.startTick);}
  g.n++;g.wins+=Number(row.winner==='A');g.draws+=Number(row.draw);g.times.push(row.seconds);g.pressure+=row.pressureShare;g.endings[ending]=(g.endings[ending]??0)+1;g.readyA+=Number(ready.has('A'));g.activatedA+=Number(awakened.has('A'));g.effectiveA+=Number(effective.has('A'));groups.set(key,g);
  if(m.label==='legal-t5')for(const [id,p] of [['A',m.a],['B',m.b]]){const r=profileRows.get(p)??{id:p,n:0,wins:0,draws:0,evolved:0};r.n++;r.wins+=Number(row.winner===id);r.draws+=Number(row.draw);r.evolved+=Number(evos.has(id));profileRows.set(p,r);}
  if(i%1000===0)console.log('BALANCE',CONTENT_VERSION,`shard${shardIndex+1}/${shardCount}`,i+'/'+selectedCases.length,Math.round((performance.now()-started)/1000)+'s');
}
const summarized=[...groups.values()].map(({times,pressure,...g})=>({...g,winRate:g.wins/g.n,wilson95:wilson(g.wins,g.n),drawRate:g.draws/g.n,meanSeconds:times.reduce((a,b)=>a+b,0)/g.n,pressureShare:pressure/g.n}));
const times=records.map(r=>r.seconds).sort((a,b)=>a-b),endings={};for(const r of records)endings[r.ending]=(endings[r.ending]??0)+1;
const sections=Object.fromEntries([...new Set(records.map(r=>r.label))].map(label=>{
  const rows=records.filter(r=>r.label===label),durations=rows.map(r=>r.seconds).sort((a,b)=>a-b),ends={};
  for(const r of rows)ends[r.ending]=(ends[r.ending]??0)+1;
  return [label,{n:rows.length,synthetic:rows.filter(r=>r.synthetic).length,meanSeconds:durations.reduce((a,b)=>a+b,0)/rows.length,medianSeconds:quantile(durations,.5),p95Seconds:quantile(durations,.95),endings:ends,pressureShare:rows.reduce((n,r)=>n+r.pressureShare,0)/rows.length}];
}));
const report={source,version:CONTENT_VERSION,rules:RULESET_VERSION,suite,eventGaps:records.reduce((n,r)=>n+r.eventGaps,0),selfDamage:records.reduce((n,r)=>n+r.selfDamage,0),environment:{node:process.version,platform:process.platform,arch:process.arch,scope:'Local deterministic common simulator; no hosted capacity/FPS claim'},seeds,deepSeeds:[...new Set(cases.filter(m=>m.label.startsWith('deep')).map(m=>m.seed))],
  generatedAt:new Date().toISOString(),actionEvidenceScope:'Actual positive enemy hits, reflected hits, wall hits, part breaks and explicit miss flags. Warned actions are not successful dodges; mechanics without explicit miss events are not assigned inferred misses. Post-domain damage is ordinary damage after an observed own domain end/cancel.',
  preregisteredLevelPairs:levelPairs,traitPolicy:'No-trait synthetic screening, legal form IDs; separate legal trait tests are not a full trait grid.',
  methodology:{legalT5Profiles:profiles.length,positions:'Seeded createArena initial layout; compatibility816 only uses legacy fixed XY',swapped:'Both build-array sides for every seed',synthetic:'Basic T5 and element override counterfactual cases explicitly flagged; excluded from legal T5 profile rates',pressure:'Unchanged production policy; endings and pressure damage counted separately',awakening:'Damage and healing are actual awakening-marked amounts, not counterfactual incremental benefit. awakeningBlockedA sums actual positive block events within ordered awakening-start/end windows, including ordinary defense during that window; it is not incremental awakening defense. Damage-free spatial utility is covered by effect tests, not falsely counted as a damaging hit.',wilson:'95% Wilson binary win rate; draws are separately reported, not treated as wins'},
  n:records.length,elapsedMs:performance.now()-started,sections,seconds:{mean:times.reduce((a,b)=>a+b,0)/(times.length||1),median:quantile(times,.5),p95:quantile(times,.95)},endings,
  rootDamageReview:{matchesAbove25Percent:rootReviewCount,maxRatio:rootReviewMax},profiles:[...profileRows.values()].map(r=>({...r,winRate:r.wins/r.n,wilson95:wilson(r.wins,r.n)})),groups:summarized,
  review:{overallOutside35to65:[...profileRows.values()].filter(r=>r.wins/r.n<.35||r.wins/r.n>.65).map(r=>r.id),deepOutside20to80:summarized.filter(g=>g.label.startsWith('deep')&&(g.winRate<.2||g.winRate>.8))}};
report.shard={index:shardIndex,count:shardCount,totalCases:cases.length,partition:'whole matchup groups in canonical order, modulo shard count'};
report.sourceStable=(await sourceFingerprint(root,{directories:['packages'],excludeDirectories:['packages/replay']})).sha256===source.sha256;
report.status=report.sourceStable?'COMPLETE':'SOURCE_CHANGED';
await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(report,null,2));await fs.writeFile(out.replace(/\.json$/,'.matches.json'),JSON.stringify(records));
console.log(JSON.stringify({file:out,status:report.status,n:report.n,seconds:report.seconds,endings,rootDamageReview:report.rootDamageReview,reviewProfiles:report.review.overallOutside35to65,deepExtremes:report.review.deepOutside20to80.length,elapsedMs:report.elapsedMs},null,2));
if(!report.sourceStable)process.exitCode=1;
