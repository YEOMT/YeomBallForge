// Publish compact, reproducible evidence without committing the large raw logs.
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {readEvidence} from './evidence-io.mjs';
import {sourceFingerprint} from './source-fingerprint.mjs';
const read=async name=>JSON.parse(await fs.readFile('artifacts/'+name,'utf8'));
const names={before:'v23-baseline-legacy-grid.json',legacy:'v23-final-legacy-grid.json',all:'v23-final-grid.json',depth:'v23-final-depth.json',selected:'v23-final-selected.json',legacySelected:'v23-final-legacy-selected.json',beforeSelected:'v23-baseline-selected.json'};
const reports=Object.fromEntries(await Promise.all(Object.entries(names).map(async([k,v])=>[k,await read(v)])));
for(const [key,r] of Object.entries(reports))if(r.status!=='COMPLETE'||!r.sourceStable||r.eventGaps)throw Error(key+' is not stable complete evidence');
const current=await sourceFingerprint('.',{directories:['packages']});
for(const key of ['legacy','all','depth','selected','legacySelected'])if(reports[key].source.sha256!==current.sha256||reports[key].sourcePatch)throw Error(key+' must be freshly executed on the final source');
const out='docs/evidence-v2.3';await fs.mkdir(out,{recursive:true});
const compact=r=>{const {groups,...rest}=r;return JSON.stringify(rest,null,2).slice(0,-2)+',\n  "groups": [\n'+groups.map(g=>'    '+JSON.stringify(g)).join(',\n')+'\n  ]\n}\n';};
const raw=[];
for(const [key,r] of Object.entries(reports)){
 await fs.writeFile(out+'/balance-'+key+'.json',compact(r));
 const file='artifacts/'+names[key].replace(/\.json$/,'.matches.json'),bytes=await readEvidence(file);raw.push({report:key,path:file,storage:'JSON or lossless .json.gz sibling',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),matches:r.n,source:r.source,sourcePatch:r.sourcePatch??null,sourceCoverage:r.sourceCoverage??null});
}
await fs.writeFile(out+'/balance-raw-manifest.json',JSON.stringify(raw,null,2)+'\n');
const {before,legacy,all,depth,selected,legacySelected,beforeSelected}=reports,pct=n=>(n*100).toFixed(1)+'%',num=n=>Number(n).toFixed(2),ci=r=>r.wilson95.map(pct).join('–'),ending=(r,k)=>r.endings[k]??0,pressure=r=>(ending(r,'pressure-ko')+ending(r,'pressure-mixed-ko'))/r.n;
const old=new Map(before.profiles.map(r=>[r.id,r])),oldSelected=new Map(beforeSelected.groups.map(g=>[g.a+'/'+g.b,g]));
const lines=[
'# v2.3 HERO UNIVERSE 전투 분석','',
'기준은 main `628c81aad776c69754bfa90663edd43d8d1ef6e8`의 v2.2.0이다. 같은 합법 빌드·seed·양쪽 배열 배치로 기존 49종 전후를 비교하고, 신규 28종이 포함된 77종 전체를 별도 집계했다. 이 자료는 고정 상대 분포의 자동 전투 결과이며 실제 학생의 승률이 아니다. 밸런스 목표 미달을 기능 테스트 통과와 구분한다.','',
'## 방법과 재현','',
`- 기존 49종: 1,176쌍 × 8 seed × 양쪽 = **${legacy.n.toLocaleString()}경기씩**. 신규 포함 77종: 2,926쌍 = **${all.n.toLocaleString()}경기**. basic은 합법 T20/19이므로 T5 표에서 제외한다.`,
'- 최종 T5 전체 46,816경기와 심층·선택 대결은 분말 적중→성장 연결 수정까지 포함한 같은 최종 소스에서 새로 실행했다. 같은49종 18,816경기는 전체 표에서 해당 대결만 추출했다. 이전의 꿀꺽몬 영향 대결 교체 집계와 600경기 동등성 검사는 개발 중간 자료이며 최종 수치에 섞지 않는다.',
`- 신규 28종 심층 **${depth.n.toLocaleString()}경기**: T10/T5 대 mace, 자기 T1 대 T3/T5, 각 허용 특성 3개를 T10/T5/T1에 적용한 대조, T5 거울전. 준비 상태를 주입하지 않는다.`,
`- 신규/기존 카운터·극단 조합 ${selected.groups.length}쌍은 각각 100 seed × 양쪽 = 200경기. 기존 문제 조합 8쌍도 전후 각 ${legacySelected.n.toLocaleString()}경기를 비교했다. 전체 77×77×모든 티어/특성 전수검사를 의미하지 않는다.`,
'- 기본 seed: 101,211,307,401,503,601,701,809. 심층 seed: 1009+i×7919, i=0..99. 승률은 승/n이고 무승부는 별도다. Wilson 95% 구간은 고정 표본의 참고값이며 재사용 seed의 독립성이나 실제 수업 일반화를 보장하지 않는다.',
'- 압박 30초 시작·40초 제한·10+12×경과초 정책은 유지했다. 자연 KO, 압박 후 공격 KO, 압박 원인 KO, 자해/혼합, 동시무승부를 나눴다. 무승부를 승리로 계산하지 않는다.',
'- 각성의 실제 damage/healing/방어량을 기록한다. 각성 창 안의 일반 방어도 포함될 수 있어 반사실적인 순수 증가량은 아니다. 공간 이동·제어의 효용은 피해가 없어도 기능 검사에서 확인하며, 그 결과를 유효 피해로 부풀리지 않는다.',
'- readyA는 실제 ready 이벤트가 한 번 이상 발생한 경기 수로, 직접 상태 전환만 있는 경로를 누락할 수 있다. 부품 피해는 본체 각성 effective 수에 포함하지 않는다. [별도1680경기 사건 감사](evidence-v2.3/hero-events.json)는 readyAt 상태 전환·부품 파괴·소유자별 생성/거절·예약 및 활성 프록시·각성 ledger를 함께 기록해 이 경계를 보완한다. pressureShare의 분모는 적대 본체 피해+압박이며 자해와 부품 피해를 포함한 전체 HP 피해 비율이 아니다.',
'- 각 실제 실행은 시작/끝 소스 fingerprint 동일, 권위 사건 seq 누락 0이다. 큰 원시 경기 파일은 artifacts에 보존하고 [해시·크기·소스 manifest](evidence-v2.3/balance-raw-manifest.json)와 조합별 JSON을 커밋한다.','',
'```sh',
'V23_TARGET_ROOT=/path/to/untouched-v2.2 BALANCE_SUITE=legacy-grid BALANCE_OUT=artifacts/v23-baseline-legacy-grid.json node tools/combat-v23-analysis.mjs',
'BALANCE_SUITE=legacy-grid BALANCE_OUT=artifacts/v23-final-legacy-grid.json node tools/combat-v23-analysis.mjs',
'BALANCE_SUITE=grid BALANCE_OUT=artifacts/v23-final-grid.json node tools/combat-v23-analysis.mjs',
'BALANCE_SUITE=hero-depth BALANCE_OUT=artifacts/v23-final-depth.json node tools/combat-v23-analysis.mjs',
'BALANCE_SUITE=selected BALANCE_PAIRS_FILE=tools/v23-review-pairs.json BALANCE_OUT=artifacts/v23-final-selected.json node tools/combat-v23-analysis.mjs',
'BALANCE_SUITE=selected BALANCE_PAIRS_FILE=tools/v23-legacy-pairs.json BALANCE_OUT=artifacts/v23-final-legacy-selected.json node tools/combat-v23-analysis.mjs',
'V23_TARGET_ROOT=/path/to/untouched-v2.2 BALANCE_SUITE=selected BALANCE_PAIRS_FILE=tools/v23-legacy-pairs.json BALANCE_OUT=artifacts/v23-baseline-selected.json node tools/combat-v23-analysis.mjs',
'node tools/report-v23-balance.mjs','```','',
'PowerShell에서는 같은 이름의 `$env:`를 설정한다. 표본마다 전체 피해 종류·준비/발동/효과·소유자별 생성 요청/거절은 JSON에 있다.','',
'전체를 직접 재실행하면 위 명령으로 재현할 수 있다. 이번 실행은 `BALANCE_SHARDS=3`, `BALANCE_SHARD_INDEX=0/1/2`로 조합 단위 분할 후 `merge-v23-analysis.mjs`로 합쳤다. 개발 중 분할/순차600경기의 원시 결과가 완전히 같음을 확인했다. 큰 원시 JSON은 복원 검증한 `.json.gz`로 보관할 수 있다.','',
'## 같은 기존 로스터의 전후와 확장 로스터','',
'| 지표 | 기존 v2.2 / 49종 | v2.3 / 같은49종 | v2.3 / 전체77종 |','|---|---:|---:|---:|',
...[
 ['경기 수',... [before,legacy,all].map(r=>r.n)],
 ['평균 초',...[before,legacy,all].map(r=>num(r.seconds.mean))],
 ['중앙값 초',...[before,legacy,all].map(r=>num(r.seconds.median))],
 ['P95 초',...[before,legacy,all].map(r=>num(r.seconds.p95))],
 ['압박 전 자연 KO',...[before,legacy,all].map(r=>ending(r,'natural-ko'))],
 ['압박 후 공격 KO (혼합 포함)',...[before,legacy,all].map(r=>ending(r,'post-pressure-attack-ko')+ending(r,'post-pressure-mixed-attack-ko'))],
 ['압박 원인 KO (혼합 포함)',...[before,legacy,all].map(r=>pct(pressure(r)))],
 ['동시 무승부',...[before,legacy,all].map(r=>ending(r,'simultaneous-draw'))],
 ['제한시간 판정 / 무효',...[before,legacy,all].map(r=>ending(r,'limit-adjudication')+' / '+ending(r,'void'))],
 ['평균 승률 35–65% 밖',...[before,legacy,all].map(r=>r.review.overallOutside35to65.length)],
].map(r=>'| '+r.join(' | ')+' |'),'',
`압박 원인 KO 20% 이하 목표: **${pressure(all)>.2?'미달':'충족 (이 표본 한정)'}**. 전체 평균 승률 범위 밖 ${all.review.overallOutside35to65.length}종은 추가 검토 대상이다. 개별 조합 상성을 모두 50%로 만드는 목표는 아니다. 로스터 변경 효과와 기존 개선 효과를 혼동하지 않는다.`,
'',[`[기존 기준](evidence-v2.3/balance-before.json) · [같은49종 변경본](evidence-v2.3/balance-legacy.json) · [전체77종](evidence-v2.3/balance-all.json)`].join(''),'',
'## 기존 약한 조건부 공격 조정','',
'연성벽은 첫 유효 적 충돌 반격, 조류는 실제 굴절 뒤 18틱 고정 예고 방출, 거울분신은 적 방향 배치·실제 가로막음 뒤 유한 반격, 흡수모사는 허용 복제와 불가 상대의 약한 기억탄을 연결했다. 미리 표시한 탄 경로를 몰래 계속 추적하지 않는다. 전역 HP·공격력·압박을 바꾸지 않았다.','',
'| A 대 B | 이전 A승/무/n | 이후 A승/무/n | 이후 A승률 (95%) |','|---|---:|---:|---|',
...legacySelected.groups.map(g=>{const o=oldSelected.get(g.a+'/'+g.b);return `| ${g.a} / ${g.b} | ${o.wins}/${o.draws}/${o.n} | ${g.wins}/${g.draws}/${g.n} | ${pct(g.winRate)} (${ci(g)}) |`;}),'',
'개선 폭은 조합별로 다르다. 계속 일방적인 조합은 그대로 남겨 추가 분석 대상으로 삼는다. 직접 적중 기회가 늘었다는 기능 증거와 전 로스터 균형 달성은 별개다.','',
'## 전체 프로필 스크리닝','',
'이전/같은49종 비교 열과 전체77종 승률은 상대 분포가 다르다. 신규 진화는 실제 조건으로 발동한 경기 수다.','',
'| ID | 이전49종 승률 | 이후49종 승률 | 전체77종 승률 (95%) | 실제 진화/n |','|---|---:|---:|---|---:|',
...all.profiles.slice().sort((a,b)=>b.winRate-a.winRate).map(p=>`| ${p.id} | ${old.has(p.id)?pct(old.get(p.id).winRate):'신규'} | ${legacy.profiles.some(q=>q.id===p.id)?pct(legacy.profiles.find(q=>q.id===p.id).winRate):'신규'} | ${pct(p.winRate)} (${ci(p)}) | ${p.evolved}/${p.n} |`),'',
'## 200경기 카운터·극단 조합','',
'| A 대 B | A승/무/n | 승률 (95%) | 평균 초 | 압박 원인 KO |','|---|---:|---|---:|---:|',
...selected.groups.map(g=>`| ${g.a} / ${g.b} | ${g.wins}/${g.draws}/${g.n} | ${pct(g.winRate)} (${ci(g)}) | ${num(g.meanSeconds)} | ${pct(pressure(g))} |`),'',
`20–80% 범위를 벗어난 조합은 ${selected.review.deepOutside20to80.length}/${selected.groups.length}쌍이다. 자세한 실제 피해 종류와 조건은 [심층 JSON](evidence-v2.3/balance-selected.json)을 사용한다.`,
'',
'## 신규 티어·특성·각성','',
'| 프로필 | T1 대 자기 T3: 승/발동/효과/n | T1 대 자기 T5: 승/발동/효과/n |','|---|---:|---:|',
...[...new Set(depth.groups.map(g=>g.a))].map(id=>{const v=t=>{const g=depth.groups.find(g=>g.label==='hero-t1-vs-tier'&&g.a===id&&g.tierB===t);return `${g.wins}/${g.activatedA}/${g.effectiveA}/${g.n}`;};return `| ${id} | ${v(3)} | ${v(5)} |`;}),'',
'발동은 자연 조건으로 awakening-start가 발생한 경기 수, 효과는 각성 표식의 양수 피해가 발생한 경기 수다. 방어·제어·이동 전용 이익을 0이라고 단정하지 않으며 세부 실제 방어/회복량도 JSON에 보존했다. 준비된 T1 데모·30인 동시 각성 스트레스는 이 자연 표본에 합치지 않았다. 84개 특성의 혜택·비용·제외 사건은 별도 실제 사건 단위 테스트 89개로 검사했다.','',
`피해 root가 대상 초기 HP 25%를 넘은 경기는 전체 T5 ${all.rootDamageReview.matchesAbove25Percent}개, 심층 ${depth.rootDamageReview.matchesAbove25Percent}개다. 최대 비율은 각각 ${pct(all.rootDamageReview.maxRatio)}, ${pct(depth.rootDamageReview.maxRatio)}이다. 25%는 검토선이고, 실제 각성 공통 상한은 min(동결 A×2.75, 초기 HP×30%)이다. 부품과 본체를 함께 쓰는 예산·반사·연쇄 귀속은 전용 회귀 및 30인 검사로 검증한다.`,
'',
'신규 초반 분석에서 공통 몸체 피해에 잘못 들어간 0.78 배율을 일반26종의 기존 1.0으로 되돌렸다. 원펀볼/광륜은 명시된 약한 몸체를 보존했다. 풍선은 3초 주기, 10도 제한 성장 조준, 실제 분사 피해 root와 일반 몸체 접촉 쿨다운을 분리해 기회를 복원했다. 무한술사는 마지막 예고 때 방향을 한 번 정하고 그 뒤 고정한다. 중간 자료를 최종 소스의 정량 A/B 증거로 사용하지 않는다.','',
'최종 감사에서 점화술사의 VFX 이름과 실제 분말 피해 종류가 달라 성장이 연결되지 않던 문제를 수정했다. 실제 점화 2·4회→두 성장 단계→다음 고유 T1과 준비 없는 자연 stage1을 구분해 검증했다. 도미노·공간외과의·장난꾸러기는 연계 피해의 실제 적용 후 성장하고, 광륜·인형은 유효 타격 후 실제 회수, 요요는 유효 머리 타격만 인정한다. 무효·자해·부품 가로채기·파생 공격·root 중복은 성장으로 계산하지 않는다. [28종 경로 감사와 신규 11개 회귀](evidence-v2.3/hero-growth-audit.json)를 참조한다.','',
'## 남은 판단','',
'28종의 실행 동작과 전체 측정은 제출하지만, 위 목표 미달은 추가 밸런스 검토 사항이다. 특정 조건부 영웅의 낮은 자연 각성/승률은 준비 데모의 성공으로 가리지 않는다. 사람의 재미·학급 사용성·실물 모바일 감각은 NOT RUN이다. 서버 용량/공개 서비스 성공 역시 이 로컬 분석으로 주장하지 않는다.',''];
await fs.writeFile('docs/v2.3-balance.md',lines.join('\n'));
console.log(JSON.stringify({reports:Object.fromEntries(Object.entries(reports).map(([k,r])=>[k,r.n])),pressure:pressure(all),outside:all.review.overallOutside35to65.length}));
