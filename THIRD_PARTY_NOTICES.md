# 소스와 자산 출처

방·전투·화면 코드는 이 저장소를 위해 작성했습니다. 기존 DS배틀로얄의 서버 권위 구조와 재접속 개념을 참고한 기준 커밋은 `5585c8ca5f262d51e3732fb2115bab6e660fefd5`입니다. 기획서 작성 시점과 구현 착수 시점의 main SHA가 일치했습니다. [기존 게임 구조 문서](https://github.com/YEOMT/DSbettleroyale/blob/5585c8ca5f262d51e3732fb2115bab6e660fefd5/docs/architecture.md)

런타임 의존성은 npm 잠금 파일에 고정했습니다.

| 라이브러리 | 용도 | 라이선스 |
|---|---|---|
| [ws](https://github.com/websockets/ws) 8.23.1 | 서버 WebSocket 연결·프레임 | MIT |
| [qrcode](https://github.com/soldair/node-qrcode) 1.5.4 | 방 참가 QR PNG 생성 | MIT |

간접 의존성의 버전·무결성·라이선스 정보는 `package-lock.json`과 각 배포 패키지에 있습니다. 클라이언트는 브라우저의 WebSocket, Canvas 2D, Web Audio를 사용합니다.

라틴 제목 글꼴 Barlow Condensed ExtraBold Italic은 SIL Open Font License 1.1에 따라 원본을 배포합니다. 원본 Git blob은 `fbb716a1922dcc8c5a939394609c1d55a6d5d292`입니다. [공식 글꼴](https://github.com/google/fonts/tree/main/ofl/barlowcondensed) · [동봉 라이선스](public/assets/Barlow-LICENSE.txt)

v3.3 전투 숫자에는 Juan Montoreano의 [Lilita One](https://github.com/google/fonts/tree/main/ofl/lilitaone)을 사용합니다. [원본 TTF](https://raw.githubusercontent.com/google/fonts/main/ofl/lilitaone/LilitaOne-Regular.ttf)를 변형 없이 오프라인 배포합니다. Git blob은 `fdec368cbd478e437f0476a538c3868723aed296`입니다. [원본 SIL OFL 1.1](https://github.com/google/fonts/blob/main/ofl/lilitaone/OFL.txt) · [저작권 및 라이선스 전문](public/assets/LilitaOne-LICENSE.txt)

대표 이미지는 내장 이미지 생성 도구로 이 게임용으로 제작한 [arena-keyart.jpg](public/assets/arena-keyart.jpg)입니다. 제작 지시는 어두운 경기장 오른쪽에서 연두색 룬을 새긴 흑연 금속 공과 작은 화염 공이 맞붙는 와이드 3D 장면, 왼쪽은 제목을 위한 여백, 이미지 안의 텍스트 없음이었습니다. 로고·경기 도형은 프로젝트에서 작성했고 전투 효과음은 실시간 합성합니다. v3.7의 별도 배경음악은 아래 사용자 제공 음원 항목에 기록합니다. v2.3의 수업 UI 아이콘은 아래 Lucide 공개 에셋을 사용합니다.

`public/assets/balls/`의 26개 캐릭터 초상화는 이 프로젝트에서 직접 그린 원본 SVG입니다. `node tools/generate-portraits.mjs`로 재생성합니다. 검객·닌자·탄성 격투가·빙결 술사·소환사 등 만화적인 전투 유형을 표현하며 외부 캐릭터 스크린샷이나 초상화를 포함하지 않습니다.

추가 콘텐츠의 기획 참고는 [Random.GG Ballfight](https://www.random.gg/ballfight)와 [Custom Balls Tutorial](https://weapon-ball-fight-wbf-official.fandom.com/wiki/Custom_Balls_Tutorial)입니다. 도감·형태 선택·발동 조건과 약점으로 정의하는 능력 구성에서 아이디어를 참고했습니다. 해당 게임의 엔진 코드·캐릭터 이미지·음원을 가져온 파일은 없습니다.

강화 경제 계산 스크립트는 최신 `packages/content/economy.js`와 실제 강화 전이를 사용합니다. 이전 기획서의 8+정답당1, +0~+20 규칙은 현재 버전에 적용하지 않습니다.

v2.2는 `tools/generate-v22-assets.mjs`에 직접 작성한 24개의 신규 원본 SVG를 더합니다. 기존 26개와 합쳐 50개의 서로 다른 프로필 자산이며, 신규 프로필의 기존 그림 별칭을 실제 자기 파일로 교체했습니다. 원본/별칭 여부와 SHA-256은 [v2.2 자산 manifest](public/assets/balls/manifest-v2.2.json)에 기록했습니다. 방패 기사, 시계 거미, 반응로, 모래시계, 파도 용, 버섯 군체 등 몸체 구조를 각각 작성했으며 외부 이미지를 복사하거나 색상만 바꾼 별칭을 신규 자산으로 세지 않습니다.

v2.2의 저음·절단·금속 방어·냉기·전기·소환/발사/적중·흡수·KO 음향은 `public/game-audio.js`의 독자적인 Web Audio 합성 레시피입니다. 외부 샘플, 대사, 상용 게임 OST를 포함하지 않습니다. 자동 검사로 노드 상한·중복 억제·owner 정리를 검증했으며 실제 사람의 청취 평가는 **NOT RUN**입니다.

## v2.3 공개 에셋과 원본 제작

[Lucide](https://github.com/lucide-icons/lucide/tree/475eff753206023fb8ae9b85d0f6d23e29096825)의 SVG 15개를 수업 참가·문제·강화·대결·도감·설정·교사 조작에 실제로 사용합니다. 커밋 `475eff753206023fb8ae9b85d0f6d23e29096825`에 고정했습니다. Lucide Icons and Contributors의 ISC 라이선스와 해당 파일이 보존하는 Cole Bemis/Feather의 MIT 고지를 [원문 전체](public/assets/ui/lucide/LICENSE)로 배포합니다. 원본 SVG, 출처 URL, SHA-256, 변환 내용은 [manifest](public/assets/ui/lucide/manifest.json)에 있습니다.

`tools/import-v23-lucide.mjs`가 원문을 내려받고 내부 SVG 도형을 로컬 모듈로 묶습니다. 표시할 때만 `currentColor`, 1.7px 선, `aria-hidden`을 적용합니다. 외부 CDN·Lucide 런타임 패키지·네트워크 요청은 사용하지 않습니다. 원본 SVG 6,263바이트, 실제 로드하는 도형 모듈 3,672바이트, 라이선스 3,208바이트입니다. SVG에는 외부 링크·스크립트·래스터 이미지가 없습니다.

신규 영웅 28개의 초상화는 `tools/generate-v23-assets.mjs`에 직접 작성한 고유 SVG 구도이며, 28개의 구체 문양은 `public/hero-render.js`의 독립 경로입니다. 기존 50개 초상화의 바이트와 SHA-256을 보존했습니다. [v2.3 자산 manifest](public/assets/balls/manifest-v2.3.json)는 78개의 서로 다른 파일과 제작 내역을 기록합니다. Lucide의 UI 도형을 캐릭터 초상화로 중복 집계하지 않습니다.

v2.3의 거품·시간·공간·부품 파괴·실제 귀환 음향도 직접 작성한 Web Audio 합성입니다. 기존 음원/음성 수 상한과 owner 정리를 유지하며, 상용 캐릭터 음성·음악·원작 로고·스크린샷을 배포하지 않습니다.

v2.4는 위 고정 Lucide 아이콘·78개 원본 초상화·기존 글꼴을 그대로 사용합니다. 영역의 타일·시계·격자·궤적과 실제 몸체 안의 변형은 `public/domain-render.js`에 작성한 Canvas 도형입니다. 추가 외부 이미지·음원·엔진 패키지는 도입하지 않았습니다. `ws`는 [공식 보안 공지 GHSA-37g9-w4hg-h9qr](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr)의 자동 pong 버퍼 문제 수정판을 포함하는 8.23.1로 고정했습니다.

v2.5는 고정된 Lucide의 책·망치·검 등 UI 도형과 동봉 ISC/MIT 고지, Barlow Condensed의 OFL 고지, 기존 78개 초상화를 유지합니다. 세 활동 탭·전투 HUD·버닝·피해 숫자는 기존 Canvas/CSS/Web Audio 구현을 확장했습니다. 추가 외부 이미지·음원·런타임 패키지는 가져오지 않았습니다. 기본 영단어 뜻 맞추기 40문항은 이번 패치에서 직접 작성한 데이터이며, 별도로 제공된 원본 TXT는 작업 환경에서 발견되지 않았습니다. 공개 기본 문항과 교사가 비공개로 업로드한 문항은 구분합니다.

레벨별 전투 연출은 Kenney Vleugels의 [Particle Pack](https://kenney.nl/assets/particle-pack)에서 가져온 PNG 6종을 사용합니다. CC0 1.0 자산으로, [공개 GitHub 배포본](https://github.com/Calinou/kenney-particle-pack/tree/ab7086639ee73be31abd87feb21bf1402d4e8144/addons/kenney_particle_pack)의 고정 커밋에서 원본 파일을 가져왔습니다. [라이선스](public/assets/vfx/kenney/LICENSE.txt)와 [파일 용도·SHA-256](public/assets/vfx/kenney/manifest.json)을 동봉합니다. 클라이언트가 로컬 텍스처를 96px 색상 마스크로 변환해 타격·KO·영역에 합성합니다.

## v2.7 VISUAL OVERDRIVE

`public/assets/ball-v27/`는 프로젝트 소유자가 제공한 `BALL_FORGE_A_v3.0.zip`의 BALL FORGE 전용 그림을 사용합니다. 원본의 `docs/sources.md`에는 OpenAI 이미지 생성과 후처리로 제작한 것으로 기록되어 있습니다. 별도 공개 라이선스 표기가 없어 Kenney CC0 자산과 구분합니다. 15개 본체를 256px PNG로 축소해 큰 카드와 공유하며, 아이콘 15개와 독립 파츠 24개는 제공된 PNG를 그대로 사용합니다. [원본 감사](docs/evidence-v2.7/asset-audit.json)와 [변환 경로 및 SHA-256](docs/evidence-v2.7/asset-source-map.json)을 참조하세요.

전투 효과는 위의 Kenney CC0 마스크, 직접 작성한 Canvas 2D 도형 및 Web Audio 합성을 사용합니다. 새 외부 런타임 패키지나 상용 영상·음원은 포함하지 않습니다. 검토 자료의 v2.6 영상 컷은 프로젝트에서 제공한 비교 자료입니다.

## v3.7 사용자 제공 배경음악

사용자가 이번 작업에 첨부하고 게임의 반복 배경음악으로 사용해 달라고 요청한 `Ball Forge.mp3`를 [public/assets/audio/ball-forge.mp3](public/assets/audio/ball-forge.mp3)에 배치했습니다. 파일 이름만 바꾸었으며 변환·편집 없이 원본 바이트를 유지합니다. 첨부 원본과 저장 파일의 SHA-256은 모두 `81ed3089ad6cbde51973ec8e9309141c51d71eefb4c36cfa15c70341edc27ec3`입니다.

출처는 **사용자 제공 음원**입니다. 별도의 저자·권리자·공개 라이선스는 확인되지 않았으며 이를 추정하지 않습니다. 이 파일에 Kenney CC0, 글꼴 OFL, Lucide ISC/MIT 등 다른 자산의 라이선스를 적용하지 않습니다. 재생은 브라우저의 HTML Audio를 사용하며 새 런타임 패키지는 추가하지 않았습니다. 기존 전투 효과음의 Web Audio 합성과는 별도로 관리합니다.
