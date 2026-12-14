# BALL FORGE 3.9.0 · 24종 전투와 성장 검증

**검토용 Draft.** 서버 판정, 이미지, 성장, 재생, 수업 검사를 통과했다. **기존 17종과 신규 7종의 전력 차이는 해결되지 않았다.** 교차 대진 9,520경기에서 신규 공이 18승에 그쳤다. Lv.16 이상은 0승이다. 아래 수치를 확인한 뒤 출시를 판단해야 한다.

[변경 내역 및 신규 기술](CHANGELOG.md) · [168개 능력별 구현과 검사 결과](Ability_Inventory_168.csv) · [밸런스와 조정 실험](balance/README.md) · [수업 브라우저](duel/README.md) · [WSS 측정](sockets/README.md)

![7종의 서버 이벤트별 렌더링](art/contacts.png)

## 구현 범위

2026-12-14 기준 `origin/main` [7180f3e](https://github.com/YEOMT/YeomBallForge/commit/7180f3eb86ca937d7659407fda0ef11314d9f2d1), v3.8.0 PR #22 병합본에서 `codex/v3.9.0-24balls-impact`를 만들었다. 기본 브랜치 review-base를 사용하지 않았다.

| 커밋 | 주요 변경 |
|---|---|
| 4000553 | 원본 PNG 70장 검증, 이미지 단계와 독립 파츠 연결 |
| 3095e1d | 24종 콘텐츠, 서버 전직·영수증·이력, Lv.21·22와 버전 계약 |
| 051ebf8 | 실제 충돌 판정, 추가 피해 상한, 각성·초월 타이밍, 직업별 테스트 |
| b084cfb | 접촉 방향·시전·파츠·피격 연출, 원화 단계와 효과 상한 회귀 |
| 9cbdbb3 | 도감·선택·출전·강화·순위·관전·연습·결과·재생 화면 |
| 2d9e885 | 테마 규칙, 대진·거리·WSS·녹화·화면 검사 도구 |
| a85dfb0 | 브라우저 오디오와 서버 KO 유지 시간 검사 |

기준 명세는 제공된 v3.9.0 통합 패키지와 상세 7종 표이며 운영 이미지는 실제 v3.9 Art ZIP에서 가져왔다. [원본과 배치 경로](ART_IMPORT_MAP.md) 및 [SHA-256·알파·경계·중심점](art/verified.json)에 검사 근거가 있다. 원화 70개 중 누락·변경 0개다. Review HTML은 제품에 포함하지 않았다.

## 검사 결과

| 검사 | 관측 결과 |
|---|---|
| [기준 v3.8 수업 회귀](baseline-v38.txt) | 18/18 PASS |
| [깨끗한 설치·빌드·자동 검사](build-test.txt) | npm ci --ignore-scripts, 연습 빌드, 기존 저장소 변수로 Pages 형식 빌드 성공. 최종 npm test 1,360 통과, 실패·건너뜀 0 |
| [신규 전투](Ability_Inventory_168.csv) | 기본 7 + 증강 126 + 각성 14 + 초월 21의 서버 검사 ID, 실제 PASS 로그, 런타임 문구와 구현 위치 168건 대조 |
| 전직과 성장 | 신규 제안 수락·거절·만료·재접속·중복 명령, 슬롯 구분, 보호·비보호 실패와 환급, Lv.22 상한 및 출전 스냅샷 검사 |
| [기존 17종](balance/matrix.json) | 1,224쌍의 v3.8 대조에서 틱별 이벤트 해시·승자·종료 틱·양측 HP 불일치 0 |
| [24종 대진](balance/README.md) | 24,000경기 실행, KO 88.56%. 별도 거리·빗나감 표본 600경기, HP·몸통 계수 후보 비교 3,360경기. 전력 차이 미달, 후보 미채택 |
| [그림](art/README.md) | Chromium과 WebKit에서 304개씩 디코딩, 24종 일반·저사양·동작 줄이기, 404 대체 표시 확인 |
| [성장 Chromium](growth/chromium.json) · [WebKit](growth/webkit.json) | 엔진별 6개 크기 × 선택·제안·초월·Lv.20·21·22의 36개 상태. 버튼 경계와 가로 넘침 통과 |
| [수업과 결선](duel/README.md) | WebKit 15명 결선 14경기·시상, Chromium 30명 2라운드까지. 초대 거절·수락, 수락 전 0경기, 수동·자동 중계, 재접속, DPR 1·2, 가로 회전 확인 |
| [31개 로컬 WSS 연결](sockets/README.md) | 교사 1명과 학생 30명, 동시 대결 15건·결선 4건, 리플레이 15건 검증. 별도 기본 수업 재검사에서 343건 응답, 43경기 정산, 재생 60건 |
| [오디오 Chromium](audio/chromium.json) · [WebKit](audio/webkit.json) | 두 엔진에서 MP3 정지·이어 재생 및 음소거 확인. Chromium 효과음 7종과 음성 수 제한 통과. Windows WebKit은 AudioContext 미지원으로 합성 효과음 출력 NOT RUN |
| [v3.7](replays/legacy-3.7.0.json) · [v3.8](replays/legacy-3.8.0.json) | 과거 소스에서 생성한 리비전 8의 실제 기록을 현재 코덱으로 각각 61프레임 복원하고 원본과 대조. 운영 보관본 접근 없음 |
| [v3.9 기록](replays/index.json) | 동일 빌드·시드의 7개 전체 경기에서 틱별 이벤트·최종 결과 대조 및 프레임 압축 왕복 검사. 원본은 replays 폴더에 보관 |
| 형상 검사 | git diff --check 통과. PR의 GitHub Actions 실행 상태는 PR Checks에서 별도 확인 |

수업 검사는 교사와 학생 두 명을 실제 브라우저로 연결하고 나머지 인원은 별도 소켓으로 참가시켰다. 고레벨 전투와 성장 화면은 반복 가능한 프리셋을 사용했다. 실제 강화 확률을 우회하는 경로는 제품 서버에 추가하지 않았다. 성장 화면은 360×800, 390×844, 844×390, 1024×768, 1366×768, 1920×1080에서 확인했다.

## 장면별 확인

실제 리플레이의 해당 시점부터 제품 ArenaView를 재생해 480×548, 30fps, 무음 WebM으로 각각 5초를 기록했다. [인코딩·재생 결과](clips/clips.json)에서 시드와 틱을 확인할 수 있다.

| 난투 | 태극 | 레일 | 폭탄 | 일격 | 풍선 | 투신 |
|---|---|---|---|---|---|---|
| [연타](clips/sig_brawler.webm) | [반격](clips/sig_taichi.webm) | [충각](clips/sig_rail.webm) | [도화](clips/sig_bomb.webm) | [직격](clips/sig_one_punch.webm) | [탄성](clips/sig_balloon.webm) | [던지기](clips/sig_warlord.webm) |

[기존 공 변경 전](art/before.png) · [변경 후](art/after.png) · [32·48·64px](art/stages.png) · [PC 16종 선택](growth/chromium-1366-roster.png) · [PC 초월](growth/chromium-1366-ultimate.png) · [교사 4경기](duel/chromium-30-league/four-live.png) · [수동 중계 후 복귀](duel/chromium-30-league/reload-pinned.png)

| 360px 선택 | 전직 직전 | Lv.21 | Lv.22 |
|---|---|---|---|
| ![선택](growth/chromium-360-roster.png) | ![제안](growth/chromium-360-offer.png) | ![21](growth/chromium-360-21.png) | ![22](growth/chromium-360-22.png) |

## 실패 이력과 한계

1. 기존 v3.8 전용 검사 수·표시 기대값을 현 계약과 분리했다. 좁은 화면의 선택판은 4열로 고쳤다. 브라우저 검사 중 회전 직후 크기와 지연 중계 시계를 읽는 시점의 오류는 검사 코드를 고쳐 재실행했다.
2. 병렬 계산 중 처음 실행한 30인 수업 검사에서 관전 명령이 15초를 초과했다. 재실행은 통과했다. 고레벨 전환도 부하에 따라 10.63초까지 걸렸다. 다른 검사를 종료한 뒤 수동 4ms, 자동 24ms가 나왔지만 전환별 1회 표본이다. 부하가 클 때의 지연 위험은 남는다.
3. 신규 대 기존 승률은 0.189%다. 기존 공을 약화하거나 자동 유도·무접촉 피해를 추가하지 않았다. 이대로 정식 수업에 사용하는 것은 권장하지 않는다.
4. **NOT RUN** 실제 단말 30대, 실물 Safari·Android, 학교 무선망, 장시간 수업, 운영 AWS·공개 Pages 연결, 운영 기록 복구, 물리 스피커 청취 및 WebKit 합성 효과음 출력. 30인 실제 브라우저 결선은 2라운드까지, 이후 전체 대진과 시상은 서버 테스트로 검증했다. 공개 서버와 배포 설정은 변경하지 않았다.

## 재현

Node 24.24.0과 npm 10.9.4로 저장소의 추적 소스와 이번 작업 파일을 별도 폴더로 복사해 실행했다. 원본 대조용 과거 체크아웃이 node --test의 자동 검색 대상에 섞이지 않게 했다. Pages 형태의 추가 빌드는 BALLFORGE_PAGES_BUILD=1 및 기존 BALLFORGE_WS_URL로 실행했으며 게시하지 않았다. 브라우저 검사에는 Playwright와 해당 엔진, 보안 소켓 검사에는 OpenSSL이 필요하다. `V38_ROOT`와 `V37_ROOT`는 각각 해당 버전의 소스 경로다.

```sh
npm ci --ignore-scripts
npm run build
npm test > test-results.txt
node tools/audit-abilities-v39.mjs test-results.txt
node tools/impact-replays-v39.mjs docs/evidence-v3.9.0/replays "$V38_ROOT" "$V37_ROOT"
node tools/impact-clips-v39.mjs
node tools/growth-browser-v39.mjs chromium
node tools/growth-browser-v39.mjs webkit
node tools/impact-audio-v39.mjs chromium
node tools/impact-audio-v39.mjs webkit
node tools/impact-wire-v39.mjs
git diff --check
```

전투 시뮬레이션과 수업 재현 절차는 [밸런스](balance/README.md), [브라우저](duel/README.md), [소켓](sockets/README.md)에 나눠 두었다. 지연을 비교할 때는 대량 시뮬레이션과 브라우저 검사를 동시에 실행하지 않는다.
