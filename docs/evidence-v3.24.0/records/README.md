# 경기 기록과 조건 게이지 검증

Windows와 Node.js 24.24.0에서 실행했다. 기준은 origin/main의 `3ed4809`이다. 테스트의 이름과 출전 공은 검증용이다.

## 재현

저장소 루트에서 실행한다. 기준 디렉터리에는 해당 커밋의 packages, apps, public의 JS 파일, spec과 package.json을 둔다. 브라우저 검사는 로컬 Playwright와 설치된 Chromium·WebKit을 사용한다. Playwright를 별도 설치한 경우 PLAYWRIGHT_MODULE에 index.mjs의 경로를 지정한다.

```sh
node --test tests/records324.test.js
node --test --test-concurrency=1 tests/match322.test.js tests/battle-awards319.test.js tests/renderer323.test.js tests/win-visual317.test.js tests/records321.test.js tests/finals316.test.js
node tools/records324-compare.mjs ../baseline324
node tools/records324-browser.mjs
```

## REC01–05

- 공별 검증 62건과 기존 시상·결선·리플레이 등 회귀 검증 60건이 통과했다. 테스트의 cases에 54종 시드, 빌드와 두 지표의 기대값을 보관했다. 각 공의 두 값이 양수인 실전, 1틱 종료, 피해 없는 타격, 다른 선수 사건, 같은 사건 재입력, 108개 키의 단위와 결측 표시를 확인했다. 54개 실전은 초기 상태를 조작하지 않았다.
- 경계 조건은 별도 픽스처다. 빙결·중력·돌벽·비도 반복 진입, 2스트라이크 2아웃, 홈런, 폭탄 보유자와 남은 시간, 골과 듀오 초기화, 릴 공개 시점, 판정 전후의 그림자·게이지 상태 등을 재현했다. 클래스 변경, 같은 ID의 다른 경기 객체, 구버전 결과, 저장된 프레임의 반복 탐색, 무효 경기 제외와 6종 시상도 확인했다.
- 브라우저 검사는 로컬 게임 서버와 실제 웹소켓으로 교사 1명과 가상 학생 4명이 듀오 결승을 진행한다. 테스트가 출전 공을 지정하고 서버 시계를 전진시킨다. 두 브라우저 페이지에서 교사와 참가 학생의 세션을 복구한다. 휴대폰과 태블릿은 브라우저의 화면 크기 에뮬레이션이다. 물리 기기와 운영 서버는 사용하지 않았다.

## 실제 브라우저 확인

[실행 결과](browser.json)에 엔진 버전과 각 화면의 가로 넘침을 기록했다. Chromium 161과 WebKit 27.2 모두 데스크톱 1366×768, 휴대폰 390×844와 844×390, 태블릿 820×1024에서 가로 넘침 0px였다. HTTP·콘솔·페이지·명령 오류가 없었다. 각 경기의 144틱에서 학생 화면을 확인하고 경기 종료 뒤 다시보기에서 같은 시각으로 이동했다. 학생의 경기 후 기록과 다시보기의 기록이 일치했고 교사에게는 네 선수의 기록이 표시됐다.

| 엔진 | 교사 HUD | 학생 HUD | 학생 결과 | 교사 결과 | 다시보기 |
|---|---|---|---|---|---|
| Chromium | [실시간](chromium-live.jpg) | [실시간](chromium-phone.jpg) | [내 활약](chromium-mine.jpg) | [네 선수](chromium-all.jpg) | [144틱](chromium-replay.jpg) |
| WebKit | [실시간](webkit-live.jpg) | [실시간](webkit-phone.jpg) | [내 활약](webkit-mine.jpg) | [네 선수](webkit-all.jpg) | [144틱](webkit-replay.jpg) |

첫 실행 때 로컬 Playwright의 브라우저 리비전이 설치본과 달라 실행 파일을 찾지 못했다. 설치본과 맞는 Playwright 경로를 지정하고 재실행했다. Chromium 교사 결과의 요소 캡처에는 상단 고정 바가 데미지 제목 일부를 가린다. 네 선수의 수치와 상세는 모두 보이며 WebKit에서 전체 제목도 확인할 수 있다.

## REL01

[경기별 대조 결과](rel01.json)에 시드, 편성, 레벨, 마지막 tick, 승자, 체력, 데미지, 난수 호출 수와 전후 해시를 기록했다. 개인 270경기와 듀오 108경기에서 공마다 개인 10회, 듀오 8회씩 양 진영으로 출전했다. 한 버전당 550,645틱의 378경기 모두 일치했다.

전체 tickEvents를 순서대로 해시하고 매초와 종료 시점의 위치·속도·체력·데미지·처치도 함께 검증했다. 종료 사유와 공식 결과, 개인별 피해·위험 피해·방어·탈락, 기존 시상, 생성 뒤의 난수 호출 횟수와 다음 세 번의 값도 대조했다. 동일한 54개 공 정의, 레벨과 강화 경제표, 2~23레벨 보호 여부와 성공·실패 경계에 따른 84건의 강화 결과 및 추첨 이력도 일치했다.

## 지표가 참조하는 판정

