# S5 브라우저와 로컬 학생 화면

| 검사 | [Chromium 157](chromium.json) | [WebKit 18.4](webkit.json) |
| --- | --- | --- |
| 수업 참가 → 보호 강화 → C 확정 → 수락 → 출전 | 통과 | 통과 |
| Lv.20 초월 버튼 3개 × 화면 6개 | 가로 넘침 0px | 가로 넘침 0px |
| 일반·저사양 화면에서 아머와 실제 판정 일치 | 334/334 프레임 | 334/334 프레임 |
| 보호 구간당 1회 방호음 요청 | 8/8 | 8/8 |
| Web Audio 중복 방지·음소거·해제 | 통과 | **NOT RUN** |

## 실시간 학생 흐름

임시 포트의 로컬 서버에서 교사와 레일볼 학생은 소켓 클라이언트로, 기본볼 학생은 실제 브라우저로 접속했다. 재현을 위해 초기 기본볼 Lv.19와 레일볼 Lv.20을 넣고 강화 성공 및 히든 미당첨 난수 2개를 고정했다. 브라우저에서 보호 강화 버튼을 누르고 결과를 확인한 뒤 초월 C를 선택했다. 서버에서 강화권 8장 차감, 도전 수락 전 경기 0건, 수락 후 기본볼 Lv.20의 상시 저지불가와 최대 HP 916.85601을 확인했다. 브라우저에는 최대 HP가 917로 표시됐다.

360×800, 390×844, 844×390, 1024×768, 1366×768, 1920×1080에서 스크롤 후 버튼 전체와 중앙 터치 위치를 검사했다. 도감과 초월 A/B/C의 피해 수용·밀림 방지 설명도 확인했다.

| 화면 | Chromium | WebKit |
| --- | --- | --- |
| 기본볼 도감 | [도감](chromium-guide.png) | [도감](webkit-guide.png) |
| 초월 선택 | [360](chromium-student-360.png) · [1366](chromium-student-1366.png) | [360](webkit-student-360.png) · [1366](webkit-student-1366.png) |
| 학생 출전 | [390](chromium-duel-390.png) | [390](webkit-duel-390.png) |
| 저사양 표시 | [레일](chromium-360-sig_rail.png) | [레일](webkit-360-sig_rail.png) |

## 실제 엔진 프레임의 별도 재생 검사

시드 39389, 양쪽 Lv.20, 증강 순환 abc, 각성 B, 초월 A로 각 직업과 기본볼의 경기를 실행했다. 서버 스냅샷을 6틱 간격으로 실제 ArenaView에 전달했다. 재생 시계는 17ms씩 전진시켰고 360px에서는 저사양·모션 감소를 켰다. 그리기마다 기본볼 은백색 림 1개, 상대 림은 해당 틱의 보호 상태일 때만 1개인지 검사했다. 원본 프레임 변형, 이미지 실패, 미등록 공격 표시가 없었다. 이 검사는 프레임 간 상태 보간을 다루며 실기기 FPS를 측정하지 않았다.

| 경기 캡처 | 첫 보호 틱 | 해제 틱 (미포함) |
| --- | ---: | ---: |
| [난투](chromium-1366-sig_brawler.png) | 55 | 60 |
| [일격](chromium-1366-sig_one_punch.png) | 580 | 588 |
| [태극](chromium-1366-sig_taichi.png) | 76 | 84 |
| [레일](chromium-1366-sig_rail.png) | 22 | 57 |

## 발견 및 재검증

- 로컬 서버 허용 목록 누락으로 첫 검사에서 클라이언트 모듈 5개가 HTTP 404를 반환했다. 직접·간접으로 참조하는 12개 파일을 개별 허용한 뒤 모듈 그래프와 비공개 경로 차단 회귀 검사를 통과했다.
- Chromium은 동일 방호 이벤트 2회 입력 시 음성 1개와 합성 노드 2개를 시작했다. 음소거 후 재생 횟수가 늘지 않았고 해제 후 남은 노드는 0개였다.
- Windows용 WebKit에서 첫 음향 검사의 합성 노드가 0개였다. 실제 클릭과 터치에서 `AudioContext`와 `webkitAudioContext`가 모두 없음을 확인했다. 두 번째 실행에서는 해당 항목을 **NOT RUN**으로 기록하고 이벤트와 시각 검사를 끝까지 수행했다. JSON의 `passed`는 실행한 검사만 집계한다.
- 실제 단말, 스피커 청취, 운영망 접속은 **NOT RUN**이다. 이 도구의 통신은 로컬 WS로 한정했다.

## 재현

외부에 설치한 Playwright의 진입점 경로를 `PLAYWRIGHT_MODULE`에, 브라우저 경로를 `PLAYWRIGHT_BROWSERS_PATH`에 지정한다. 시스템 Chrome은 `CHROME_PATH`로 선택할 수 있다.

```sh
node --test --test-concurrency=1 tests/v393-static.test.js tests/v393-armor-ui.test.js
node tools/armor-browser-v393.mjs chromium
node tools/armor-browser-v393.mjs webkit
```
