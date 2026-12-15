# BALL FORGE v3.11.0 · SIX NEW FORCES

**검토용 Draft** · 2026-12-15 KST · [병합된 PR #29](https://github.com/YEOMT/YeomBallForge/pull/29) · [기준 커밋](https://github.com/YEOMT/YeomBallForge/commit/363b289fe4bad6388f453ebf41d2f130308a586b)

[실제 전투 3경기 발췌](ui/six-replay.webm) · [20종 선택과 브라우저 검증](ui/README.md) · [아트 인수](art/README.md) · [전투 판정](telemetry/README.md) · [물리](physics.md) · [밸런스](balance/README.md) · [상대별 결과](balance/results.md) · [교실 통신](classroom.md) · [성능](perf.md)

![진자 본체의 천장 궤적과 충돌 벽](ui/chromium-1-feature.png)

## 구현 범위

일반 20종과 히든 12종을 등록했다. [138개 선택 계약](../../spec/data/abilities-v311.csv)과 [콘텐츠](../../packages/content/signature-new311.js)에 각 레벨의 이름, 방향과 효과가 있다. Lv.3/6/9/12/15/18에 직업당 18개, Lv.16에 영역 2개, Lv.20에 초월 3개다. Lv.23은 기존 철벽·강타·균형을 사용한다. [서버 연결](../../packages/sim/signature-new311.js)과 [성장 계수](../../packages/content/signature-stats.js)는 표시와 판정을 분리해 두었다.

| 구분 | 기본기와 전투 중 차이 | 서버 판정 예시 |
|---|---|---|
| 일반 · [폭탄볼](../../packages/sim/bomb311.js) | 접근 충돌로 붙인 한 발을 도화 후 기폭 | 629회 부착, 첫 기폭 571회. 과거 sig_bomb와 별도 ID |
| 일반 · [조류볼](../../packages/sim/current311.js) | 고정 반환점으로 출발·복귀하고 구간별 예산 적용 | 1,403회 중 양쪽 모두 유효 피해 406회, 귀환만 37회 |
| 일반 · [주사위볼](../../packages/sim/dice311.js) | 확정한 눈을 먼저 보여 준 뒤 눈별 기술 실행 | 자연 추첨 1,056회, 예고 후 재추첨 0회 |
| 일반 · [연성볼](../../packages/sim/mason-walls311.js) | 벽을 예고하고 공·탄의 이동 구간을 검사해 반사 | 962개 모두 통로 확보, 본체 접촉 1,687회, 투사체 186회 |
| 히든 · [진자볼](../../packages/sim/pendulum-constraint311.js) | 본체가 한 고정점 주위로 운동하고 충격은 접선으로 투영 | 접촉 985회, 중앙 477회, 길이 오차 최대 5.684e-14 |
| 히든 · [포자복](../../packages/sim/sporearmor311.js) | 직접 피격 또는 충돌 후 생성한 구름에 실제 닿아야 중독 | 독 2,494회, 원예산 초과 0건. 단독 몸통 반격은 표적 검사에서 확인 |

위 숫자는 [별도 840경기](telemetry/cases.csv)의 계측값이다. 실제 피해가 없는 주사위 전용기 1경기와 진자 전용기 5경기도 포함한다. 양측 몸통 접촉에서 포자복은 피격 반격을 먼저 쓴다. 해당 표본에서 단독 공격 구름은 발동하지 않았다.

[원화 매핑](../../public/visual-map-v311.js), [좌표 기반 파츠](../../public/new311-parts.js), [선택 UI](../../public/signature-choice.js)에 신규 이미지와 기존 8종의 누락 효과를 연결했다. 91개 원본에서 본체 54장, 오브젝트 31장, 영역 관련 42장으로 127장을 만들었다. [모바일](ui/chromium-choose-390.png) · [태블릿](ui/webkit-choose-768.png) · [PC](ui/chromium-choose-1920.png) · [부착 폭탄](ui/chromium-0-feature.png) · [귀환과 주사위](ui/chromium-2-feature.png)

## 검증 및 수정 이력

* **PASS** · [S0](S0.md)에서 1,642건과 기존 20,800경기를 재현했다. [성장·경제](tests/S1.txt), [콘텐츠 계약](tests/S2.txt), [전투](tests/S3-S5.txt), [자산](tests/S6.txt)을 각각 확인했다. 빌드·콘텐츠·전투 3.11.0, 경제 signature-economy-v3.11.0, 능력 리비전 16, 프로토콜 6이다. 적격 강화 성공당 히든 추첨 합계 3.5%, 후보당 약 0.29167%다.
* **PASS** · 첫 회귀 검사에서 3건 실패했다. 기존 연습 검사가 히든 10종의 추첨 구간과 특정 난수를 사용했고 초기화 화면 검사가 일반 카드 16장을 기대했다. 12종 및 20종을 검사하고 히든 배제, 재추첨 방지, 중복 수락 거부도 확인했다. [선택 검증](tests/S9-choices.txt) · [진자 회복과 영역 종료 경계 재확인](tests/S9-fixes.txt)
* **PASS** · d7526d0의 별도 git archive에서 Node 24.24.0, npm 10.9.4로 오프라인 캐시 설치, 일반 빌드와 가짜 WSS를 넣은 Pages 모의 빌드, JS와 Python 경제 계산, [npm test 1,671건](tests/S9.txt) 모두 통과했다. 이후 변경은 검증 도구와 문서·증거에 한정했다.
* **PASS** · [v3.10 연습 이관](tests/S9-transfer.txt)에서 비용이 이미 지불된 Lv.23 체급 세 가지와 중복 명령을 검사했다. [코덱 240조합](codec.json)은 Lv.2·10·16·20·21·22·23의 유효한 영역·초월·체급 교차를 두 번씩 대조했다. 61,621프레임을 복원했고 위치·이벤트·결과 해시 불일치가 없었다. [구버전 보관본 검사](archive/archive.json)도 두 브라우저에서 통과했다.

## 판단과 남은 위험

- **PASS · 일반 상대 평균** · 일반 19종 상대 폭탄 52.30%, 조류 52.04%, 주사위 52.44%, 연성 49.72%다. 일반 20종 상대 진자 58.77%, 포자복 58.84%다. 세 시드군의 전체 점추정은 각 목표 안에 있다. 신뢰구간과 개별 레벨, 세부 조합은 범위를 넘기도 한다.
- **NOT BALANCED · 히든끼리** · 히든 11종 상대 진자 66.63%, 포자복 40.32%로 47~53% 보조 목표에 미달했다. [상성과 구간 분석](balance/analysis.md)에 극단 대진과 체급별 위험을 구분했다.
- **NOT READY · 운영** · [교실 부하 검사](classroom.md)에서 동시 작업 중 중계 ACK가 최대 1.53초였다. Windows 헤드리스 WebKit의 동기 그리기 p95도 부하에 따라 최대 125ms에서 재검사 39ms까지 흔들렸다.
- **NOT RUN** · 학교망, 실물 모바일·태블릿, 실제 OS 백그라운드 전환, 스피커 출력과 학생 재미 평가. main 병합·Pages 게시·AWS 접근·서버 재시작은 진행하지 않았다.

## 실행 순서

```sh
npm ci --ignore-scripts --offline --no-audit --no-fund
npm run build
BALLFORGE_PAGES_BUILD=1 BALLFORGE_WS_URL=wss://classroom.example.invalid/ws npm run build
node tools/economy-v24.mjs --out artifacts/economy-v24.json
python tools/enhancement_balance_dp.py
npm test
node tools/practice-transfer-v311.mjs ../v311-S0
node tools/six-replay-v311.mjs
node tools/six-telemetry-v311.mjs
node --expose-gc tools/performance-v311.mjs
```

위 예시는 로컬 npm 캐시가 준비된 셸을 가정한다. ../v311-S0은 main 기준 커밋을 풀어 둔 경로다. 시뮬레이션과 브라우저 재현 절차는 각각의 보고서에 있다. 실제 학생 정보나 운영 접속 정보는 사용하지 않았다.
