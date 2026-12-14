# v3.9.2 변경 기록

- **G0** [원화 인수](art/QA.md). 새 운영 PNG 32장과 기존 304장, 별도 아카이브 레지스트리.
- **G1** [로스터](G1.md). 기본볼을 일반 선택지에 추가하고 폭탄볼은 과거 기록에 보존했다. 히든 10종은 합산 3%, 균등 추첨이다. 시작 공 basic과 레거시 vampire는 별개다.
- **G2** [기본볼](G2.md). 능력은 몸통 충돌에만 영향을 미치는 출전 체급으로 계산한다. 영역과 초월은 상시 패시브다.
- **G3** [황금회전볼](G3.md). 이동 충전과 예고 방향 고정, 궤적과 반사, 접선 충격을 구현했다. [거리·상대 유형별 적중](balance/distance.csv)은 발사 3,086건을 실제 철구 ID로 추적했다.
- **G4** [흡혈볼](G4.md). 정산된 송곳니 공격만 회복 자격을 얻는다. 같은 틱의 피해가 사망을 확정하면 회복할 수 없다. 각성 효과는 실제 유효 영역에서만 적용된다.
- **G5** [전체 결과](README.md). 로컬에서 과거 폭탄 영수증과 진행 중 제안의 처리를 허용했다. 이전 버전의 실시간 명령은 계속 거부한다. 교실, 직접 대결, 자동·수동 중계, 양쪽 엔진 브라우저, 69개 선택, 26종 대진과 구버전 재생을 검사했다. [미달 사항](unresolved.md)을 남겼다.

## 재현

Node 24에서 `npm ci --ignore-scripts`, `npm run build`, `npm test` 순서로 진행한다. 기존 검사용 파일이 많은 작업공간에서는 Git 추적 파일만 별도 디렉터리에 복사한다. Pages용 로컬 빌드에 한해 BALLFORGE_PAGES_BUILD=1과 저장소의 BALLFORGE_WS_URL 값을 사용했다. 빌드와 검사는 운영 서버를 기동하거나 변경하지 않는다.

```sh
node tools/roster-economy-v392.mjs <base-checkout>
node tools/roster-trials-v392.mjs --job sig_pure_basic --series tuned --out artifacts/pure-tuned.json
node tools/roster-trials-v392.mjs --job sig_golden_spin --series selected --out artifacts/gold-selected.json
node tools/roster-trials-v392.mjs --job sig_vampire --series tuned --out artifacts/fang-tuned.json
node tools/roster-envelope-v392.mjs
node tools/roster-distance-v392.mjs
node tools/roster-report-v392.mjs
```

첫 명령에는 기준 SHA의 체크아웃 경로를 지정한다. 후보군 선택값은 initial, 기본볼 growth/tuned, 황금회전볼 tuned/final/selected, 흡혈볼 tuned이다. [전체 대진 명령](balance/README.md)과 [수업 실행 방법](tests/wss.md), [브라우저 실행 방법](tests/browser/README.md)을 함께 참조한다.
