import fs from 'node:fs/promises';
import {DOMAINS} from '../packages/content/domains.js';
import {sourceFingerprint} from './source-fingerprint.mjs';
const report=JSON.parse(await fs.readFile('docs/evidence-v2.4/domain-profiles-prepared.json','utf8'));
const currentSource=await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']}),currentEvidence=report.source.sha256===currentSource.sha256;
const rows=report.rows,fmt=n=>Number(n.toFixed(2)),gradeRows=rows.filter(r=>r.gradeCounterfactual),gradeSame=gradeRows.filter(r=>!r.gradeCounterfactual.physicalDifference);
const mapping=Object.values(DOMAINS).map(d=>`| ${d.profileId} | ${d.grade18} | ${d.grade19} | ${d.grade20} | ${d.counterplay} |`).join('\n');
const evidence=Object.keys(DOMAINS).map(id=>{const group=rows.filter(r=>r.profile===id);return `| ${id} | ${group.map(r=>r.physicalDifference?'PASS':'미관찰').join(' / ')} | ${group.map(r=>fmt(r.domainDamage)).join(' / ')} | ${group.map(r=>`${fmt(r.control)} / ${fmt(r.defense)} / ${fmt(r.healing)}`).join(' · ')} | ${group.filter(r=>r.gradeCounterfactual).map(r=>r.gradeCounterfactual.physicalDifference?'관찰':'미관찰').join(' / ')} |`;}).join('\n');
const environment=report.environment?[report.environment.node,report.environment.platform,report.environment.arch].join(' / '):'최종 재실행에서 환경 기록';
const text=`# v2.4 영역 판정 및 프로필별 검증

이 문서는 실행 가능한 영역 엔진과 준비 반사실 실험을 기록한다. 정의 개수, 이름, 효과음, 파티클 생성만으로 완료를 판정하지 않는다. 자연 전투의 발동률·승률은 별도 [밸런스 보고서](v2.4-balance.md), 실제 화면은 [UI 보고서](v2.4-ui.md), 투사체·부품 세부 계약은 [세부 보고서](v2.4-domain-projectiles-parts.md)를 함께 읽는다.

## 권위 상태와 시간

- 합법 카탈로그 폼과 classId/내부 level 일치까지 확인한다. 공개 Lv.18/19/20만 가능하며 기본 공은 제외한다. 78개 프로필 중 고급77개, 기존788개 폼 ID를 보존한다.
- 논리 시간960tick으로 준비하고 실제 고유 양수 행동당60tick, 최소30tick 간격, 합계480tick까지만 앞당긴다. 자기 피해·압박·DOT·각성 파생·중복 root는 충전에 쓰지 않는다. 대기18tick 뒤 시작, 정확히480tick 지속하며 한 경기 한 번이다.
- 같은 tick의 준비를 먼저 모아서 일괄 시작한 뒤 영역을 계산한다. 한쪽 KO/종료가 상대의 시간·예산·anchor를 초기화하지 않는다. 경기는 계속 흐르며 제어는 운동에만 적용한다.
- Lv.20은 시작 후390tick부터 남은90tick 안에서 기존 고유 조건의 시그니처를 한 번 시도한다. 준비/회수/자원이 없거나 빗나가면 종결이 없을 수 있다. 이전 각성을 별도 root로 중첩 발동하지 않는다.

## 기하·일반 공격 보존

한 소유자는 전장을 전부 사용한다. 두 명의1대1은 시작 때 고정된 좌우를 기준으로 정확히50:50, 중앙선은 오른쪽 소유다. 럼블은 각성 시작 위치를 고정 anchor로 하는 무가중 Voronoi다. 중복 anchor와 같은 거리의 tie는 경기 고정 rank로 결정한다. 실제 bounds 밖은 중립이다.

공·장치·반사체의 현재 위치를 사용하며, 추가 효과의 실제 생성/접촉점과 대상 중심 모두 소유 영역에 있어야 한다. 한 번 예고한 선·고리·부채꼴 좌표는 이후 표적을 따라가지 않는다. 두 선분을 사용하는 효과는 각 실제 선분의 합집합이며 둘을 둘러싼 사각형을 공격하지 않는다.

일반 공격은 경계와 종료 뒤에도 계속된다. 커진 탄은 domainOriginal/domainBase의 원래 반지름·위력으로, 손·요요·촉수·탈착 부품은 domainNormal의 원래 circle/line/sector로 다시 검사한다. 추가 도달에만 맞으면 거절하고, 원래 도달 안이면 일반 피해를 보존한다. 외국 각성탄의 반사에서는 원래 budget IDs와 종료 검사를 지우지 않는다. 이미 바뀐 실제 이동 방향을 순간이동으로 되돌리지는 않으며 이후의 추가 조향·기하·예약 효과만 종료한다.

남은 일반 필드의 범위·흡인·흐름·발사 간격·정적 끝점·수명은 업그레이드 전 값으로 복원한다. 손상된 부품의 HP를 회복시키지 않는다. 실제 시간장의 공과 투사체 모두 원래9tick 제어와 추가분을 구분하며, KO·영역 이탈·재분할·종료는 아직 실행되지 않은 추가분만 제거한다. 이미 실행된 제어 시간은 되돌려 주지 않는다. 감속도 일반 효과를 별도로 유지하므로 카드의75→90tick 중 원래75tick이 함께 사라지지 않는다.

Lv.20의 임시 몸체 반경·질량·돌진 시간·스윙 해제 속도·투지/방어 상태는 활성 영역 안에서만 유지한다. 후속 일반 행동이 값을 바꾸면 그 일반 상태를 보존하며, 이미 만료된 일반 진화의 질량을 복원 과정에서 되살리지 않는다.

## 예산과 원인 귀속

시작 시 A와 상대 초기 최대HP를 동결한다. 대상당 상한은 Lv.18 min(2A,20%HP), Lv.19 min(2.4A,25%HP), Lv.20 min(2.75A,30%HP)다. 같은 소유자의 몸체·실제 부품 피해를 합산하며 모든 상속 ledger를 예약/차감한다. 럼블은 추가로 해당 계수A의3배 총합 상한과 공격당 최대3대상을 적용한다.

한 root가 반사·포획·연쇄되어도 예산이 새로 생기지 않는다. 실제 양수 적용량과 부품 피해를 사용하며 overkill을 증폭하지 않는다. creator와 현재 damage owner를 구분하고, 객체 이동 전에 반사한 경우 같은 프레임의 피해도 갱신된 owner로 처리한다.

기존 전역 투사체120/소유자6, 필드30/소유자3, proxy120/소유자4, 소유자당 생성 의도1을 유지한다. 추가 필드는 실제 requestHeroSpawn 입장을 통과한다. 장치가 생성 의도를 점유한 같은 tick에는 원래 사건의 좌표를 보관하고 다음 빈 슬롯에서 재검사한다. 거절 시 행동/자원을 먼저 소비하지 않는다. 시계장의 제어는 기존18tick/180tick 및120tick 면역을 함께 지킨다.

흡혈의 추가 회복은 기존 경기 전체35%HP 상한에 포함하며 죽은 공을 되살리지 않는다. Lv.19의 근접 폭은 실제 양수 흡혈 후18tick 준비,180tick 안의 다음 전방 근접 한 번에만 +6단위이며 추가 도달만 영역 root를 쓴다. 일반 몸체 판정과 체력 최대값을 늘리지 않는다.

## 기록과 표시

domain-ready/warning/start/partition/action/end/cancel과 실제 피해/방어/회복/제어의 domainId, awakeningId, rootAttackId를 기록한다. snapshot에는 활성 owner, 등급, 고정anchor, side/rank, 시작·종료tick과 현재bounds를 보낸다. 고정 굴절선·저장한 먹이 위치·현재 모래손 예고는 작은 좌표만 추가하며 매tick 장식 polygon을 전송하지 않는다.

럼블 축소는 snapshot bounds만 갱신한다. 활성 소유자 집합이 같은 동안 partition 사건/revision을 매tick 늘리지 않는다. 소유자 시작·KO·종료 때는 새 partition을 기록한다. 렌더러는 서버와 같은 순수 domain-geometry 함수를 사용한다.

## 기존 동작을 보존한 구체적 변경

- 각성 엔진은 기존 시그니처 동작을 Lv.20 후반의 같은 domain root 아래에 연결한다. 요요의 줄 전체 피해는 실제 머리 타격→완전 회수→18tick 고정 예고→12tick 머리 일격으로 바꿨다. 기계 종결은 실제 부품 적중과 회수, 공생 촉수는 실제 살아 있는 끝의 교차 이동을 요구한다.
- 분광·결정·폭탄·원반은 원래 객체의 실제 이동/반사/fuse를 바꾼다. 소환은 기존 사역마의 고정 원호와 발사 박자, 포탑은 기존 내구도 포탑의 포신을 바꾼다. 공 개수와 수명을 복제하지 않는다.
- 거품은 실제 HP 거품의 한 번 고정된 교대 진로가 차단/반사 위치를 바꾸고, 모루는 실제 스프링이 만든 고정 예고 범위만26→30으로 바꾼다. 모루의 원래26범위와 추가 범위는 별도로 판정한다.
- 벽 강타의 추가 반응은 이미 명중한 충전 철퇴의 실제 벽 충돌을 요구한다. 준비된8종 테스트와77종 준비 테스트 모두 실제 물리/HP/기존 투사체/부품/자원을 비교하며 domain-hazard 객체나 메타 이벤트만 생긴 것은 성공으로 계산하지 않는다.
- 고정 위험 구역은 프로필별 실제 사건에서만 생긴다. 표식·독·카드 순환·탈착·포획·패링·부품 생존 등 기존 조건을 재사용하며 후속 영역 공격은 새 연계를 만들지 않는다. 이름만 다른 전역 공격 배율은 사용하지 않는다.

최종 명세 대조에서는 Lv.20의 실제 행동을 다시 분리해 보완했다. 포털은 출구의 원형 주변 피해를 두 짧은 고정 교차선으로, 씨앗은 새 강화 씨앗 생성을 현재 가장 오래된 실제 씨앗 하나의24tick 예고 발아로 바꿨다. 되감기는 원래 한 번의 복귀/회복을 보존하면서 기록 지점에 독립적으로 회피 가능한24tick 반향을 추가했다. 거품은 남은 실제 거품 하나의 예고 팝, 인형은 살아 있는 실제 인형과 온전한 실의 교차 이동, 계약은 최대90tick 종결 창 안에 들어오는 고정 예고 방출을 사용한다. 그 준비 시연과 실제 적중·회피·경계·종료는 별도 finisher 회귀 및6종 캡처를 기준으로 확인한다.

## 준비 반사실 측정

재현: \`node tools/domain-v24-profile-check.mjs\`, 문서 갱신: \`node tools/domain-v24-report.mjs\`.

- 생성 시각: ${report.generatedAt??'초기 보고서에는 시각 미기록; 최종 재실행 필요'}.
- 소스 SHA-256: \`${report.source.sha256}\` (scope: packages + package.json + package-lock.json). 실행 전후 불변: **${report.sourceStable?'PASS':'FAIL — 최종 근거로 사용 금지'}**.
- 환경: ${environment}.
- 위 준비 실험과 현재 packages 소스 일치: **${currentEvidence?'PASS':'STALE — 후속 종결 보완 후 재실행 전이며 최종 근거로 사용 금지'}**. 실행 당시 sourceStable과 현재 소스 일치는 서로 다른 검사다.
- 고정 seed24077,77종×합법3등급=${rows.length}개 준비 장면. 각 장면은 원래 HP·공격·부품 수를 보존하고 배치/이전 자원/이전 성장 조건을 JSON.setup에 공개한다. 활성 측과 비활성 측의 준비 조건은 같다. 가짜 성공 타격·피해 이벤트를 넣지 않는다.
- 물리 차이 ${report.summary.physicalDifference}/${rows.length}, 양수 영역 피해 ${report.summary.positiveDamage}/${rows.length}, 실제 영역 제어 ${report.summary.actualControl}/${rows.length}. 회복·방어·회수·궤도/부품 변화는 양수 피해 없이도 실제 효과일 수 있다. 유한 좌표: ${report.summary.finite?'PASS':'FAIL'}, 종료 뒤 추가효과 거절/일반공격 유지: ${report.summary.endGates?'PASS':'FAIL'}.
- 원래 객체/실제부품을 포함한 준비 장면의 arena 전체 최고 field/projectile/proxy: ${Math.max(...rows.map(r=>r.peak.field))}/${Math.max(...rows.map(r=>r.peak.projectile))}/${Math.max(...rows.map(r=>r.peak.proxy))}. 이 작은2인 장면 수치는30인 럼블의 최고치를 대신하지 않는다.
- 같은 합법 빌드에 직전 영역 등급만 강제로 적용한 **분석 전용** 비교는 ${gradeRows.length}행 중 ${gradeRows.length-gradeSame.length}행에서 물리 차이를 관찰했다. ${gradeSame.length}행은 이 표적/시점에서 차이 미관찰이다. 공통 범위에 선 표적이나 후반 종결 조건이 없는 장면에서 같을 수 있으며, 이 표만으로 등급별 모든 추가 조건의 발동을 보장했다고 주장하지 않는다. 별도 조건별 회귀와 전체 자연 전투 결과를 함께 해석한다.

이 준비 장면에서 Lv.20 종결의 **사용/소비 상태(signatureUsed)** 는 ${report.summary.finishers.used}/77종 관찰했다. 이는 종결 피해가 완료되거나 실제 명중했다는 뜻이 아니다. 미진입 ${report.summary.finishers.notObserved.length}종의 정확한 목록은 JSON.summary.finishers.notObserved에 남긴다. 기존49종 회귀도 조건을 준비한 뒤 실제 객체 기하·이동·회복 또는 유효 피해를 각각 검증하며,49종 모두의 자연 발동 또는 피해 종결 성공을 증명하지 않는다. 신규28종 역시 준비 조건의 동작 회귀와 자연 경기 측정을 분리한다.

준비 전투는 자연 발동률/실제 학생 승률/밸런스 목표 PASS를 뜻하지 않는다. 자연 시작의77×3 시간 검사는 공격을 늦춘 생존 장면에서960+18tick 및480tick 종료를 증명한다. 실제 경쟁 상대가 있는 자연 전투 표본과 생존 분모는 밸런스 보고서에 별도 집계한다. 특정 고유 시연을 고르기 위해 조사한 실패 배치도 [모루 배치 조사](evidence-v2.4/trickster-fixture-grid.json)에 남긴다.

### 실제 동작 매핑

| 프로필 | Lv.18 | Lv.19 | Lv.20 | 대응·제약 |
|---|---|---|---|---|
${mapping}

### 준비 장면의 관찰값

각 세 수치는 Lv.18 /19 /20 순서다. 마지막 열은 같은 빌드의 직전 영역 등급과 비교한 Lv.19 /20 진단이다. 제어/방어/회복은 각각 실제 적용 tick/피해량/HP이며 단순 이름이나 이펙트 수가 아니다.

| 프로필 | 물리 A/B | 양수 영역 피해 합 | 제어 / 방어 / 회복 | 등급차 물리 관찰 |
|---|---|---|---|---|
${evidence}

## 자동 회귀와 미검증 경계

시간/기하/추가 조건/77종 준비 A/B/기존 시그니처·진화·영웅·전술·예산은 관련 자동 회귀로 검사한다. 후속 portal/seed/rewind 종결 보완 뒤 신규19개와 기존 awakening66개·종료/복원15개의 합100개가 통과했다(artifacts/v24-legacy-finishers-complete.log). 이는 전체 최종 통합 결과를 대신하지 않는다. 모든6종 보완을 합친 최종 소스의 전체 결과와 총 개수는 validation 문서를 따른다.

- \`tests/domain-all-profiles-v24.test.js\`:77종 각각3개 합법 등급의 준비 활성/비활성 실제 물리 차이. domain metadata나 추가 필드만으로 통과하지 않는다.
- \`tests/domains-contracts-v24.test.js\`:77종×3의 자연 생존 시계, source 밖/target 밖, 종료 뒤 일반 공격, 경기 초기화, KO 취소. 직접 근접 fallback·35%회복·비흡수 공격 보존도 검사한다.
- \`tests/domains-v24.test.js\`:동시/시간차 시작, 정확한50:50,30개 Voronoi, 중복anchor·축소bounds, frozen ledger, 실제 포격 반사/사역마 궤도, 두 선분 기하.
- \`tests/domain-earned-geometry-v24.test.js\`:실제 흡혈 후 다음 근접 폭, 거품 실제 궤도/HP/수명, 모루 원래범위 복귀, 고정 금속 극성의 실제 반대 방향, 포털 두 국소 영역, 시간장 공/투사체의 종료, 일반 감속 보존, Lv.20 임시 몸체/돌진 및 일반 진화 만료.
- \`tests/domain-legacy-finishers-v24.test.js\`:실제 출구 교차선·가장 오래된 기존 씨앗·기록 지점 반향의 양수피해 및 동일 빌드 종결 비활성 대조,24tick 예고, 회피, KO/종료/영역 밖 취소, 씨앗의 정상 조기 발아/수명 및 원래 되감기 회복 보존.
- 기존49개 시그니처의 실제 판정 회귀는 \`awakening-v22.test.js\`, HERO28은 \`heroes-v23.test.js\`; 투사체/부품/동작/전술/외국 ledger 회귀는 관련 \`domain-*.test.js\`, \`hero-budget-v23.test.js\`를 유지한다. 최종 총 테스트 수는 validation 문서의 최종 통합 실행 결과를 사용한다.
- 실제 사람의 공별 구분/타격감 평가, 실물 Wi-Fi/프로젝터, Safari·Android/iOS 직접 검증과 AWS/Render 공개 실시간 연결은 이 엔진 실험에서 **NOT RUN**이다. 로컬/준비 테스트 결과로 대신하지 않는다.
`;
await fs.writeFile('docs/v2.4-domains.md',text);
console.log(JSON.stringify({file:'docs/v2.4-domains.md',profiles:Object.keys(DOMAINS).length,rows:rows.length,sourceStable:report.sourceStable}));
