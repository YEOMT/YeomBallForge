# 3.11 브라우저 확인

Windows의 로컬 Playwright에서 Chromium 157.0.8103.81과 WebKit 18.4를 실행했다. 운영 서버로 향하는 요청은 허용하지 않았다.

## 실제 수업의 Lv.2 선택

교사와 학생은 서로 독립된 브라우저 세션, 나머지 학생 3명은 WebSocket 클라이언트다. 교사 방 생성, 학생 참가, 퀴즈 시작, 교사의 강화 단계 전환, 학생의 첫 강화부터 확인했다. 원하는 화면에 도달하도록 로컬 방의 강화 난수는 0으로 고정했다. 학생이 연성볼과 불꽃볼을 번갈아 누른 뒤 연성볼을 확정했으며 서버 슬롯에 `sig_mason`이 들어갔다.

모든 크기에서 일반볼 20장, NEW 4개, 확인 버튼 높이 46px, 버튼과 선택 카드의 중앙 터치 가능, 카드 내용과 문서의 가로 넘침 0건이었다. 카드 크기는 컨테이너 기준으로 바뀐다. 두 엔진에서 가장 짧은 카드의 높이는 가로 휴대전화에서 58px였다.

| 화면 | 열 수 | Chromium | WebKit |
|---|---:|---|---|
| 360×780 | 3 | [화면](chromium-choose-360.png) | [화면](webkit-choose-360.png) |
| 390×844 | 4 | [화면](chromium-choose-390.png) | [화면](webkit-choose-390.png) |
| 430×932 | 4 | [화면](chromium-choose-430.png) | [화면](webkit-choose-430.png) |
| 768×1024 | 4 | [화면](chromium-choose-768.png) | [화면](webkit-choose-768.png) |
| 1024×768 | 5 | [화면](chromium-choose-1024.png) | [화면](webkit-choose-1024.png) |
| 1366×768 | 5 | [화면](chromium-choose-1366.png) | [화면](webkit-choose-1366.png) |
| 1920×1080 | 5 | [화면](chromium-choose-1920.png) | [화면](webkit-choose-1920.png) |
| 844×390 | 4 | [화면](chromium-choose-844.png) | [화면](webkit-choose-844.png) |

측정 원본은 [Chromium](chromium.json)과 [WebKit](webkit.json)에 있다.

## 이미지와 상태 검증

- [Chromium](chromium-gallery.json)과 [WebKit](webkit-gallery.json) 모두 127장 디코딩 성공. 6종 3단계 본체를 각각 32·48·64px로 그린 [검수판](chromium-cores.png)과 [WebKit 검수판](webkit-cores.png)을 저장했다.
- 히든 제안 12개는 검증용 상태로 실제 성장 UI를 호출했다. 그림 12개가 해당 직업의 기본형 카드와 일치했다. 도감의 초기 미발견 12개, 전체 발견 후 32개를 확인했다.
- 신규 6종과 보강 8종에 대해 영역 A/B, 초월 A/B/C, 표준·저사양·모션 감소, 발동 전 1틱과 0·6·13·24·25틱을 조합해 엔진별로 1,512회 확인했다. 오라와 영역 문양은 각각 올바른 파일을 사용했고 초월 링은 발동 후 0~24틱에만 나타났다.
- 로더를 3회 더 불렀을 때 요청 수 110건과 디코딩 추정 27.5MiB는 유지됐고 대기 요청과 실패는 없었다. 별도 문서에서 폭탄볼의 초월 코어 한 장을 의도적으로 손상해 같은 단계 카드로 복구하는 것도 확인했다. 127장 순차 디코딩의 95백분위는 Chromium 17.4ms, WebKit 30ms였다. 같은 문서에서 일부 그림을 앞서 사용한 상태다.
- 브라우저에서 숨김 이벤트를 모의해 틱 0에서 중지, 복귀 후 최신 틱 240으로 이동, 틱 120으로 되감기를 확인했다.

