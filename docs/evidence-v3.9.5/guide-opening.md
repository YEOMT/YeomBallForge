# S4 · 발견 도감과 오프닝

[기존](before/chromium-home-1366.png) → [변경](opening/chromium-home-1366.png) · [360px](opening/chromium-home-360.png) · [844px](opening/webkit-home-844.png)

레일 각성과 프리즘 초월의 접점에 충돌광을 배치했다. 외곽에는 황금회전, 난투, 번개, 흡혈과 원래의 철구 및 박쥐 파츠가 있다. 기존 아레나와 원화만 로드하고 궤적과 접점은 인라인 SVG 두 장으로 합성한다. 중앙 카드 두 장만 높은 우선순위로 요청하고 외곽은 작은 아이콘을 사용한다. 저사양 또는 동작 줄이기에서 움직임을 멈춘다. 원화를 새로 그리거나 영상·외부 리소스를 추가하지 않았다.

[일반 카드](opening/chromium-guide-360.png) · [확대 보기](opening/chromium-zoom-360.png) · [발견 1종 예시](opening/webkit-found-360.png) · [회귀](tests/S4.txt)

학생은 자신의 발견 목록만 받는다. 미발견 카드에는 직업명, 내부 ID, 원화 URL을 넣지 않는다. 번들에 들어가는 공개 데이터를 비밀로 취급할 수는 없다. 홈의 폭탄볼 보관 기록과 강화 카드의 능력 설명은 남겼다. 확대 시 카드 크기용 음수 마진이 터치를 가리던 360px 문제를 고치고 재검사했다.

## 로컬 브라우저 측정

|파일|LCP ms|참가 버튼 준비 ms|rAF FPS|
|---|---:|---:|---:|
|[perf-chromium.json](before/perf-chromium.json)|316|590|61|
|[chromium.json](opening/chromium.json)|296|534|61|
|[perf-webkit.json](before/perf-webkit.json)|N/A|1528|6|
|[webkit.json](opening/webkit.json)|N/A|1462|6|

각 엔진별 9개 뷰포트 1회씩의 중앙값이다. `node tools/open-v395.mjs chromium` 또는 `webkit`으로 실행한다. 변경 전에는 비교용 출력 인수로 `before`를 지정했다. 준비는 DOM 로드 후 핸들러와 중앙 hit-test가 확인된 첫 프레임, FPS는 원화 디코딩 후 약 600ms 관측이다. LCP를 지원하지 않으면 N/A다. 병행 작업과 캐시 영향이 있으며 실기기 성능 보증에 사용할 수 없다. 360px 터치와 1366px 키보드로 참가·방 생성·도감·연습 대화상자, 카드 단계 전환, 확대와 포커스 복원, 실패 시 같은 공 아이콘 대체를 확인했다. 발견 목록 1종은 로컬 fixture로 표시했다.
