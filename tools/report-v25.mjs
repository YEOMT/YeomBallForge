import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {readEvidence} from './evidence-io.mjs';
import {CLASSES} from '../packages/content/classes.js';

const out='docs/evidence-v2.5/balance';await fs.mkdir(out,{recursive:true});
const load=async file=>JSON.parse(await fs.readFile(file,'utf8'));
const baseline=await load('artifacts/v25-baseline-grid.json'),matrix=await load('artifacts/v25-final-matrix.json');
assert.equal(baseline.status,'COMPLETE');assert.equal(baseline.n,46816);assert.ok(matrix.sourceStable);
const reports={};
for(const item of matrix.results){
 const file='artifacts/v25-final-'+item.name+'.json',report=await load(file);
 assert.equal(report.status,'COMPLETE');assert.equal(report.source.sha256,matrix.source.sha256);assert.equal(report.eventGaps,0);
 reports[item.name]=report;
 await fs.writeFile(path.join(out,item.name+'.json.gz'),gzipSync(await fs.readFile(file),{level:9}));
 await fs.copyFile(file.replace(/\.json$/,'.matches.json.gz'),path.join(out,item.name+'.matches.json.gz'));
}
await fs.writeFile(path.join(out,'baseline-grid.json.gz'),gzipSync(await fs.readFile('artifacts/v25-baseline-grid.json'),{level:9}));
for(const [source,dest]of [['artifacts/v25-baseline-grid.matches.json.gz','baseline-grid.matches.json.gz'],['artifacts/v25-final-matrix.json','matrix.json']])await fs.copyFile(source,path.join(out,dest));
const current=reports.grid;assert.equal(current.n,46816);
const prior=new Map(baseline.profiles.map(p=>[p.id,p]));
const profiles=current.profiles.map(p=>({id:p.id,name:CLASSES[p.id].name,n:p.n,before:prior.get(p.id).winRate,after:p.winRate,delta:p.winRate-prior.get(p.id).winRate,wilson95:p.wilson95})).sort((a,b)=>b.after-a.after);
const gap={};for(const label of Object.keys(reports.gap.sections)){
 const groups=reports.gap.groups.filter(g=>g.label===label),n=groups.reduce((s,g)=>s+g.n,0),wins=groups.reduce((s,g)=>s+g.wins,0);gap[label]={n,wins,lowOrActorAWinRate:wins/n};
}
const domainRows=JSON.parse(await readEvidence('artifacts/v25-final-domains.matches.json'));
const domains={n:domainRows.length,designatedOwnerStarted:domainRows.filter(r=>r.domain.starts.A!=null).length,designatedOwnerPositiveDamage:domainRows.filter(r=>(r.domain.damage.A??0)>0).length,grades:{}};
for(const level of [18,19,20]){
 const rows=domainRows.filter(r=>21-r.tierA===level),owner=r=>r.domain.owners.find(o=>o.id==='A')??{};
 const observed=r=>(r.domain.damage.A??0)>0||['contacts','defense','healing','control'].some(k=>(owner(r)[k]??0)>0);
 domains.grades[level]={n:rows.length,profilesStarted:new Set(rows.filter(r=>r.domain.starts.A!=null).map(r=>r.a)).size,positiveDamage:rows.filter(r=>(r.domain.damage.A??0)>0).length,positiveControl:rows.filter(r=>(r.domain.control.A??0)>0).length,
   ownerCounters:Object.fromEntries(['contacts','defense','healing','control'].map(k=>[k,rows.filter(r=>(owner(r)[k]??0)>0).length])),
   taggedDamageOrPositiveOwnerCounter:rows.filter(observed).length,profilesWithoutTheseObservedCounters:[...new Set(rows.map(r=>r.a))].filter(id=>!rows.some(r=>r.a===id&&observed(r))),
   counterScope:'Actual tagged domain damage or positive owner contact/defense/healing/control counter only. Warning/actions/ordinary hits during a domain are not added; movement/environment effects without these counters are not inferred.'};
}
const summary={baselineCommit:'64d733f56c96801866ef5632037c803b554e7806',baselineSource:baseline.source,currentSource:current.source,method:'Fresh common-simulator runs, identical legal no-trait Lv.16 forms, 77 profiles × 76 / 2 pairs × 8 seeds × both build-array orders. This is a synthetic screening control, not measured classroom win rates.',baseline:baseline.knockout,current:current.knockout,heroBefore:baseline.heroVsHero,heroAfter:current.heroVsHero,outside35to65:{before:baseline.review.overallOutside35to65.length,after:current.review.overallOutside35to65.length},profiles,gap,domains,ablation:reports.ablation.sections,totalNewMatrix:matrix.results.reduce((n,r)=>n+r.n,0),suites:matrix.results};
summary.targets={pressureZero:current.knockout.pressureDamage===0&&current.knockout.density.pressureEvents===0,normalDrawZero:current.knockout.draws===0,attackKO50:current.knockout.attackKORate>=.5,heroKO35:current.heroVsHero.attackKORate>=.35,median20to35:current.seconds.median>=20&&current.seconds.median<=35,outliersReduced:summary.outside35to65.after<summary.outside35to65.before,neutralLow15to25:gap['gap-neutral'].lowOrActorAWinRate>=.15&&gap['gap-neutral'].lowOrActorAWinRate<=.25,favorableLow25to40:gap['gap-favorable'].lowOrActorAWinRate>=.25&&gap['gap-favorable'].lowOrActorAWinRate<=.4};
const growth=reports.levels.groups.filter(g=>g.label==='same-profile-growth'),growthN=growth.reduce((n,g)=>n+g.n,0),lowWins=growth.reduce((n,g)=>n+g.wins,0);
summary.sameProfileGrowth={n:growthN,lowerLevelWins:lowWins,higherLevelWins:growthN-lowWins,higherLevelWinRate:(growthN-lowWins)/growthN,scope:'Same profile, legal Lv.18 vs19 and19 vs20; separate from the pre-registered mixed-profile Lv15 vs19 hypotheses.'};
await fs.writeFile(path.join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n');
const manifest=[];for(const file of (await fs.readdir(out)).filter(f=>f!=='manifest.json').sort()){const bytes=await fs.readFile(path.join(out,file));manifest.push({file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});}
await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
const pct=n=>(100*n).toFixed(2)+'%';
const md=[
'# v2.5 전투 비교',
'',summary.method,'',
'기준선과 변경본을 모두 이번 작업에서 실행했습니다. 원본 경기 행은 무손실 gzip으로, 집계·시드·원본 해시는 [증거 폴더](evidence-v2.5/balance/summary.json)에 보존합니다. 압박·자해·혼합 KO·동시 KO 판정은 공격 단독 KO에 합산하지 않습니다. 과거 v2.4의 압박 이후 공격 단독 KO는 동일한 기존 분류를 유지합니다.',
'','| 항목 | v2.4 | v2.5 |','|---|---:|---:|',
`| 비교 경기 | ${baseline.n} | ${current.n} |`,
`| 공격 단독 KO | ${pct(baseline.knockout.attackKORate)} | ${pct(current.knockout.attackKORate)} |`,
`| HERO끼리 공격 단독 KO | ${pct(baseline.heroVsHero.attackKORate)} | ${pct(current.heroVsHero.attackKORate)} |`,
`| 중앙 경기 시간 | ${baseline.seconds.median.toFixed(2)}초 | ${current.seconds.median.toFixed(2)}초 |`,
`| 정상 무승부 | ${baseline.knockout.draws} | ${current.knockout.draws} |`,
`| 실제 양쪽 KO | ${baseline.knockout.rawDoubleKO} | ${current.knockout.rawDoubleKO} |`,
`| 평균 승률 35~65% 밖 | ${summary.outside35to65.before}/77 | ${summary.outside35to65.after}/77 |`,
`| 5초 이내 종료 | ${baseline.knockout.under5Seconds} | ${current.knockout.under5Seconds} |`,
'','v2.4의 정상 무승부672건은 동시 탈락517건과 제한시간 동률155건의 합계다. 기존 문서의1.10%는 동시 탈락만을 가리켰다. 새 동시 KO는 실제 양쪽 HP0을 보존하고 별도 판정으로 승자 한 명을 정한다.',
'','## 종료 원인','', '```json',JSON.stringify({before:baseline.endings,after:current.endings},null,2),'```',
'','## 목표와 미달','',...Object.entries(summary.targets).map(([name,pass])=>`- ${name}: **${pass?'PASS':'미달'}**`),
'','## 사전 지정 레벨 차이','',
'Lv.15 대 Lv.19의 분류는 v2.4에서 사전 지정한 상성 가설을 그대로 사용했습니다. 관측 승률에 맞추어 분류를 바꾸지 않았습니다. 각 분류는 12조합 × 100시드 × 양 배열 순서이며 배열 쌍은 독립 표본이 아닙니다.',
'',...['neutral','favorable','unfavorable'].map(k=>`- ${k}: 낮은 레벨 승률 ${pct(gap['gap-'+k].lowOrActorAWinRate)} (${gap['gap-'+k].wins}/${gap['gap-'+k].n})`),
'',`중립 가설의 같은 레벨 대조군에서 A 승률은 ${pct(gap['control-same-level-neutral'].lowOrActorAWinRate)}였다. 사전 분류를 그대로 유지했으며 실제 균등 상성으로 재해석하지 않는다. 별도 동일 프로필 Lv.18/19·19/20 대조 ${growthN}경기에서는 높은 레벨 ${growthN-lowWins}승(${pct(summary.sameProfileGrowth.higherLevelWinRate)})이었다. 이는 혼합 프로필의 Lv.15/19 목표 미달을 상쇄하는 근거가 아니다.`,
'','## 별도 검증 범위','',...matrix.results.map(x=>`- ${x.name}: ${x.n}경기, ${x.status}`),
'',`새 매트릭스 합계 ${summary.totalNewMatrix}경기. 양쪽 합법 특성, 레벨별 대표 조합, 자연 영역, heldout 시드, 사전 극단 대결, 분리 A/B는 전체 무특성 그리드에 섞지 않았습니다. 자연 영역의 지정 주체 발동 ${domains.designatedOwnerStarted}/${domains.n}, 양의 영역 표시 피해 ${domains.designatedOwnerPositiveDamage}/${domains.n}입니다. 영역 중 일반 공격이나 준비된 fixture를 추가 영역 피해로 세지 않습니다.`,
'','## 프로필별 관측 승률','', '| 프로필 | v2.4 | v2.5 | 변화(%p) |','|---|---:|---:|---:|',...profiles.map(p=>`| ${p.name} (${p.id}) | ${pct(p.before)} | ${pct(p.after)} | ${(p.delta*100).toFixed(2)} |`),'',
'95% Wilson 구간은 JSON에 있습니다. 각각의 시드와 배열 쌍은 상관관계가 있으므로 독립 무작위 임상 표본처럼 해석하지 않습니다. 실제 학생의 선택·특성·기기별 반응 및 재미를 이 표로 대체하지 않습니다.',''];
await fs.writeFile('docs/v2.5-balance.md',md.join('\n'));
console.log(JSON.stringify({targets:summary.targets,outside:summary.outside35to65,total:summary.totalNewMatrix,current:summary.current,hero:summary.heroAfter,gap},null,2));
