# 전투 이미지 및 연출 검증

## 운영 이미지

[인수 매핑과 검증 방법](../ART_IMPORT_MAP.md) · [PNG별 원본 해시·알파·좌표](verified.json) · [축소 비교](stages.png)

- 신규 70개 PNG는 총 7,386,096바이트다. 알파 128 이상 단면에서 본체 중앙값의 최대 편차는 축당 0.5px다. 알파가 0보다 큰 본체의 최소 가장자리 여백은 아이콘 8px, 코어 17px, 카드 34px였다.
- 실제 코어 렌더러로 어두운 배경과 밝은 배경에 기본형, 각성형, 초월형을 각각 지름 32·48·64px로 표시했다. 32px에서도 밝은 풍선볼과 난투볼의 붕대, 일격볼의 정면 별이 구분됐다. 손가락 및 미세한 문양은 큰 크기에서 선명했다.
- 두 브라우저에서 기존 234개와 신규 70개 디코딩에 성공했다. 난투볼 각성 코어에 404를 주입하면 같은 각성 카드가 표시됐다. 의도적인 404는 별도 탭에서 검사했다.

첫 전투에 난투볼·투신볼 초월형을 불러오며 `preloadVisuals`를 계측했다. 수치는 로컬 파일 응답으로 실행한 단일 표본이다. 전체 페이지 로드 시간과 인터넷 지연, GPU 메모리는 포함하지 않는다. 디코딩 바이트는 가로×세로×4로 계산했다.

| 브라우저 | 요청 파일 | PNG 본문 크기 | 디코딩 크기 | 로드 완료까지 | 실패 |
|---|---:|---:|---:|---:|---:|
| [Chromium 157](chromium.json) | 5 | 307,519 B | 1,310,720 B | 168.7ms | 0 |
| [WebKit 18.4](webkit.json) | 5 | 307,519 B | 1,310,720 B | 644ms | 0 |

## 전투 시점 캡처

시드 390의 실제 서버 엔진을 실행하고 해당 이벤트까지의 스냅샷을 게임의 `ArenaView`에 공급했다. 재현을 위해 표시 시계를 캡처할 틱에 맞췄다. 공격과 피해·벽 충돌·판정은 생성하거나 수정하지 않았다. 비교 이미지의 상단 제목은 검토용이다.

[변경 전 v3.8](before.png) · [변경 후 v3.9](after.png) · [신규 7종과 투신볼 3단계](contacts.png)

| 비교 대상 | 근거 | 확인 내용 |
|---|---|---|
| 차원볼 Lv.2 | portal 64틱, 화면 67틱 | 출발·도착 게이트가 분리된다. 기본 이동에 허위 직선 타격을 그리지 않는다. Lv.9 A의 실제 warp-wake 범위는 별도로 유지한다. |
| 무하한볼 Lv.15 A | gap-crack 121틱, 화면 125틱 | 차단에 성공한 장막의 접점에서만 평면 균열과 파문이 발생한다. |
| 중력볼 Lv.15 A | gravity 52틱, 화면 67틱 | 끌어당기는 동안 입자가 타원 궤도를 따라 안쪽으로 향한다. 붕괴 중심과 지급된 반발의 타점이 분리된다. |

세 비교 전투의 이벤트 ID, 틱, 피해량과 해당 캡처 틱의 좌표·잔여 HP를 v3.8 원본 엔진과 대조했다. 일반·저사양·동작 줄이기로 24종씩 대표 프레임을 그려 초기화 오류, 누락된 이미지, 알 수 없는 피해명 및 효과 개수 상한을 검사했다. 이 검사는 선택한 시점의 프레임 검증이며 장시간 FPS나 실제 기기 계측은 포함하지 않는다.

[Chromium 전투 기록](chromium-contact.json) · [WebKit 전투 기록](webkit-contact.json) · [관련 Node 검사 44건](node-tests.txt)

## 재현

`V38_ROOT`는 `7180f3e`의 소스 루트를 가리킨다. 기본값은 `artifacts/v390/base`이다. Playwright가 별도 경로에 설치됐다면 `PLAYWRIGHT_MODULE`에 모듈 경로, 설치된 Chrome을 사용할 때는 `CHROME_PATH`에 실행 파일 경로를 지정한다.

```sh
node tools/art-v39-browser.mjs chromium
node tools/art-v39-browser.mjs webkit
node tools/contact-art-v39.mjs chromium
node tools/contact-art-v39.mjs webkit
node --test --test-concurrency=1 tests/impact-art-v39.test.js tests/signature-feedback-v31.test.js tests/visual-assets-v32.test.js tests/awakened-visuals-v32.test.js tests/visual-parts-v27.test.js tests/clarity-v34.test.js tests/milestone-hud-audio.test.js tests/replay-v331.test.js tests/overdrive-fx-v27.test.js
```
