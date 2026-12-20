# 교사 1명과 학생 4명의 브라우저 수업

[실행 기록](chromium.json) · [검사 코드](../../../tools/duo-browser316.mjs)

로컬 서버에서 교사와 학생마다 다른 Chromium 브라우저 컨텍스트를 열었다. 교사는 1440×900, 학생은 390×844, 768×1024, 360×760, 844×390을 사용했다. 교실의 대기 시간을 줄이기 위해 서버 시계를 단계 사이에 전진시켰다. 진입부터 퀴즈·강화, 대전, 시상과 다시보기까지 실제 페이지 조작과 WebSocket 응답을 사용했다.

|단계|화면|
|---|---|
|짝 신청과 마감|[학생 태블릿](chromium-pair-768.png) · [학생 가로](chromium-landscape-844.png)|
|편성 확인|[교사](chromium-review-1440.png) · [학생](chromium-review-390.png)|
|개인 강화와 리그|[강화](chromium-forge-390.png) · [학생](chromium-league-390.png) · [교사](chromium-league-1440.png)|
|경기 수락과 결선|[네 자리 동의](chromium-consent-844.png) · [교사 대진](chromium-cup-1440.png) · [학생 대진](chromium-cup-360.png)|
|전투와 관전|[교사](chromium-battle-1440.png) · [세로](chromium-battle-390.png) · [가로](chromium-battle-844.png) · [태블릿](chromium-battle-768.png)|
|복귀와 공동 시상|[새로고침 후 복귀](chromium-rejoined-360.png) · [교사](chromium-awards-1440.png) · [학생](chromium-awards-390.png) · [태블릿](chromium-awards-768.png)|
|저장 경기|[다시보기](chromium-replay-768.png)|

마지막 실행에서는 리그전이 2,400틱에 생존 수로 결정됐고 결승은 1,636틱에 KO로 끝났다. 4명 중 3명만 동의했을 때 시작하지 않는지 확인했다. 결승 중 재접속한 학생과 교사의 경기 ID가 일치했고, 스킵 후 다섯 화면이 같은 결과와 시상 데이터를 받았다. 다시보기 전송은 49조각으로 나뉘었다. 19장 모두 가로 넘침과 깨진 이미지가 없었고 페이지 오류도 없었다.

초기 캡처에서 결승 다시보기의 흑백 문구와 가로 화면의 잘림을 발견했다. 모드별 제목과 화면 배치를 바꾸고 검사에 제목·배점 문구 및 전장 하단 위치를 추가했다. 마지막 가로 캔버스는 y=1에서 시작해 383px에서 끝났다. 이후 병렬 부하 중 새 학생 탭 진입에서 12초 제한을 한 차례 초과했다. 대기 제한을 그대로 유지하고 재실행해 통과했다.

## 재현

Playwright와 Chromium이 있는 환경에서 실행한다. 별도 설치 경로라면 `PLAYWRIGHT_MODULE`과 `CHROME_PATH`를 지정한다.

```sh
node tools/duo-browser316.mjs chromium artifacts/duo-classroom
```

[도메인 네 칸과 고레벨 장면](../combat/README.md)은 별도 시뮬레이션에서 발생한 전투를 같은 게임 렌더러로 그렸다. 수업 화면 캡처와 고레벨 장면을 구분했다.
