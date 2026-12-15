# S1 외력·제어 경로 감사

적이 대상의 이동을 바꾸는 시점에 서버의 `deniesMotion`을 적용한다. 자신과 환경에 의한 이동은 허용한다. 투사체 자체의 반사와 궤적, 직접·지속 피해, 실제 본체 접촉은 그대로 판정한다.

| 검사한 경로 | 처리 |
|---|---|
| signature-primitives | impulse, launch, teleport, slow를 시전자와 대상 기준으로 판정한다. 중력장·공간 접힘·접근 차단은 외력과 실제 명중을 분리한다. |
| signature-grab39 | 잡기 시작과 유지 시 아머를 확인한다. 시작 불가 시 몸통 충돌 피해는 남기고 잡기 자원을 쓰지 않는다. |
| domain-control | 적 감속은 신규 적용을 거부한다. 이미 걸린 감속은 보호 중 본인 감속만 적용하며 종료 시각을 늘리지 않는다. |
| hero-contracts | 시간 정지 등 강제 정지를 새로 걸거나 적용할 때 확인한다. 위치 교환은 양 측을 커밋 직전 확인하여 부분 이동을 막는다. |
| heroes, domain-legacy-motion, mechanics | 당김·사슬·중력·속도 변경, 보조공, 장벽, 수류, 분신 반사와 감속을 조사했다. 투사체 자체의 이동과 시전자 자신의 이동은 유지한다. |

속도와 외력의 직접 대입, 제어 함수, 위치 교환과 잡기 경로를 정적 검색했다. 발동 조건을 분리하기 위해 아래 표적 테스트는 Lv.18 기본볼에 서버 내부 함수로 8틱짜리 보호를 시작한다. 실제 클래스의 발동 조건이나 장기 승률을 검증하는 시험은 별도다.

- `node --test tests/v393-control.test.js` 7/7 통과. 감속 중첩, 강제 정지, 위치 교환과 순간 이동, 중력·공간 접힘·접근 차단의 명중, 투신의 접촉과 잡기를 확인했다.
- 기존 회귀 211/211 통과. `node --test --test-concurrency=2 tests/hero-contracts-v23.test.js tests/heroes-v23.test.js tests/signature-augments-v3.test.js tests/signature-combat-v32.test.js tests/domain-restoration-v24.test.js tests/domain-motion-v24.test.js tests/v39-hidden.test.js`
