# v3.9.1 전투 영상·리플레이·브라우저

로컬 서버 엔진이 기록한 Lv.22 대결의 프레임과 이벤트를 사용했다. 일치 여부를 확인할 때는 같은 시드로 두 번 실행했다. 녹화 대상은 실제 적중이 나온 구간을 골랐으므로 승률 표본에서 제외한다.

## 대표 전투

Chromium에서 실제 `ArenaView`로 렌더링한 무음 WebM이다. 영상마다 480×548, 30 fps, 150프레임이며 디코딩 후 재생 시간 5초를 확인했다. 아래 피해는 서버가 기록한 해당 타격 1회의 값이다. 화면에서는 연속 타격을 합산하거나 반올림할 수 있다. 예를 들어 난투볼은 백렬난무 6타 합계 212로, 레일볼은 충각 189로 표시된다. 일격볼의 결정타는 상단 피해 내역에 21로 나오며 캡처 시점에 전장에는 상대의 몸통 충돌 32도 보인다.

| 직업 | 시드 | 틱 | 기술 | 피해 | 348×402 전투 화면 |
|---|---:|---:|---|---:|---|
| [난투볼](clips/sig_brawler.webm) | 391 | 408 | 백렬난무 | 69.4 | [적중](audio/sig_brawler.png) |
| [태극볼](clips/sig_taichi.webm) | 390 | 700 | 무극수 | 216.8 | [적중](audio/sig_taichi.png) |
| [레일볼](clips/sig_rail.webm) | 390 | 95 | 레일 충각 | 188.7 | [적중](audio/sig_rail.png) |
| [폭탄볼](clips/sig_bomb.webm) | 392 | 328 | 도화 폭발 | 233.6 | [적중](audio/sig_bomb.png) |
| [일격볼](clips/sig_one_punch.webm) | 390 | 421 | 필살정권 | 21.3 | [적중](audio/sig_one_punch.png) |
| [풍선볼](clips/sig_balloon.webm) | 390 | 257 | 왕풍선 충돌 | 252.2 | [적중](audio/sig_balloon.png) |
| [투신볼](clips/sig_warlord.webm) | 390 | 309 | 패왕메치기 | 146.9 | [적중](audio/sig_warlord.png) |

[영상 검증 결과](clips/clips.json)와 [경기 원장](replays/index.json)에 판정 버전, 시드, 대상 이벤트, 파일 크기를 기록했다.

## 리플레이

- v3.9.1 판정 10에서 7경기의 매 틱 이벤트, 최종 결과와 승자가 재실행과 일치했다. 전체 570프레임의 직렬화 전후 SHA-256이 일치했다.
- [기존 v3.9.0 저장 경기 7개](replays/archive-3.9.0.json)는 판정 9를 유지했다. 저장된 프레임 전체, 이벤트, 최종 해시 및 승자를 원본 인덱스와 대조했다.
- [3.7](replays/legacy-3.7.0.json), [3.8](replays/legacy-3.8.0.json), [3.9](replays/legacy-3.9.0.json) 엔진에서 생성한 경기 각 61프레임을 현행 코덱으로 복원했다. 기존 경기의 판정을 현행 규칙으로 다시 계산하지 않았다.

## 브라우저

- [Chromium](growth/chromium.json)과 [WebKit](growth/webkit.json)에서 360×800, 390×844, 844×390, 1024×768, 1366×768, 1920×1080의 6개 화면 크기를 검사했다. 각 크기에서 직업 선택, 히든 제안, 초월, Lv.20·21·22 강화 화면을 렌더링하고 각 버튼을 스크롤해 화면 안에 들어오는지 확인했다. 총 72건에서 화면 가로 넘침이나 접근할 수 없는 버튼이 검출되지 않았다.
- 익명 도감의 히든 8종 잠금을 확인한 뒤 발견 목록을 넣은 로컬 설정으로 신규 기본 설명 7개, 증강 126개, 영역 14개, 초월 21개를 검사했다. 최초 검사에서 단계가 따로 표시되는 도감에 서버의 `Lv.N` 접미사까지 요구해 실패했다. 실제 이름과 별도 단계의 조합을 검증하도록 테스트를 수정하고 두 엔진에서 각 168개를 다시 확인했다. 도감 검사는 명칭·설명·노출 검증에 한정한다.
- [모바일 직업 선택](growth/chromium-360-roster.png) · [히든 제안](growth/chromium-360-offer.png) · [초월](growth/chromium-360-ultimate.png) · [PC 최고 레벨](growth/chromium-1366-22.png)
- [Chromium](audio/chromium.json)과 [WebKit](audio/webkit.json) 각 7경기 × 3모드에서 선택한 적중의 틱·기술·공격자·피해가 원장과 일치했다. 벽 반사 이벤트를 확인했고 실제 렌더러의 효과 목록 최대치는 일반 19, 저사양 19, 동작 감소 19개였다. 표본 내 미확인 기술명과 이미지 로드 실패는 0건이었다.
- MP3 배경음 일시 정지·이어듣기·전투 간 연속 재생을 두 엔진에서 확인했다. Chromium에서 일반 모드 7건의 합성 효과음 노드 생성·정리와 저사양/동작 감소 모드 음소거를 확인했다. WebKit은 AudioContext를 제공하지 않아 합성 효과음 **NOT RUN**. 실기기 Safari, 물리 단말, 실제 스피커 청취 및 학교 네트워크 **NOT RUN**.

## 재현

Playwright 모듈, Chromium 실행 파일과 WebKit 경로를 로컬 환경에 맞게 설정한다. 마지막 세 디렉터리는 순서대로 v3.9.0, v3.8.0, v3.7.0 원본이다.

```sh
node tools/impact-replays-v39.mjs docs/evidence-v3.9.1/replays artifacts/v391/base artifacts/v390/base artifacts/v380/base
node tools/impact-clips-v39.mjs docs/evidence-v3.9.1
node tools/growth-browser-v39.mjs chromium docs/evidence-v3.9.1/growth
node tools/growth-browser-v39.mjs webkit docs/evidence-v3.9.1/growth
node tools/impact-audio-v39.mjs chromium docs/evidence-v3.9.1/audio
node tools/impact-audio-v39.mjs webkit docs/evidence-v3.9.1/audio
```
