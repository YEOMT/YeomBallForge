# 수업 화면과 호환성

두 브라우저에서 루프백 서버로 교사와 학생을 별도 세션으로 접속시키고 모의 학생 3명을 더 연결했다. [Chromium 157](screens/chromium.json), [WebKit 18.4](screens/webkit.json) 모두 오류·HTTP 실패 0건이었다. Playwright 터치와 화면 크기 에뮬레이션을 썼다. 실기기와 학교망은 NOT RUN이다.

|과정|Chromium|WebKit|
|---|---|---|
|13연속, 추가 5장, 잔액 41장|[보상](screens/chromium-bonus.png)|[보상](screens/webkit-bonus.png)|
|22에서 23으로 보호 강화|[견적](screens/chromium-forge22.png) · [체급 선택](screens/chromium-bulk.png)|[견적](screens/webkit-forge22.png) · [체급 선택](screens/webkit-bulk.png)|
|선택 대기 중 새로고침, 강타 확정, 33장|[완성](screens/chromium-forge23.png)|[완성](screens/webkit-forge23.png)|
|대결과 점수 변화|[전투](screens/chromium-duel.png) · [정산](screens/chromium-change.png)|[전투](screens/webkit-duel.png) · [정산](screens/webkit-change.png)|
|교사 중계와 대진|[교사](screens/chromium-teacher.png) · [시드](screens/chromium-seeds.png)|[교사](screens/webkit-teacher.png) · [시드](screens/webkit-seeds.png)|
|리그·결선·통합 시상|[PC](screens/chromium-podium-pc.png) · [모바일](screens/chromium-podium-phone.png)|[PC](screens/webkit-podium-pc.png) · [모바일](screens/webkit-podium-phone.png)|

레벨과 성공·히든 난수는 로컬 서버에서 시험용으로 설정했다. 퀴즈 응답·강화 결제·재접속·선택·매칭·대전·정산은 실제 수업 경로를 탔다. 2경기 정산 후 직접 리그를 닫고 준결승과 결승을 진행했다. 양쪽 시상 데이터가 같고 공동 3위가 두 명 모두 노출되는지 확인했다.

## 전후 비교

[병합본 모바일 대전](../evidence-v3.9.5/flow/chromium-quick-360.png) · [이전 결과](../evidence-v3.9.5/flow/chromium-result.png)는 이전 PR의 보관 캡처다. 이번 변경에서는 순수 실력과 참가 점수를 나누고, 체급은 출전 기록에서 읽으며 우승자는 확정된 세 표에서 가져온다.

![교사 시상](screens/chromium-podium-pc.png)

대전 탭에서 [360×800](screens/chromium-league-360.png), [390×844](screens/chromium-league-390.png), [844×390](screens/chromium-league-844.png), [768×1024](screens/chromium-league-768.png)를 검사했다. 두 엔진 모두 문서 가로 넘침이 없었다. 교사 1366×768에서 폭 420px 카드 세 장을 같은 높이에, 학생 390×844에서 폭 358px 카드 세 장을 세로로 표시했다.

## 이미지 지연과 과거 리플레이

- 레일볼 초월 코어의 응답을 보류한 뒤 정상과 깨진 이미지를 따로 보냈다. 정상은 코어, 디코딩 실패는 카드 대체 이미지가 전투 시작 전 tick 0에 표시됐다. [Chromium](countdown/chromium.json) · [WebKit](countdown/webkit.json) · [대체 화면](countdown/webkit-corrupt.png)
- [과거 기록 2건](archive/archive.json)은 각 브라우저에서 원본 해시와 저장된 상태를 대조했다. [실제 재생](archive/chromium-1.png)
- 다음 패치 원화의 다운로드·광과민성·VRAM·실기기 성능은 측정하지 않았다. [인수 목록](work-art.md)

저장소 루트에서 Playwright, 브라우저 실행 파일 및 로컬 ws 의존성을 준비해 실행한다. 외부 Playwright 모듈은 PLAYWRIGHT_MODULE, Chrome 경로는 CHROME_PATH로 지정할 수 있다.

```sh
node tools/classroom-v310.mjs chromium
node tools/classroom-v310.mjs webkit
node tools/countdown-v394.mjs chromium docs/evidence-v3.10.0/countdown
node tools/countdown-v394.mjs webkit docs/evidence-v3.10.0/countdown
node tools/archive-browser-v394.mjs docs/evidence-v3.10.0/archive
```
