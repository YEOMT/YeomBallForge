# BALL FORGE 3.9.4 검토 기록

기준은 PR #26 병합 후 `main`의 `33c00e60507f897d4002596c78df5ec0688c2c93`이다. 작업 브랜치는 `codex/v3.9.4-classroom-experience`다. **기능 검사 통과, 밸런스 일부 미달**로 Draft 상태에서 검토한다. [설치 및 배포 전 점검 절차](../deployment.md)는 문서로만 갱신했다.

## 단계별 판정

|단계|판정|구현과 검증 근거|
|---|---|---|
|S0|PASS|[기존 버전에서 재현](S0.md). 직업 이식, Lv.18 실패, 빠른 터치 오거절, 결선 중간 틱 시작·자동 진행, 옛 이미지 노출 조건과 전투 기준치를 기록했다.|
|S1|PASS|[강화와 퀴즈 137/137](tests/S1.txt). [초기화·선택 권한](S1.md), 실패 도착 레벨과 중복 명령 거부, [경제 계산 및 모의 수업](economy.md).|
|S2|PASS|[결선 82/82](tests/S2.txt). [2·3·8·16·30명 기록량](cup-recordings.json), [관전·일시정지·라운드 제어](S2.md), [지갑 복원](tests/S2-wallet.txt).|
|S3|PASS|[전투 288/288](tests/S3.txt). [레일 경로 후보](rail.md), [중간 성장·일격](middle.md), [태극·무하한](p6-returns.md). 최종 독립 대진은 아래에서 별도 판정했다.|
|S4|PASS|[화면 관련 자동 검사 103/103](tests/S4.txt). [Chromium·WebKit 측정 및 전후 화면](S4.md), 승인 PNG 234개씩, 캐시 지연·손상 대응, 보관 리플레이 확인.|
|S5|PASS|[새 설치·빌드 2종·전체 1,615/1,615](tests/S5-npm.txt). [31인 로컬 TLS와 응답 지연](cup-wire.md), [리플레이 260쌍과 과거 기록](replay-ui/README.md).|
|S5 주 대진|PASS|[주 표본 28,080전](balance/tables.md)에서 직업별 종합 승률 40~60%에 26/26종. KO 95.09%, 평균 18.58초.|
|S5 독립·균등 대진|FAIL|[독립 7,020전, 균등 빌드 8,424전](balance/README.md). 같은 목표에 각각 23/26종, 22/26종. [레일 첫 충돌 취소 진단](rail-holdout.md).|
|현장·운영|NOT RUN|물리적 휴대폰·프로젝터·학교망, 수업 중인 서버, 실제 Caddy·공개 WSS, AWS 자원·운영 OOM, 정식 Pages 게시. 병합과 배포를 실행하지 않았다.|

각 단계의 표적 검사와 전체 검사에는 중복이 있어 합산하지 않는다. 테스트용 인증서와 합성 학생만 사용했다. 실제 장치의 음량, 사용자 체감이나 교실 무선망 지연을 로컬 검사로 판단하지 않았다.

## 교실에서 달라지는 동작

- 기존 직업 변경 버튼에서 수동 초기화를 확인한다. 해당 공의 마지막 초기화 이후 투자한 강화권의 60%를 정수 내림한 뒤 한 번만 환급한다. 예를 들어 40장을 투자하면 24장이 돌아온다. Lv.2에서 일반 16종 중 하나를 고르기 전에는 출전할 수 없다. 히든 수락 시에는 환급이 없다.
- 일반 실패 하락폭은 최대 10레벨이다. Lv.18에서 두 슬롯 공유 안전장치가 남으면 Lv.9, 이미 썼으면 Lv.8이 된다. 보호 실패 시 현재 레벨을 유지한다. 실패 환급은 없다. 히든 제안의 30초 제한을 유지하면서 이전 화면에서 이어진 터치를 차단한다.
- 최초 문제 풀이와 자유 시간에 걸쳐 3·5·7·10연속 정답마다 수업 한 판에서 학생별 한 번씩 1장을 더 준다. 10연속이면 기본 20장과 보너스 4장이다. 시작 10장과 별개다. 히든 합계 3%, 강화 성공률과 비용은 유지했다.
- 학생은 본인 경기와 종료 연출을 마치면 교사의 현재 방송으로 이동한다. 교사는 이번 라운드에서 시작한 경기나 끝난 경기를 선택해 카운트다운부터 볼 수 있다. 모든 결과와 마지막 KO 대기가 끝난 뒤 시청 수와 무관하게 다음 라운드 또는 시상을 선택한다. 정산은 한 번뿐이다.
- 레일은 0.42초, 최대 75단위를 한 벽에서 달리며 발사 9틱 전에 방향을 예고한다. 적 위치를 쫓지 않고 기존 명중 피해를 유지했다. 기본볼과 기존 원화·부품 및 BGM을 보존했다.

