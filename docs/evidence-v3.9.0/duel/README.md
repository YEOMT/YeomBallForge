# v3.9.0 수업·도전·중계 브라우저 회귀

코드 `9cbdbb3`의 정적 빌드와 로컬 TLS·WSS 서버에 실제 교사 브라우저 한 개, 학생 브라우저 두 개를 연결했다. 나머지 학생은 같은 WebSocket 서버에 접속한 별도의 테스트 클라이언트다. 검사 전용 비밀번호와 인증서를 메모리에서 생성했다. 명단은 검증용 가명이다.

| 검사 | WebKit 18.4 · 15명 | Chromium 157.0.8103.81 · 30명 |
|---|---|---|
| 기록 | [전체 JSON](webkit-15-league/report.json) | [전체 JSON](chromium-30-league/report.json) |
| 도전장 | [390×844](webkit-15-league/invite-390.png) · [가로](webkit-15-league/invite-landscape.png) | [360×800](chromium-30-league/invite-360.png) |
| 전투·결선 | [동의 뒤 전투](webkit-15-league/duel-390.png) | [32강 발표](chromium-30-league/intro-30.png) · [동시 4경기](chromium-30-league/four-live.png) |
| 중계·복귀 | [결승 발표](webkit-15-league/final-tree.png) · [시상](webkit-15-league/awards.png) · [수동 중계 KO](webkit-15-league/hold.png) | [수동 선택](chromium-30-league/manual-2.png) · [새로고침](chromium-30-league/reload-pinned.png) · [가로](chromium-30-league/landscape-cup.png) · [자동 중계](chromium-30-league/auto.png) |

두 실행 모두 검사를 통과했다. 브라우저 오류, HTTP 실패, 콘솔 경고는 각각 0건이었다. Chromium에서 대진표 복귀를 확인했을 때 선택 경기의 종료 후 서버 시계로 4,609ms가 지났다.

## 실제 확인 범위

- 교사가 퀴즈와 강화를 조기 마감했다. 관전 및 카드 너비 검사용으로 참가자의 첫 슬롯을 Lv.17~20 프리셋으로 설정했다. 30명 실행에는 24종 전부가 포함됐다. 이 경로에서 해당 레벨까지 직접 강화한 것은 아니다.
- 퀴즈 탭에서 초대장을 열고 Tab과 Esc로 거절한 뒤 원래 탭으로 포커스가 돌아왔다. 반대 방향 도전에서 Enter로 수락했다. 수락 전 생성된 경기 0개, 수락 후 3초 카운트다운과 도전 1경기, 정산 1회, 승리 수 증가 합계 1을 확인했다.
- 교사 화면에서 라운드 안내 중 일시정지와 재개, 부전승 배치, 동시 4경기 중 두 번째 채널 고정, 분할 보기, 교사·학생 새로고침 후 복귀, 종료 프레임과 대진표 복귀, 2라운드 자동 중계를 검사했다. Chromium에서는 백그라운드 동결과 복구도 확인했다. WebKit에서는 결선 14경기를 모두 치르고 브라켓 우승자와 교사·학생 두 명의 시상 결과가 일치했다. Chromium은 2라운드 중계까지 진행했다.
- 실시간으로 수신한 초대·대진 패킷을 화면 구성 요소에 다시 입력했다. 360×800, 390×844, 844×390, 1024×768, 1366×768, 1920×1080의 DPR 1·2에서 버튼과 창 경계, 카드 겹침, 마지막 열 접근, DOM 재사용, 가로 넘침을 확인했다. 브라우저마다 12개 조건을 검사했다. 학생 화면에는 저사양·동작 줄이기·음소거 설정을 사용했다.

## 재검증 기록

- 첫 WebKit 실행은 교사 화면을 읽었을 때 네 경기 중 하나가 이미 종료되어 3개 채널이 남았다. 새 실행에서는 같은 기준으로 4개 동시 채널을 확인했다.
- 다음 실행은 학생 브라우저를 844×390으로 회전한 직후 이전 세로 캔버스 하단값 670px를 읽었다. 같은 시점에 저장한 화면은 386px에서 끝났다. 검사 도구에서 실제 캔버스가 화면에 들어올 때까지 최대 5초 기다린 뒤 기존 경계 검사와 촬영을 수행하도록 수정했다. 게임 타이머와 UI는 그대로 두었다. WebKit 재실행에서는 해당 하단값이 385px였다.
- 첫 Chromium 검사는 지연 중계에서 KO 프레임을 받고 900ms 더 기다리는 사이 서버의 수동 중계 유지 시간이 끝났다. 승리 화면을 확인한 뒤, 검사 도구에서 서버의 KO 확정 시점에 교사 선택 상태를 먼저 확인하고 브라우저의 WebSocket 최종 패킷과 서버의 4.5초 이상 유지 경과를 각각 측정하도록 바꿨다. WebKit 기록은 이 조정 전에 수집했다. Chromium 재실행에서는 종료 패킷을 받은 즉시 촬영한 그림에 지연 중계의 직전 프레임이 들어왔다. KO 화면은 WebKit 캡처로 확인할 수 있다.
- **NOT RUN** 학교 Wi-Fi와 실제 단말 30대, 실물 Safari·Android, 운영 AWS와 공개 Pages 연결, 실제 60분 수업.

## 재현

Playwright와 OpenSSL, Git을 사용할 수 있는 환경에서 프로젝트 최상위 경로에서 실행한다. 검사별 로컬 서버 주소를 사용하는 정적 클라이언트를 매번 다시 빌드하므로 두 명령을 순서대로 실행한다.

```sh
node tools/duel-browser-v38.mjs webkit 15 --through-final --matrix --out artifacts/v390/duel
node tools/duel-browser-v38.mjs chromium 30 --matrix --out artifacts/v390/duel
```
