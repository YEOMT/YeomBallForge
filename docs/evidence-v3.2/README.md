# BALL FORGE v3.2.0 · AWAKENED VISUALS & HIDDEN EXPANSION

기준은 [main의 v3.1 병합 커밋 a61fb6d](https://github.com/YEOMT/YeomBallForge/commit/a61fb6d7991f06e5c35be1601e210b6765d1a737)이다. [PR #13](https://github.com/YEOMT/YeomBallForge/pull/13)의 최종 트리와 일치한다. 명세 작성 시점의 v3.0과 저장소 기본 브랜치 `review-base`는 사용하지 않았다. 이 보고서의 검사는 모두 로컬에서 실행했다.

[신규 직업별 전투 수치와 판정](combat.md) · [히든 제안과 성장](growth.md) · [이미지 검증과 렌더링 성능](assets.md) · [17종 비교 시트](art-stages.jpg)

## 실제 전투와 다시보기

[고무해적볼 대 무하한볼 영상](combat.webm)에서 시드 32508, 양쪽 Lv.20, 전 방향 A와 B를 각각 선택한 대결을 볼 수 있다. 두 공이 함께 초월하고, 영역을 반씩 나눠 싸운다. 547틱에 고무해적볼이 HP 24.4로 이겼다. 마지막 KO 파괴와 승리 장면까지 담았다. [증강 방향별 비교 영상](combos.webm)은 두 직업의 Lv.9·15·20에서 각 방향이 실제 발동한 구간을 나란히 보여 준다. 세 열은 서로 다른 전투다.

두 영상은 실제 서버와 같은 시뮬레이터의 6틱 단위 상태와 그 사이 사건을 게임의 ArenaView에서 재생해 캡처했다. 음소거 WebM이며 [Chromium에서 끝까지 재생](video.json)했다. 각각 640×720 13.7초 329프레임, 1140×514 18.1초 542프레임이다. 브라우저에 따라 파일을 내려받아야 한다.

![양쪽 영역이 전개된 168틱과 초월이 발동한 72틱](simultaneous.png)

- 일반 증강의 실제 발동은 [Lv.3](gallery/lv3.png), [Lv.6](gallery/lv6.png), [Lv.9](gallery/lv9.png), [Lv.12](gallery/lv12.png), [Lv.15](gallery/lv15.png), [Lv.18](gallery/lv18.png)에서 확인할 수 있다. [초월 6개](gallery/lv20.png)와 [단독 영역](gallery/solo.png), [양분 영역](gallery/duel.png)을 포함해 [50개 장면의 시드와 발동 틱](gallery/manifest.json)을 기록했다. 발동 후의 한 프레임에 모든 타격이 보이지는 않는다.
- [성장 단계별 대결](progression.png) · [17종 전투](fighters.png) · [KO와 승리](finish.png) · [판정 대조와 피해 원장](render.json) · [추가 장면별 프레임](gallery-render.json)
- 게임 내 도감에서 [기본](classroom/roster-10.png), [각성](classroom/roster-16.png), [초월](classroom/roster-20.png)을 바꿔 볼 수 있다. [강화 선택](classroom/augment-15-390.png) · [각성](classroom/awakening-390.png) · [초월](classroom/finisher-390.png) · [첫 번째 제안](classroom/hidden-offer-390.png) · [두 번째 제안](classroom/second-offer.png)
- 교실은 별도의 WebSocket 세션으로 확인했다. [교사 관전](classroom/teacher.png) · [학생 전투](classroom/student.png) · [최근 경기](classroom/history.png) · [모바일 다시보기](classroom/replay.png) · [토너먼트](classroom/tournament-host.png)

## 검증 결과

| 구분 | 결과 | 관찰한 내용 |
|---|---|---|
| 설치·테스트·빌드 | PASS | Node 24, npm ci --ignore-scripts, npm test 984개, npm run build. 서버 주소를 주입하지 않은 로컬 빌드 |
| [콘텐츠](content.json) | PASS | 일반 12종, 히든 5종, 119행, 진화 이름 85개, 증강 357개에 포함된 초월 51개, 별도 영역 34개, ID 391개 |
| [증강 단독 검사](augments.json)와 [자연 발동](augment-natural.json) | PASS | 일반 증강 306개 개별 판정. Lv.19의 153경기에서도 306개 모두 한 번 이상 발동 |
| [영역](domains.json)과 [초월](finishers.json) | PASS | 단독 영역 34개, 첫 초월 51개 개별 검사 |
| [결정론](determinism.json) | PASS | 68쌍, 46,054틱의 전체 프레임과 틱별 사건 순서 해시 일치. 가장 큰 단일 표본 13,051바이트 |
| [신규 전투](hidden-combat.json) | PASS | 1,152경기, KO 1,104회. 기본기 2개와 증강 42개, 영역 4개 모두 실제 피해 기록 |
| [화면별 판정](render.json) | PASS | 동일 경기의 일반·저화질·모션 줄임·효과 끔·v3.2 이미지 누락 5조건에서 승자, 최종 HP, 547틱, 피해 원장 104건이 동일했다. 누락 조건은 24개 요청을 의도적으로 차단했다. |
| [교사 1명·학생 2명](classroom/report.json) | PASS | 고무해적볼과 무하한볼 수락, 전직 전후 재접속, 관전, 결과, 원본 다시보기, 보상 재지급 차단, 두 슬롯 분리, 직업 변경, 토너먼트, 기기 연습과 도감 |
| [화면 회귀](classroom/report.json) | PASS | 360×800, 390×844, 844×390, 1280×720, 1920×1080에서 선택 패널 35조합. 가로 넘침·카드 잘림·버튼 겹침 0, 최소 조작 크기 46px. 캔버스·오디오 생성과 종료 30회 |
| 실기·운영 | NOT RUN | 실제 휴대전화와 물리 단말 30대, 학교 네트워크, 외부 서버, 공개 주소, 운영 배포, 실사용자 대상 체감 평가 |

교실 시연은 강화 성공 및 히든 판정 난수를 주입했다. 한 학생에게 강화권을 추가하고 다른 학생의 시작 빌드를 Lv.19로 설정해 전직을 재현했다. 일반 강화와 보호 강화 비용, 제안 경계와 만료는 별도의 [성장 검사](growth.md)로 검증했다. 조건을 만족한 성공 10만 회의 고정 시드 표본에서 5,045건의 제안이 나왔다.

## 전투 분포와 남은 문제

[전투 행렬](matrix.json)의 1,200경기 중 1,164경기(97%)가 KO로 끝났다. 표의 왼쪽은 비교 대상으로 지정한 빌드이며 실제 생성 순서를 라운드마다 바꿨다. 상대와 빌드를 고정 규칙으로 배정한 결과여서 전체 이용자의 승률로 해석할 수 없다.

| 비교 | 왼쪽 승수 | KO |
|---|---:|---:|
| Lv.20 대 Lv.19 | 236/255 | 254 |
| Lv.20 동레벨 | 119/255 | 247 |
| Lv.15 대 Lv.19 | 54/255 | 247 |
| Lv.16 일반 대 히든 | 52/180 | 175 |
| Lv.9 동레벨 | 124/255 | 241 |

Lv.20 초월의 우위와 Lv.16 일반 대 히든의 격차가 크다. 신규 직업 별도 대전에서 고무해적볼은 355/576승, 무하한볼은 347/576승이었다. Lv.15에서는 96경기당 각각 69·70승을 올렸고 Lv.20에서는 44·41승이었다. 방향별 편차도 남았다. 이벤트 버퍼 초과는 없었지만 동시 형상 수 제한이 추가 생성 시도 385회를 거절했다. 거절된 형상에는 피해 판정이 없다. [조정 전 수치와 기술별 분석](combat.md)에 조정 내용과 표본의 한계를 기록했다.

## 30명 수업 및 브라우저 비용

교사 1명과 학생 30명을 로컬 WebSocket으로 연결했다. 레벨별 30초 측정에서 17종을 포함한 15경기를 동시에 시작하고, 별도 슬롯 강화·퀴즈·원본 재생과 정산을 검사했다. 두 회차 모두 학생 30명에게 정확히 한 번씩 정산됐다. 무효·무승부·기록 누락·중복·순서 역전·개인정보 검사 오류는 0건이다.

| 표본 | 프로세스 RSS 최대 MiB | 힙 최대 MiB | CPU 1코어 기준 | 프레임 수신 간격 p95 ms | 명령 응답 p95 ms |
|---|---:|---:|---:|---:|---:|
| [v3.1 Lv.16](../evidence-v3.1/load-lv16.json) | 328.37 | 121.87 | 114.77% | 331.33 | 1284.02 |
| [v3.2 Lv.16](load-lv16.json) | 303.04 | 117.94 | 50.07% | 132.77 | 97.98 |
| [v3.1 Lv.20](../evidence-v3.1/load.json) | 310.94 | 122.1 | 84.08% | 232.6 | 336.14 |
| [v3.2 Lv.20](load.json) | 272.55 | 96.83 | 69.25% | 206.97 | 197.56 |

v3.1은 보관된 측정값이다. 기기와 동시 작업 조건, 경기 시간과 직업 구성이 달라 버전 간 성능 개선을 단정할 수 없다. 위 수신 간격은 서버 소켓 표본이다. 별도 [이미지 검사](art-browser.json)는 Chromium 단일 페이지에서 30개 아이콘과 Lv.20 두 직업의 전투 자산을 함께 준비했다. v3.1→v3.2에서 209→224ms, 전투 이미지 RGBA 추정량 0.5→2.5MiB, 로딩 중 최장 프레임 간격 17→33ms였다.

[같은 일반 직업 대결](render-compare.json)의 Canvas 동기 호출 p95 중앙값은 2.0→1.8ms, 평균은 3.18→7.69ms였다. 긴 지연과 증가한 디코딩 비용은 추가 관찰이 필요하다. 신규 직업을 녹화한 640×720 브라우저의 실제 평균은 45.35fps였다. [세부 측정 방식과 제약](assets.md)을 참고한다.

## 재현

브라우저 도구는 Playwright와 Chromium을 사용한다. 외부 설치는 `PLAYWRIGHT_MODULE`과 `PLAYWRIGHT_BROWSERS_PATH`로 지정한다. v3.1 비교용 소스 준비와 이미지 재생성 방법은 [자산 보고서](assets.md)에 있다. 측정 도구는 해당 버전의 증빙 파일을 다시 쓴다.

```sh
npm ci --ignore-scripts
npm test
npm run build
node tools/signature-v3-content-audit.mjs
node tools/signature-v3-determinism.mjs
node tools/signature-v3-combat-matrix.mjs
node tools/signature-v3-augment-fixtures.mjs
node tools/signature-v3-augment-natural.mjs
node tools/signature-v3-domain-fixtures.mjs
node tools/signature-v3-finisher-fixtures.mjs
node tools/signature-v32-hidden-combat.mjs
node tools/signature-v3-economy.mjs
node tools/signature-v3-browser.mjs
node tools/signature-v3-render.mjs
node tools/signature-v3-render.mjs --gallery
LOAD_LEVEL=16 node tools/signature-v3-load.mjs
LOAD_LEVEL=20 node tools/signature-v3-load.mjs
```
