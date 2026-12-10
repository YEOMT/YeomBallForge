# 전투 타격감 전후 비교

v2.5 main `bb03472`와 변경 후 코드에 같은 합법 빌드와 시드를 넣어 실제 1:1 경기를 생성했습니다. 아래 캡처는 각 경기에서 자연 발생한 사건의 기록을 Canvas에 재생한 장면입니다. 물리 반응이 바뀌면서 접촉 시점과 위치도 달라질 수 있습니다.

| 장면 | 변경 전 1280×720 | 변경 후 1280×720 | 변경 후 390×844 |
| --- | --- | --- | --- |
| 강타 | [캡처](before/impact-1280x720.png) | [캡처](after/impact-1280x720.png) | [캡처](after/impact-390x844.png) |
| 낮은 체력 | [캡처](before/lowHp-1280x720.png) | [캡처](after/lowHp-1280x720.png) | [캡처](after/lowHp-390x844.png) |
| 경기 종료 | [캡처](before/finish-1280x720.png) | [캡처](after/finish-1280x720.png) | [캡처](after/finish-390x844.png) |

재현 도구는 [game-feel-browser.mjs](../../tools/game-feel-browser.mjs)입니다. [이전 원본 보고서](before/report.json)와 [변경 후 원본 보고서](after/report.json)에 사건 tick, 상태 해시, 브라우저 측정값과 정리 결과를 보관했습니다.

타격에 따라 표시용 정지 시간을 조절하고, 강타와 KO에는 느린 재개를 적용합니다. 화면 흔들림 설정은 카메라 움직임을 제어하며, 모션 줄이기는 정지·속도 변화·잔상·카메라 효과를 끕니다. 피해량·남은 체력·확정된 승자 표시를 사용할 수 있습니다. 진동은 해당 API를 지원하는 전경 기기에서 옵션을 켜고 상호작용한 뒤 개인 피격에 적용됩니다. 브라우저의 단일 진동기는 방향 대신 강도에 다른 패턴을 사용합니다.

측정은 개발 PC의 로컬 브라우저에서 실행했습니다. 실기기 FPS·진동, 사람이 느끼는 타격감과 음향은 별도 검증 범위입니다.

## 실행 결과

2026-12-10의 최종 실행에서 기준선 3묶음, 변경 후 4묶음이 모두 통과했습니다. 각 버전의 네 합법 Lv.20 조합을 자연 종료까지 시뮬레이션하고, 강타·체력 20% 이하·KO가 실제 발생한 경기의 상태를 표시했습니다. 두 버전의 궤적이 달라 캡처 tick과 6초 성능 구간도 다릅니다. 동일 프레임의 렌더링 속도 개선이나 승률 개선 자료로 해석하지 않습니다.

- 1280×720과 390×844에서 전후 12개 캡처를 저장했습니다. 변경 후 강타·낮은 체력·KO 화면을 직접 열어 확인했습니다.
- 기준선 263개, 변경 후 247개 기록 프레임의 tick·HP·사건 seq가 일반 표시와 최대 2프레임 리플레이에서 모두 같았습니다. 입력 스냅샷도 바뀌지 않았습니다.
- 변경 후 여러 표시 프레임을 한 번에 통과할 때 각 기록을 정확히 한 번 적용하고, 반복 draw에서는 다시 적용하지 않았습니다.
- 실행 중 모션 줄이기로 바꾸면 pulse·잔상·정지·느린 재개가 해제됐습니다. 모션 줄이기 전체 재생도 pulse/잔상/정지 0이었습니다.
- 실제 6초 재생의 효과 최대 8개, 전체 기록 재생의 효과 최대 13개로 기존 일반 96/저사양 24 상한 내였습니다. 공별 잔상 위치는 최대 4개였습니다. destroy 뒤 RAF 정지, 표시 프레임·효과·hit 저장소·오디오 owner/node 0을 확인했습니다.

