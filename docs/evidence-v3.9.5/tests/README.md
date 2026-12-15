# 검증과 재현

로컬 Node 24.24.0, npm 10.9.4에서 실행했다. 현재 소스의 게임 로직이 마지막으로 변경된 커밋은 `8b0b060`이다. 기준 SHA는 `ab01445a48e24e7b96387cd3efccb26644c201ae`이다.

|단계|실행 및 범위|
|---|---|
|S0|[설치·빌드·첫 회귀](S0.txt) 및 [검사 환경에 빠진 기록 복원 후 재검사](S0-fix.txt)|
|S1|[실제 적중·정산·경제 및 능력 회귀](S1.txt)|
|S2|[벽 활주·취소·아머·초월](S2.txt)|
|S3|[출전 승인·큐·초대·수업](S3.txt)|
|S4|[도감·원화](S4.txt)|
|S5|[전송 순서·결선·서버](S5.txt)|
|S6|[후속 후보 반영 후 표적 검사](S6-refine.txt) · [원화·릴리스 대조](../release.json) · [최종 전체 검사](S6-final.txt)|

최초 전체 검증에서 1,623건을 통과한 뒤 철퇴와 모래시계의 선택별 약세를 추가로 조정했다. 최종 검사에서는 독립적인 Git 아카이브를 다시 만들어 캐시에서 의존성을 설치하고 일반 빌드와 모의 Pages 빌드를 모두 실행했다. 실제 배포 주소·비밀번호를 사용하지 않았다. 빌드 뒤 모의 환경변수를 해제했다.

```sh
npm ci --ignore-scripts --offline --no-audit --no-fund
npm run build
BALLFORGE_PAGES_BUILD=1 BALLFORGE_WS_URL=wss://classroom.example.invalid/ws npm run build
node tools/economy-v24.mjs --out artifacts/economy-v24.json
python tools/enhancement_balance_dp.py
npm test
node tools/before-v395.mjs --verify
git diff --check ab01445
```

### 실전 엔진

이전 버전 경로에는 해당 SHA의 `package.json`과 `packages`를 준비한다. 새 버전 루트에서 실행하며 파일 경로는 기존 실험과 겹치지 않도록 지정한다. 실전 중계 부하 생성기와 별개다.

```sh
mkdir -p artifacts/v395
for mode in main holdout paired
do
  node tools/choices-v395.mjs "$mode" "artifacts/v395/old-$mode" ../v395-S0 all 16,20,22 10
  node tools/choices-v395.mjs "$mode" "artifacts/v395/new-$mode" . all 16,20,22 10
done
node tools/choices-report-v395.mjs
node tools/rail-cancel-v395.mjs artifacts/v395/rail ../v395-S0 --full
node tools/armor-replay-v393.mjs --full-codec --workers=2
```

첫 실행의 109,200전과 조정 후 신규 버전 54,600전을 구분했다. 기준 버전 데이터는 고정해 두 번째 비교에 재사용했다. 조합 집계에서 이전 균등 대진 312개 승수가 모두 일치하고, 선택지별 50건과 대진별 상대 25종의 관측 수를 검사한다. 증강 경로·독립 조건과 지표 정의는 [전투 평가](../balance.md)에 있다. [결정론](../replay.json)은 단일 작업자와 2개 작업자에서 양 진영·5레벨·26종의 이벤트, 게임 프레임, 결과를 비교하고 서버와 브라우저용 코덱으로 복원한다.

### 로컬 교실과 브라우저

```sh
node tools/cup-wire-v394.mjs
node tools/cup-wire-v394.mjs --load
for engine in chromium webkit
do
  node tools/flow-v395.mjs "$engine"
  node tools/open-v395.mjs "$engine"
  node tools/countdown-v394.mjs "$engine" docs/evidence-v3.9.5/countdown
done
node tools/archive-browser-v394.mjs docs/evidence-v3.9.5/replay-ui
```

- 브라우저는 로컬 Playwright 설치와 해당 엔진을 사용한다. 필요 시 `PLAYWRIGHT_MODULE`, `CHROME_PATH`, `PLAYWRIGHT_BROWSERS_PATH`를 지정한다. 엔진별로 분리한 브라우저 컨텍스트와 루프백 서버를 사용했다. 학교망, 실제 학생 정보 및 운영 서비스는 사용하지 않았다.
- [빠른 대전](../match-flow.md), [도감과 오프닝](../guide-opening.md), [31소켓 검사](../cup-load.md) 참고. 지연·손상 후에 [Chromium](../countdown/chromium.json)과 [WebKit](../countdown/webkit.json)의 카운트다운이 같은 직업의 원화를 틱 0에 그리는지 확인했다.
- [구형 리플레이](../replay-ui/archive.json)는 병행 부하 중 WebKit 확대 화면 캡처가 시간 제한을 넘겼다. 전투 계산 종료 후 같은 스크립트를 단독 재실행해 두 브라우저 각각 2개 원본의 해시와 시점별 프레임을 대조했다. 폭탄볼 보관함은 기존 자동 검사에 포함된다.
- NOT RUN · 실제 iOS/Android 기기, 교내 무선망, 운영 AWS 메모리·장시간 가동, Pages 게시, 서버 교체·복원. 배포 자동화는 [설계](../../deployment.md)만 기록했다.
