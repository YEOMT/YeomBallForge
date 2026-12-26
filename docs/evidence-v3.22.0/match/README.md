# v3.22.0 · 도전과 결과 화면 검증

Chrome 159와 Playwright의 독립 브라우저 세션을 로컬 교실 서버에 연결했다. 각 시나리오에서 교사는 로컬 화면을 열었고 학생은 로컬 화면과 `dist`의 `/YeomBallForge/` 경로를 각각 사용했다. 단일 장치에서 390×844, 768×1024, 844×390, 1366×768 CSS 픽셀로 전환했다. 실제 휴대폰이나 외부 사이트에 접속하지 않았다.

| 항목 | 로컬 앱 | Pages 경로 |
| --- | --- | --- |
| 도전 전 | [달동볼](local-challenge-390.png) | [우화볼](dist-challenge-390.png) |
| 수락 전 | 발신자 | [초대창](dist-invite-844.png) |
| 개인 결과 | [달동볼](local-solo-result-768.png) | [우화볼](dist-solo-result-390.png) |
| 듀오 대기 | [불에서 두 상대를 비교](local-duo-390.png) | [물에서 두 상대를 비교](dist-duo-844.png) |
| 듀오 결과 | [두 상대의 다른 보정](local-duo-result-390.png) | [둘 다 기본 데미지](dist-duo-result-1366.png) |

[검증 결과와 각 화면에 표시한 문구](report.json)는 같은 게임에서 캡처한 36장이다. 페이지 오류, 깨진 이미지, 가로 넘침과 상성 문구 잘림을 검사했다. 출전 공은 테스트 환경에서 Lv.20 프리셋으로 고정했다. 두 학생의 직접 도전과 교사 편성 듀오의 수락은 UI와 실제 WebSocket으로 진행했다. 개인전은 수락 전, 듀오전은 3/4 수락 시 경기 미시작을 확인했다. 실시간 전장에는 상성 문구가 표시되지 않았다. 결과의 상성은 경기 종료 시 서버에 기록한 속성으로만 계산한다.

촬영 중 대기 시간에는 시험 서버 시계가 실제 시간의 1/8 속도로 흐른다. 경기 진행 중에는 서버 시계를 앞당겼다. 브라우저 내 모의 응답으로 Pages HTML을 공급한 첫 시도는 Chromium의 로컬 네트워크 접근 검사에 걸렸다. 이후 같은 로컬 HTTP 서버에 `dist` 하위 경로를 연결하고 그 응답의 수업 주소만 `/ws`로 설정해 검증했다. 브라우저 보안 정책이나 운영 서버 설정은 바꾸지 않았다.

## 재현

Node 24와 Playwright를 사용했다. 외부 Playwright를 쓰면 `PLAYWRIGHT_MODULE`을 그 패키지의 `index.mjs`로 지정하고, 필요 시 `CHROME_PATH`로 Chrome 실행 파일을 지정한다. WebSocket과 수업 진행은 이 도구가 시작한 로컬 게임 서버에서만 동작한다.

```sh
npm run build
node tools/match322.mjs
node --test --test-concurrency=1 tests/match322.test.js tests/battle-awards319.test.js tests/duel-consent-v38.test.js tests/finals316.test.js tests/cup-v313.test.js
```

위 표적 테스트 43건이 통과했다. 구버전 결과는 속성이 없는 데미지 바에 현재 클래스의 상성 문구를 덧붙이지 않도록 검사한다.
