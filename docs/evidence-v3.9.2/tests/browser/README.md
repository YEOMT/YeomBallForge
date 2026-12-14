# G5 · 신규 3종 브라우저 검증

[Chromium 157.0.8103.81](chromium.json)과 [WebKit 18.4](webkit.json) 모두 **PASS**. 두 브라우저에서 게임의 도감과 성장 패널을 열고 서버 엔진이 생성한 전투 구간을 실제 ArenaView에 재생했다.

| 검사 | Chromium | WebKit |
| --- | ---: | ---: |
| 화면 크기 | 6 | 6 |
| 크기별 도감 | 일반 16, 미발견 10, 퇴역 기록 1 | 일반 16, 미발견 10, 퇴역 기록 1 |
| 발견 후 대조한 카드 이름 | 69 × 6 | 69 × 6 |
| 성장 화면 | 114 | 114 |
| 화면 안으로 스크롤할 수 있는 버튼 | 330/330 | 330/330 |
| 성장 화면 최대 가로 넘침 | 0 px | 0 px |
| 전투 구간 재생 | 36 | 36 |
| 단일 화면에 유지된 효과 최대 개수 | 10 | 10 |
| 신규 PNG 크기·디코드·투명 모서리 | 32/32 | 32/32 |
| 각성 본체 강제 404 후 같은 직업 각성 카드 대체 | 3/3 | 3/3 |
| 페이지 스크립트 예외 | 0 | 0 |

- 화면은 360×800, 390×844, 844×390, 1024×768, 1366×768, 1920×1080으로 설정했다. 가로 모드와 세로 모드 모두 확인했다.
- 성장 검증은 시작 공 Lv.1과 일반 선택지, 신규 3종 Lv.2·16·20·21·22, 희귀 제안 두 가지로 구성했다. 로컬 연습용 지갑과 재현 가능한 추첨값을 사용했다. 선택지 명칭은 서버 카드와 직접 대조했다.
- 전투 시드는 39251이다. Lv.20 황금회전볼 대 기본볼, 흡혈볼 대 기본볼의 예고와 실제 정산 구간을 발췌했다. 각 해상도에서 일반·저사양·동작 줄이기를 각각 검사했다. 화면마다 철구와 송곳니의 양수 피해 및 흡혈볼의 지급 기록을 확인했다. 저사양과 동작 줄이기에서는 박쥐가 한 자세로 표시됐다.
- 첫 육안 검토에서 성장 설명에 내부 판정 용어가 남은 점을 확인했다. 계약 데이터는 유지하고 화면 표현을 정리한 뒤 다시 검사했다. 철구 캡처도 발사 직후 본체에 가려진 순간에서 두 물체가 떨어진 순간으로 바꿨다.

## 실제 화면

| 장면 | 모바일 360 | PC 1366 |
| --- | --- | --- |
| 일반 16종과 기본볼 선택 | [로스터](chromium-360-sig_pure_basic-roster.png) | [로스터](chromium-1366-sig_pure_basic-roster.png) |
| 기본볼 각성 | [상시 적용](chromium-360-sig_pure_basic-16.png) | [상시 적용](chromium-1366-sig_pure_basic-16.png) |
| 황금회전볼 제안과 각성 | [제안](chromium-360-sig_golden_spin-offer.png) · [각성](chromium-360-sig_golden_spin-16.png) | [제안](chromium-1366-sig_golden_spin-offer.png) · [각성](chromium-1366-sig_golden_spin-16.png) |
| 황금회전볼 전투 | [예고](chromium-360-sig_golden_spin-normal-warning.png) · [투척](chromium-360-sig_golden_spin-normal-flight.png) · [명중](chromium-360-sig_golden_spin-normal-impact.png) | [예고](chromium-1366-sig_golden_spin-normal-warning.png) · [투척](chromium-1366-sig_golden_spin-normal-flight.png) · [명중](chromium-1366-sig_golden_spin-normal-impact.png) |
| 흡혈볼 제안과 각성 | [제안](chromium-360-sig_vampire-offer.png) · [각성](chromium-360-sig_vampire-16.png) | [제안](chromium-1366-sig_vampire-offer.png) · [각성](chromium-1366-sig_vampire-16.png) |
| 흡혈볼 전투 | [예고](chromium-360-sig_vampire-normal-warning.png) · [명중](chromium-360-sig_vampire-normal-impact.png) · [회복](chromium-360-sig_vampire-normal-return.png) | [예고](chromium-1366-sig_vampire-normal-warning.png) · [명중](chromium-1366-sig_vampire-normal-impact.png) · [회복](chromium-1366-sig_vampire-normal-return.png) |

[Chromium 크기별 렌더링](chromium-scales.png) · [WebKit 크기별 렌더링](webkit-scales.png)

시트는 서버 전투에서 읽은 자세와 동일한 그리기 함수를 이용해 배경과 좌표만 고정한 비교 자료다. 황금회전볼은 32·48·64 px, 박쥐는 12·18·24·32 px에서 비교했다. 두 포즈 사이의 적색 채널 차이가 20을 넘는 픽셀 수는 Chromium 19·39·60·95개, WebKit 9·24·48·81개였다. 12 px에서는 날개 폭 차이가 주된 단서이며 세부 얼굴 식별은 어렵다.

## 재현 범위

```sh
node tools/roster-browser-v392.mjs chromium
node tools/roster-browser-v392.mjs webkit
node --test --test-concurrency=1 tests/roster-art-v392.test.js tests/roster-ui-v392.test.js tests/visual-assets-v32.test.js tests/impact-art-v39.test.js tests/signature-feedback-v31.test.js
```

Playwright 1.51.1을 사용했다. Playwright를 프로젝트 외부에 설치했다면 `PLAYWRIGHT_MODULE`로 진입 모듈을 지정하고 필요에 따라 `CHROME_PATH`와 `PLAYWRIGHT_BROWSERS_PATH`를 지정한다. 이 도구는 로컬 소스를 브라우저 요청에 연결한다. 시각 관련 Node 테스트는 22/22 통과했다.

**NOT RUN** — 실물 iOS Safari·Android, 실교실 30대, 학교망, 운영 AWS 및 공개 Pages. 로컬 소켓 검증은 [별도 보고서](../wss.md)에 기록했다.
