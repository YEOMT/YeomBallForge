# v2.7 전투 파츠 적용 내역

[자산 목록](../../public/assets/ball-v27/manifest.json)의 독립 PNG 24종 중 12종을 연결했다. [파츠 렌더러](../../public/visual-parts.js)는 소유자 ID, 클래스, 오브젝트 종류, 유효 좌표와 반경을 함께 확인한다. 원형 이미지의 최대 크기는 해당 오브젝트의 반경으로 제한한다. 이미지가 준비되지 않았거나 종류와 소유자가 일치하지 않으면 기존 Canvas 표현을 사용한다. 새 탄환, 공격 경로, 명중, 피해, 난수는 만들지 않는다.

## 실제 전투에서 확인한 연결

아래 틱은 시드 `230001`, Lv.16 대 Lv.16 철퇴볼(내부 `level=15`)의 랭킹 결투에서 6틱마다 기록한 스냅샷 중 해당 종류가 처음 보인 시점이다. 이벤트 발생 틱과는 다를 수 있다.

| 클래스 | 오브젝트 또는 스킬 이벤트 | 관찰 틱 | PNG 키 | 유지한 판정 정보 |
| --- | --- | ---: | --- | --- |
| `mace` | `mace` | 6 | `head`, `chain` | 머리 중심·반경·회전각. 사슬은 두 원의 테두리 사이만 잇고 KO로 분리되면 사라진다. |
| `seed` | `seed` | 66 | `bud` | 설치 위치의 발동 원과 위험 범위 점선을 각각 `r`, `dangerR`로 표시한다. |
| `seed` | 스킬 `bloom` | 138 | `bloom` | 기록된 개화 위치와 범위 안에만 꽃이 핀다. |
| `cue_master` | `hero-cue` | 66 | `cue_ball` | [기존 경로·체력 표시](../../public/hero-render.js) 사이에 보조공을 그린다. |
| `scrap_mech` | `hero-scrap-blade` | 114 | `armor` | 피격으로 장갑이 떨어진 뒤 실제 파츠의 좌표와 본체 방향을 따른다. |
| `blade` | `crescent` | 90 | `crescent` | 실제 투사체 중심, 반경, 진행각을 따른다. |
| `summoner` | `familiar` | 66 | `wisp` | 강화·각성 상태일 때만 안쪽 테두리가 생긴다. |
| `crystal` | `crystal` | 6 | `reflector` | 방어 준비 상태에서 기존 호 안쪽에 결정을 그린다. 소진 시 기존 가는 호로 돌아간다. |
| `prism` | `prism` | 66 | `shard` | 실제 분광 조각의 반경과 진행각을 따른다. |
| `beam` | 스킬 `beamcharge` | 66 | `pulse` | 충전 중인 발사 지점의 짧은 표시다. 기존 궤적과 선폭은 유지한다. |
| `portal` | 스킬 `portal` | 78 | `portal` | 실제 순간 이동 전후의 두 좌표와 기존 고리 크기를 따른다. |

## 대기 자산 12종

- `mace`의 `weight`, `joint`와 `seed`의 `seed`, `hook`, `pollen`, `basket`은 별도 공격체로 표시하지 않는다. 현행 철퇴 머리와 설치·개화가 판정 단위다.
- `scrap_mech`의 `drone`, `gravity`의 `satellite`, `hourglass`의 `gear`에는 해당 독립 개체가 없다.
- `crimson`의 `ember`, `frost`의 `shard`, `bolt`의 `spark`는 현행 돌진·충돌·범위 효과와 분리된 투사체로 쓰지 않는다. 프리즘의 `shard`는 별도 이미지다.

## 재현

```sh
node --test tests/visual-parts-v27.test.js tests/visual-v23.test.js tests/skill-effects.test.js tests/render-final-impact-v26.test.js
```

20개 통과, 실패·건너뜀 0개. [신규 테스트](../../tests/visual-parts-v27.test.js) 4개는 실제 결투 스냅샷에 대해 자산 존재, 그리기 호출 좌표, 반경 제한, 원본 불변성, 분리·누락·오류 폴백을 확인한다. 별도의 Lv.20 당구 경로 시험은 기존 각성 테스트 도우미로 시작 상태를 설정하고, 시뮬레이터가 25틱째 보낸 세 경유점과 보조공 체력 표시를 확인한다. Canvas 호출 기록과 모의 이미지 로딩을 사용하므로 PNG 디코딩과 화면 가독성은 브라우저 검증 대상이다.
