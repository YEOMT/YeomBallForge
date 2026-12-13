# DS BALL FORGE v3.3.1 CLEAR PLAY

기준은 [main의 PR #15 반영본](https://github.com/YEOMT/YeomBallForge/commit/5babab67014df3f49fee4f0befd0dfe37c30c141)이다. 작업 시작 전과 제출 전 원격 main이 명세의 v3.3.0과 일치했다. 이 PR은 `codex/v3.3.1-clear-play`의 로컬 검증 결과다. [인수 항목별 증거](acceptance.csv)에서 검사 범위와 미실시 항목을 구분했다.

## 수업에서 바뀌는 점

- 정답 보상은 한 번에 2장이다. 정답 표시 후 기본 500ms에 다음 문제로 이동한다. 기기에서 자동 넘김을 끌 수 있다. 틀린 문제에서는 정답과 내 선택을 함께 보여 준다. 대기실 참가 링크는 방 코드를 채우고 이름에 초점을 둔다. 실시간 서버가 없는 정적 빌드의 첫 행동은 혼자 연습이다.
- 학생은 일반·보호 비용과 실패 도착 레벨을 한 번에 비교한다. 실패 시 두 단계 이상 떨어지면 보호를 강조한다. 부족해도 일반으로 바뀌지 않는다. 결과 → 히든 제안 → 실제 직업의 선택 순으로 처리한다. 선택 카드에는 공 이름과 그림을 먼저 보여 준다.
- 토너먼트 마감 순간 결제를 닫는다. 미결 선택이 있을 때만 모든 학생이 한 번의 5초 유예를 공유한다. 선택을 끝내면 즉시 편성할 수 있다. 애니메이션만 남은 공은 최신 결과로, 진짜 미결 공은 같은 인스턴스의 직전 완성본과 직접 지정 여부로 편성한다. [마감 전후 9개 사례](cutoff.md)에서 기존 Lv.1 대체 오류와 각성 선택 경계를 비교할 수 있다.
- 모바일 순위표는 상단 버튼으로 연다. 매칭 시 자동으로 닫힌다. 한 판 더는 지난 경기와 같은 유효한 공일 때만 바로 신청한다. 다른 공이면 직접 선택을 확인한다. 기록은 당시 출전 공, 실제 피해와 확정 순위를 사용한다.
- 교사는 상단에서 수업을 진행한다. 운영을 앞당길 때는 남은 시간과 영향 인원을 확인한다. 선택한 중계는 추천이 바뀌어도 유지한다. 최종 순위는 정식 경기 완료자에게만 부여하고 미출전 학생의 점수는 그대로 둔다. 학생 개인에게만 미해결 오답 최대 3개를 보낸다.
- 연습 수업과 볼 연구실을 분리했다. 연구실에서 일반 재대결은 새 시드를 사용하고 원본 재생은 기록을 따른다. [연습 검증](practice.md)에 고정 시드, 설정 변경, CPU 대전과 종료 후 자원 검사를 기록했다.

## 화면 비교

| 흐름 | v3.3.0 | v3.3.1 |
|---|---|---|
| 360×740 오답 | [다음 버튼 y=776, 화면 밖](student/before/quiz-360x740.png) | [y=432~480, 다섯 지점 유효](student/quiz-360x740.png) |
| 844×390 오답 | [가로 화면 하단 잘림](student/before/quiz-844x390.png) | [지문과 보기 분리](student/quiz-844x390.png) |
| 360×740 대결 | [출전 변경과 문제 버튼이 모두 순위표에 가림](student/before/live-360x740.png) | [두 버튼 y=404~452, 각각 다섯 지점 유효](student/live-360x740.png) |
| 첫 강화 | [기존 성장 화면](student/before/forge.png) | [견적](student/forge.png) · [성공](student/success.png) |
| 직업 | [기존 직업 목록](student/before/class.png) | [3×4](student/class.png) · [마지막 행 선택](student/selected.png) |
| 교사 25명 | [기존 진행 위치](teacher/before/forge-25-1280.png) | [상단 조작](teacher/forge-25-1280.png) · [30명 중계](teacher/live-30-1280.png) |
| 응원 | [기존 교사](tournament/2/before/cheer-1280.png) | [교사](tournament/2/cheer-1280.png) · [학생](tournament/2/battle-390.png) |
| 시상 | [기존 교사 결과](teacher/before/results-25-1280.png) | [출전자 없음](teacher/results-25-1280.png) · [30명 결과](teacher/awards-30-1280.png) |

랭킹의 [실제 대결](student/battle.png) → [점수와 공격](student/match.png) → [다른 공으로 바꾼 뒤 같은 경기 기록](student/history.png) → [수업 결과 재접속](student/results.png)도 캡처했다. 서로 다른 실행에서 무작위로 나온 기본 문항과 경기 결과는 달라질 수 있다. 예시 학생과 로컬에서 만료된 방만 사용했다.

## 최종 강화 확률과 검증기 차이

최종 사용자 지정값이 패키지 초안보다 우선한다. 아래 수치는 목표 레벨에 도달하기 위한 1회 성공률이다.

| 목표 | v3.3.0 | ZIP 초안 | 적용 |
|---|---:|---:|---:|
| Lv.17 | 30% | 30% | **25%** |
| Lv.18 | 24% | 26% | **20%** |
| Lv.19 | 18% | 20% | **10%** |
| Lv.20 | 3% | 4% | **4%** |
| 조건을 충족한 성공당 히든 합계 | 5% | 4% | **4%** |

- 일반 직업의 유료 강화로 목표 Lv.5 이상에 성공할 때 재도달도 포함한다. 보호·일반 구분 없이 4% 미만일 때만 후보를 한 번 더 독립 추첨한다. 다섯 직업 각각의 제안 확률은 0.8%다. 실패나 이미 히든인 경우 제안 추첨을 하지 않는다.
- [견적과 10만 건 실측](economy.json)에서 균등 격자 4,000건, 각 800건, 일반/보호 각 2,000건이다. 별도 시드 표본에서 4,047건이었다. 성공률 경계 직전과 같은 값, 최대 레벨, 낡은 견적, 안전장치 공유, 거절·재접속·만료·중복 명령은 서버 테스트에 포함했다.
- **원본 검사의 예외**. 패키지 `qa/check-rates.mjs`는 기준판에서 `--baseline` 통과, 패치에서 원문 그대로 실행하면 Lv.17의 실제 25와 원문 기대 30이 달라 FAIL이다. 원본 검증 자료는 그대로 두고 [최종 확률용 검증기](../../tools/clear-play-rates.mjs)에서 기대 확률만 맞춰 모든 레벨과 경계를 통과했다. `qa/check-cutoff.mjs`는 기준판 동작 8/8 재현, 새 조건으로 기준판 1/9, 패치 9/9다.
- `qa/economy-model.mjs`의 초안 200행은 제공된 CSV와 일치했다. [최종 모델](../../tools/clear-play-model.mjs)로 [최종 CSV](economy.csv)를 별도 생성했다. Lv.1 한 슬롯, 110장, 현재 Lv.9부터 보호, 시간 제한 없음, 히든 수락 없음 조건에서 Lv.18·19·20에 한 번이라도 도달할 확률은 57.964320%·20.145348%·1.505727%다. 히든을 한 번 이상 제안받을 확률은 46.848459%다. 실제 교실 통계는 수집하지 않았다.

## 검증 기록

Windows, Node.js v24.24.0, Playwright Chromium 134.0.6998.35 및 WebKit 18.4를 사용했다. 브라우저는 로컬 루프백과 임시 방에서 실행했다. 기본 화면 폭과 높이는 360×640, 360×740, 390×844, 412×915, 844×390이다.

| 대상 | 결과 및 증거 |
|---|---|
| 깨끗한 설치 | `npm ci --no-audit --no-fund` 성공. 추가 런타임 의존성 없음 |
| 저장소 | `npm test` 1,021/1,021 통과. 실패·취소·건너뜀 0건, 약 280초. `npm run build` 성공 |
| 전투 보존 | [첨부 검증기와 별도 감사](combat.md) 4,896경기, KO 4,795·판정 101. 레벨별 해시 3개 동일. 일반명 포함 선수 기록 8,132 → 0, 미식별 ID 0 |
| 퀴즈와 견적 | [Chromium](student/quiz-chromium.json) · [WebKit](student/quiz-webkit.json). 실제 CSS와 렌더러로 기본 50개 × 3상태 × 5화면을 브라우저별 검사. 각각 버튼 3,500개, 17,500지점. 긴 지문과 보기·해설 본문 200% 확대, 타이머 중단·재개, Lv.9·11 안전장치 및 2·4장 조합 8건, TOP 10 안팎의 중복 확인. KO·시간 판정·동시 타격 판정·무효는 고정된 기록으로 렌더러 검사 |
| 랭킹 실시간 | [수정 전](student/before/report.json) · [수정 후](student/report.json). 독립 교사 1명·학생 2명. 빈 TXT 거절 후 50문항 유지, 이름 16자, 연결 끊김과 복귀, 자동 넘김과 터치 경합, 보이지 않는 결과 자동 확인 차단, 직업 12종, 순위표 닫기와 초점, 매칭·대기 취소·재도전, 출전 변경·원본 재생·종료 후 과거 상태/전장 패킷 재전송·재접속·재경기. 51개 대상의 255지점과 실제 전송 수 확인 |
| 교사와 토너먼트 | [교사 검사](teacher.md). 1280×720·1920×1080, 25·30명. 38개 조작 190지점 유효. 2·7명 브라우저 및 소켓 혼합 토너먼트. 응원 0/0/0 → 1/1/1 |
| 로컬 다인 | [소켓 측정과 한계](sockets.md). 기본 압축으로 즉시 종료와 20초 후 종료 각각 12쌍+1명, 15쌍. 랭킹 총 54경기와 재생, 토너먼트 총 53경기 정산 일치. 토너먼트만 전투 중 서버 시험 시계를 호출당 250ms 진행했다. |
| 정적 빌드 | [서버 미설정 상태](student/static-chromium.png)에서 연습 우선, 실제 WebSocket 연결 0건 |
| 기존 성장 통합 도구 | [35개 조합](growth/report.json). 테스트 전용 지급과 난수로 [Lv.9 증강](growth/augment-9-390.png), [Lv.16 각성](growth/awakening-360.png), [히든 제안](growth/hidden-offer-390.png), [Lv.20 성공](growth/receipt-20.png), [초월](growth/finisher-390.png), [고무해적과 무하한 재생](growth/replay.png), [직업 변경](growth/compare.png) 통과. 자연 도달률은 별도 모델 참조 |

### 재현 순서

브라우저 검사는 로컬 Playwright 설치를 사용한다. 필요하면 모듈의 index.mjs 파일을 `PLAYWRIGHT_MODULE`로 지정하고 브라우저 폴더를 `PLAYWRIGHT_BROWSERS_PATH`로 지정한다. 실시간 서버를 지정하지 않은 정적 클라이언트를 검사하려면 빌드 시 `BALLFORGE_WS_URL`을 비워 둔다. 전후 비교는 기준 커밋의 소스가 `artifacts/v331-base` 또는 `V331_BASE`에 있을 때 별도로 `--before`를 붙여 실행한다. 검증 스크립트의 시험용 추첨, 시계와 빌드는 제품에서 사용할 수 없다.

```sh
npm ci --no-audit --no-fund
npm test
npm run build
node tools/clear-play-rates.mjs .
node tools/clear-play-model.mjs
node tools/signature-v3-economy.mjs
node tools/clear-play-quiz.mjs
node tools/clear-play-browser.mjs
node tools/signature-v3-browser.mjs
node tools/clear-teacher-browser.mjs
node tools/clear-teacher-browser.mjs --tournament=2
node tools/clear-teacher-browser.mjs --tournament=7
node tools/clear-play-practice-browser.mjs
node tools/clear-play-practice-browser.mjs --choices
node tools/clear-play-sockets.mjs
node tools/clear-play-sockets.mjs --midgame
node tools/clear-play-sockets.mjs --tournament
```

첨부 ZIP 원본의 `qa`와 `data`는 저장소에 복사하지 않았다. 파일을 풀고 저장소 루트를 인수로 주어 아래처럼 실행할 수 있다. `--baseline`은 비어 있지 않은 기준 소스 디렉터리에만 사용한다.

```sh
node qa/check-cutoff.mjs "$REPO"
node qa/check-rates.mjs "$REPO"
node qa/economy-model.mjs > economy-recheck.csv
node qa/battle-fingerprint.mjs "$REPO" > battle-recheck.csv
diff -u data/economy.csv economy-recheck.csv
diff -u data/combat-3.3.0.csv battle-recheck.csv
```

### 남은 위험과 복원

- **NOT RUN** 실제 휴대폰·태블릿 및 OS 키보드, 학급 무선망·실제 QR 스캔, 5인 관찰과 25인 학교 파일럿, 장시간 공개 운영·부하 측정. WebKit은 로컬 엔진에서 퀴즈·견적·결과 표시와 정적 화면을 검사했다. 실시간 수업 전 과정은 Chromium에서 확인했다.
- 다인 검증에서 다른 작업이 겹쳤을 때 응답 p95가 3.3초까지 늘어났다. 변경 전에는 250ms 초과 지연분을 버려 정리 중에 경기 12개 중 8개가 무효가 됐다. 변경 후에는 정리 중 누락 시간만 보관하고 이후 호출의 여유만 사용한다. 기존 호출당 15틱과 45초 기한이 남아 있어 서버가 계속 느리면 강제 무효가 가능하다. [실험별 원자료](sockets.md)로 실행 환경과 표본을 확인한다.
- 앱·콘텐츠·전투 3.3.1, `signature-economy-v3.3.1`, 프로토콜 6, 능력 리비전 4를 사용한다. 구버전은 새로고침이 필요하다. 이전 수업을 새 버전으로 이전하지 않는다. 문제가 있으면 새 수업 개설을 중지하고 메모리상 수업을 마친 뒤, 클라이언트와 서버를 **같은 기준 커밋의 3.3.0**으로 함께 복원한다. 캐시를 갱신하고 방 생성·참가·강화 견적·재접속을 확인한 뒤 재개한다. 이 PR에서는 복원·배포를 실행하지 않았다.
