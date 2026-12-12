# BALL FORGE v2.7.0 · VISUAL OVERDRIVE

기준은 `YEOMT/YeomBallForge`의 **main** `0fd08668fa01ae0c4a8340c85a3b08ac4be4d8cd`이다. GitHub 기본 브랜치 `review-base`와 구분했다. 작업 브랜치는 `codex/v2.7-visual-overdrive`다. 런타임 264개 파일의 [검사 지문](after/report.json)은 `4883377068115da047aaa2bc729f795c597e0128376ff034a2035cc01e6611a5`다. 커밋과 PR 주소는 해당 검토 요청에서 확인할 수 있다.

[실제 연습 경기 영상](video-compare/practice.webm) · [참고 영상과 비교](video-compare/README.md) · [동일 시드 전후 비교](combat.md) · [교사와 학생 실시간 검사](live/README.md) · [파츠 연결표](parts.md)

| v2.6 | v2.7 |
| --- | --- |
| ![기존 접촉](before/contacts.png) | ![기본 클래스 아트](after/contacts.png) |
| ![기존 파츠](before/parts.png) | ![실제 전투 파츠](after/parts.png) |
| ![기존 결투 종료](before/finish.png) | ![4종 KO와 시간 판정](after/finish.png) |

## 게임에서 확인하는 방법

홈 하단 **볼 아트 갤러리**에서 일반 12종과 히든 3종을 비교한다. 배경을 바꾸고 32·40·48·64px를 선택할 수 있다. 연습실 **볼 연구실**에서 Lv.18 거암철퇴구와 월광검사를 고르고 특성 없음, 시드 230001로 시작하면 영상의 경기를 재생할 수 있다. 선행 단계에서 저장한 외형 설정이 있다면 **환경 설정 → 공 외형 → 클래스 아트**를 선택한다. 기존 재질 구체·초상화·구체 + 초상화도 유지된다.

[갤러리 PC](gallery-1920.png) · [갤러리 모바일](gallery-390.png) · [연습 선택 카드 15종](selection.png) · [15종 전투 본체](after/fighters.png) · [일반·저사양·모션 줄임](after/quality.png)

[슬롯](live/advanced-forge-390x844.png) · [학생 세로](live/live-360x800.png) · [학생 가로](live/live-844x390.png) · [교사 전체 화면](live/host-live-1920x1080.png) · [토너먼트](live/tournament-host-1280x720.png) · [랭킹 결과](live/result-390x844.png)

## 자산과 기존 프로필

[원본 ZIP 감사](asset-audit.json)에서 파일 86개, 체크섬 85개, PNG 74개를 확인했다. manifest에 선언한 70개는 본체 15장(1024), 카드 15장(512), 아이콘 15장(128), 파츠 24장(256), 원형 마스크 1장(1024)이다. 나머지 PNG 네 장은 확인용 자료다. 누락·중복·해시 불일치가 없었다. RGBA 원본의 색 공간은 manifest가 sRGB로 선언했다. 별도 ICC와 PNG sRGB 청크는 없다. 15개 본체 모두 원형 마스크 반경 464 바깥의 비투명 픽셀이 없고 manifest와 알파 경계가 일치했다.

마스크 포함 원본 16,842,988바이트에서 [런타임 PNG 54개](asset-source-map.json) 2,834,818바이트로 줄였다. 카드에는 같은 그림의 256px 본체를 공유한다. 아이콘과 파츠는 원본 PNG다. 전투에서 매 프레임 이미지를 만들지 않는다. 처음 등장한 URL에 대해서만 디코드를 요청하고 로딩 중 또는 실패 시 기존 구체와 SVG를 사용한다. HTML도 이미지 오류 시 SVG를 한 번 시도한다. 홈 첫 로딩의 A안 PNG 요청은 0건이다.

원본 경로는 ZIP의 `ball-forge-art/classes/` 기준이다. **공통**에는 갤러리, 카드·슬롯, 연습, 교사·학생 전투, 리플레이, KO 조각, 우승자 표시와 결과 초상화가 포함된다. 실제 서버가 공 정보를 제공한 경우에만 해당 결과 아이콘을 그린다. 15종 모두 기존 볼 연구실 선택과 시뮬레이션 전투에서 확인했다. 실시간 브라우저와 원본 재생에서 PNG 호출까지 대조한 사례는 철퇴와 달빛이다.

