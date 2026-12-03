import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {readEvidence} from './evidence-io.mjs';
import {HERO_IDS} from '../packages/content/heroes.js';
import {DOMAIN_RULES} from '../packages/content/domains.js';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {measuredCombatSource} from './presentation-equivalence-v24.mjs';
const load=async p=>JSON.parse(await readEvidence(p)),hero=new Set(HERO_IDS);
const before=await load('artifacts/v24-baseline-full.json'),after=await load('artifacts/v24-final-grid.json');
for(const r of [before,after]){assert.equal(r.status,'COMPLETE');assert.ok(r.sourceStable);assert.equal(r.eventGaps,0);assert.equal(r.endings.void??0,0,'invalid matches must be excluded explicitly before reporting valid-match percentages');}
const percentage=(n,d)=>d?n/d*100:0;
const wilson=(w,n)=>{if(!n)return [0,1];const z=1.95996398454,p=w/n,c=(p+z*z/(2*n))/(1+z*z/n),r=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/(1+z*z/n);return [c-r,c+r];};
function overview(r){const e=r.endings,n=r.n,strict=(e['natural-ko']??0)+(e['post-pressure-attack-ko']??0),mixed=(e['post-pressure-mixed-attack-ko']??0)+(e['pressure-mixed-ko']??0)+(e['attack-self-mixed-ko']??0);return {source:r.source,n,validMatches:n-(e.void??0),invalid:e.void??0,meanSeconds:r.seconds.mean,endings:e,hostileAttackKoExcludingMixed:percentage(strict,n),mixed:percentage(mixed,n),hostileAttackKoIncludingMixed:percentage(strict+mixed,n),pressureCauseKo:percentage((e['pressure-ko']??0)+(e['pressure-mixed-ko']??0),n),timeout:percentage(e['limit-adjudication']??0,n),outside35to65:r.profiles.filter(p=>p.winRate<.35||p.winRate>.65).length,eventGaps:r.eventGaps};}
function checked(r,expectedSource=after.source.sha256){
  assert.equal(r.status,'COMPLETE');assert.ok(r.sourceStable);assert.equal(r.source.sha256,expectedSource);assert.equal(r.eventGaps,0);assert.equal(r.endings.void??0,0);
  assert.equal(Object.values(r.endings).reduce((n,v)=>n+v,0),r.n,'all matches need an explicit ending classification');
  return r;
}
const groupResults=g=>({...g,losses:g.n-g.wins-g.draws-(g.endings.void??0),invalid:g.endings.void??0});
checked(before,(await sourceFingerprint(process.env.V24_BASELINE??'../ballforge-v24-baseline',{directories:['packages'],excludeDirectories:['packages/replay']})).sha256);
checked(after,(await measuredCombatSource()).measured.sha256);
function cohorts(r){
  const buckets={legacy49_vs_legacy49:[],hero28_vs_hero28:[],legacy_vs_hero:[]};
  for(const g of r.groups)buckets[hero.has(g.a)&&hero.has(g.b)?'hero28_vs_hero28':!hero.has(g.a)&&!hero.has(g.b)?'legacy49_vs_legacy49':'legacy_vs_hero'].push(g);
  return Object.fromEntries(Object.entries(buckets).map(([name,gs])=>{const n=gs.reduce((s,g)=>s+g.n,0),endings={};for(const g of gs)for(const [k,v]of Object.entries(g.endings))endings[k]=(endings[k]??0)+v;return [name,{n,endings,meanSeconds:gs.reduce((s,g)=>s+g.meanSeconds*g.n,0)/n,pressureDamageShare:gs.reduce((s,g)=>s+g.pressureShare*g.n,0)/n}];}));
}
const report={generatedAt:new Date().toISOString(),scope:'Deterministic simulator evidence; identical legal Lv16 forms, fixed eight seeds, both build-array orders. No-trait fixtures are synthetic controls, not classroom win rates. Cohort opponents differ; average rates are not universal skill ratings.',before:overview(before),after:overview(after),cohorts:{before:cohorts(before),after:cohorts(after)},profiles:after.profiles.map(p=>({id:p.id,n:p.n,before:before.profiles.find(q=>q.id===p.id)?.winRate,after:p.winRate,wilson95:p.wilson95})),targets:{hostileAttackKo50:overview(after).hostileAttackKoExcludingMixed>=50,pressureCause20:overview(after).pressureCauseKo<=20,allProfileMeans35to65:overview(after).outside35to65===0}};
for(const [name,file]of [['heldOutBefore','v24-baseline-heldout'],['heldOutAfter','v24-final-heldout'],['levels','v24-final-levels'],['traits','v24-final-traits'],['extremes','v24-final-extremes']]){const r=checked(await load(`artifacts/${file}.json`),name==='heldOutBefore'?before.source.sha256:after.source.sha256);report[name]={source:r.source,status:r.status,sourceStable:r.sourceStable,n:r.n,sections:r.sections,groups:r.groups.map(groupResults)};}
const gap=checked(await load('artifacts/v24-final-gap.json'));report.levelGap={source:gap.source,preregistered:gap.preregisteredLevelPairs,groups:gap.groups.map(g=>({...groupResults(g),levelA:21-g.tierA,levelB:21-g.tierB,lowerLevelWinRate:g.tierA>g.tierB?g.winRate:null,lowerLevelWilson95:g.tierA>g.tierB?wilson(g.wins,g.n):null}))};
const naturalSummary=checked(await load('artifacts/v24-final-domains.json'));
const natural=await load('artifacts/v24-final-domains.matches.json'),domains=new Map();
assert.equal(natural.length,naturalSummary.n);
// domainTick starts the warning at chargeTicks and the domain exactly
// warningTicks later. The raw recorder marks survivors at tick 978.
const guaranteeDeadlineTick=DOMAIN_RULES.chargeTicks+DOMAIN_RULES.warningTicks;
assert.equal(guaranteeDeadlineTick,978,'raw survivedTimeGuarantee cutoff must match the actual domain rules');
for(const r of natural){const o=r.domain.owners.find(p=>p.id==='A');assert.ok(o,'designated natural-domain owner A is missing');assert.ok(Number.isInteger(o.startTick));
 const key=r.a+'/'+o.grade,g=domains.get(key)??{profile:r.a,level:o.grade,n:0,starts:0,survived16_3s:0,guaranteeFailures:0,positiveDamageMatches:0,totalDamage:0,controlTicks:0,defense:0,healing:0,signatureUsed:0,startTicks:[]};g.n++;
 if(o.startTick>=0){assert.equal(r.domain.starts.A,o.startTick,'owner state must match the actual start event');assert.ok(o.startTick>=o.warningAt+DOMAIN_RULES.warningTicks,'domain started before its full warning');g.starts++;g.startTicks.push(o.startTick);}
 if(r.domain.survivedTimeGuarantee.includes('A')){g.survived16_3s++;if(o.startTick<0||o.startTick>guaranteeDeadlineTick)g.guaranteeFailures++;}
 g.totalDamage+=r.domain.damage.A??0;g.positiveDamageMatches+=Number((r.domain.damage.A??0)>0);g.controlTicks+=o.control;g.defense+=o.defense;g.healing+=o.healing;g.signatureUsed+=Number(o.signatureUsed);domains.set(key,g);}
