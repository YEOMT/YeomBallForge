# S1 · 충돌 예산과 초월

기준은 main 456a22a02e7e0746bafc1b6a4596fb3068a269fa다. 빌드·콘텐츠·전투 3.9.1, 리비전 10으로 분리했다. 경제 3.9.0과 프로토콜 6은 유지했다.

- 신규 공격은 보정 전 H0와 B를 분리한다. 일격과 풍선의 합쳐진 직격도 두 몫을 나누고, 벽과 후속 주먹은 남은 B만 쓴다. 방어와 실제 HP 감소는 그 뒤 정산한다. 로컬 계측은 전송하지 않는다.
- [같은 위치·시드·방어 없는 양방향 접촉](regression/S1-comparison.csv)에서 네 주먹의 피해 합은 평시 12.4 → 12.4, 버닝 시작 4.0 → 16.8, 최대 0 → 20.0이었다. 표는 표시 단위 반올림 합이고 [원장](regression/S1-ledger.json)은 반올림 전이다. 1.60배 전타는 종료 시각을 시험에서만 연장했다.
- 최초 예고 42틱, 준비 70틱이다. 262·482틱을 지나 509틱에 사용하고 701틱 예고, 729틱 재준비를 검증했다. 연타 개시·태극 반환·벽 주행 확정·폭탄 생성·일격/풍선 몸통 접촉·잡기 확정에만 사용한다. 서버 charged로 준비 표식을 표시한다. KO와 시간 종료에서 예약을 지운다.
- 첫 시도에서는 기존 flat 원장도 같은 필드를 사용해 방어량이 NaN이 됐다. [기존 1,129경기 차이](regression/parity-S1-original.json)를 확인해 기존 원장 경로를 복원하고 신규 분리 원장에만 적용했다. [재검사](regression/parity-S1.json) 1,224/1,224건의 종료 틱·승자·양측 HP·전체 이벤트 SHA-256 일치. 프레임과 별도인 이벤트 배열을 압축 프레임에 넣었던 검사도 실제 코덱 순서로 수정했다.
- [표적 검사 204건](regression/S1.txt) 및 후속 몫이 먼저 예약돼도 몸통 몫을 보장하도록 보강한 [순서·직업 검사 185건](regression/S1-order.txt) 통과. 재현 명령은 `node --test tests/v391-budget.test.js tests/v391-ready.test.js tests/v39-normal.test.js tests/v39-hidden.test.js tests/signature-combat-v3.test.js tests/signature-refinement-v31.test.js tests/duel-consent-v38.test.js`와 [해시 대조 도구](../../tools/parity-v391.mjs) 상단을 참고한다.