| 화면 / 옵션 | 이전 Canvas CPU P95 | 변경 후 Canvas CPU P95 | 변경 후 RAF P95 |
| --- | ---: | ---: | ---: |
| 1280×720 / 일반 | 1.50ms | 3.80ms | 16.7ms |
| 1280×720 / 저사양 | 1.50ms | 4.10ms | 16.7ms |
| 1280×720 / 모션 줄이기 | 2.60ms | 3.50ms | 16.8ms |
| 390×844 / 일반 | 2.80ms | 3.30ms | 16.7ms |
| 390×844 / 저사양 | 2.40ms | 3.40ms | 16.7ms |
| 390×844 / 모션 줄이기 | 2.30ms | 3.60ms | 16.7ms |

각 조건은 60개 자연 스냅샷을 100ms 간격으로 보내는 6초 구간을 1회 측정했습니다. 시뮬레이션은 측정 전에 완료하고 다른 작업의 CPU 검사를 잠시 멈췄습니다. 전후 12조건 모두 RAF 50ms 초과 0건, JS/네트워크 오류 0건이었으며 실행 전후 runtime 지문이 같았습니다. 이 수치는 한 호스트의 짧은 관측이고 실제 모바일 GPU 성능·메모리 누수 부재를 증명하지 않습니다. 오디오 재생·진동은 이 도구에서 끄며 별도 검사 결과와 구분합니다.

전체 `npm test` 877개와 `npm run build`가 통과했습니다. 물리 변경 전후의 8개 대표 조합 × 8개 시드 × 두 출발 순서 128경기에서 평균 경기 시간이 35.62초에서 34.89초로 바뀌었습니다. 이 비교는 좁은 회귀 표본입니다.

별도 Edge Web Audio 검사에서는 실제 철퇴 접촉 두 건의 출력이 각각 왼쪽과 오른쪽으로 기울었고 재생 종료 후 음성·소스·소유자가 0이었습니다. 진동 옵션의 기본 꺼짐·설정 저장과 모의 모터 호출을 확인했습니다. [오디오 측정값](native-audio-smoke.json).

교사 1명·학생 30개의 로컬 WebSocket으로 Lv.20 HERO 15경기를 동시에 시작했습니다. 30초 계측 뒤 자연 종료·재접속·리플레이 최종 해시·새 run까지 확인했습니다. 15경기와 사건 2,936개에서 무승부·무효·원장·개인정보·사건 순서 오류는 0건이었습니다. ACK P95 272.12ms와 raw tick P95 5.10ms는 기존 250ms/4ms 참고선을 넘었습니다. 서버·클라이언트·검사 도구를 같은 프로세스에서 실행한 단기 측정입니다. [31소켓 원자료](socket-load.json).

## 재현

저장소에서 런타임 의존성을 설치하고 Playwright의 모듈과 Chromium 설치 경로를 환경에 맞게 지정합니다. 기준선은 변경되지 않는 전체 커밋으로 추출합니다. 이미 만든 기준선 폴더가 있으면 덮어쓰지 않고 `FEEL_BASELINE_ROOT`로 해당 경로를 지정합니다.

```powershell
New-Item -ItemType Directory artifacts/game-feel-baseline
git archive --format=tar --output=artifacts/game-feel-baseline.tar bb03472f3681060b23ad15fcad2cd88a30429fb2 apps packages public package.json package-lock.json
tar -xf artifacts/game-feel-baseline.tar -C artifacts/game-feel-baseline
$env:PLAYWRIGHT_MODULE = '<installed playwright>/index.mjs'
$env:PLAYWRIGHT_BROWSERS_PATH = '<installed browser cache>'
$env:FEEL_PHASE = 'before'
node tools/game-feel-browser.mjs
$env:FEEL_PHASE = 'after'
node tools/game-feel-browser.mjs
```

기본 출력은 `docs/evidence-game-feel/before`와 `after`이며, `FEEL_OUT`으로 분리할 수 있습니다. `--no-performance`는 실시간 측정을 생략하고 보고서의 performance 배열을 비웁니다. 위 최종 실행은 이 생략 옵션을 사용하지 않았습니다. 이 도구는 로컬에서 임시 서버를 열고 종료하며 공개 서버·저장소 변수·배포 설정에 접근하지 않습니다. 자연 수업 UI 진행, 저장 codec UI, 실기기 조작, 청취, 공공 서버 연결은 이 검사 범위에서 **NOT RUN**입니다.
