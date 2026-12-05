import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {HERO_IDS} from '../packages/content/heroes.js';
import {readEvidence,writeMatches} from './evidence-io.mjs';
import path from 'node:path';
const paths=process.argv.slice(2);assert.ok(paths.length>1,'provide all shard reports');
const reports=await Promise.all(paths.map(p=>fs.readFile(p,'utf8').then(JSON.parse)));
const first=reports[0],count=first.shard.count;
assert.equal(paths.length,count);assert.equal(new Set(reports.map(r=>r.shard.index)).size,count);
for(const r of reports){assert.equal(r.status,'COMPLETE');assert.ok(r.sourceStable);assert.equal(r.source.sha256,first.source.sha256);assert.equal(r.shard.count,count);assert.equal(r.suite,first.suite);assert.equal(r.eventGaps,0);}
assert.equal((await sourceFingerprint(path.resolve(process.env.V25_TARGET_ROOT??'.'),{directories:['packages'],excludeDirectories:['packages/replay']})).sha256,first.source.sha256,'source changed before merge');
const allRecords=(await Promise.all(paths.map(p=>readEvidence(p.replace(/\.json$/,'.matches.json')).then(bytes=>JSON.parse(bytes))))).flat();
assert.equal(allRecords.length,first.shard.totalCases);
const legacyOnly=process.env.BALANCE_SUBSET==='legacy',include=r=>!legacyOnly||!HERO_IDS.includes(r.a)&&!HERO_IDS.includes(r.b);
const records=allRecords.filter(include),groups=reports.flatMap(r=>r.groups).filter(include),key=g=>[g.label,g.a,g.b,g.tierA,g.tierB,g.traitA??''].join('/');assert.equal(new Set(groups.map(key)).size,groups.length,'matchup groups must not overlap');
if(legacyOnly){assert.equal(first.suite,'grid');assert.equal(records.length,18816);assert.equal(groups.length,1176);}
const signatures=new Set(records.map(r=>[key(r),r.seed,r.swapped].join('/')));assert.equal(signatures.size,records.length,'duplicate match');
const sum=(items,key)=>items.reduce((n,r)=>n+(r[key]??0),0),mergeCounts=items=>{const result={};for(const item of items)for(const[k,v]of Object.entries(item))result[k]=(result[k]??0)+v;return result;};
const quantile=(xs,q)=>xs[Math.min(xs.length-1,Math.floor(xs.length*q))];
const wilson=(wins,n)=>{const z=1.95996398454,p=wins/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,r=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [c-r,c+r].map(x=>+x.toFixed(4));};
function aggregate(rows){
 const times=rows.map(r=>r.seconds).sort((a,b)=>a-b),seconds=sum(rows,'seconds'),density=mergeCounts(rows.map(r=>r.density??{}));
 const preSeconds=rows.reduce((n,r)=>n+Math.min(30,r.seconds),0),burnSeconds=rows.reduce((n,r)=>n+Math.max(0,r.seconds-30),0);
 const attackKO=rows.filter(r=>['natural-ko','post-pressure-attack-ko'].includes(r.ending)).length;
 return {n:rows.length,synthetic:sum(rows.map(r=>({x:+r.synthetic})),'x'),meanSeconds:seconds/rows.length,medianSeconds:quantile(times,.5),p95Seconds:quantile(times,.95),endings:mergeCounts(rows.map(r=>({[r.ending]:1}))),pressureShare:sum(rows,'pressureShare')/rows.length,
 attackKO,attackKORate:attackKO/rows.length,draws:rows.filter(r=>r.draw).length,rawDoubleKO:rows.filter(r=>r.rawDoubleKO).length,seededDecisions:rows.filter(r=>r.tieRule==='seeded_order').length,under5Seconds:rows.filter(r=>r.seconds<=5).length,pressureDamage:sum(rows,'pressureDamage'),density,
 bodyHitsPerSecond:density.bodyHits/seconds,abilityHitsPerSecond:density.abilityHits/seconds,preBurnDamagePerSecond:density.preBurnDamage/preSeconds,burningDamagePerSecond:burnSeconds?density.burningDamage/burnSeconds:null,
 rateScope:'Recorded effective body hit events per combined arena-second (not per participant); damage events are rounded by simulator. Explicit misses only, no inferred miss probability. Burning-era survivor subset is not a randomized causal estimate; use paired ablation controls.'};
}
const all=aggregate(records),profiles=new Map();for(const r of records)if(r.label==='legal-t5')for(const [id,p]of [['A',r.a],['B',r.b]]){const row=profiles.get(p)??{id:p,n:0,wins:0,draws:0,evolved:0};row.n++;row.wins+=Number(r.winner===id);row.draws+=Number(r.draw);row.evolved+=Number(r.evolved.includes(id));profiles.set(p,row);}
const result={...first,suite:legacyOnly?'legacy-grid':first.suite,methodology:{...first.methodology,legalT5Profiles:legacyOnly?49:first.methodology.legalT5Profiles,subset:legacyOnly?'Exact 18,816 old-vs-old matches extracted from the complete legal 77-profile grid; no resampling or altered fixtures':null},n:records.length,elapsedMs:Math.max(...reports.map(r=>r.elapsedMs)),seconds:{mean:all.meanSeconds,median:all.medianSeconds,p95:all.p95Seconds},endings:all.endings,sections:Object.fromEntries([...new Set(records.map(r=>r.label))].map(label=>[label,aggregate(records.filter(r=>r.label===label))])),eventGaps:sum(records,'eventGaps'),selfDamage:sum(records,'selfDamage'),rootDamageReview:{matchesAbove25Percent:records.filter(r=>r.maxRootRatio>.25).length,maxRatio:Math.max(...records.map(r=>r.maxRootRatio))},profiles:[...profiles.values()].map(p=>({...p,winRate:p.wins/p.n,wilson95:wilson(p.wins,p.n)})),groups,shard:{count,complete:true,parts:paths,totalCases:records.length,sourceGridCases:first.shard.totalCases,partition:first.shard.partition},sourceStable:true,status:'COMPLETE'};
result.elapsedMs=reports.reduce((n,r)=>n+r.elapsedMs,0);result.elapsedScope='Sum of shard computation durations; parallel wall-clock completion is shorter.';
result.review={overallOutside35to65:result.profiles.filter(p=>p.winRate<.35||p.winRate>.65).map(p=>p.id),deepOutside20to80:groups.filter(g=>g.label.startsWith('deep')&&(g.winRate<.2||g.winRate>.8))};
result.knockout=all;result.heroVsHero=aggregate(records.filter(r=>HERO_IDS.includes(r.a)&&HERO_IDS.includes(r.b)));
const out=process.env.BALANCE_OUT??'artifacts/v25-final-grid.json';await fs.writeFile(out,JSON.stringify(result,null,2));await writeMatches(out.replace(/\.json$/,'.matches.json'),records);
console.log(JSON.stringify({out,n:result.n,groups:groups.length,status:result.status,seconds:result.seconds,endings:result.endings}));
