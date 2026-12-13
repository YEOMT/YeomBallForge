# DS BALL FORGE 3.5.0 · CLASSROOM LIVE 검증

**검토용 브랜치** `codex/v3.5.0-classroom-live`에서 `main`을 대상으로 한다. 운영 배포와 병합은 승인 전까지 보류한다. 2026-12-13 KST에 검사했다.

| 구분 | 기준 | 후보 |
| --- | --- | --- |
| 소스 | [origin/main · PR #18](https://github.com/YEOMT/YeomBallForge/commit/9c2e4e72735037c50aac03b5d60e672f6c0c9aef) | [서버·클라이언트](https://github.com/YEOMT/YeomBallForge/commit/472d0c321921ebb732920729125a5cdc3690c773) · [검증 도구와 잠금 파일 포함](https://github.com/YEOMT/YeomBallForge/commit/41b3e28b4433ccbe4e02afdb0cfdb9de3fdf3210) |
| package, lock, build, content, combat | 3.4.1 | 3.5.0 |
| 규칙 / 경제 | signature-v3 / signature-economy-v3.4.0 | 동일 |
| 프로토콜 / 능력 리비전 | 6 / 5 | 6 / 6 |
| Node 24.24.0, Windows x64 | 1,055 통과 | 1,079 통과 |
| npm ci --ignore-scripts, npm run build | PASS | PASS |

실제 소스 기준은 `9c2e4e72735037c50aac03b5d60e672f6c0c9aef`다. 기본 브랜치 review-base는 사용하지 않았다. 앱 코드와 검증 도구를 고정한 뒤 화면·문서와 측정 자료를 별도 커밋했다. 마지막 커밋과 CI 실행 링크는 PR에서 확인할 수 있다.

## 구현과 판정

- **서버**의 기존 명령 기록, 슬롯·견적 검증, 경기별 정산과 순위 산출을 유지했다. 현재 좌석·연결 세대·판에 한정해 본인의 처리 결과를 읽는다. 로비에서 접속 중인 학생이 한 명 이상 있어야 시작한다. 대기 취소와 이미 성립한 경기 복원을 구별한다.
- **클라이언트**는 교사가 방 만들기를 열면 비밀번호를 보내기 전에 1회 호환 진단을 수행한다. 새 연결은 본인 상태와 미확정 명령을 대조한 뒤 입력을 연다. 연결이 바뀌면 재생 조각을 폐기한다. 교사·학생의 설정, 출전 선택, 남은 정리 사유, 시상, 유효 경기 없는 학습 결과를 [실제 화면과 함께 검증](connection.md)했다.
- **전투**는 [두 기술의 기본 피해만 변경](balance.md)했다. [17종 초월 A·B·C](duels.csv), [대진별 결과](balance-pairs.csv), [첨부값과 다른 경기](balance-differences.csv)를 함께 제출한다. 일반 12종·히든 5종, 히든 합계 3%, 강화 비용·확률, 그래픽, 전투 규칙은 유지했다.
- **게시**는 Pages 빌드의 주소를 사전에 검사한다. 주소 없는 로컬 연습 빌드도 확인했다. [운영 점검표와 복구 절차](../deployment.md)에 서버·정적 화면을 함께 교체하고 되돌리는 순서를 정리했다.

| 단계 | 결과와 한계 |
| --- | --- |
| A · 단위·통합 및 교사 1 + 학생 2 | PASS. [연결·전송·QR·화면](connection.md), [입장 실패](entry.md), [교사 조작](teacher.md) |
| B · 빠른 소켓 회귀 6회 | PASS. 20·25·30명 양 모드 1,294/1,294 응답. 고레벨 주입, 동일 프로세스, 토너먼트 후반 가속 |
| C · 별도 서버 실제 시간 18회 | 완료한 17회 모두 PASS. [실제 시간 기록](classroom.md)에서 1,443경기와 5,561/5,561 응답을 확인했다. 30명 토너먼트 3회차는 실행 도중 중단되어 판정에서 제외했다. 전체 18회 기준은 미충족이다. |
| D · 운영 배포 직후 교사 1 + 학생 2 | NOT RUN. 병합·배포·운영 방 생성은 승인 대상이다. 기존 공개 설정·HTTP 200·WSS 연결만 관찰했다. |
| E · 학교망·실기기 | NOT RUN. 실제 휴대폰·태블릿·교실 PC 0대. Chromium·WebKit 화면과 가상 소켓 결과를 구분했다. |

## 전투 수치

| Lv.20 C | 기본 피해 | 별도 768전 승수 | 증감 | 기존 세 묶음 승수 |
| --- | ---: | ---: | ---: | ---: |
| 불꽃볼 불새 돌격 | 27 → 25 | 657 → 637 | −2.60%p | 86 → 84 / 110 |
| 소환볼 거대 그림자 | 64 → 68 | 281 → 301 | +2.60%p | 55 → 68 / 152 |

각각 단독과 통합이 채택 범위에 들었다. 동일 환경에서 기준·후보 각 4,800경기의 재실행과 정산·재생 기록은 일치했다. Lv.9·15·16·19 총 8,704경기와 Lv.20 비대상 3,004경기는 동일했다. 첨부 Node 대조 388건은 양쪽 모두 일치했다. **변환된 V8 참고값 대조는 FAIL**이다. 기준 111건, 후보 112건이 달랐고 각 24건에서 승자가 바뀌었다. 원인은 미확정이다. 서버 판정과 기록 재생을 유지한다. 실전 학생 분포의 승률은 이 결과로 추정하지 않는다.

## 재현과 시행착오

기준판 최초 추출 시 examples 누락으로 문제은행 파일 검사가 실패했다. 예제를 포함해 같은 소스를 다시 실행해 1,055건 전부 통과했다. 작업 폴더 아래 기준판 테스트까지 중복 수집한 중간 실행은 집계에서 제외했다. 후보 테스트는 별도 빈 경로에 커밋의 전체 추적 파일을 추출해 실행했다. 1,079건에서 실패·취소·건너뜀 0건이다. 명세의 별도 회귀 33건은 전체 수에 더하지 않았다. 화면 검사에서 초기 가산점을 빠뜨린 단언과 수정 내용은 [연결 보고서](connection.md)에 남겼다.

```sh
npm ci --ignore-scripts
npm run build
npm test
node --test tests/balance-touch-v341.test.js tests/session.test.js tests/ranking.test.js tests/replay-v331.test.js
git diff --check origin/main...HEAD
node tools/live-wire-v35.mjs
node tools/live-wire-v35.mjs --deadline
node tools/classroom-live-teacher.mjs
node tools/live-entry-v35.mjs
node tools/live-browser.mjs chromium --out artifacts/v350/screens
node tools/live-browser.mjs chromium --cut --out artifacts/v350/screens
node tools/live-browser.mjs webkit --tournament --out artifacts/v350/screens
npm run build
```

브라우저 검사는 Playwright, Chromium, WebKit, OpenSSL이 필요하다. 외부 설치 모듈은 PLAYWRIGHT_MODULE 및 PLAYWRIGHT_BROWSERS_PATH로 지정했다. live-browser는 임시 로컬 주소로 dist를 다시 만들므로 순차 실행한다. 기준판 비교는 `artifacts/v350/base`에 기준 소스와 의존성을 준비하고 `live-wire-v35.mjs --base`, `live-entry-v35.mjs --legacy`를 실행한다. 기준판의 tests 폴더를 현재 프로젝트 안에 중복 배치하지 않는다.

B는 `artifacts/v350`에서 SIZES를 20,25,30 및 REPS를 1로 두고 `node ../../tools/clarity-sockets.mjs --tournament`와 `node ../../tools/clarity-sockets.mjs`를 순차 실행했다. 서버 자원 추정은 [별도 프로세스 시험](classroom.md)을 사용한다. C의 초기 회차 동안 동일 PC에서 일부 회귀 및 전투 분석도 실행됐다. [전투 비교 절차](balance.md)는 별도 소스와 첨부 대진을 사용한다.
