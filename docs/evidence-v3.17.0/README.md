# v3.17.0 승리의 조건 · 검증 기록

[패치 노트](../v3.17.0.md) · [45종 전후 비교](final/README.md) · [1대1 실험](duel.md) · [듀오 후보 비교](duo.md) · [독립 검증](holdout.md) · [기술 발동·명중](accuracy.csv) · [전투 화면 34장면](combat/README.md)

## 검증 대상

기준은 PR #38이 병합된 `main`의 `f3b48d7ba2427c15c8c8edaaca585b2468d505b9`다. 해당 버전의 [45종 기준값](Ball_Matrix_45.csv)과 [990쌍 전적](Baseline_v3.16.1_Duel_990.csv)은 입력 자료다. 192개 이전 경기의 부분 대조와 별개로, 아래 패치 수치는 실제 서버와 같은 전투 엔진에서 측정했다. 코드 기준은 22종 통합 `98d4a0602ffc44d03d3ef81b86435b33c80605dd`와 2대2 전용 조정 `cf88998eed24867b81374eca397185598ca7474d`다. 브랜치는 `codex/v3.17.0-win-conditions`이다.

## 대전 구성

- 전투 시간은 60Hz, 상한 2,400단계, 랭킹 판정이다. 직업 순서는 [고정 대진 생성기](../../tools/fixtures317.mjs)가 사용한 `Object.keys(SIGNATURE_CLASSES)`를 990개 대진의 양쪽 ID와 비교했다. 기준과 독립 세트에 Lv.10·16·20·23을 썼다.
- 빌드 번호 0∼5는 `aaaaaaa, bbbbbbb, ccccccc, abcabca, cbabacb, bcaabcc` 순이다. 각성은 번갈아 A/B, 초월은 마지막 글자, 체급은 A/B/C를 반복한다. 팀 교환 시 빌드가 유지된다. 여섯 경로에서 각성·초월 조합을 모두 지나지만 하위 증강과 체급도 연동되므로 개별 선택지의 단독 효과로 해석하지 않는다.
- 1대1은 x < y인 모든 상대쌍, k = 0∼5, 레벨 L에서 `31700000 + 100000L + 2000x + 10y + k`로 양쪽 자리를 바꿨다. A·B는 k = 0∼17, n = 0∼44다. A는 `9400013 + 101L + k`로 섞은 뒤 n에서 0·1·3·7칸, B는 `29071343 + 101L + k`로 섞어 0·5·14·30칸 떨어진 공을 배치했다. 전투 시드는 각각 `9401000`, `29071000`에 `5000L + 100k + n`을 더했다.
- BW는 A와 같은 대진에서 정규 듀오 HP 보너스를 끈 개인 모드 흑백 일반전이다. `new-*`는 조정 후 전투와 셔플 시드에 1억씩 더한 독립 표본이다. `lanes`는 Lv.23 핵심 9종을 각각 여섯 빌드 · 여덟 상대 · 두 자리에서 검사한다. 시드는 `7800000 + 1000i + 100k + j`다. 상대역 출전도 집계하므로 일부 공의 표본 수는 96보다 크다.
- 후보 탐색과 재계산을 별도 경기로 더하지 않았다. 최종 자료 128,304경기는 1대1 47,520, 정규 A·B 각 6,480, BW 6,480, 독립 1대1 47,520, 독립 A·B 각 6,480, 조합 864다. 엄격 검증은 각 시드 양방향의 공·빌드, 승자 수, 전체 건수와 990쌍별 48경기를 확인한다.

### 읽는 법

| 파일 | 해석 |
|---|---|
| [공별 요약](final/changes.csv) | 1대1 기준값은 제공된 소수점 한 자리 기준이며 변화는 %p다. 듀오 경고는 A·B가 모두 40% 미만 또는 모두 60% 초과인 경우다. |
| [발동과 승리](final/classes.csv) | 공별·레벨별 출전, 조건 발생 경기와 횟수, 승리 중 달성, 조건 달성·미달성 승률을 분리했다. 골든의 1대1 승리 중 달성은 세 골 승리다. 듀오 득점 탈락은 세 번째 골을 넣어 상대를 탈락시킨 횟수다. |
| [빌드별](final/builds.csv) | 각성·초월·경로별 생존 시간, 승률과 기술 비중. 1대1에서 전체와 각 레벨을 분리했다. |
| [상대쌍별](final/pairs.csv) | X 기준 승수, 종료 사유와 평균 시간. 각 48경기라 한 경기만으로도 약 2.08%p 움직인다. |
| [공격 출처](final/sources.csv) | 실제 HP 감소량과 KO 전에 남은 마지막 유효 공격을 집계했다. 득점 탈락은 KO에서 제외했다. 신호에는 발동 횟수를 기록했다. |
| [기계 판독용 집계](final/overview.json) | 모드별 종료 사유, 경기 내 평균 시간, 한 단계 최대 이벤트, 달동 12·13개 탈락 등. |

대표 조건은 피해 외에 변신·완성·영역·굴림 등을 포함한다. 조건 달성률은 한 경기에서 여러 번 성공해도 한 건이다. 달성 순간 자신보다 HP 비율이 높은 생존 적이 있었다면 열세로 표시하고 최종 승리 여부를 기록한다. 팀 전체의 점수 역전과는 다르다. 이후 타수는 다음 단계부터 세며, 후속 유효타와 KO를 함께 기록한 경기에서 특정 기술이 KO의 원인이라고 단정할 수 없다. 조건 표본이 30건 미만이면 해석을 유보한다.

