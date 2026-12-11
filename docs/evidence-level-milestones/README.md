# 레벨 구간별 전투 연출 검증

기준선은 `996a6cdcb1750e3cd563b6192e35be06b5d3998a`이며, [재현 도구](../../tools/level-milestone-browser.mjs)로 실제 공통 시뮬레이션과 Canvas 렌더러를 검사했다. 이전 [타격감 증거](../evidence-game-feel/README.md)는 덮어쓰지 않았다. [기준선 JSON](before/report.json)과 [변경 후 JSON](after/report.json)에 실제 빌드·시드·사건·프레임 해시와 검사 결과를 보관한다.

## 화면 비교

| 범위 | 화면 |
| --- | --- |
| 실제 합법 Lv.4/5/10/15/20, 변경 전 | [5개 자연 전투 장면](before/natural-milestones.png) |
| 같은 자연 전투, 변경 후 | [5개 접촉 장면과 Lv.20 후속 반응](after/natural-milestones.png) |
| 빔·방어·영역·필살기 | [실제 자연 발생 사건](after/natural-special-families.png) |
| 동일 접촉의 구간별 연출만 비교 | [렌더러 전용 3배 확대](after/isolated-tier-recipes.png) |
| 모바일 일반, 변경 전 / 후 | [전](before/mobile-normal.png) · [후](after/mobile-normal.png) |
| 모바일 저사양 / 모션 줄이기 | [저사양](after/mobile-low.png) · [모션 줄이기](after/mobile-reduced.png) |

낮은 레벨의 실제 카탈로그에는 mace가 없다. 그래서 합법 빌드인 cannon Lv.4, thorn Lv.5, crystal Lv.10, mace Lv.15/20을 사용했다. 같은 공·상대·특성·시드의 전후 스냅샷을 비교하며, 임의 체력·위치·게이지·강제 명중을 주입하지 않았다. 추가 빔은 Lv.15, 영역과 실매듭인형사의 필살기 경고는 Lv.20에서 자연 발생했다. 해당 필살기의 자연 해결 사건은 관측하지 못했으므로 경고 캡처를 성공 판정이나 피해 증거로 사용하지 않는다.

변경 후 자연 전투 모음의 여섯째 칸은 실제 다음 스냅샷을 기존 PresentationClock에 공급하여 접촉 후 표시 시간 **73.13ms**의 반응을 보여 준다(tick 2084). 다섯 접촉 칸의 타이밍은 기준선과 같다. 별도 3배 확대 모음은 한 기록 사건의 `presentationTier`만 0–4로 바꾼 순수 렌더링 진단이다. 합법적인 저레벨 mace 경기나 실제 화면 크기로 설명하지 않는다. 확대 모음의 높은 단계 장식 일부는 진단 타일 경계에 걸리므로, 실제 경기 안의 크기와 가시성은 자연 전투 캡처를 기준으로 본다.

## 검증 범위

- 합법 자연 경기 8개의 모든 수집 스냅샷 해시와 전체 사건 해시가 기준선과 같다. 이 표본의 물리·피해·최종 HP·승자·종료 tick은 바뀌지 않았다. 전체 공 조합의 밸런스 증거는 아니다.
- Lv.4 공격자와 Lv.20 상대의 혼합 경기를 전체 재생해 공격자 ID 기준 연출 단계 0/4가 적용되는지 확인했다. 피격자의 단계로 바뀌지 않았다. 입력 기록에는 새 연출 필드를 추가하지 않았고 JSON도 재생 전후 동일했다.
- 일반 표시와 최대 2프레임 리플레이의 최종 tick·HP·사건 seq가 같았다. 모션 줄이기에서는 표시 정지·느린 재개·pulse·잔상이 모두 0이었다.
- 같은 접촉·나이·단계를 두 번 그렸을 때 픽셀이 같았고, 다섯 단계의 픽셀 해시는 서로 달랐다. 캡처 전에 텍스처 6개의 decode 성공을 확인했다.
- 모바일 일반/저사양/모션 줄이기에서 효과·잔상 상한, destroy 뒤 RAF 정지와 오디오 owner/node 반환을 검사했다. 실제 이미지와 텍스트가 잘리지 않는지 캡처를 열어 확인했다.

