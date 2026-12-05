import fs from 'node:fs/promises';
import path from 'node:path';
import {sourceFingerprint} from './source-fingerprint.mjs';
const target='docs/evidence-v2.5/ui',selections={
 'v2.5-ui-before':['forge-390x844.png','candidates-390x844.png','advanced-forge-1280x720.png'],
 'v2.5-ui':['quiz-360x800.png','forge-390x844.png','candidates-390x844.png','advanced-forge-1280x720.png','advanced-forge-full-390x844.png','host-forge-1024x768.png','live-844x390.png','live-1280x720.png','initial-ranking-1920x1080.png','initial-record-390x844.png','tournament-live-390x844.png','tournament-result-1280x720.png'],
 'v2.5-pages':['pages-practice-390x844.png','pages-duel-390x844.png'],
 'v2.5-visual':['mace','blade','elastic','beam','summoner','chronarch','room_surgeon','one_punch'].flatMap(p=>['before','after'].map(v=>`${v}-${p}-impact.png`)).concat('after-prepared-domain-fixture.png','after-blade-warning.png','after-flash_draw-warning.png','after-flash_draw-active.png'),
};
const visual=JSON.parse(await fs.readFile('artifacts/v2.5-visual/report.json','utf8'));
const finalReports=await Promise.all(['v2.5-ui','v2.5-pages','v2.5-visual'].map(async folder=>{const r=JSON.parse(await fs.readFile(path.join('artifacts',folder,'report.json'),'utf8'));if(r.status!=='PASS'||r.sourceStable!==true)throw Error(folder+' is not a final stable PASS');return r.source?.sha256??r.sourceBefore?.sha256;}));
if(new Set(finalReports).size!==1)throw Error('UI, Pages and natural-combat evidence must use the same final source');
if(finalReports[0]!== (await sourceFingerprint('.')).sha256)throw Error('Final evidence does not match the current runtime source');
for(const kind of ['wall','burning']){const c=visual.cases.find(c=>c.version==='after'&&c.checkpoints.some(p=>p.name===kind));const p=c?.checkpoints.find(p=>p.name===kind);if(p)selections['v2.5-visual'].push(p.screenshot);}
const manifest={scope:'Selected PR evidence. Full unselected screenshots remain under artifacts/ and are reproducible with the committed tools; their names in raw reports refer to that local run.',files:[],reports:{},bytes:0};
for(const [folder,files]of Object.entries(selections)){
 const destination=path.join(target,folder);await fs.mkdir(destination,{recursive:true});
 const report=JSON.parse(await fs.readFile(path.join('artifacts',folder,'report.json'),'utf8'));
 if(report.status!=='PASS')throw Error(folder+' did not pass');if(folder!=='v2.5-ui-before'&&report.sourceStable!==true)throw Error(folder+' must have a stable source during capture');
 await fs.copyFile(path.join('artifacts',folder,'report.json'),path.join(destination,'report.json'));manifest.reports[folder]={status:report.status,source:report.source??report.sourceBefore,sourceStable:report.sourceStable};
 for(const file of files){await fs.copyFile(path.join('artifacts',folder,file),path.join(destination,file));const bytes=(await fs.stat(path.join(destination,file))).size;manifest.bytes+=bytes;manifest.files.push({source:path.join('artifacts',folder,file),path:path.join(destination,file),bytes});}
}
await fs.writeFile(path.join(target,'manifest.json'),JSON.stringify(manifest,null,2));
const ui=JSON.parse(await fs.readFile('artifacts/v2.5-ui/report.json','utf8'));
let render=null;try{render=JSON.parse(await fs.readFile('docs/evidence-v2.5/performance/render.json','utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
if(render&&(render.status!=='PASS'||render.sourceStable!==true||render.sourceAfter.sha256!==finalReports[0]))throw Error('Render report must be a stable PASS of the same runtime source');
const performanceText=render?`## 조용한 구간의 렌더 계측

[원본 36구간 결과](evidence-v2.5/performance/render.json): 로컬 headless Chromium에서 390×844/1280×720, normal/low/reduced, 버전별 3회씩 계측했습니다. 동일한 합법 Lv.20 elastic/blade·stability·seed 250503의 자연 경기 60 snapshot을 측정 전에 생성했습니다. 두 버전 모두 tick 618–972의 6초 재생이며 30/60 snapshot에서 두 영역이 활성화됐고, 실제 큰 타격은 이전 2회/변경 1회였습니다. 준비 주입 없이 측정했으며 이 렌더 구간에는 버닝이 없습니다(별도 자연 경기 캡처로 검증).

| 화면/품질 | v2.4 Canvas CPU p95 평균 | v2.5 평균 | 변화 |
| --- | ---: | ---: | ---: |
${render.comparisons.map(c=>`| ${c.viewport.width}×${c.viewport.height} ${c.quality} | ${c.metrics.renderCpuP95Ms.before.mean.toFixed(2)} ms | ${c.metrics.renderCpuP95Ms.after.mean.toFixed(2)} ms | ${c.metrics.renderCpuP95Ms.increasePercent.toFixed(1)}% |`).join('\n')}

v2.5 RAF p95는 16.7–16.8ms였으며 50ms 초과 frame은 0개, FX 최대 9개였습니다. 별도 합성 오디오 예산 검사에서는 4 voice/최대 7 source(제한 8), 우선순위와 소유자 변경·BGM 정리를 통과했습니다. 모든 구간의 RAF와 audio owner/source 정리가 확인됐습니다. 실제 저사양 기기 FPS나 인간 청취 결과로 해석하지 않습니다.

**브라우저 heap 비교는 판정 불가**입니다. 72개 메모리 관측값이 모두 10,000,000 bytes로 동일하게 반환되어 증가율을 계산하지 않았습니다. JSON에는 원본 관측값과 INCONCLUSIVE_UNIFORM_BROWSER_VALUE를 함께 보존했습니다. 정밀 heap 할당/누수 검증은 NOT RUN입니다.

`:'';
const md=`# v2.5 수업 UI 및 전투 표시 검증

문제(파랑)·강화(주황)·랭킹(빨강)을 분리하고, 최초 문제 60초와 강화 30초에는 서버 단계에 맞는 탭만 열립니다. 자유시간에는 문제/결과 DOM과 사용자의 탭 선택을 유지합니다. 두 슬롯의 육성 선택과 출전 선택은 별개이며, 초기화·삭제 때 출전 선택 해제를 안내합니다. 첫 강화의 순위·레벨·점수·정답 수·두 슬롯 스냅샷은 기존 개인 기록과 모바일 순위 창에서 나중에도 읽기 전용으로 조회할 수 있습니다.

공 선택에는 이미지·이름·계열/공용/히든만 표시합니다. 능력 상세, 수치표, 약점, 다음 후보 프리뷰, 준비된 능력/각성 시연 및 수업 도감 진입은 UI와 action handler에서 차단했습니다. 실제 완료 경기의 원본 리플레이·하이라이트는 보존했습니다. 일반/보호 비용·확률·실패 위험과 짧은 전술 특성의 장점/대가는 유지합니다. 홈 연습은 공통 40문항과 60초→30초 준비를 사용하며 자유 실험은 자연 시작 1:1입니다.

타격 표시는 실제 이벤트의 방향·피해·HP 비율을 사용합니다. 강한 타격/벽꿍의 압축·방향 신장, 벽 법선에 맞춘 파편·균열, 실제 피해 숫자의 크기와 팝, 버닝 테두리·900ms 표기를 보강했습니다. HP는 파랑/빨강 잔상이며 합성 효과음은 기존 4 voice/8 source 제한을 유지합니다. 실제 음향 청취나 사람의 Game Feel 평가를 완료했다고 주장하지 않습니다.

## 실제 브라우저 검사

- 로컬 Chromium + 실제 WebSocket 교사 1명/학생 2명: **${ui.checks.length}개 묶음 PASS**. [원본 검사 결과](evidence-v2.5/ui/v2.5-ui/report.json)
- 360×800, 390×844, 844×390, 1024×768, 1280×720, 1920×1080: 화면 overflow, 교사 준비 패널 폭, 주 패널/순위표 겹침 assertion 및 실제 캡처. 360/390 세로에서 일반·보호 비용/버튼의 첫 화면 노출과 44px 높이를 실제 좌표로 검증했습니다. 중복 공 그림은 모바일에서 선택 슬롯 카드로 통합했습니다.
- 정답 +2장, 초기 10장, 40문항, 강제 탭, 선택지 44px 이상, 최초 순위, 두 슬롯/출전 분리, 영수증 확인, 실제 경기, 새로고침, 원본 리플레이, 토너먼트 QUIZ→FORGE→LOCKED→BATTLE→RESULTS 확인.
- [Pages 하위 경로 검사](evidence-v2.5/ui/v2.5-pages/report.json): 빌드된 /YeomBallForge/의 영어 문제·자연 대결·미설정 WSS 안내 3개 PASS. 로컬 성공은 공개 서버 연결 성공과 다릅니다.
- UI·기존 에셋·canvas 회귀 13개 PASS: 영수증 지연/가시성/일시정지, 합법 후보 고정, 실제 피해 숫자/모바일 배치/효과 상한, 에셋 무결성, 반사 경로와 전진 칼끝 분리 표시.

검사 소스 SHA-256: ${ui.finalSource?.sha256??ui.source.sha256}. 실행 중 소스 불변: **${ui.sourceStable}**.

## 전후 화면

| 화면 | v2.4 | v2.5 |
| --- | --- | --- |
| 두 슬롯·강화 | [이전](evidence-v2.5/ui/v2.5-ui-before/forge-390x844.png) | [변경](evidence-v2.5/ui/v2.5-ui/forge-390x844.png) |
| 공 선택 | [이전](evidence-v2.5/ui/v2.5-ui-before/candidates-390x844.png) | [변경](evidence-v2.5/ui/v2.5-ui/candidates-390x844.png) |
| 고급 강화 | [이전](evidence-v2.5/ui/v2.5-ui-before/advanced-forge-1280x720.png) | [변경](evidence-v2.5/ui/v2.5-ui/advanced-forge-1280x720.png) |

[360 세로 문제](evidence-v2.5/ui/v2.5-ui/quiz-360x800.png) · [844 가로 전투](evidence-v2.5/ui/v2.5-ui/live-844x390.png) · [1024 교사 진행](evidence-v2.5/ui/v2.5-ui/host-forge-1024x768.png) · [1280 전투](evidence-v2.5/ui/v2.5-ui/live-1280x720.png) · [1920 첫 순위](evidence-v2.5/ui/v2.5-ui/initial-ranking-1920x1080.png) · [토너먼트](evidence-v2.5/ui/v2.5-ui/tournament-live-390x844.png) · [첫 강화 기록 재조회](evidence-v2.5/ui/v2.5-ui/initial-record-390x844.png)

## 대표 8종 자연 경기

[전투 캡처 원장](evidence-v2.5/ui/v2.5-visual/report.json)에 합법 Lv.18 빌드·특성·동일 상대·동일 seed·snapshot 해시·실제 이벤트를 보존했습니다. 자연 8종×전후 2버전, 총 16경기에 준비 상태를 주입하지 않았습니다. 큰 타격을 비교하는 사진은 각 버전의 실제 해당 이벤트 순간으로, 경기 tick은 서로 다를 수 있습니다. 이 표본을 전체 밸런스 통계로 사용하지 않습니다.

| 공 | 이전 실제 타격 | 변경 실제 타격 |
| --- | --- | --- |
${['mace','blade','elastic','beam','summoner','chronarch','room_surgeon','one_punch'].map(p=>`| ${p} | [v2.4](evidence-v2.5/ui/v2.5-visual/before-${p}-impact.png) | [v2.5](evidence-v2.5/ui/v2.5-visual/after-${p}-impact.png) |`).join('\n')}

${['wall','burning'].map(kind=>{const c=visual.cases.find(c=>c.version==='after'&&c.checkpoints.some(p=>p.name===kind)),p=c?.checkpoints.find(p=>p.name===kind);return p?`[${kind==='wall'?'실제 벽꿍':'30.5초 버닝타임'}](evidence-v2.5/ui/v2.5-visual/${p.screenshot})`:'';}).filter(Boolean).join(' · ')}

별도 자연 경기에서 [검기 24틱 고정 방위 예고](evidence-v2.5/ui/v2.5-visual/after-blade-warning.png), [발도 이동 중심선과 칼끝 전진분](evidence-v2.5/ui/v2.5-visual/after-flash_draw-warning.png), [발도 실제 활성 capsule](evidence-v2.5/ui/v2.5-visual/after-flash_draw-active.png)을 캡처했습니다. 경고 동안 방향 고정과 발사 시 경고 소멸을 확인했으며, 준비 상태를 주입하지 않았습니다.

[별도 준비 각성 fixture](evidence-v2.5/ui/v2.5-visual/after-prepared-domain-fixture.png)는 충전 조건을 미리 채운 표시 검증이며 자연 경기 통계에 포함하지 않았습니다. 선별 ${manifest.files.length}장(${(manifest.bytes/1024/1024).toFixed(2)} MiB)의 [파일 목록](evidence-v2.5/ui/manifest.json); 전체 캡처는 로컬 artifacts에 보존됩니다.

${performanceText}## NOT RUN

실제 iOS/Android/태블릿 기기, Safari, 30명 실제 학생 수업 및 인간 사용성, 스피커·헤드폰 청취, 인간 타격감 평가, 정밀 브라우저 heap 할당/누수 검증, 공개 AWS/Render/WSS 연결·운영 배포. 서버 자원과 밸런스는 별도 검증 보고서를 참조합니다.
`;
await fs.writeFile('docs/v2.5-ui-validation.md',md);console.log(JSON.stringify({images:manifest.files.length,bytes:manifest.bytes,target}));