| 아트 | visualId | 원본 PNG | 런타임 | classId | 대표 판정 | 적용 · 폴백 |
| --- | --- | --- | --- | --- | --- | --- |
| 불꽃볼 | `fire` | `fire/ball_fire_core.png` | [본체](../../public/assets/ball-v27/core/ball_fire_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_fire_icon.png) | `crimson` | `blaze` | 공통 · [SVG](../../public/assets/balls/crimson.svg) |
| 얼음볼 | `ice` | `ice/ball_ice_core.png` | [본체](../../public/assets/ball-v27/core/ball_ice_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_ice_icon.png) | `frost` | `icewave` | 공통 · [SVG](../../public/assets/balls/frost.svg) |
| 번개볼 | `lightning` | `lightning/ball_lightning_core.png` | [본체](../../public/assets/ball-v27/core/ball_lightning_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_lightning_icon.png) | `bolt` | `dash` | 공통 · [SVG](../../public/assets/balls/bolt.svg) |
| 철퇴볼 | `mace` | `mace/ball_mace_core.png` | [본체](../../public/assets/ball-v27/core/ball_mace_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_mace_icon.png) | `mace` | `mace` | 공통 · [SVG](../../public/assets/balls/mace.svg) |
| 씨앗볼 | `seed` | `seed/ball_seed_core.png` | [본체](../../public/assets/ball-v27/core/ball_seed_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_seed_icon.png) | `seed` | `bloom` | 공통 · [SVG](../../public/assets/balls/seed.svg) |
| 달빛볼 | `moon` | `moon/ball_moon_core.png` | [본체](../../public/assets/ball-v27/core/ball_moon_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_moon_icon.png) | `blade` | `crescent` | 공통 · [SVG](../../public/assets/balls/blade.svg) |
| 차원볼 | `dimension` | `dimension/ball_dimension_core.png` | [본체](../../public/assets/ball-v27/core/ball_dimension_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_dimension_icon.png) | `portal` | `portalstrike` | 공통 · [SVG](../../public/assets/balls/portal.svg) |
| 소환볼 | `summon` | `summon/ball_summon_core.png` | [본체](../../public/assets/ball-v27/core/ball_summon_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_summon_icon.png) | `summoner` | `shadow` | 공통 · [SVG](../../public/assets/balls/summoner.svg) |
| 수정볼 | `crystal` | `crystal/ball_crystal_core.png` | [본체](../../public/assets/ball-v27/core/ball_crystal_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_crystal_icon.png) | `crystal` | `shard` | 공통 · [SVG](../../public/assets/balls/crystal.svg) |
| 파동볼 | `wave` | `wave/ball_wave_core.png` | [본체](../../public/assets/ball-v27/core/ball_wave_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_wave_icon.png) | `beam` | `beam` | 공통 · [SVG](../../public/assets/balls/beam.svg) |
| 당구볼 | `billiard` | `billiard/ball_billiard_core.png` | [본체](../../public/assets/ball-v27/core/ball_billiard_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_billiard_icon.png) | `cue_master` | `hero-cue` | 공통 · [SVG](../../public/assets/balls/cue_master.svg) |
| 로봇볼 | `robot` | `robot/ball_robot_core.png` | [본체](../../public/assets/ball-v27/core/ball_robot_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_robot_icon.png) | `scrap_mech` | `scrap_mech` | 공통 · [SVG](../../public/assets/balls/scrap_mech.svg) |
| 프리즘볼 | `prism` | `prism/ball_prism_core.png` | [본체](../../public/assets/ball-v27/core/ball_prism_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_prism_icon.png) | `prism` | `prism` | 공통 · [SVG](../../public/assets/balls/prism.svg) |
| 중력볼 | `gravity` | `gravity/ball_gravity_core.png` | [본체](../../public/assets/ball-v27/core/ball_gravity_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_gravity_icon.png) | `gravity` | `collapse` | 공통 · [SVG](../../public/assets/balls/gravity.svg) |
| 모래시계볼 | `hourglass` | `hourglass/ball_hourglass_core.png` | [본체](../../public/assets/ball-v27/core/ball_hourglass_core.png) · [아이콘](../../public/assets/ball-v27/icon/ball_hourglass_icon.png) | `hourglass` | `echo` | 공통 · [SVG](../../public/assets/balls/hourglass.svg) |

