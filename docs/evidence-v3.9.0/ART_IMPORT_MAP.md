# v3.9-art-2 이미지 인수

원본은 BALL_FORGE_v3.9_Art.zip의 `ball-forge-v39/`다. ZIP 84개 항목의 중복 경로, 허용 경로·확장자, 암호화 여부와 압축 해제 후 파일별 SHA-256을 대조했다. `node tools/import-art-v39.mjs <ball-forge-v39 폴더>`로 검사를 재현할 수 있다. [실측 인수 기록](art/verified.json)에 원본 ZIP과 manifest의 해시, 운영 파일별 해시와 바이트 수, 알파 분포, 128 이상 알파 영역, 여백, 중심 오차 및 부품 기준점을 보관했다. ZIP 외부 512px 부품 원본은 입수 대상에서 제외했다.

| 직업 ID | 경로 ID | 부품 |
|---|---|---|
| sig_brawler | brawler | fist |
| sig_taichi | taichi | guard |
| sig_rail | rail | shoe |
| sig_bomb | bomb | charge |
| sig_one_punch | one_punch | fist |
| sig_balloon | balloon | 없음 |
| sig_warlord | warlord | grip_open, grip_closed |

원래 `classes/<경로 ID>/` 아래의 파일을 동일 상대 경로로 `public/assets/ball-v32/`에 배치했다. 이미지 바이트 변경 없이 512px 카드 21개, 256px 코어 21개, 128px 아이콘 21개와 256px 부품 7개를 가져왔다. 기존 234개 파일과 ID·경로·해시 충돌이 없다. 기존 기록의 `one_punch` 직업은 그대로 유지된다. 투신볼의 화면명에서 ‘(가칭)’만 제외했다.

도감과 슬롯은 카드·아이콘을 지연 로드하고 전투는 참가한 직업의 해당 단계 코어와 부품을 사전 로드한다. Lv.16에서 각성형, Lv.20에서 초월형으로 전환하고 Lv.21과 22에서도 같은 초월형을 쓴다. 신규 부품은 원본 manifest의 접점을 기준으로 배치한다. 닫힌 손도 열린 손 배율과 손목 기준점을 쓴다. 폭탄의 몸통 지름은 서버 물체 반경에서 계산하며 색 테두리는 현재 소유자를 나타낸다.
