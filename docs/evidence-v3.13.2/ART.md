# 36개 연출 후보와 원화 사용 기록

[전체 파일 목록](art.csv)에는 public 아래 경로, SHA-256, PNG 크기와 알파, 바이트 수, 빌드 일치 여부, 직업·역할·활성 여부를 기록했다. 675개 이미지 중 PNG 579개는 실제 디코딩과 비어 있지 않은 픽셀을 검사했고 나머지는 파일 단위로 대조했다. 현행 및 보관용 매핑의 고유 파일 519개가 대소문자를 포함해 일치하며 빌드에도 원본 바이트로 들어갔다. 도감 카드는 전투용 파츠로 쓰지 않았다.

**필수 신규 원화 0개, 제작 보류 0개.** 기존 본체와 독립 파츠로 실루엣을 유지했다. 나선과 충돌 법선 등 움직임에 따라 달라지는 모양은 캔버스로 그린다. 후보의 색이나 재질도 단계·판정에 맞춰 바뀐다. 예를 들어 씨앗은 기존 원본 색을 그대로 쓴다. 신규 PNG의 외곽 잘림 검수는 해당 없음. 이미지 실패 시 기존 도형 경로와 상태 테두리를 사용하며 모든 파일을 개별로 차단하는 브라우저 검사는 미실행이다.

[36종 화면](ui/signature-36.png) · [5종 연속 장면](ui/contact-phases.png) · [시드·틱](ui/moments.json) · [실제 이미지 및 앵커 맵](../../public/visual-map-v32.js) · [판정별 합성](../../public/identity-ink.js)

D는 본체 지름, r은 해당 오브젝트 반경, u는 전장 좌표 단위다. 회전 중심은 별도 표기가 없으면 이미지 중앙이다. 크기 뒤의 숫자는 축소 검토용 권장 최소 표시 폭(px)이며 판정 크기를 확대하는 하한은 아니다. 최소 검수 뷰포트는 390×844였다. 사망·만료·재생 구간 교체 시 잔여 상태를 표시하지 않는다. 동작 감소 설정에서는 잔상과 흔들림을 줄이고 상태와 진행 표식을 유지한다.

