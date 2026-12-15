# 이전 서버의 리플레이 확인

`tests/fixtures/replay-original-v24.json.gz`의 v2.4.0 기록 2개를 현행 `openReplay`에 전달했다. 로컬 브라우저에서 0, 1,200, 2,400틱으로 탐색하고 공, 전장 오브젝트, 결과를 압축 해제한 원래 프레임과 대조했다. 마지막 프레임·이벤트·판정의 SHA-256도 원본과 일치했다.

|브라우저|기록 1|기록 2|오류|
|---|---|---|---|
|WebKit 18.4|[20초 화면](webkit-1.png)|[20초 화면](webkit-2.png)|0|
|Chromium 157.0.8103.81|[20초 화면](chromium-1.png)|[20초 화면](chromium-2.png)|0|

[실제 해시 및 탐색 위치](archive.json) · [재현 도구](../../../tools/archive-browser-v394.mjs)

저장소 루트에서 Playwright가 읽을 수 있는 브라우저를 준비하고 `node tools/archive-browser-v394.mjs`로 재현한다. 외부 모듈과 로컬 Chrome은 `PLAYWRIGHT_MODULE`, `PLAYWRIGHT_BROWSERS_PATH`, `CHROME_PATH`로 지정할 수 있다. 기록은 저장소에 함께 보관된 시험용 원본을 사용했다. 실제 운영 중인 수업 데이터는 읽지 않았다.
