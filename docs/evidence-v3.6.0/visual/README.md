# 전투 화면 비교

v3.5.0의 병합 커밋 `1e32f1e`와 이 브랜치의 대전 엔진 및 `ArenaView`를 Chromium 134에서 각각 실행했다. 대진, 좌우, 레벨, 선택 경로와 시드가 같다. 위쪽 레이블에 표시한 틱은 각 화면이 실제로 받아들인 마지막 스냅샷이다. 시간 정지와 경기 길이에 따라 두 틱은 다를 수 있다.

| 영상 | 살펴볼 장면 |
|---|---|
| [17종 무음 비교](roster.webm) | 9개 대진을 Lv.9, 16, 20 순으로 반복한다. 각 단계는 13.5초이며 9개 대진마다 첫 장면으로 돌아온다. |
| [효과음과 충돌](sound.webm) | 철퇴와 고무해적, 불꽃과 얼음, 당구와 소환, 중력과 무하한 순이다. 두 경기의 효과음이 섞이지 않게 오른쪽 3.6만 녹음했다. |
| [마지막 1초를 0.25배속으로 재생](slow.webm) | 각 버전의 종료 틱 60틱 전부터 정렬했다. 수정판의 첫 대진은 철퇴와 고무해적의 벽꿍 KO, 두 번째는 불꽃과 얼음의 장판 KO다. |

촬영은 1초에 60틱인 실제 전투 엔진에서 5틱마다 기록한 스냅샷과 원본 이벤트를 사용했다. 브라우저에서 24fps로 표시 시계를 진행하고 각 게임 캔버스를 좌우로 배치했다. WebCodecs로 영상과 오디오를 인코딩하고, WebM을 다시 열어 장면마다 표본 프레임을 디코딩했다. 효과음은 제품의 합성기와 컴프레서 출력을 같은 시간축의 OfflineAudioContext로 수집했다. 녹화 프레임 수는 기기 성능 측정값으로 쓰지 않는다.

## 재생 지점과 확인 범위

- 효과음 영상 11.29초부터 철퇴 대 고무해적 Lv.20 C가 나온다. 수정판 시드 3661에서 82틱에 철퇴 피해 60.4, 88틱에 13.9의 벽꿍 피해, 102틱에 추가 피해가 없는 반사가 기록됐다.
- 15.21초부터 시드 3665의 마지막 벽꿍, 18.29초부터 시드 3607의 장판 KO를 비교한다. 두 버전의 종료 시점을 맞췄다. 시드 3665의 수정판은 428틱의 철퇴 75.4와 430틱의 균열 피해 16.8 뒤에 432틱의 벽꿍 0.8로 끝난다.
- 영상 속 빌드, 시드, 재생 범위와 성적은 [17종](roster.json), [효과음](sound.json), [슬로 모션](slow.json)에 담았다. 측정한 효과음 장면 일곱 곳 모두 최종 Opus 트랙을 디코딩한 신호가 있었다. 오디오 진단에서 장면 준비 구간을 포함해 142회 재생, 상한에 따른 생략 5회, 최대 8소스·4보이스, 종료 후 활성 소스·보이스 0개였다. 공용 컴프레서 하나는 남는다.
- 전투 화면의 렌더링과 합성음 표본을 확인했다. 실물 기기의 스피커·진동, 실제 교실에서 스침·정면 충돌·벽의 소리를 구분하는 청취 평가는 미실시다.

## 실제 경기 종료 7종

[종료 검사 원본](endings.json)에서 앞의 7종은 최종 철퇴 접근 계수 0.020을 적용한 엔진으로 재현했다. 각 대전을 라이브 표시, 리플레이 표시, 저사양, 효과와 흔들림 끔, 모션 감소의 다섯 설정으로 재생했다. 총 35회 모두 마지막 틱, 양쪽 체력, 승자, 파괴 여부, 판정 문구가 엔진과 일치했다. 결정타는 패자의 마지막 피해 이벤트와 화면 기록의 대상·틱·원본 피해를 비교했다. 아래 피해는 최종 틱에 패자에게 실제 적용된 값이다.