- [이미지 레지스트리](../../public/visual-assets.js)가 HTML과 Canvas의 경로를 함께 관리한다. 78종 중 63종은 기존 디자인을 사용하며 SVG 78개를 전부 보존했다. 788개 카탈로그 항목과 2슬롯, 문제은행, 60초 문제·60초 강화, 40초 전투·마지막 10초 버닝, 랭킹, 저장 형식은 변경하지 않았다. 프로토콜 6, 콘텐츠 2.5.0과 전투 규칙 2.6.0은 기존 값이다. 프로젝트 패키지와 정적 빌드가 2.7.0이다.
- [실제 소유자·오브젝트·좌표가 확인된 파츠 12종](parts.md)을 그린다. 나머지 12종은 별도 공격체가 없어 대기한다. 충돌체를 추가하거나 피해를 만들지 않는다. 15종의 공격별 색·형태·방향은 본체와 공격 원인을 함께 확인한다. 돌진, 베기, 방어, 잎, 방전, 광선, 벽꿍은 같은 폭발을 반복하지 않는다.
- 1~2프레임 전의 강조는 이미 도착한 돌진·스킬 경고로 제한했다. 미래 피격을 예측하지 않는다. 실제 강타의 일반 모드 표시 정지는 25~50ms, 저사양은 최대 25ms다. 모션 줄임에서는 잔상·표시 정지·과한 파편을 억제한다. 시뮬레이션은 계속 진행된다. 시간 판정은 비파괴, KO는 패자 이미지의 균열과 분할, 확정 승자는 1.5초 정리 후 3초 유지다.
- [라이선스 고지](../../THIRD_PARTY_NOTICES.md)를 갱신했다. 제공된 프로젝트 전용 그림에는 별도 오픈소스 라이선스가 없다. 기존 Kenney Particle Pack(CC0 1.0) 6개 마스크와 Web Audio를 재사용했다. 신규 외부 패키지와 번들 의존성 증가는 0개·0바이트다. Canvas 2D가 필요한 합성·클리핑을 지원하므로 Pixi 및 외부 필터를 추가하지 않았다. 실제 코드와 그림을 포함한 전투 전송량 증가는 아래에 별도 기록했다.

## 검증 기록

Windows, Node 24.24.0, Chromium 134.0.6998.35 헤드리스. Playwright 경로 설정은 [재현 절차](live/README.md)를 따른다. 명령은 저장소 루트에서 실행한다. 아래 표는 최종 실행 기준이다. [브라우저 추가 검사](regression.json)와 [이미지 장애 검사](art-browser.json)를 함께 남겼다.

| 명령 또는 검사 | 종료 코드 | 판정 |
| --- | ---: | --- |
| `npm ci --ignore-scripts --no-audit --no-fund` | 0 | PASS · 30개 설치 |
| `npm test` | 0 | PASS · 기준 909개, 패치 922개, 건너뜀 0 |
| `npm run build` | 0 | PASS · 정적 dist, 외부 서버 설정 없음 |
| `python tools/audit-art-v27.py <ZIP>`, `node tools/import-art-v27.mjs` | 각 0 | PASS · 오프라인 준비 도구에만 Pillow·NumPy·Chromium 사용 |
| `node tools/art-cards-v27.mjs` | 0 | PASS · 15개 클래스의 실제 선택 카드와 아이콘 경로 |
| `node tools/art-v27-browser.mjs` | 0 | PASS · /YeomBallForge/ 정적 경로 모의, 54개 디코드, 6개 화면에서 4개 크기 확인 |
| `node tools/overdrive-browser.mjs before`, `after`, `quality` | 각 0 | PASS · [동일 입력 17경기](invariance.json), 재생·종료·반복 생성과 해제 |
| `node tools/classroom-v25-browser.mjs` | 0 | PASS · 7개 시나리오, 6개 뷰포트, 122개 캡처, 수평 넘침 0건 |
| `node tools/final-impact-browser.mjs` | 0 | PASS · 학생 30명(브라우저 2, 소켓 28)과 교사, [60초+60초 전환](live/clock.json), 학생 패킷 17,809개 오류 0 |
| `node tools/final-impact-practice.mjs <로컬 포트>` | 0 | PASS · 4배속 표준·모션 줄임 경기 모두 942틱 KO, 종료 화면 4,514ms |
| `node tools/socket-load-v25.mjs` | 0 × 2 | PASS · [두 번의 로컬 15경기 부하](live/load.json), 누락·중복·역전·무효·무승부 0 |
| `node tools/game-feel-browser.mjs` | 0 | PASS · 실제 공격, 리플레이, 옵션 전환, 렌더 예산 4건 |
| `node tools/level-milestone-browser.mjs` | 0 × 2 | PASS · v2.6 이전 화면 2건, v2.7 이후 화면 6건, 9경기 해시 일치 |
| `git diff --exit-code origin/main -- apps packages .github Dockerfile render.yaml` | 0 | PASS · 서버·판정·배포 설정 변경 없음 |

