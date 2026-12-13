# 교사 운영과 토너먼트 브라우저 검증

Windows에서 Node.js 24.24.0과 Playwright Chromium 134.0.6998.35로 실행했다. 테스트마다 127.0.0.1의 임시 포트와 임의 비밀번호를 사용했다. 참가자 이름은 예시이며 보고서에 인증 토큰, 문제 지문, 정답 목록을 저장하지 않는다.

## 재현

프로젝트 루트에서 의존성을 준비한다. 별도 Playwright 설치를 쓰면 `PLAYWRIGHT_MODULE`에 해당 모듈의 index.mjs 경로를, 필요하면 `PLAYWRIGHT_BROWSERS_PATH`에 Chromium 설치 폴더를 지정한다. 이전 버전과 비교할 때는 변경 전 v3.3.0 소스 트리를 `artifacts/v331-base`에 준비하거나 `V331_BASE`로 지정한다.

```sh
node tools/clear-teacher-browser.mjs --before
node tools/clear-teacher-browser.mjs --before --tournament=2
node tools/clear-teacher-browser.mjs
node tools/clear-teacher-browser.mjs --tournament=2
node tools/clear-teacher-browser.mjs --tournament=7
```

이전 버전의 PASS는 관찰과 재현이 끝났다는 뜻이다. 새 버전은 표시 위치, 유효 터치, 수업 전환, 화면 넘침 및 시상 결과를 검사한다. 최종 시나리오 3개와 비교 시나리오 2개가 통과했다. 다른 부하 시험과 동시에 실행하면 화면 전환 대기 시간이 길어질 수 있다. 최초 검증 때는 브라우저 대기 시간 초과가 있었고, Lv.2 성공을 가정했던 검증 코드는 강화 실패 시 실제로 다시 시도하도록 고쳤다.

## 교사 첫 화면

각 인원에서 1280×720과 1920×1080으로 전환해 버튼 중앙과 네 모서리 안쪽을 `elementFromPoint`로 확인했다. 다음 표는 1280×720에서 스크롤하지 않았을 때 진행 버튼 위쪽 경계의 Y 좌표다.

| 학생 수 | 단계 | v3.3.0 | v3.3.1 | 유효 지점 |
|---|---|---:|---:|---:|
| 25명 | 문제 | 1461 | 61 | 0/5 → 5/5 |
| 25명 | 첫 강화 | 1484 | 61 | 0/5 → 5/5 |
| 30명 | 문제 | 1547 | 61 | 0/5 → 5/5 |
| 30명 | 첫 강화 | 1570 | 61 | 0/5 → 5/5 |

- [변경 전 측정값](teacher/before/report.json)과 [변경 후 측정값](teacher/report.json)을 비교했다. 두 해상도에서 측정한 38개 버튼의 높이는 44px였고 190개 지점이 모두 해당 버튼에 닿았다. 보고서의 controls.height는 버튼의 높이다.
- 교사 1명과 25명 또는 30명의 WebSocket 참가자를 연결했다. 13명이 첫 문항에 응답했고, 교사는 개인별 정답 수가 접힌 상태에서 조기 진행을 취소한 뒤 다시 확정했다. 문제와 첫 강화, 자유시간, 정리 및 결과 단계에서 상단 조작을 확인했다.
- 첫 판은 출전자가 없을 때 우승자를 만들지 않는지 검사했다. 두 번째 판에는 재현용 Lv.16 빌드 4개를 넣어 2경기를 동시에 진행했다. 교사가 두 경기를 번갈아 선택하고 잠시 멈춘 동안 경기 틱과 선택이 유지됐다. 수업 종료 후 유효한 4명만 시상하고, 새로고침한 교사의 순서가 같았다. 최근 경기 원본을 재생하고 방 닫기를 취소한 뒤 같은 방으로 돌아갔다.

| 장면 | 이전 | 변경 후 |
|---|---|---|
| 25명 로비 | [기존](teacher/before/lobby-25-1280.png) | [상단 게임 시작](teacher/lobby-25-1280.png) |
| 문제 | [기존](teacher/before/quiz-25-1280.png) | [학급 응답과 남은 시간](teacher/quiz-25-1280.png) |
| 첫 강화 | [기존](teacher/before/forge-25-1280.png) | [준비와 선택 인원](teacher/forge-25-1280.png) |
| 자유시간 | [기존](teacher/before/active-25-1280.png) | [경기 대기](teacher/active-25-1280.png) · [2경기 중계](teacher/live-25-1280.png) · [30명 중계](teacher/live-30-1920.png) |
| 종료 | [기존](teacher/before/results-25-1280.png) | [출전자 없음](teacher/results-25-1280.png) · [유효자 4명](teacher/awards-30-1280.png) |

## 토너먼트

- [2인 기록](tournament/2/report.json)에서 교사와 두 학생은 독립 브라우저 세션을 썼다. 교사 참가 QR 이미지의 디코딩, 주소와 방 코드 일치, 참가 링크에서 이름만 기입해 입장, 사용자 문제은행 1문항 업로드 후 기본 50문항 복구를 확인했다. 모두 실제 문항에 응답하고 강화권을 소비해 Lv.2를 만들었다. 한 학생의 직업 결정을 조기 마감 뒤 5초 선택 구간에서 확정했다. 두 공 모두 대진과 일치했고 학생은 자기 경기만 수신했다.
- [기존 응원 기록](tournament/2/before/report.json)에는 서버 접수 뒤 교사·송신자·다른 학생의 응원 표시 횟수가 0·0·0이었다. 변경 후 같은 ID의 화면 추가 횟수는 1·1·1이었다. 멈춘 동안 응원 버튼이 비활성화되고 기존 응원이 만료되는 것을 확인했다. [기존 중계](tournament/2/before/cheer-1280.png), [교사 중계](tournament/2/cheer-1280.png), [학생 화면](tournament/2/battle-390.png)을 비교할 수 있다.
- [7인 기록](tournament/7/report.json)은 두 학생과 별도 소켓 5명으로 진행했다. 추가 5명에게는 재현용 고레벨 빌드를 사용했다. 부전승 1명, 동시 3경기, 수동 중계 전환, 일시정지 중 학생 재접속, 탈락자의 중계 HP와 응원, 결승 및 총 6경기 정산을 확인했다. 결과에서 학생을 다시 연결하고 같은 방에서 새 판을 열었다.
- [대진 360×800](tournament/7/draw-360.png), [대진 844×390](tournament/7/draw-844.png), [중계 1280×720](tournament/7/cheer-1280.png), [탈락 후](tournament/7/spectator-390.png), [결승](tournament/7/final-1280.png), [교사 시상](tournament/7/award-1280.png), [학생 최종 결과](tournament/7/award-390.png)에서 화면 구성을 확인할 수 있다.

## 검증 범위

이 도구의 25·30명 검사는 교사 브라우저와 접속자 수, 실제 경기 전환에 초점을 뒀다. 동시에 12·15쌍을 편성하는 별도 부하 실험과 구분한다. 실제 휴대폰 QR 스캔, 공개 서버, 교실 무선망, 물리 기기 30대로 진행하는 수업은 NOT RUN이다.