[공별 키·단위](../../../packages/content/moments324.js), [관측 코드](../../../packages/sim/moments324.js), [고정 시드 실험](../../../tests/records324.test.js)의 classId가 서로 대응한다. 매 실행·경기·시도마다 새로 생성하는 선수 객체별로 분리하고 같은 시퀀스의 재처리를 막는다. 기본값은 0, 만개 시각만 미달성이다. 아래 적중과 피해는 적에게 실제로 지급된 양수 피해를 사용한다. 감쇄와 남은 HP에 따른 배분 이후의 정밀도를 유지한다. 반사·아군·자기 피해와 시각 효과를 원래 공격으로 합산하지 않는다.

| 공 | 첫 기록 | 두 번째 기록 |
|---|---|---|
| 기본 | 투사체를 제외한 body | 같은 공격의 피해 |
| 난투 | brawler-fist | 연타별 final 1회 |
| 일격 | punch-contact | 같은 공격·대상·시작 tick의 첫 wallslam 피해 |
| 당구 | 소유자와 흰 공 ID가 확인된 hero-cue | 그중 cushions 양수 |
| 주사 | dice311-roll | held와 forced를 제외한 6 |
| 탄성 | heat-bounce 최장 연속 횟수 | heat-release 시 초기화하고 방출 집계 |
| 태극 | taichi-store | taichi-release와 같은 공격의 taichi-counter |
| 사격 | skill의 scope-shot | hit의 scope-shot |
| 불꽃 | 충전 전 벽 반사 | blaze |
| 메테오 | meteor-front | meteor-tail 피해 |
| 폭탄 | bomb311-attach 공격별 1회 | bomb311-blast |
| 씨앗 | seed 설치물별 1회 | bloom 피해 |
| 포자 | spore311-cloud 공격별 1회 | spore311-dot 지속 피해 |
| 대송 | daesong-jab | daesong-heavy |
| 철퇴 | mace | 일격과 같은 연결 조건의 wallslam 피해 |
| 수정 | crystal 실방어 | shard |
| 연성 | mason311-installed | 벽별 실제 접촉 적마다 1회 |
| 번개 | dash 시작 | dash 적중 |
| 전위 | 100 도달 전환 | potential-discharge 피해 |
| 극성 | 흡수량이 있는 polarity-switch | 공격 폼의 polarity-cross 피해 |
| 얼음 | 기존 엔진의 서리 감속 신규 적용 | ice-fracture와 파쇄 변형 3종 |
| 조류 | current311-out 및 back | 같은 파도·공격·대상 왕복 |
| 페인트 | paint-stamp | print 보상이 있는 paint-print |
| 프리즘 | prism 발사 공격별 1회 | prism 발당 적중 |
| 파동 | beam 개시 | beam 피해 합계 |
| 달빛 | crescent 발사 | crescent 적중 |
| 소환 | shadow | chain 보상이 있는 적중 |
| 쌍영 | 방어량이 있는 shadow-guard | shadow-fuse |
| 흡혈 | fang-impact | vampire-heal의 실제 회복량 |
| 차원 | portal 통과 | ambush 보상이 있는 portalstrike |
| 모래시계 | hourglass 실방어 | echo 피해 |
| 중력 | 장·대상별 최초 진입 또는 이탈 후 재진입 | collapse |
| 로봇 | 실제 장갑 감소 개수 | scrap_mech 및 로봇이 발사한 공격 피해 |
| 진자 | pendulum-max | pendulum-smash와 같은 공격·대상·tick의 강타 |
| 레일 | rail-slide | 같은 탑승과 발사에 연결된 rail-ram |
| 풍선 | balloon-contact 주기 | 같은 주기·대상별 유효 반발 |
| 펜싱 | fencing-thrust | 같은 찌르기의 precise 판정 |
| 발도 | iai-cut | iai-flash |
| 낚시 | 실제 줄 연결 누계 stats.hits | angler-reel |
| 고무해적 | signature-piston | snap-back 진입 |
| 무하한 | gap-crack 방어물별 1회 | signature-gap-release |
| 공성 | siege-shell과 siege-launch 발사 수 | 포탄 및 폭발 적중 |
| 투신 | grab-start | grab-release로 연결된 첫 벽 피해 |
| 황금회전 | phi-complete | phi 몸체 적중과 연결된 phi-impact |
| 달동 | pantry-pick 고유 마스크와 완성 | pantry-complete 이후 적 피해 |
| 우화 | eclosion-open tick을 초로 환산 | 만개 이후 적 피해 |
| 슬롯 | slot-paid의 triple | 같은 최종 판정의 jackpot |
| 골든 | golden-shot | golden-goal 전 주기 누계 |
| 비도 | 실제 귀환으로 바뀐 칼 ID | 출혈 개시 누계 stats.bleeds |
| 재판 | judge-trial | judge-verdict |
| 먹구름 | storm-closed | 낙뢰와 해당 시전의 후속 번개 피해 |
| 흑아 | fang-leap | fang-devour |
| 술래 | tag-pass 실제 발신자 | 적에게만 발생한 tag-blast |
| 야구 | 확정 swingId별 홈런 | 확정 struck 아웃 |

얼음볼은 별도의 빙결 이벤트가 없어 실제 감속이 새로 적용된 시점을 사용한다. 지속 갱신은 제외한다. 일반 KO는 같은 tick의 적중과 탈락 기록에서 공격 ID·공격자·대상·종류가 일치할 때만 설명한다. 공식 결과나 저장한 리플레이에 기록이 없으면 새 항목을 추정하지 않는다. 원본 리플레이의 형식과 크기는 그대로 유지한다.