| 후보 | 결정 | 파일 | 중심·회전 | 크기, 최소 px | 표시 시작 → 종료 |
|---|---|---|---|---|---|
| 일격 · 거대 주먹 | 재사용 + 코드 | [ball_one_punch_part_fist.png](../../public/assets/ball-v32/classes/one_punch/parts/ball_one_punch_part_fist.png) | 손목 .25/.5 → 접점, 진행축 | 2.096D ×1.23, 24 | 주먹 준비·충돌 → 잔상 종료 |
| 일격 · 원뿔형 일격 충격 | 코드 | [그리기](../../public/identity-ink.js) | 접점, 충격 법선 | 21u, 10 | 유효 직접타 → 246ms |
| 일격 · 벽 파쇄 | 코드 | [그리기](../../public/identity-ink.js) | 벽 접점, 내측 | 약 20u, 12 | 실제 벽 후속 → 410ms |
| 풍선 · 팽창 광택막 | 코드 | [그리기](../../public/identity-ink.js) | 본체, 방사 | 최대 1.30D, 24 | 준비 전 12틱 → 사용 |
| 풍선 · 눌린 외피 | 재사용 + 코드 | [ball_balloon_core.png](../../public/assets/ball-v32/classes/balloon/ball_balloon_core.png) | 중심, 충격 법선 | 0.70D × 1.20D, 24 | 접촉 → 3틱 압축·6틱 반발·6틱 복원 |
| 풍선 · 복원 공기 링 | 코드 | [그리기](../../public/identity-ink.js) | 본체, 방사 | 1.05~1.57D, 24 | 탄성 접촉 → 15틱 |
| 투신 · 거대 양손 | 재사용 + 코드 | [ball_warlord_part_grip_open.png](../../public/assets/ball-v32/classes/warlord/parts/ball_warlord_part_grip_open.png) [ball_warlord_part_grip_closed.png](../../public/assets/ball-v32/classes/warlord/parts/ball_warlord_part_grip_closed.png) | 손목 .25/.5, 회전·상하반전 | 1.067D, 18 | 준비 → 실제 잡힘 → 해제·취소 |
| 투신 · 메치기 균열 | 코드 | [그리기](../../public/identity-ink.js) | 벽 접점, 법선 | 약 20u, 12 | 유효 벽 피해 → 410ms |
| 황금회전 · 회전 철구 | 재사용 + 코드 | [ball_golden_spin_part_steelball.png](../../public/assets/ball-v32/classes/golden_spin/parts/ball_golden_spin_part_steelball.png) [ball_golden_spin_part_steelball_transcend.png](../../public/assets/ball-v32/classes/golden_spin/parts/ball_golden_spin_part_steelball_transcend.png) | 철구, 회전 부호 | 2r, 10 | 발사 → 소멸 |
| 황금회전 · 황금 나선 | 코드 | [그리기](../../public/identity-ink.js) | 전장 중앙, 경로 방향 | 반경 54u, 28 | 완성 → 소진 또는 180틱 |
| 황금회전 · 완성 오라 | 코드 | [그리기](../../public/identity-ink.js) | 본체, 방사 | D+8u, 26 | 완성 → 2타 사용 또는 180틱 |
| 철퇴 · 과열 철퇴 | 재사용 + 코드 | [ball_mace_part_head.png](../../public/assets/ball-v32/classes/mace/parts/ball_mace_part_head.png) [ball_mace_part_chain.png](../../public/assets/ball-v32/classes/mace/parts/ball_mace_part_chain.png) | 머리와 본체 연결축 | 2r+4u, 12 | 벽 충전 1~3회 → 접촉 |
| 철퇴 · 암석 파쇄 | 코드 | [그리기](../../public/identity-ink.js) | 벽, 법선 | 약 20u, 12 | 3충전 벽 피해 → 410ms |
| 난투 · 연속 주먹 | 재사용 + 코드 | [ball_brawler_part_fist.png](../../public/assets/ball-v32/classes/brawler/parts/ball_brawler_part_fist.png) | 손목 .25/.5, 고정 조준축 | 0.595D, 12 | 유효 명중 → 85ms |
| 난투 · 피니시 주먹 | 재사용 + 코드 | [ball_brawler_part_fist.png](../../public/assets/ball-v32/classes/brawler/parts/ball_brawler_part_fist.png) | 같은 손목, 상하 합류 | 0.792D, 15 | 마지막 명중 → 158ms |
| 레일 · 과열 레일 조각 | 재사용 + 코드 | [ball_rail_part_shoe.png](../../public/assets/ball-v32/classes/rail/parts/ball_rail_part_shoe.png) | .35/.5, 접촉 법선 | 0.647D, 12 | 실제 활주 → 발사·중단 |
| 레일 · 선두 충격파 | 코드 | [그리기](../../public/identity-ink.js) | 발사점, 진행축 | 반경 17~33u, 16 | 완주 후 발사 → 205ms |
| 모래시계 · 뒤집힌 모래시계 | 재사용 + 코드 | [ball_hourglass_part_gear.png](../../public/assets/ball-v32/classes/hourglass/parts/ball_hourglass_part_gear.png) | 출발점, 역회전 | 20u, 12 | 회귀 → 10틱 뒤 반전 완료 |
| 모래시계 · 고대 시계판 | 코드 | [그리기](../../public/identity-ink.js) | 출발점, 방사 | 34u, 20 | 회귀 → 24틱 이내 |
| 모래시계 · 시간 균열 | 코드 | [그리기](../../public/identity-ink.js) | 출발점에서 복귀점 | D, 16 | 회귀 → 11틱 잔상·24틱 균열 |
| 진자 · 금빛 추 | 재사용 + 코드 | [ball_pendulum_core.png](../../public/assets/ball-v32/classes/pendulum/ball_pendulum_core.png) [pendulum_arc_fx.png](../../public/assets/ball-v32/classes/pendulum/parts/pendulum_arc_fx.png) | 천장 고정점에서 추까지 | D, 22 | 스윙 → 자유 비행·잡힘 |
| 진자 · 정점 충돌 | 코드 | [그리기](../../public/identity-ink.js) | 스윙 하단, 고정점 축 | ±5°·10° 눈금, 18 | 스윙·5° 실타 → 피드백 종료 |
| 중력 · 중력핵 | 코드 | [그리기](../../public/identity-ink.js) | 장 중심, 방사 | 현행 장 반경, 18 | 중력장 생성 → 붕괴 |
| 중력 · 수축 폭발 | 코드 | [그리기](../../public/identity-ink.js) | 중심, 안쪽 | 수축 반경 15→3u, 12 | 마지막 22틱 → 폭발 |
| 프리즘 · 삼각 프리즘 | 재사용 + 코드 | [ball_prism_projectile_shard.png](../../public/assets/ball-v32/classes/prism/parts/ball_prism_projectile_shard.png) | 투사체, 발사축 | 2r, 8 | 분광 → 명중·소멸 |
| 프리즘 · 백색광 집광 | 코드 | [그리기](../../public/identity-ink.js) | 본체 7홈, 발사축 | D+4u, 22 | 서로 다른 3색 → 다음 발사·9틱 뒤 집광 |
| 씨앗 · 갈색 씨앗 | 재사용 + 코드 | [ball_seed_projectile_seed.png](../../public/assets/ball-v32/classes/seed/parts/ball_seed_projectile_seed.png) | 설치점, 고정 | 12u, 8 | 설치 → 성장 1/3 |
| 씨앗 · 새싹 | 재사용 + 코드 | [ball_seed_part_bud.png](../../public/assets/ball-v32/classes/seed/parts/ball_seed_part_bud.png) | 설치점, 고정 | 최대 16u, 9 | 1/3 → 2/3 |
| 씨앗 · 가시꽃 | 재사용 + 코드 | [ball_seed_part_bloom.png](../../public/assets/ball-v32/classes/seed/parts/ball_seed_part_bloom.png) | 설치점, 방사 | 22u, 12 | 2/3 → 수거·폭발·만료 |
| 로봇 · 분리 장갑 | 재사용 + 코드 | [ball_robot_part_armor.png](../../public/assets/ball-v32/classes/robot/parts/ball_robot_part_armor.png) | 장갑, 본체 연결축 | 2r, 10 | 분리 → 소멸·회수 |
| 로봇 · 재합체 기계 팔 | 재사용 + 코드 | [ball_robot_part_armor.png](../../public/assets/ball-v32/classes/robot/parts/ball_robot_part_armor.png) | 회수점 → 본체, 회전 | 22~24u, 14 | 실물 재합체 → 410ms |
| 폭탄 · 부착 본체 | 재사용 + 코드 | [bomb_attach.png](../../public/assets/ball-v32/classes/bomb_reborn/parts/bomb_attach.png) | 상대 앞쪽, 속도축 | 상대 0.60D × 최대 1.35, 12 | 부착 → 기폭·KO |
| 폭탄 · 불붙은 도화선 | 재사용 + 코드 | [bomb_fuse.png](../../public/assets/ball-v32/classes/bomb_reborn/parts/bomb_fuse.png) [bomb_warning.png](../../public/assets/ball-v32/classes/bomb_reborn/parts/bomb_warning.png) | 폭탄에서 우상단, 고정 | 폭탄의 0.62배, 6 | 부착 → 기폭·KO |
| 폭탄 · 화염 폭발 | 재사용 + 코드 | [bomb_blast_ring.png](../../public/assets/ball-v32/classes/bomb_reborn/parts/bomb_blast_ring.png) | 기폭점, 방사 | 반경 0.75~1.63r, 18 | 실제 기폭 → 230ms |
| 조류 · 밀물 선두 | 재사용 + 코드 | [current_wave.png](../../public/assets/ball-v32/classes/current/parts/current_wave.png) [current_trail.png](../../public/assets/ball-v32/classes/current/parts/current_trail.png) | 물결, 속도축 | 3.6r, 14 | 출발 → 반환 |
| 조류 · 썰물 물거품 | 재사용 + 코드 | [current_return_wave.png](../../public/assets/ball-v32/classes/current/parts/current_return_wave.png) [current_vortex.png](../../public/assets/ball-v32/classes/current/parts/current_vortex.png) | 복귀축, 반전 | 3.6r, 14 | 복귀 → 종료·왕복 성공 시 12틱 소용돌이 |