최종 변경 후 **6묶음 PASS**, 기준선 **2묶음 PASS**였다. 전후 8개 PNG를 저장했고 실행 전후 runtime 지문이 같았다. 최종 지문은 `08f4e20ca24638ce4122ff7eeb8b194f58d8b8cc2adaf8a746cb47700380809e`이다. 자연 전투와 별도 확대 비교를 열어 상위 단계의 충격파·잔광을 확인했다.

## 모바일 렌더링 관측

다른 CPU 검사와 Git 압축 작업을 멈춘 뒤, 같은 자연 기록의 tick 1752–2103을 60개 스냅샷·100ms 간격으로 각 1회 재생했다. 시뮬레이션은 측정 전에 끝냈다. 모두 390×844의 headless Chromium이며 실제 모바일 GPU 측정이 아니다.

| 조건 | Canvas CPU P95 | RAF 간격 P95 | RAF 50ms 초과 | 보관 효과 최대 | 공별 잔상 최대 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 기준선 일반 | 2.20ms | 16.8ms | 0 | 6 | 4 |
| 변경 후 일반 | 2.30ms | 16.7ms | 0 | 6 | 4 |
| 변경 후 저사양 | 2.80ms | 16.7ms | 0 | 6 | 4 |
| 변경 후 모션 줄이기 | 2.80ms | 16.7ms | 0 | 11 | 0 |

효과는 일반 96개/저사양 24개 상한 안에 있었으며, 모션 줄이기의 정지·pulse는 0이었다. 각 변경 후 조건은 준비 구간을 제외한 365개 렌더 프레임을 측정했다. JS/네트워크 오류는 0건이고 모든 조건에서 RAF 종료와 오디오 owner/node 0을 확인했다. 단일 짧은 관측이므로 성능 개선·저사양 기기 적합성·누수 부재를 주장하지 않는다.

## 재현

Node 24.22.3과 Playwright Chromium 134.0.6998.35에서 실행했다. 런타임 의존성 설치 뒤 Playwright 모듈·브라우저 캐시 경로를 설치 환경에 맞게 지정한다. 이미 있는 기준선 폴더는 덮어쓰지 말고 `LEVEL_BASELINE_ROOT`로 재사용 경로를 지정한다.

```powershell
New-Item -ItemType Directory artifacts/level-milestone-baseline
git archive --format=tar --output=artifacts/level-milestone-baseline.tar 996a6cdcb1750e3cd563b6192e35be06b5d3998a apps packages public package.json package-lock.json
tar -xf artifacts/level-milestone-baseline.tar -C artifacts/level-milestone-baseline
$env:PLAYWRIGHT_MODULE = '<installed playwright>/index.mjs'
$env:PLAYWRIGHT_BROWSERS_PATH = '<installed browser cache>'
$env:LEVEL_PHASE = 'before'
node tools/level-milestone-browser.mjs
$env:LEVEL_PHASE = 'after'
node tools/level-milestone-browser.mjs
```

`LEVEL_OUT`은 출력 경로, `LEVEL_CHECK`는 특정 검사 이름만 선택한다. 기본 최종 실행은 필터 없이 모든 검사를 수행했다. 초안에서 가장 큰 타격이 종료 직전에 발생해 6초 창이 짧아지는 검사 실패가 있었으며, 실제 기록 범위 안에서 마지막 60개 프레임을 선택하도록 도구를 교정했다. 실패 기록은 ignored `artifacts/level-milestone-diagnostics`에 남겼고 게임 코드는 바꾸지 않았다.

실기기 모바일 GPU/FPS·터치, 사람이 느끼는 타격감·청취·진동, 자연 수업 UI 세션 및 공개 서버 배포는 이 검사에서 **NOT RUN**이다. 별도 오디오 합성 검사의 원자료는 [audio-pcm.json](audio-pcm.json)에 보존한다.
