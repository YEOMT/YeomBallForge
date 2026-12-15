# S0 · v3.9.3 원본 재현

`33c00e6`에서 Chromium과 로컬 WebSocket으로 검사했다. 교사, 레일볼 학생은 테스트 소켓, 기본볼 학생은 브라우저에서 직접 참가했다. 테스트 서버의 레벨과 성공·제안·제안 직업 난수만 고정했다.

- [홈 1366](chromium-home-1366.png) · [홈 360](chromium-home-360.png)
- 360×800에서 [일반 강화](chromium-forge-360.png) Lv.4 → 5를 누른 좌표 (98.5, 488.27)가 [히든 유지](chromium-offer-360.png) 안에 남았다. 제안 노출 직후 같은 위치를 한 번 더 누르면 제안이 실제로 사라졌다. [좌표와 서버 결과](chromium.json)
- 정상 로딩에서는 레일볼 Lv.20 PNG가 바로 보였다. 이 PNG 하나의 응답을 1.5초 지연한 두 번째 실행에서 [3초](chromium-countdown-360.png)에는 구형 구체가 보이고 [1초](chromium-decoded-360.png)와 [경기 시작](chromium-live-360.png)에는 승인 원화가 보였다. 리그 입장 시 ArenaView가 먼저 그려지고 paintCore가 준비되지 않으면 sprite가 drawOrb와 legacyImage까지 내려간다. 카운트다운 숫자는 별도 레이어다.

재현하려면 v3.9.3 병합본에 `tools/before-art-v394.mjs`만 복사해 외부 Playwright의 `PLAYWRIGHT_MODULE`, `CHROME_PATH` 지정 후 `node tools/before-art-v394.mjs chromium`을 실행한다. 수정 후 버전에서는 의도적으로 기존 오동작 검사가 실패한다.