const rows=[...domains.values()];
const q=(xs,p)=>xs.length?[...xs].sort((a,b)=>a-b)[Math.floor((xs.length-1)*p)]:null;
for(const g of rows){g.startRate=g.starts/g.n;g.startTickDistribution={min:q(g.startTicks,0),median:q(g.startTicks,.5),p95:q(g.startTicks,.95),max:q(g.startTicks,1)};}
report.naturalDomains={source:naturalSummary.source,n:natural.length,scope:'Natural starts, actual reported marked damage/defense/control/healing. Geometry-only movement changes are not counted as damaging hits; prepared diagnostics are separate. A is the designated profile; duplicate opponents and array swaps are paired controls, not independent seeds.',rows,byLevel:Object.fromEntries([18,19,20].map(level=>{const rs=rows.filter(g=>g.level===level),sum=k=>rs.reduce((n,g)=>n+g[k],0);return [level,{n:sum('n'),starts:sum('starts'),survived16_3s:sum('survived16_3s'),positiveDamageMatches:sum('positiveDamageMatches'),signatureUsed:sum('signatureUsed'),zeroStartProfiles:rs.filter(g=>!g.starts).map(g=>g.profile),zeroMarkedDamageProfiles:rs.filter(g=>!g.positiveDamageMatches).map(g=>g.profile)}];})),events:natural.reduce((counts,r)=>{for(const[k,v]of Object.entries(r.domain.events))counts[k]=(counts[k]??0)+v;return counts;},{}),guaranteeFailures:rows.reduce((s,g)=>s+g.guaranteeFailures,0)};
report.interpretation={validDenominator:'All reported suites explicitly have zero void results and zero event gaps; draws remain in the win-rate denominator. No failed match was silently removed.',mixed:'Separate pressure+attack, pressure+self and attack+self final-tick classifications are retained in endings. IncludingMixed is a generous upper bound, not pure hostile attack attribution.',actionEvidence:gap.actionEvidenceScope,performance:'Simulator analysis durations are not server throughput or rendering benchmarks.'};
report.interpretation.pressureShare='Mean of each match pressureDamage/(hostile body damage + pressureDamage), weighted by match count. This is not pooled total damage share; self damage and damage to destructible parts are outside that denominator.';
report.interpretation.wilson='Descriptive binomial Wilson intervals on listed match counts. Array swaps reuse seeds and are paired observations; these intervals do not account for dependence or estimate real classroom win probabilities.';
report.naturalDomains.guaranteeDeadlineTick=guaranteeDeadlineTick;
report.naturalDomains.guaranteeDefinition='Among owners alive at logical tick 978, an actual start event must occur no later than tick 978 (960 time-charge + 18 warning). Never-started and late-started owners both fail; match pauses do not advance this clock.';
await fs.mkdir('docs/evidence-v2.4',{recursive:true});await fs.writeFile('docs/evidence-v2.4/balance-summary.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({before:report.before,after:report.after,targets:report.targets,guaranteeFailures:report.naturalDomains.guaranteeFailures},null,2));