| 장면 | 시드 | 종료 틱 | 피해 | 표시 |
|---|---:|---:|---:|---|
| [몸체](body.png) | 3602 | 1040 | 4.5 | 몸체 충돌 5 |
| [투사체](shard.png) | 3608 | 478 | 6.5 | 투사체 반사 7 |
| [지속 피해](burn.png) | 3604 | 1620 | 0.7 | 화상 1 |
| [벽꿍](wallslam.png) | 3665 | 432 | 0.8 | 벽 충돌 1 |
| [장판](sound.webm) | 3607 | 788 | 2.7 | 잔불 누적 3 |
| [제한 시간](decision_time.png) | 3601 | 2400 | — | 판정승 |
| [동시 치명타](decision_double_ko.png) | 3604 | 1150 | 1.7 | 몸체 충돌 2 · 동시 KO 판정승 |

영역 검사는 별도 조건을 사용했다. 중력 대 무하한 Lv.16 B에서 두 번째 영역의 엔진 시작 시각만 90틱 늦췄다. [600틱](domain-2.png)에는 0–122와 122–244 두 영역의 경계가 그려졌다. [670틱](domain-1.png)에는 한 영역이 0–244를 차지했으며 중앙선을 그리는 호출이 사라졌다.

## 전투 캔버스

| 크기 | v3.5 | v3.6 |
|---|---|---|
| 360×800 | [세로](before-360.png) | [세로](after-360.png) |
| 390×844 | [세로](before-390.png) | [세로](after-390.png) |
| 844×390 | [가로](before-844.png) | [가로](after-844.png) |
| 1024×768 | [태블릿](before-1024.png) | [태블릿](after-1024.png) |
| 1366×768 | [전체 화면](before-1366.png) | [전체 화면](after-1366.png) |

[기준판](baseline.json)과 [수정판](frames.json)을 DPR 1·2에서 검사했다. PNG는 DPR 1이다. 수정판 2,250프레임에서 라벨 배치 12,300건의 화면 이탈이 없었다. 공 외곽과 캔버스 가장자리 사이 최소 거리는 4.12 CSS 픽셀 이상이었다. 저사양 효과는 최대 22개, 공당 잔상 표본은 최대 5개였다. 모션 감소와 효과 끔에서는 잔상 표본이 없었다. 이 검사의 대상은 각 크기에 맞춘 전투 캔버스다. 전체 앱 화면 이동과 소켓 동작은 별도 검사 범위다.

## 재현

프로젝트 루트에서 Node 24와 Git, Chromium을 사용한다. 기준판 경로는 `IMPACT_BASE`, 출력 경로는 `IMPACT_OUT`으로 바꿀 수 있다. 별도 검증 폴더에만 테스트 도구를 설치한다. 기존 기준판이 있으면 앞의 세 명령은 생략한다.

```powershell
New-Item -ItemType Directory -Path artifacts/v360/base
git archive --output=artifacts/v360/base.tar 1e32f1e
tar -xf artifacts/v360/base.tar -C artifacts/v360/base
npm ci --prefix artifacts/v360/base
npm install --prefix artifacts/v360/browser --no-save --ignore-scripts playwright@1.51.1
npm install --prefix artifacts/v360/encoder --no-save --ignore-scripts webm-muxer@5.1.4
$env:PLAYWRIGHT_MODULE=(Resolve-Path 'artifacts/v360/browser/node_modules/playwright/index.mjs').Path
node artifacts/v360/browser/node_modules/playwright/cli.js install chromium
node tools/impact-media.mjs baseline
node tools/impact-media.mjs frames
node tools/impact-media.mjs endings
node tools/impact-media.mjs roster
node tools/impact-media.mjs sound
node tools/impact-media.mjs slow
```

같은 7개 장면을 음소거로 재생해 입력·결과·프레임 수 일치와 재생 소리 0건을 확인했다. 이 추가 무음 검사를 다시 실행할 때는 `node tools/impact-media.mjs silent`를 사용한다. 저장소에는 기본 무음 비교와 무음 저속 영상을 포함했다. 인코더와 실행 환경에 따라 최종 파일 크기와 오디오 예약 건수는 조금 달라질 수 있다.