## 실제 전투와 리플레이

[세 경기의 주요 장면 영상](six-replay.webm)은 Chromium의 실제 전투 캔버스를 녹화한 무음 발췌본이다. 로컬 엔진의 Lv.23 경기에서 6틱마다 서버 코덱으로 프레임을 기록하고, 브라우저의 게임 디코더와 렌더러로 재생했다. 증강 순서는 ACB CAC, 각성은 왼쪽 B와 오른쪽 A, 초월 C, 체급 A다. 효과 끄기·저사양·모션 감소 설정으로 같은 기록을 다시 그렸다. 승패와 장면은 다음과 같다.

| 대진 | 시드 | 주요 장면 | 영역 | KO | 승자 |
|---|---:|---|---|---|---|
| 폭탄 · 포자복 | 3111000 | [부착과 독구름](chromium-0-feature.png) | [168틱](chromium-0-domain.png) | [1903틱](chromium-0-ko.png) | 포자복 |
| 진자 · 연성 | 3111001 | [천장줄과 벽](chromium-1-feature.png) | [168틱](chromium-1-domain.png) | [1737틱](chromium-1-ko.png) | 진자 |
| 조류 · 주사위 | 3111002 | [귀환 물결과 예고](chromium-2-feature.png) | [168틱](chromium-2-domain.png) | [1018틱](chromium-2-ko.png) | 주사위 |

두 브라우저 모두 319·291·171개 프레임과 179·131·125개 이벤트를 읽었다. 게임 디코더 캐시는 2프레임 이하였다. 검증용 녹화 스크립트는 무작위 탐색을 위해 디코딩 결과를 별도 배열에 보관한다. [Chromium 기록](chromium-replay.json)과 [WebKit 기록](webkit-replay.json)에 각 경기의 실제 사용 이미지, 버퍼, 시간 표본이 있다.

### 제약과 남은 위험

- 경기마다 세 번째 프레임 단위로 측정한 동기 그리기 호출 시간의 95백분위는 Chromium 8.9·2.0·2.0ms, WebKit 125·84·80ms였다. 다른 시뮬레이션이 병행된 Windows 헤드리스 환경에서 WebKit이 상당히 느렸다. 이 측정으로 실기기 화면 갱신률을 보장할 수 없다.
- 병렬 작업이 줄었을 때 WebKit으로 같은 시드, 같은 프레임과 옵션을 [다시 측정했다](webkit-repeat.json). 주요 장면의 틱은 모두 같았다. 각 경기의 동기 그리기 시간 중앙값은 16·19·20ms, 95백분위는 39·28·33ms로 낮아졌다. 실행 조건에 따른 변동이 크며 모바일 프레임 예산에 주의가 필요하다.
- 구형 리플레이 캡처에서 WebKit이 자동 스크롤 안정화를 기다리다가 시간 초과했다. 표시 영역을 직접 확인해 그 부분을 캡처하도록 검사 도구만 변경했다. [보관 기록 2건](../archive/archive.json)은 두 브라우저에서 0·1,200·2,400틱의 공, 오브젝트, 결과가 일치했다.
- 실제 휴대전화·태블릿, OS의 앱 전환, 스피커 출력, 실제 네트워크에서 전 기종별 왕복 재생은 NOT RUN이다. 선택 화면은 뷰포트 에뮬레이션이고 히든 제안은 상태 주입 검사다.

## 재현

Playwright와 각 브라우저가 설치된 환경에서 아래 명령을 실행한다. `chromium`을 `webkit`으로 바꾸면 WebKit에서 실행된다. 다른 위치의 Playwright 설치 경로는 `PLAYWRIGHT_MODULE`, 로컬 Chrome의 경로는 `CHROME_PATH`로 지정할 수 있다. 세 번째 인수로 결과 폴더를 바꿀 수 있다.

```sh
node tools/import-six-browser.mjs chromium
node tools/import-six-gallery.mjs chromium
node tools/import-six-replay.mjs chromium
```
