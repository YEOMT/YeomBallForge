# v3.9.1 수업 · 도전 · 결선 브라우저 검사

기준 코드는 `90c9bcf`다. 로컬 정적 빌드와 TLS·WSS 서버는 매번 루프백의 임시 포트를 사용했다. 임시 인증서와 교사 비밀번호를 메모리에서 생성했다. 교사 1명과 학생 2명은 분리한 브라우저 세션으로, 나머지 학생 13명 또는 28명은 별도 WebSocket 클라이언트로 접속했다. 학생 명단은 가명이다.

| 검사 | WebKit 18.4 · 학생 15명 | Chromium 157.0.8103.81 · 학생 30명 |
|---|---|---|
| 기록 | [전체 JSON](webkit-15-league/report.json) | [전체 JSON](chromium-30-league/report.json) |
| 도전장 | [390×844](webkit-15-league/invite-390.png) · [가로](webkit-15-league/invite-landscape.png) | [360×800](chromium-30-league/invite-360.png) |
| 승인 후 | [학생 전투](webkit-15-league/duel-390.png) | [3초 준비](chromium-30-league/countdown-360.png) |
| 결선 | [첫 중계](webkit-15-league/four-live.png) · [결승 결과](webkit-15-league/final-tree.png) · [시상](webkit-15-league/awards.png) | [32강 발표](chromium-30-league/intro-30.png) · [첫 중계](chromium-30-league/four-live.png) · [학생 가로 화면](chromium-30-league/landscape-cup.png) |
| 수동 채널 | 두 번째 카드, 16강 제3경기 | [두 번째 카드](chromium-30-league/manual-2.png), 32강 제3경기 |
| 선택 경기 종료 후 대진표 복귀 확인 | [KO 장면](webkit-15-league/hold.png) · 4,505ms | [새로고침 후 선택 유지](chromium-30-league/reload-pinned.png) · 4,510ms |
| 다음 라운드 | 14경기 완주, 우승자 3개 화면 일치 | [자동 중계](chromium-30-league/auto.png), 학생 백그라운드 복귀 |
| 화면 확인 | 12조건, 오류·경고 0건 | 12조건, 오류·경고 0건 |

## 검증 범위

- 교사가 퀴즈와 강화 단계를 조기 종료했다. 고레벨 대전과 카드 폭을 점검하려고 첫 슬롯을 Lv.17~20의 검사용 빌드로 설정했다. 학생 30명 실행에는 직업 24종이 모두 포함됐다. 이 과정에서 실제 강화로 그 레벨까지 키우지는 않았다.
- 문제 화면에서 받은 도전장을 Tab과 Esc로 거절한 뒤 문제 탭으로 포커스가 돌아왔다. 반대 방향으로 보낸 도전장을 Enter로 수락했다. 수락 전 경기 0건, 수락 후 준비 3초와 대결 1건, 정산 1회, 전체 학생의 승리 수 합계 1을 확인했다.
- 첫 라운드에 부전승 1명과 2명을 각각 확인했다. 동시 진행 4경기를 서버의 활성 경기, 교사의 수신 패킷, 화면의 중계 버튼에서 각각 검사했다. 교사가 수동으로 선택한 경기의 분할 보기, 일시정지와 재개, 교사·학생 재접속, 마지막 프레임 수신, 서버 시계로 최소 4.5초 유지 후 대진표 복귀와 자동 중계를 확인했다.
- 학생 브라우저에 저사양·동작 줄이기·음소거 설정을 적용했다. 실제 받은 초대 및 브라켓 패킷을 화면 구성 요소에 다시 입력해 360×800, 390×844, 844×390, 1024×768, 1366×768, 1920×1080 각각 DPR 1·2에서 버튼 경계, 카드 겹침, 마지막 열 접근, DOM 재사용과 가로 넘침을 확인했다.

## 실패와 재검사

1. 첫 WebKit 실행에서 [채널 수 검사](attempts/webkit-channels.json)가 4개를 기대했지만 조회 시점에는 3개였다. [실패 당시 화면](attempts/webkit-channels.png)에 첫 4경기 중 1경기는 완료, 3경기는 진행 중으로 표시됐다.
2. 두 번째 WebKit 검사에서는 가용 메모리가 0.874GiB까지 떨어졌다. 초대 화면 촬영 후 키보드 검사에서 [거절 버튼 대신 문제 탭에 포커스](attempts/webkit-focus.json)가 있었다. [당시 초대 창은 닫혀 있었다](attempts/webkit-focus.png). 초대 유효 시간은 15초다. 첫 초대 캡처부터 실패한 학생 화면을 저장하기까지 약 17초가 걸렸으나 초대 만료 시각 자체는 계측하지 않았다.
3. 검사 도구만 수정했다. 초대 단계의 교사·학생 세 화면의 순차 촬영을 병렬로 바꿨고, 중계 검사는 서버·수신 패킷·화면에서 실제 4경기가 진행된 순간을 확인한 뒤 캡처 완료를 기다리지 않고 두 번째 카드의 경기 ID를 직접 선택했다. 제품의 시간, 승패, 화면은 바꾸지 않았다.
4. WebKit 세 번째 실행과 Chromium 첫 실행에서 통과했다. Chromium은 2라운드 자동 중계까지 진행했다. 30명 브라우저 결승·시상은 이 검사에서 **NOT RUN**이다.

1366×768 교사 화면에서 32강 발표 시 16개 경기가 한 화면에 표시된다. 중계 버튼 4개가 나타나는 진행 화면에서는 하단 두 행을 모두 보려면 대진표 안에서 세로 스크롤이 필요하다.

실제 장치 30대, 학교 Wi-Fi, 실물 Safari·Android, 운영 AWS·공개 Pages 및 장시간 수업은 **NOT RUN**이다.

## 재현

Playwright와 해당 브라우저, OpenSSL, Git이 설치된 환경에서 아래 명령을 순차적으로 실행한다. 두 실행이 같은 dist 경로를 다시 빌드한다.

```sh
node tools/duel-browser-v38.mjs webkit 15 --through-final --matrix --out artifacts/v391/duel-observed
node tools/duel-browser-v38.mjs chromium 30 --matrix --out artifacts/v391/duel-observed
```