## 화면 비교

|장면|이전|변경 후|
|---|---|---|
|메인 화면|[1366](before-art/chromium-home-1366.png)|[1366](opening/chromium-home-1366.png) · [모바일](opening/webkit-home-360.png)|
|입장 시 로딩 지연|[360](before-art/chromium-countdown-360.png)|[대기](countdown/chromium-waiting.png) · [복원](countdown/chromium-slow.png)|
|강화·히든 제안|[기존 터치 위치](before-art/chromium-offer-360.png)|[초기화](forge/chromium-confirm-360-reset.png) · [제안](forge/chromium-offer-360-touch.png)|
|결선|[중간 틱 재현](before-cup.json)|[교사](cup-ui/chromium-play-1366.png) · [학생](cup-ui/webkit-play-360.png)|
|레일|[기존 실측](before-rail.json)|[활주](rail-ui/chromium-1366-slide.png) · [예고](rail-ui/chromium-1366-warning.png) · [발사](rail-ui/chromium-1366-launch.png)|

## 재검사와 남은 문제

1. 전체 검사 첫 실행에서 로봇과 중력의 구간별 보상 2건이 기존 기대식과 달랐다. 적용 기술·레벨과 기존 배율의 곱을 검사하도록 수정해 [표적 18건](tests/S5-legacy.txt)과 전체 검사를 재실행했다. 리플레이 전수 검사 옵션이 워커에 전달되지 않았던 문제도 고쳐 매 회차 50,169개 프레임을 모두 복원했다.
2. 압축 전송이 밀릴 때 교사 명령 처리가 늦어졌다. 카운트다운·일시정지·KO의 같은 프레임 재전송을 줄였다. [채널 변경과 송신 대기 검사](tests/S5-channel.txt) 및 [실시간 재측정](cup-wire.md)을 참고한다. 프로세스 재시작 시 진행 중인 수업을 복구하는 기능은 없다.
3. **로봇 Lv.16은 통과**했다. 주 승률은 33.75 → 41.25%, 독립 승률은 42 → 49%다. **레일 Lv.20은 부분 통과**다. 주 표본 실충각 45.42 → 57.21%, 승률 38.25 → 48%였으나 독립 실충각은 47.29%였다. 독립 종합 레일 30.4%, 소환 35.8%, 흡혈 66.2%가 범위 밖이다. 충돌형 6종의 기존 17종 상대 Lv.20 승률은 주 35.05 → 38.05%, 독립 40.44 → 37.25%다. 전 레벨과 모든 빌드가 개선됐다고 결론내릴 수 없다.
4. 일반 강화만 반복하면 여전히 고레벨 도달이 매우 어렵다. [보호 선택 전략별 추정](economy.md)은 150문항 정답을 허용한 20,000회에서 일반만 사용 시 Lv.20 도달 0회, Lv.9부터 보호 시 37.775%였다. 모의 수업 결과에 맞춰 가격이나 확률을 변경하지 않았다.

## 재현 환경

Node 24.24.0, npm 10.9.4, Windows. 별도 복사본에서 아래 명령을 실행했다. 마지막 빌드의 URL은 연결하지 않는 검사용 값이다. 버전 조합은 `signature-v3`, protocol 6, build/content/combat 3.9.4, abilityRevision 13, economyVersion `signature-economy-v3.9.4`다.

```powershell
npm ci --ignore-scripts
npm run build
$env:BALLFORGE_PAGES_BUILD = '1'
$env:BALLFORGE_WS_URL = 'wss://classroom.example.invalid/ws'
npm run build
Remove-Item Env:BALLFORGE_PAGES_BUILD, Env:BALLFORGE_WS_URL
npm test
```

경기와 모의 수업은 각 보고서의 고정 시드·카드 설정으로 비교한다. 브라우저 자동화는 [화면 검증 도구](../../tools/)의 `*-v394.mjs` 및 로컬 Playwright를 사용한다.
