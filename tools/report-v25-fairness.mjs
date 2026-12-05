import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {sourceFingerprint} from './source-fingerprint.mjs';

const input='artifacts/v25-fairness.json',out='docs/evidence-v2.5/fairness';
const bytes=await fs.readFile(input),report=JSON.parse(bytes);
assert.equal(report.status,'FUNCTIONAL_COMPLETE');
const source=await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']});
assert.ok(report.versions.every(v=>v.sourceStable&&v.version==='after'&&v.source.sha256===source.sha256));
assert.ok(report.rows.every(r=>r.equal.collision&&r.base.finite&&r.renamed.finite&&!r.base.eventGaps&&!r.renamed.eventGaps));
const changed=report.rows.filter(r=>!r.equal.outcome);
assert.ok(changed.every(r=>r.base.tieRule==='seeded_order'&&r.renamed.tieRule==='seeded_order'),'ID-only outcome changes must reach the final tie criterion');
const summary={...report,rows:undefined,mirrors:undefined,
  audit:{pairs:report.rows.length,naturalDuels:report.rows.length*2,initialReflectionDiagnostics:report.mirrors.length,physicalTraceEqual:report.rows.filter(r=>r.equal.collision).length,idOutcomeChanged:changed.length,changedOnlyFinalSeededCriterion:true,
  leftOutside35to65:report.summary.filter(r=>r.profile!=='ALL'&&(r.leftWinRate<.35||r.leftWinRate>.65)).map(r=>r.profile),arrayFirstOutside35to65:report.summary.filter(r=>r.profile!=='ALL'&&(r.arrayFirstWins/r.decisive<.35||r.arrayFirstWins/r.decisive>.65)).map(r=>r.profile)}};
await fs.mkdir(out,{recursive:true});
await fs.writeFile(out+'/pairs.json.gz',gzipSync(bytes));
const evidenceFiles=['pairs.json.gz','summary.json'];
try{
 const baselineBytes=await fs.readFile('artifacts/v25-fairness-sand-baseline.json');
 const baseline=JSON.parse(baselineBytes);
 assert.equal(baseline.status,'FUNCTIONAL_COMPLETE');
 assert.ok(baseline.versions.every(v=>v.version==='before'&&v.sourceStable));
 const before=baseline.summary.find(s=>s.profile==='sand_regent'),after=report.summary.find(s=>s.profile==='sand_regent');
 assert.equal(before.n,after.n);assert.equal(baseline.method.seeds,report.method.seeds);
 assert.equal(baseline.method.level,report.method.level);assert.equal(baseline.method.seedFormula,report.method.seedFormula);
 summary.sandBaseline={source:baseline.versions[0].source,before,after,method:'Additional identical-seed legal mirror control on the unchanged v2.4 baseline; separate from the full v2.5 13-profile sample.'};
 await fs.writeFile(out+'/sand-baseline.json.gz',gzipSync(baselineBytes));evidenceFiles.push('sand-baseline.json.gz');
}catch(error){if(error.code!=='ENOENT')throw error;summary.sandBaseline=null;}
await fs.writeFile(out+'/summary.json',JSON.stringify(summary,null,2)+'\n');
const manifest=[];for(const name of evidenceFiles){const b=await fs.readFile(out+'/'+name);manifest.push({file:name,bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')});}
await fs.writeFile(out+'/manifest.json',JSON.stringify(manifest,null,2)+'\n');
const pct=n=>(100*n).toFixed(2)+'%';
await fs.writeFile('docs/v2.5-fairness.md',[
 '# v2.5 동급·동일 특성 공정성 검사','',
 `합법 Lv.${report.method.level}, 프로필마다 실제 호환 특성 1개, ${report.method.seeds}개 시드와 양쪽 배열을 사용했다. 총 ${summary.audit.pairs}쌍에서 원래 ID와 역순 별칭 ID의 실제 전투를 각각 실행했다. 최종 소스 SHA-256: \`${source.sha256}\`.`,
 '',`전체 ${summary.audit.pairs}쌍의 매 틱 몸체·공격 객체 물리 궤적이 같고, 유한 상태와 사건 순서를 확인했다. ID 교체 후 결과가 달라진 ${changed.length}쌍은 모두 양쪽 실행에서 마지막 \`seeded_order\`까지 동률이었다. ID를 바꾸어도 공격 궤적이 같았다. 닉네임 변경은 이 검사에서 실행하지 않았다.`,
 '', '| 프로필 | 경기 | 왼쪽 승률 | 배열 첫째 승률 | ID 변경 후 물리 동일 |','|---|---:|---:|---:|---:|',
 ...report.summary.map(s=>`| ${s.profile} | ${s.n} | ${pct(s.leftWinRate)} | ${pct(s.arrayFirstWins/s.decisive)} | ${s.idCollisionEqual}/${s.n} |`),
 '',`왼쪽 승률 35~65% 밖: ${summary.audit.leftOutside35to65.join(', ')||'없음'}. 배열 첫째 승률 35~65% 밖: ${summary.audit.arrayFirstOutside35to65.join(', ')||'없음'}. 배열 순서와 실제 좌우는 다른 지표이므로 한 지표를 다른 지표의 통과로 대체하지 않는다.`,
 '',summary.sandBaseline?`모래군주를 같은 합법 폼·특성·100시드·양 배열로 v2.4에서도 별도 검사했다. 배열 첫째는 v2.4 ${summary.sandBaseline.before.arrayFirstWins}/${summary.sandBaseline.before.decisive}, v2.5 ${summary.sandBaseline.after.arrayFirstWins}/${summary.sandBaseline.after.decisive}승이며, 왼쪽 승률은 ${pct(summary.sandBaseline.before.leftWinRate)} → ${pct(summary.sandBaseline.after.leftWinRate)}였다. 배열 첫째의 낮은 관측 승률은 이전 버전에서도 존재했고 이번 패치에서 해결됐다고 주장하지 않는다. [이전 버전의 원자료](evidence-v2.5/fairness/sand-baseline.json.gz).`:'모래군주 이전 버전의 추가 배열 비교: NOT RUN.',
 '', '배열을 바꾼 한 쌍은 같은 시드를 공유하므로 독립 표본이 아니다. Wilson 구간은 기술 통계로만 제공한다. 초기 위치·방향 반전 진단은 런타임 고유기의 손잡이 방향 전체를 바꾸지 못하므로 완전 거울 대칭의 증거로 해석하지 않는다. 실제 사용자 선택이나 교실 성적을 측정한 자료가 아니다.',
 '', '[전체 해시·사건·초기 상태 원자료](evidence-v2.5/fairness/pairs.json.gz) · [집계](evidence-v2.5/fairness/summary.json) · [파일 SHA-256](evidence-v2.5/fairness/manifest.json)',''
].join('\n'));
console.log(JSON.stringify(summary.audit));