**초기 실패와 재검사.** 과거 레벨 검사의 원래 기준(`996a6cd`)으로 실행하면 종료 코드 1이다. 옛 전투 해시와 현재 전투가 다르고, 시드 261217은 v2.6에서 종결기 경고가 발생하지 않는다. 과거 기준은 그대로 남겼다. [기준 트리 준비](combat.md) 후 `LEVEL_V26=1`을 설정하고 `LEVEL_PHASE=before`, `LEVEL_PHASE=after` 순으로 재실행했다. 기존 8경기에 동일 조합의 시드 261219를 추가해 실제 1377틱 경고를 관찰했다. 해당 경기에서는 종결기 해결 전 종료됐다. 첫 모바일 검사에서 보이지 않는 레벨 선택자 대기를 수정했고, 녹화 도구는 타이틀 페이드 시작과 완전 표시 시각을 구분하도록 수정했다. 런타임 동작은 그대로 두었다. 성능 검사 중 파일 지문이 바뀐 실행은 제외하고 최종 파일로 다시 측정했다.

재현 시 `FEEL_OUT=artifacts/v27-feel`, `BROWSER_OUT=artifacts/v27-class`, `LOAD_OUT=artifacts/visual27-load.json`, `LOAD_QUIET=1`을 설정한다. 전체 화면 검사는 `BROWSER_QUICK`을 설정하지 않는다. 브라우저 경로 검사는 원격 Pages에 접속하지 않고 로컬 dist 파일만 제공한다. 404와 PNG 손상을 각각 철퇴·달빛에 주입한 경기에서도 SVG로 전환한 뒤 정상 경기와 타격 31개 해시, 942틱, 최종 HP, 승자가 같았다.

## 성능 및 한계

- [렌더 실측](performance.json)에서 1280×720과 390×844의 일반·저사양·모션 줄임 모두 약 60fps, 프레임 간격 p95 16.7ms, 50ms 초과 0회였다. PC 저사양의 그리기 호출 p95는 3.3→4.0ms로 늘었다. 30회 반복 후 JS 힙은 기준보다 4.51~5.11% 컸고, 20회와 30회 사이 추가 증가는 관측되지 않았다. 이미지 8개, 디코드 추정 1,752,864바이트, 전투 리소스 전송량은 425,311바이트 늘었다.
- 로컬 소켓 검사 두 번 모두 동시 최대 15경기에서 정산 15건과 이벤트 2,825개를 확인했다. 브라우저 검사와 분리한 두 번째 실행에서 ACK p95 253.59ms, 프레임 수신 간격 p95 275.64ms, 최대 RSS 269.57MiB였다. 서버·31개 클라이언트·감사 도구가 하나의 프로세스에서 실행된 값이다. 실제 학교망의 지연이나 단독 서버 메모리 한도를 판단할 수 없다.
- **NOT RUN** · 실제 휴대폰·태블릿·학교망·30개 물리 기기, OS 탭 중지, GPU 상주 메모리, 장시간 수업, 스피커·진동 실기기, 공개 서버와 운영 배포. 탭 복귀와 뷰포트는 모의했다. 운영 서버, AWS, Render, GitHub Pages에 변경을 하지 않았다.

## 다음 작업에 넘길 항목

[레지스트리](../../public/visual-assets.js)의 `resolveBallVisual`과 `getCoreVariant(visualId, {form, awakeningPath})`를 재사용한다. A-2의 경로별 원화가 준비되면 검증된 자산을 `public/assets/ball-v27/` 아래에 두고 `variants`에 form과 경로별 URL을 등록한 뒤 프리로드와 출력에서 같은 변형을 지정해야 한다. 지금은 모든 변형이 기본 본체로 돌아간다. [미연결 파츠 12종](parts.md)은 대응하는 판정이 생겼을 때 연결한다. 별도 각성·초월 그림, 신규 직업·전직·증강·잠금과 성장 규칙은 이번 변경 범위 밖이다.
