# DS BALL FORGE v3.6.0 · IMPACT

[17종 전후 비교](visual/roster.webm) · [효과음과 충돌](visual/sound.webm) · [결정타 0.25배속](visual/slow.webm) · [화면·시드·영상 재현](visual/README.md) · [전체 대진](balance.md) · [Lv.20](high.md) · [수업 검사](classroom.md)

## 검토 요약

[PR #19](https://github.com/YEOMT/YeomBallForge/pull/19)는 착수 시 이미 병합됐다. [main 1e32f1e](https://github.com/YEOMT/YeomBallForge/commit/1e32f1ea1235e932f015a006c9cd825ba2ee204c)와 첨부 기준 `cb11f45`의 차이는 3.5 검증 자료뿐이다. 3.5의 불꽃 C 피해와 폭 25, 소환 C 피해 68, 교실 복구·랭킹·강화 경제 및 원본 그림·장착 파츠를 유지했다. 버전은 3.6.0, 전투 규칙 리비전은 7이다. 프로토콜 6과 `signature-economy-v3.4.0`은 그대로다. 구버전 접속은 기존 호환성 검사에서 차단하고 과거 리플레이는 저장된 좌표와 버전으로 읽는다.

| 항목 | 결정과 확인 방법 |
|---|---|
| 전장 | 현행 시그니처 1대1만 244×244, 중심 122. 반지름 17, 속도 상한 425 및 스킬 유도는 유지했다. |
| 자연 반사 | 새 몸통 접촉 없이 300틱이 지난 뒤 한 번에 한 공만 최대 5° 보정한다. 재보정에도 공통 300틱이 필요하다. 일반 벽 반사 피해는 0이다. |
| 철퇴 | 0.018 후보에서 두 묶음 모두 3%p 넘게 하락해 0.020을 채택했다. 1,280경기에서 기준판 510승, 후보 449승, 채택안 483승이다. 고정 시드에서 약세가 남는다. |
| 추가 반발 | 강도 0.60 이상이고 실제로 피해를 입은 쪽의 법선 속도 변화가 15% 이상 클 때 바깥 속도의 최대 8%, 초당 +24 이하로 한 번 보강한다. 가드·강한 기술·이동 중첩·KO 등은 제외한다. 이 힘이 추가 피해 자격을 만들지 않는다. |
| 피해 | 첫 타부터 9틱 이내의 같은 연타만 합친다. 반사·치명·결정타·지속 피해·벽꿍은 분리한다. 합계 0.5 미만은 숨긴 채 누적하며, 정산값은 그대로 둔다. 반복 피해 감산은 적용하지 않았다. |
| 종료 | 화면에서 처리하지 못한 부분만 최대 약 200ms 안에 따라간다. 1.5초 마무리와 3초 승자 유지 시간에 포함한다. 서버 결과는 즉시 수신하고 관전 중이던 동일 경기의 남은 시간만 넘긴다. |
| 화면·소리 | 남색 바닥과 여백, 파란 HP·빨간 잔량을 사용한다. 실제 충돌 한 쌍에 충격음과 정지를 한 번 주고, 첫 벽이나 실제 벽꿍의 위치를 구분한다. 강타 때 장식만 낮추고 유효 경계·예고는 보존한다. |
| 전송 | 12틱 이내의 선택적 접점만 담는다. 각 소켓에 정상 전송한 이후의 접점만 다시 보낸다. 대기 중인 학생의 대진표와 초 단위 카운트·중계 HP가 그대로면 반복 패킷을 줄인다. 전체 상태, 정산과 개별 경기 전달은 별도로 유지한다. |

### 변경 파일 안내

- [경기 엔진](../../packages/sim/arena.js)과 [리플레이 검증](../../packages/replay/frame-codec.js), [소켓 전송](../../apps/server/index.js)에서 판정과 접점 기록을 분리했다.
- [전장](../../public/arena-floor.js), [충돌 추적](../../public/impact-track.js), [충격 표시](../../public/impact-render.js), [음향](../../public/game-audio.js), [피해 표시](../../public/clarity-feed.js)는 같은 판정과 접촉 위치를 사용한다.
- [경기 화면](../../public/arena.js), [표시 시계](../../public/presentation.js), [마무리](../../public/end-presentation.js), [세션](../../public/session.js)에서 마지막 타격과 결과 화면 사이의 순서를 관리한다.

## 전후 실측

첨부된 v3.5 실험을 4,080경기 재실행했다. 대진별 CSV 10개, [요약](probe-summary.csv), [직업별 자료](probe-classes.csv)와 [종료 시계](probe-clock.json)가 첨부 결과와 일치했다. 기존 시계의 즉시 초기화 모의 실험은 510.68틱에서 519틱으로 넘어가며 514틱을 누락했다.

아래는 제품 엔진 실측이다. 동일 레벨·빌드·시드로 좌우를 바꿔 5,440경기씩 대응시켰다. 같은 시드의 좌우 두 판은 한 쌍으로 해석한다. 각 최종 묶음은 회전 변경이 적용되지 않는 4,800경기와 최종 0.020으로 실행한 철퇴 대진 640경기를 결합했다. [대진별 출처 및 독립 실험](balance.md)에 세부 수치와 한계를 기록했다.

| 시드 | 평균 시간(초) | 몸통 접촉/분 | 빠른 접촉/분 | 8초 공백 경기 | 무접촉 종료 | KO |
|---|---:|---:|---:|---:|---:|---:|
| 고정 | 15.314 → 15.596 | 19.14 → 18.70 | 9.47 → 9.13 | 1,330 → 1,388 | 44 → 36 | 5,277 → 5,296 |
| 신규 | 15.342 → 15.527 | 19.17 → 18.86 | 9.37 → 9.23 | 1,226 → 1,313 | 36 → 35 | 5,277 → 5,292 |

두 묶음의 전체 수치는 검토선 안에 있다. 긴 공백은 양쪽 모두 늘었다. 고정 시드에서 Lv.9 빠른 충돌 빈도 −6.4%, 철퇴 승률 −7.19%p였다. 새 시드의 철퇴는 +2.97%p였다. 별도의 [Lv.20 재검사](high.md)에서 프리즘 승률은 세 묶음 모두 3%p 넘게 하락했다. 동일 프리즘 빌드를 추가 384경기로 대조하니 134승에서 131승으로 0.78%p 하락했다. 242 통합안은 기존·추가 묶음에서 각각 148승·137승이었다. 전체 직업과 접촉 빈도까지 242가 유리하다고 볼 근거는 부족해 전장 244를 유지했다. 특정 반복 장판의 피해를 조정하지 않았다.

## 검사와 재현

Windows, Node.js 24.24.0에서 병합본의 고정 복사본과 최종 제품 커밋 `edc2c5a`의 독립 복사본을 사용했다. `npm ci`와 CI의 `npm ci --ignore-scripts`, `npm run build` 및 `npm test`를 실행했다. 연습 빌드와 테스트용 주소 `wss://class.invalid/ws`를 사용한 Pages 빌드가 모두 통과했다. 이 주소로 접속하거나 배포하지 않았다. 실제 브라우저는 루프백 TLS 서버에 연결했다.

| 검사 | 결과 |
|---|---|
| 기존 3.5 | 1,079건 통과 |
| 최종 3.6 | 1,104건 통과, 실패 0, 건너뜀 0 |
| Q01–06 | [물리와 직업별 동작](../../tests/impact-physics-v36.test.js) · [시각·효과음](../../tests/impact-presentation-v36.test.js) · [17종 영상](visual/roster.webm) |
| Q07–08 | [9틱 집계·정수·반사·벽꿍](../../tests/impact-live-v36.test.js) · [두 영역](visual/domain-2.png) · [한 영역](visual/domain-1.png) |
| Q09–11 | [종료 종류 7개와 표시 설정 5개](visual/endings.json) · [종료와 결과의 동시 수신](../../tests/impact-live-v36.test.js) · [소켓별 전달](../../tests/impact-sockets-v36.test.js) |
| Q12–13 | [해상도·DPR·저사양](visual/README.md)에서 2,250프레임과 라벨 12,300건, 화면 이탈 0건 · [844×390 전체화면](screens/practice/landscape.png) · [재생 탐색](screens/practice/seek.png) |
| Q14 | [참가 규모·재접속·정산·지연 및 중단 이력](classroom.md) |

### 표시·네트워크 확인

- [Chromium 134 랭킹](screens/chromium-cut/report.json)에서 교사와 두 학생의 브라우저에 두 명의 소켓 참가자를 더했다. QR을 해독해 복사 링크와 대조했다. 교사 중계 전환, 중단 후 복귀, 기록 전송 중 끊김을 검사했다. 학생 화면은 종료를 108ms, 교사 중계는 54ms 후 한 번 처리했다. 학생의 화면 HP 83.8과 0이 서버와 같았다. 중단한 리플레이는 두 번째 요청에서 열렸고 두 학생의 점수 합은 보존됐다.
- [WebKit 18.4 토너먼트](screens/webkit-cup/report.json)에서 학생과 교사는 2025틱 뒤에 2031·2032틱을 순서대로 처리했다. 종료 반영은 각각 200ms와 67ms, 화면 해제는 두 화면 모두 4,518ms였다. 마감 타이머는 4,500ms이며 실제 콜백에는 브라우저 스케줄링 오차가 있다. 두 브라우저 여정에서 첫 학생은 페이지를 새로고침해 표시 계측 배열이 초기화됐다. 해당 학생의 종료 처리 시간은 집계하지 않았다.
- [연습](screens/practice/report.json)에서는 시드 3607로 가로 전체화면에 들어가 4배속 대전 후 세로로 전환했다. 리플레이에서 마지막 1115틱, 시작, 중간, 마지막 순서로 탐색했다.
- [랭킹 전투](screens/chromium-cut/battle.png) · [교사 중계](screens/chromium-cut/switch.png) · [모바일 로비](screens/webkit-cup/lobby-phone.png) · [태블릿 로비](screens/chromium-cut/lobby-tablet.png) · [토너먼트](screens/webkit-cup/battle.png) · [결과](screens/webkit-cup/awards.png) · [원본 재생](screens/chromium-cut/replay.png)
- 초기 검사 중 과거 승리 화면에 새 HP 문구가 추가된 문제를 발견해 구버전 타이틀은 유지했다. 전장 중심 120과 소수점 방어 표기를 고정했던 두 테스트는 새 중심과 경계, 정수 표기와 원장 소수값을 각각 검증한다. 연습 검사에서 숨은 버튼도 선택했던 문제는 보이는 버튼만 지정해 수정했다.

```sh
npm ci
npm test
npm run build
node tools/impact-practice.mjs
node tools/live-browser.mjs webkit --tournament --out artifacts/v360/final-screens
node tools/live-browser.mjs chromium --cut --out artifacts/v360/final-screens
node tools/classroom-live.mjs --impact --out artifacts/v360/new-run
```

브라우저 도구는 Playwright 1.51.1과 Chromium, WebKit을 사용한다. [영상 재현 안내](visual/README.md)에서 임시 설치 경로를 확인할 수 있다. 로컬 시험용 인증서는 OpenSSL이 생성하며 시스템 신뢰 설정을 바꾸지 않는다.

**NOT RUN** 실제 학교망, 실물 기기 진동과 스피커 청취, 운영 WSS·AWS 교체, Pages 게시, 다른 게임과의 통합 배포. 3.5 수업 전체 18회 장시간 검사는 이번 범위에서 재실행하지 않았다.
