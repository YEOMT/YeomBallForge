# BALL FORGE v3.3.0 · CLASSROOM COMPLETE

[전투 영상 14.9초](combat.webm) · [체급과 밸런스](balance.md) · [글꼴·피해·KO·성능](impact.md) · [토너먼트와 중계](tournament.md) · [교실 브라우저 검사 원본](classroom/report.json)

비교 기준은 [v3.2.0 PR #14가 반영된 main](https://github.com/YEOMT/YeomBallForge/commit/09906d5b4215c9a270e06344c36d4d91d1fa3168)이다. 시그니처 빌드·콘텐츠·전투 버전을 3.3.0으로, 능력 개정을 4로 올렸다. 이전 클라이언트가 새 수업에 섞이지 않게 접속 시 이 정보를 확인한다. 과거 리플레이에 기록된 공 이름은 그대로 읽는다. 이미 배포된 방에 대한 이관 작업은 없다.

## 무엇이 달라졌나

| 확인 위치 | v3.2 | v3.3 |
|---|---|---|
| 익명 도감 | [17개 이미지 노출](../evidence-v3.2/classroom/roster-20.png) | [12종 공개, 히든 5종 잠금](classroom/roster-20.png) · [수락한 학생](classroom/codex-accepted.png) |
| 직업과 기술 선택 | [직업](../evidence-v3.2/classroom/class-390.png) · [초월](../evidence-v3.2/classroom/finisher-390.png) | [직업](classroom/class-390.png) · [초월](classroom/finisher-390.png) · [체급·빌드](classroom/stats-360.png) |
| 313틱의 유효 피해 | [60.5를 61로 표시](impact/hit-before.png) | [96.1 및 진화명 HUD](impact/hit-360.png) · [숫자 글꼴 비교](impact/fonts.png) |
| 경기 후 | [기록](../evidence-v3.2/classroom/history.png) · [리플레이](../evidence-v3.2/classroom/replay.png) | [기록](classroom/history.png) · [리플레이](classroom/replay.png) · [전직 비교](classroom/compare.png) |
| 토너먼트 | [교사](tournament/before/draw-1280.png) · [학생](tournament/before/draw-360.png) | [교사](tournament/draw-1280.png) · [학생 우선 대진](tournament/draw-360.png) · [시상](tournament/award-1280.png) |

### 학생별 발견과 성장

- 히든은 학생이 제안을 수락하고 서버가 같은 제안 ID와 직업으로 확정한 때만 개인 도감에 등록한다. 같은 방 재접속·공 초기화·전직·재경기에는 남고 다른 방과 학생에게는 넘어가지 않는다. 익명 연습, [교사용 도감](classroom/codex-teacher.png), [미발견 상세](classroom/codex-anonymous.png)에는 기본 이름과 실루엣만 나온다. 실제 출전한 상대의 모습과 진화명은 중계에서 계속 보인다. 정적 이미지와 JS 자체는 공개 파일이다.
- [서버 검사](../../tests/classroom-v33.test.js)는 각 히든 5종의 거절, 수락, 동일 요청 재전송, 학생 분리와 방 수명을 확인한다. 브라우저에서는 철퇴볼의 첫 제안을 거절한 뒤 Lv.17에서 고무해적볼을 수락하고 다시 접속했다. 상대 학생이 무하한볼을 수락한 뒤에도 본인의 도감은 한 종만 열렸다. 잠긴 상세·옵션·속성 전체에 비공개 이미지 경로, 기술, 설명, 영역과 진화명이 없는지 검사했다.
- [이름표](../../spec/data/signature-v33-names.csv) 85개와 17종 × 20레벨의 이름·하락·회복을 대조했다. 360px에서 170개 경계 사례의 실제 강화 구성요소를 렌더링했고, 체력과 충돌 원피해 표시는 340개를 대조했다. 강화 결과는 현재 단계가 바뀔 때 이전 이름과 새 이름을 함께 보여 준다. 전직 비교와 빌드에서는 방향을 유지하고 하락으로 잠든 증강을 구분한다.
- [콘텐츠 검사](content.json)에서 17종 119개 레벨 행, 증강 선택지 357개(초월 51개 포함), 영역 34개를 확인했다. 기술 설명은 서버 발동 분류와 쿨다운을 참조한다. 일반 12종의 설명 252개와 영역 24개를 브라우저에서 대조했다.

### 수업과 관전

[기본 50문항](../../examples/BALLFORGE_English_Vocabulary_50.txt)에는 이전 40개 단어가 모두 들어 있다. 문제당 정답 하나와 다른 보기 세 개, 셔플, 해설 비공개, 교사 TXT 우선과 기본값 복원을 검사했다. 60초에 미완료 문항이 있어도 강화 60초가 시작된다. 두 슬롯은 기본 10장과 정답당 2장을 공유한다. 50개를 처음 모두 맞히면 110장이다. 재출제는 90초 및 다른 문항 응답 조건을 유지한다.

실제 로컬 WebSocket을 이용한 랭킹 검사는 교사 1명과 학생 2명의 독립 브라우저 세션으로 진행했다. 연습·선택·재접속·랭킹·관전·두 번째 슬롯 보존·기록 재생 후 보상 불변을 검사했다. 원하는 단계를 재현할 때만 테스트 프로세스에서 강화 성공과 제안 추첨, 준비 후 강화권 90장, 상대 Lv.19 빌드를 지정했다. 확률 표본으로 쓰지 않았다. 별도 토너먼트에서는 교사 1명, 브라우저 학생 2명, 추가 학생 소켓 5명으로 QR 생성, 방 입장, 수동 중계, 재접속, 시상과 재경기를 확인했다. [인원별 대진](tournament.json)은 1~30명 435전, 부전승 154회, KO 428회였고 중복 정산은 없었다.

| 뷰포트 | 단어 | 도감 | 12종 | 강화 결과 | 선택 | 대진 | 승리 |
|---|---|---|---|---|---|---|---|
| 360×800 | [문제](classroom/quiz-360.png) | [히든](classroom/locked-360.png) | [직업](classroom/class-360.png) | [Lv.5](classroom/receipt-5.png) | [각성](classroom/awakening-360.png) · [초월](classroom/finisher-360.png) | [대진](tournament/draw-360.png) | [승리](impact/winner-360.png) |
| 390×844 | [문제](classroom/quiz-390.png) | [히든](classroom/locked-390.png) | [직업](classroom/class-390.png) | [Lv.20](classroom/receipt-20.png) | [각성](classroom/awakening-390.png) · [초월](classroom/finisher-390.png) | [대진](tournament/draw-390.png) | [승리](impact/winner-390.png) |
| 844×390 | [문제](classroom/quiz-844.png) | [히든](classroom/locked-844.png) | [직업](classroom/class-844.png) | [Lv.10](classroom/receipt-10.png) | [각성](classroom/awakening-844.png) · [초월](classroom/finisher-844.png) | [대진](tournament/draw-844.png) | [승리](impact/winner-844.png) |
| 1280×720 | [문제](classroom/quiz-1280.png) | [히든](classroom/locked-1280.png) | [직업](classroom/class-1280.png) | [Lv.9](classroom/receipt-9.png) | [각성](classroom/awakening-1280.png) · [초월](classroom/finisher-1280.png) | [대진](tournament/draw-1280.png) | [승리](impact/winner-1280.png) |
| 1920×1080 | [문제](classroom/quiz-1920.png) | [히든](classroom/locked-1920.png) | [직업](classroom/class-1920.png) | [Lv.16](classroom/receipt-16.png) | [각성](classroom/awakening-1920.png) · [초월](classroom/finisher-1920.png) | [대진](tournament/draw-1920.png) | [승리](impact/winner-1920.png) |

문제는 다섯 화면 모두 보기 네 개가 스크롤 없이 보였다. 선택 패널 7종 × 5개 크기에서 열 간 겹침과 가로 잘림이 없었다. 가장 작은 버튼 변은 46px였다. PC 직업 선택은 4열 3행이다. 강화 결과는 수신 직후의 화면으로, 표시 시간 중 버튼이 잠겼다가 다음 선택으로 넘어간다. 표에서 직업과 선택은 해당 패널, 도감은 잠긴 행, 승리는 게임 캔버스를 캡처했다.

## 전투의 변화와 남은 편차

동일 시드로 버전별 918경기씩 총 1,836경기를 비교했다. 기본 HP가 Lv.1 200에서 Lv.20 477로, 기본 공격은 10에서 31로 자란다. 실제 몸통 원피해는 직업과 빌드 계수를 적용한다. 일반·영역·초월 피해와 공격별 공유 상한도 같은 공격력 비율로 조정했다. v2 고정 시드 4개의 해시는 유지됐다.

- 동레벨 KO가 586/612에서 594/612(97.06%)로 늘었다. Lv.20 대 Lv.19는 287승에서 290승으로 변했다. 290/306(94.77%)은 목표 90~95% 안에 있다.
- 직업당 36경기에서 소환볼은 31승, 불꽃볼·차원볼·수정볼은 각 7승이었다. 상대 구성의 영향을 받는 작은 표본에도 큰 편차가 남아 있다. [시드별 기록](balance.json)과 [세부 지표](balance.md)를 함께 검토해야 한다. 초월 51쌍의 별도 검사 중 3경기는 직접 피해가 없었다.
- [결정론](determinism.json), [영역](domain-compat.json), [초월 비교](ultimate-pairs.json)를 별도 실행했다. 실제 게임 렌더러에서 일반·저사양·모션 줄임·음소거·글꼴 누락 모두 106프레임, 사건 286개, 유효 피해 60건과 최종 HP 및 승자가 일치했다. 과밀 시 낮은 우선순위의 시각 효과는 생략될 수 있다.
- [녹화 없이 측정](impact-perf.json)한 Chromium 640×720 일반 모드는 53.87→53.06fps로 **60fps 미달**이다. 390×484 일반은 59.84fps, 저사양은 60fps였다. 캔버스 종료와 숨김 복귀를 30회 반복한 뒤 남은 이벤트 리스너·관찰자·예약 프레임·타이머는 없었다.

## 로컬 수업 부하

Windows의 i5-1340P PC에서 새 Node 프로세스에 Windows Job Object 커밋 메모리 1GiB, V8 old space 512MiB 한도를 적용했다. 교사 1명과 학생 30명, 서버, 검사 코드는 한 프로세스 안에서 실제 루프백 WebSocket을 사용했다. 이 CPU 수치는 클라이언트와 검사를 포함한 코어 하나 기준이다. 서버 단독의 필요 사양으로 해석할 수 없다.

같은 대진과 시드로 각 레벨에서 약 30초를 측정했다. 슬롯 1로 최대 15경기를 동시에 시작하고 슬롯 2에서 실제 문제 풀이와 유료 강화를 반복했다. KO 후 종료된 경기는 재투입하지 않았다. 최종 측정에서 구간 평균 동시 경기 수는 Lv.16 7, Lv.20 4.41였다. 경기별 정산 15건, 학생별 반영 30건이 각각 일치했다. 무효·누락·중복·순서 오류와 다른 학생의 비공개 데이터 노출 검출은 모두 0건이었다. 연결 복원, 지갑과 리플레이 해시도 확인했다.

| 실행 | 학생 상태 수 | 명령 응답 중앙 / p95 ms | 실제 틱 처리 묶음 p95 / 최대 ms | 전장 갱신 p95 ms | RSS 최대 MiB | CPU % | 최대 패킷 B |
|---|---:|---:|---:|---:|---:|---:|---:|
| [Lv.16 변경 전](prior-load-lv16.json) | 4998 | 137.92 / 1168.55 | 13.85 / 101.8 | — | 254.8 | 106.32 | 44233 |
| [Lv.16 최종](load-lv16.json) | 3615 | 90.5 / 349.62 | 11.86 / 129.74 | 249.58 | 228.55 | 90.98 | 44258 |
| [Lv.20 변경 전](prior-load.json) | 5184 | 104.75 / 978.03 | 14.55 / 78.24 | — | 251.28 | 93.65 | 42087 |
| [Lv.20 최종](load.json) | 3682 | 73.79 / 383.64 | 14.28 / 77.39 | 235.58 | 216.32 | 81.21 | 42108 |

- 자유시간의 개인 응답은 본인에게 바로 보내고 교사의 진행 수는 정기 요약에서 갱신한다. 단계 변경, 새 소식, 매칭, 정산은 별도로 즉시 전송한다. 수업 상태에 같은 틱의 전장이 있으면 그 학생에게 같은 화면을 한 번 더 압축해 보내지 않는다.
- 전장 갱신 간격은 같은 대전의 틱이 앞으로 간 장면만 센다. 전체 상태와 전투 전용 패킷을 함께 측정한 값이다. 변경 전에는 전투 전용 패킷 간격만 수집해 표시하지 않았다. 틱 처리 묶음은 한 번에 여러 시뮬레이션 틱을 실행할 수 있다.
- [최초 Lv.16](initial-load-lv16.json)과 [최초 Lv.20](initial-load.json)은 병행 작업을 배제하지 않았다. 표와 [중간 Lv.16](batched-load-lv16.json)·[중간 Lv.20](batched-load.json)은 다른 프로젝트 검사 없이 실행했다. OS 배경 작업과 학생 요청 반복 횟수는 동일하지 않다. 각 조건은 짧은 단일 표본이다.
- 과거 [v3.2 Lv.16](../evidence-v3.2/load-lv16.json)과 [Lv.20](../evidence-v3.2/load.json)은 RSS 303.04 / 272.55MiB, CPU 50.07 / 69.25%였다. 실행 시점과 경기 시간, 문제은행이 달라 CPU 변화량 전체를 패치의 영향으로 분리할 수 없다. 실제 교실 네트워크에서 장시간 접속 지연을 추가 확인해야 한다.

## 재현과 검증 경계

Windows x64, Node.js 24.24.0, Chromium 134.0.6998.35에서 실행했다. `npm ci --ignore-scripts --no-audit --no-fund`, `npm test` **1,000/1,000 통과**, `npm run build` 통과. 최초 전체 검사에서 이전 기본 문항 수 40에 고정된 해설 검사가 실패했다. 기대 문항 수와 비공개 해설의 고유 개수를 모두 50으로 바꾸고 전체 문항의 단어·정답과 공개 응답을 다시 검사했다.

저장소 루트에서 다음 순서로 재현할 수 있다. 과거 버전의 이미지까지 비교할 때는 비어 있는 `artifacts/v33-base`에 아래 기준 커밋의 파일과 빌드 의존성을 준비한다. 아래 압축 해제 예시는 Bash용이다. Playwright와 Chromium은 검사 전용 외부 도구로 준비하고 별도 설치본은 `PLAYWRIGHT_MODULE`과 `PLAYWRIGHT_BROWSERS_PATH`로 지정한다.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run build
mkdir -p artifacts/v33-base
git archive 09906d5b4215c9a270e06344c36d4d91d1fa3168 packages apps public package.json | tar -xf - -C artifacts/v33-base
node tools/signature-v3-content-audit.mjs
node tools/signature-v33-balance.mjs
node tools/signature-v3-determinism.mjs
node tools/signature-v31-domains.mjs
node tools/signature-v31-finishers.mjs
node tools/signature-v3-browser.mjs
node tools/signature-v33-tournament.mjs
node tools/signature-v33-tournament-browser.mjs --before
node tools/signature-v33-tournament-browser.mjs
node tools/signature-v33-render.mjs
node tools/signature-v33-render.mjs --perf
```

부하 검사는 다른 프로젝트 검사를 종료한 후 Windows PowerShell에서 실행한다. 스크립트가 시작한 로컬 자식 프로세스에만 제한을 걸고 두 레벨을 차례로 측정한다.

```powershell
$env:LOAD_QUIET = '1'
& .\tools\signature-v33-load.ps1
```

**NOT RUN** 실제 교실 Wi-Fi에서의 기기 30대 동시 사용, 실물 스마트폰·프로젝터 판독성, 카메라 QR 인식, 청취 평가, 장시간 연속 수업 및 운영 서버 연결. 50개 단어의 수업별 난이도와 오답 표현은 교사 검토가 필요하다. 운영 서버·인프라와 GitHub Pages 배포 설정은 변경하지 않았다.