일반 충돌과 기술이 섞인 공격은 기술 기여분을 나눠 집계한다. 독립 세트에서 공개된 발동·투사체·영역의 공격 ID와 실제 피해가 난 공격 ID를 소유자별로 대조했다. 같은 공격에서 여러 타격이 나도 한 번이다. 방어·이동·버프, 별도의 공격 ID를 생성하는 후속타는 이 연결률만으로 평가하기 어렵다. 분모가 없으면 비워 두고 조건 발생률·유효타·피해 출처를 함께 제공한다.

## 회귀 및 재현

Windows x64, Core i5-1340P, Node.js 24.24.0, Chromium 계열 Chrome 159.0.8154.108. 모든 서버는 로컬 루프백에서만 실행했다. 제품의 빌드·콘텐츠·전투 버전은 3.17.0, 능력 리비전은 24, 프로토콜은 6, 경제는 `signature-economy-v3.15.0`이다.

| 검사 | 결과 |
|---|---|
| `npm ci --ignore-scripts` | 성공 |
| `npm test` | [최종 2,090/2,090 통과](records/test-summary.txt). 실패·취소·건너뜀 0건, 324.67초 |
| `npm run build` | 통과. 생성된 `dist/config.js`의 3.17.0과 `cf88998` 전체 SHA 일치를 확인했다. 운영 서버 주소는 지정하지 않았다. |
| 슬롯 등급 | [12개 표 × 10만 회](roll317.md). 최대 표준화 편차 3.067, 기준 4 이내 |
| 전투 중계와 저장 | [이전·현재 버전별 60경기](records/records.json), 불일치 0 |
| UI·서버 | [화면·WebSocket 결과](classroom/README.md) 및 [전투 장면](combat/README.md) |

첫 전체 검사에서 2,088개 중 8건이 실패했다. 번개 조준 시점 1건, 조류 귀환의 같은 대상 모형 2건, 사격 체력표 1건, 황금회전 미러의 보호 중 넉백 2건을 새 판정에 맞춰 바로잡았다. 대량 시뮬레이션과 함께 실행한 31소켓 시간 제한 2건은 제한을 늘리지 않고 단독으로 다시 확인했다. 듀오 후보 확인 2건을 추가했고 대량 시뮬레이션과 분리한 전체 재실행에서 모두 통과했다.

### 인수 항목과 검사 코드

| 항목 | 근거 |
|---|---|
| B01∼02, D01∼03, E01∼02, P01∼02 | [주기·수집·고치·회전 검사](../../tests/win-conditions317.test.js), [철구 미러](../../tests/v392-steel.test.js), [기존 성장 회귀](../../tests/four-v313.test.js) |
| G01∼07 | [접촉·취소·가로채기](../../tests/win-conditions317.test.js), [벽·동시 득점·개인과 흑백](../../tests/golden-v315.test.js), [듀오 재득점·양쪽 동시 탈락](../../tests/duo-sim316.test.js) |
| S01∼04, R01, A01, T01∼02, X06 | [공개 경계·실제 판정·중복 방지](../../tests/win-conditions-roll317.test.js), [판정별 설명](roll317.md) |
| X01, X04∼05, 명단·연습 이관 | [기술 보상 및 빌드](../../tests/rewards317.test.js), [실제 충돌](../../tests/v39-normal.test.js) |
| X02∼03, 45종 듀오 | [귀환·벽·열기·인쇄](../../tests/return317.test.js), [45종 상호작용](../../tests/duo-sim-interactions.test.js) |
| 화면·음향·반복 표시 | [표시 상태와 효과음 발생 시점](../../tests/win-visual317.test.js), [압축된 전투 장면 대조](../../tools/win-frames317.mjs) |

## 다시 실행하기

프로젝트 루트에서 새 출력 디렉터리를 사용한다. 대진 실행기는 이미 저장된 묶음을 재사용한다. 코드나 인수를 바꾼 후 이전 결과를 이어 쓰지 않는다. 아래는 최종 브랜치에서 표 전체를 새로 만드는 PowerShell 명령이다.

```powershell
npm ci --ignore-scripts
npm test
$env:BALLFORGE_BUILD_SHA = git rev-parse HEAD
npm run build
node tools/balance317.mjs artifacts/audit317 duel,A,B,BW,new-duel,new-A,new-B,lanes 9
$env:STRICT = '1'
node tools/report317.mjs artifacts/summary317 artifacts/audit317
node tools/accuracy317.mjs artifacts/summary317/accuracy.csv
```

아래는 실제 단계별 실행 흐름이다. 1대1을 서로 겹치지 않는 두 묶음으로 나눴다. 듀오는 후보 시드와 정규를 구분하고 변경된 세 공의 경기를 같은 시드로 덮어 계산했다. 파일은 묶음 이름, 시드, 교환 방향으로 구별한다. 전투·빌드 판단에 쓰는 원본 엔진은 공통이다.

```powershell
node tools/balance317.mjs artifacts/v317/teams A,B,check-A,check-B 9
node tools/balance317.mjs artifacts/v317/reteam A,B 9 sig_golden_spin,sig_pendulum,sig_potential
node tools/balance317.mjs artifacts/v317/final BW,new-duel,new-A,new-B,lanes 9
$env:STRICT = '1'
node tools/report317.mjs docs/evidence-v3.17.0/final artifacts/v317/mainbase artifacts/v317/mainflex artifacts/v317/teams artifacts/v317/reteam artifacts/v317/final
```

## 검증 한계

별도 수업 서버에 연결하지 않았다. 운영망 접속, Lightsail·Pages 배포, iOS Safari와 Android 실기기, 저사양 기기의 GPU·발열·장시간 구동 및 스피커 청취는 **NOT RUN**이다. [CPU 감속 검사](classroom/README.md)에서 일부 화면은 한 프레임 예산을 초과했다. [미달한 밸런스 목표](holdout.md)와 함께 검토가 필요하다.
