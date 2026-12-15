# WebKit 18.4 결선 화면 검사

`node tools/cup-browser-v394.mjs webkit docs/evidence-v3.9.4/cup-ui`로 루프백 서버에 교사·학생 브라우저를 따로 연결하고 나머지 학생 3명은 소켓으로 참여시켰다. 실제 iPhone 또는 iPad에서 실행한 검사는 아니다.

[교사 카운트다운 수정 전](webkit-countdown-before.png)에는 어두운 임시 구체가 보였다. [수정 후](webkit-start.png)에는 참가자 원화가 카운트다운 중에도 보인다. 대진과 배치는 매번 달라진다. 승률이나 프레임별 차이를 비교하는 실험은 아니다.

- [교사 1366×768](webkit-play-1366.png), [1920×1080](webkit-play-1920.png), [1024×768](webkit-play-1024.png)
- [학생 360×800](webkit-play-360.png), [390×844](webkit-play-390.png), [430×932](webkit-play-430.png), [768×1024](webkit-play-768.png), [844×390](webkit-play-844.png)
- [자기 경기](webkit-personal.png), [공동 시청](webkit-shared.png), [대진표 함께 보기](webkit-split.png), [결과](webkit-results.png), [다음 라운드](webkit-next.png)

첫 측정에서 844×390으로 회전한 뒤 220ms 시점에 이전 768×1024 캔버스 해상도가 읽혀 비율 오차가 47.28%로 기록됐다. 새 화면 크기가 적용된 후 렌더링 프레임 두 번을 기다리도록 검사 도구를 고쳤다. 허용 오차 0.5%와 44px 터치 기준은 유지했다. 스타일시트 추가 중 실행한 검사에서는 opening.css가 404를 반환해 파일 작성 후 재검사했다. [마지막 검사 결과](webkit.json)
