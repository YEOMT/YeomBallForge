// v3.1 reads only recorded IDs and confirmed events. Labels for Lv.9, 15
// and 20 are short display aliases, never new ability or damage sources.
const moves={
  gomu_pirate:['교차 난타','이중 팽창','반동 돌진','쐐기 연타','거대 낙하','접힘 강타','폭풍 난타','초거대 철권','반동 유성'],
  muhahan:['접힘 절단','엇갈린 파동','반전 장막','이중 수렴','사출 회랑','접근 봉쇄','푸른 접힘','자색 해일','무한 경계'],
  mace:['벽 파편','회전 돌풍','내리치기','반동 올려치기','쌍철퇴 소용돌이','균열 추적','사방 압착','거신의 쌍추','천공 낙하'],
  seed:['덩굴 연결','세 갈래 꽃잎','가시 갑옷','가시 발아','연쇄 꽃폭죽','거대 열매','세계수 포위','나선 개화','정원 재생'],
  cue_master:['두 번째 쿠션','흰 공 가속','정조준','세 벽 폭발','더블 히트','귀환 사격','네 벽 결정타','브레이크 샷','관통 직격'],
  scrap_mech:['파츠 추적','장갑 복구','코어 가속','협공','로켓 주먹','배기 궤적','편대 강하','거신 합체','대기권 돌파'],
  crimson:['벽 폭발','잔불 누적','재돌진','연쇄 폭발','재점화','불새 추격','태양 폭발','일식','불새 돌격'],
  frost:['서리 파쇄','빙판 자국','냉기 반격','조각 재결집','빙벽 돌출','얼음꽃','빙하 파쇄','눈사태','빙결 반격'],
  bolt:['추가 질주','전류 연결','종점 낙뢰','지그재그','핀 왕복','과충전 방전','백색 섬광','연쇄 전도','뇌운 방전'],
  blade:['역회전','갈래 검기','발도','원형 베기','쌍월 귀환','재참격','열두 달','보름달','그림자 발도'],
  portal:['공간 충격','입구 전이','탄환 보관','재출현','폐문 폭발','출구 사격','기습','균열 붕괴','차원 포화'],
  summoner:['잔상 돌진','표적 도약','그림자 확대','교차 협공','쌍방 급습','재합류','군단 돌진','포위 사냥','거대 그림자'],
  crystal:['반사','저장 파편','방패 밀치기','거울상','파편 회수','방벽 돌진','반사 역류','파편 폭풍','성문 압착'],
  beam:['관통파','부채꼴','재조준','중심선','광선 합류','마무리탄','집중 관통','수평선','광탄 연사'],
  prism:['벽 분광','빛 회수','굴절','세 색 섬광','백색탄','굴절 고리','일곱 빛','백색 별','무지개 감옥'],
  gravity:['중심 충격','벽 충격파','위성 이탈','우물 붕괴','역방향 파동','별똥별','특이점','초신성','위성 낙하'],
  hourglass:['모래탄','잔상 재현','위치 회귀','반격선','시간 협공','귀환 관통','기억 반격','열두 시각','열두 갈래']
};
// Short names for secondary steps in order 3ABC, 6ABC, 12ABC, 18ABC.
// Used on confirmed actions only. Selection cards retain their full copy.
const supporting={
  gomu_pirate:['짧은 잽','풍선 방어','벽 차기','쌍주먹','압축 포탄','맞반동','엇박자 훅','충돌 팽창','회수 주먹','갑판 협공','대폭발','마지막 반동'],
  muhahan:['청색 매듭','밀어내기','간격 방어','끌림 선','역류','잔류 장막','회수 고리','측면 사출','차단 반격','접힘 격자','경계 방출','중앙 결계'],
  mace:['끝 밀기','회전 가속','중량 타격','반동 납추','보조 철구','인양 관절','벽 연타','반경 확장','벽 균열','벽 충격 저장','회전축 전진','추가 낙하'],
  seed:['씨앗 심기','개화 유도','씨앗 회수','뿌리 갈고리','꽃가루 주머니','씨앗 바구니','덩굴 감속','새싹 생성','갑옷 씨앗','추가 덩굴','꽃 재발사','열매 수확'],
  cue_master:['첫 쿠션','보조 공','조준선','경로 띠','넓은 큐','각도 조준','충전 보존','보조 공 복귀','조준 연장','경계 쿠션','추가 보조 공','중심 재조준'],
  scrap_mech:['장갑 분리','장갑 회수','경량 가속','추진 장갑','자석 팔','방열판','파츠 전환','조립 반발','저체력 가속','파츠 재점화','원거리 회수','코어 과충전'],
  crimson:['불씨 심기','열기','벽 가속','화약 고리','불꽃 꼬리','분사구','쌍불씨','점화','방향 전환','폭탄 꽃','불길 재생','경계 도약'],
  frost:['서리 파동','벽 서리','얼음막','얼음 송곳','스케이트','얼음 왕관','남은 냉기','고드름','얼음막 복원','경계 파쇄','얼음 통로','왕관 재결정'],
  bolt:['신속 조준','전하','전력 저장','점화 코일','전도 핀','낙뢰 고리','준비 단축','추가 핀','전력 보존','즉시 충전','모서리 핀','잔여 전력'],
  blade:['첫 휘두르기','초승달 연장','칼집 충전','작은 달','갈라진 날','달빛 칼집','검무 연결','초승달 재생','잔상 회피','추가 달','검기 반사','발도 완충'],
  portal:['후방 출구','잔류 입구','방향 유지','가속 링','접촉 테두리','보조 링','출구 보정','재진입 파열','공간탄','양쪽 출구','경계 입구','출구 발사대'],
  summoner:['충돌 잔상','표식','그림자 회수','그림자 리본','추적 발톱','검은 망토','잔상 조준','쌍둥이 소환','그림자 분리','잔상 재생','표식 이전','그림자 결집'],
  crystal:['정면 방어','조각 생성','몸통 방패','반사경','위성 고리','방패 날개','결정탄','파편 고정','방패 수리','반사탄 분리','조각 순환','보조 방벽'],
  beam:['충전 연장','넓은 파동','속사','집속 렌즈','보조 렌즈','보조 전지','충전 보존','양방향 파동','세 번째 탄','추가 파동','부채꼴 반사','추가 사격'],
  prism:['세 갈래 광선','중심 집중','빛 자국','보조 프리즘','오목 렌즈','회전 유리','바깥 빛','집광 폭발','재굴절','색 추가','끝빛 회수','경계 굴절면'],
  gravity:['중심 인력','반발','작은 별','중량 고리','반발 링','두 번째 위성','후방 우물','근접 반발','타원 궤도','추가 인력','척력 확장','공전축 이동'],
  hourglass:['피격 기록','발자취','귀환점','기록 구슬','추적 시침','모래 고리','방향 기록','잔상 조정','모래 폭발','기록 복제','궤적 역재생','귀환점 재사용']
};
// Battle aliases also resolve on older, read-only replays.
// The renderer also runs standalone in replay tools. Keep these aliases
// checked against every server card, including the six awakenings.
const rosterLabels={
  sig_stormcloud:{"3": ["급속 설치", "굵은 벼락", "동선"], "6": ["순풍", "표적", "굵은 전선"], "9": ["회로 재개", "마침표", "고속 방전"], "12": ["순환", "낙뢰 충격", "전기 족쇄"], "15": ["촘촘한 배선", "사중주", "과전류"], "18": ["번개 예보", "뇌심", "합선"], "20": ["폭우전선", "만뢰천옥", "천둥 그물"], "16": ["천벌", "전자 감옥"]},
  sig_blackfang:{"3": ["멀리 뛰기", "예리한 이빨", "그림자 걸음"], "6": ["질풍", "심연의 턱", "검은 심장"], "9": ["속사냥", "턱 힘", "이탈"], "12": ["큰 입", "약점 사냥", "검은 뼈"], "15": ["긴 추격", "피의 냄새", "질긴 가죽"], "18": ["달빛 추격", "붉은 이빨", "밤의 장막"], "20": ["그믐 사냥", "일식포식", "밤의 귀환"], "16": ["광란의 사냥", "심연의 포식자"]},
  sig_tagbomb:{"3": ["쏜살같이", "멀리멀리", "큰 폭탄"], "6": ["재추격", "밀어내기", "방화복"], "9": ["막판 질주", "재도주", "폭풍압"], "12": ["조준 추격", "여유", "폭약 추가"], "15": ["철인", "재빨리", "돌려 돌려"], "18": ["덮치기", "빈틈 탈출", "불꽃놀이"], "20": ["번개 전달", "약 올리기", "최후의 술래"], "16": ["얼음땡", "돌고 도는 폭탄"]},
  sig_baseball:{"3": ["긴 배트", "강타", "선구안"], "6": ["배트 컨트롤", "당겨치기", "기다림"], "9": ["정교함", "스위트 스폿", "위기 집중"], "12": ["끊어치기", "대포", "응원석"], "15": ["연속 타격", "중심 타격", "결정구"], "18": ["집중 타석", "장타 훈련", "홈 관중"], "20": ["타격의 신", "장외포", "끝내기 홈런"], "16": ["교타의 달인", "괴력의 타자"]},

  sig_iai:{3:["쾌속","칼끝","예리함"],6:["속검","여유","강검"],9:["바람걸음","축기","잔흔"],12:["재정비","검로","격풍"],15:["무영보","재축적","급소"],16:["이도류","무심"],18:["질풍","바람결","검압"],20:["섬광난무","무형검","천하일검"]},
  sig_siege:{3:["급속장전","거리측정","중포탄"],6:["전개훈련","안전거리","폭발탄"],9:["속사","낙하가속","포구압"],12:["추가탄창","근접대응","충격파"],15:["재배치","직격","장갑판"],16:["자주포","요새"],18:["일제사격","탄도계산","고폭탄"],20:["융단폭격","천공중포","최후의 요새"]},
  sig_angler:{3:["합사","몸통박치기","큰 바늘"],6:["릴 손잡이","여유줄","빠른 손"],9:["질긴 줄","물살","선수치기"],12:["초릿대","등치싸움","미끼"],15:["풀스윙","대어 강타","재투척"],16:["작살낚시","플라이피싱"],18:["급류","거센 파도","능숙한 손"],20:["월척","심해의 사슬","바다의 왕"]},
  sig_bido:{3:["손놀림","회귀","독날"],6:["풍차","비상","얇은 날"],9:["쾌투","넓은 칼끝","연속 베기"],12:["이중 투척","빠른 귀환","깊은 상처"],15:["장전","정중앙","상처 벌리기"],16:["만천화우","그림자 급습"],18:["잔영투척","칼바람","혈흔"],20:["천수귀환","무한비도","사망유희"]},
  sig_judge:{3:["속기","벌금","의사봉"],6:["과속단속","추징","법복"],9:["추적","배상명령","위엄"],12:["현장검증","엄벌","신속심리"],15:["집중수사","구형","증인보호"],16:["현행범 체포","엄중 판결"],18:["잠복","최종변론","즉결심리"],20:["약식재판","무기징역","최후의 심판"]},
  sig_potential:{"3":["축전","간격","밀어내기"],"6":["도체","여유","완충재"],"9":["전류","이탈","방벽"],"12":["번쩍","정렬","재가동"],"15":["낙차","절연","반동"],"16":["전위차","절연경계"],"18":["뇌광","유전체","완충벽"],"20":["절연붕괴","이중방전","척력폭주"]},
  sig_meteor:{"3":["암핵","불티","여열"],"6":["돌파","화선","광속"],"9":["운철","열풍","재점화"],"12":["폭심","화구","잔광"],"15":["낙성","연소","속열"],"16":["대기권돌파","작열유성우"],"18":["천추","열류","재연"],"20":["궤도폭격","백색화염","연속낙하"]},
  sig_daesong:{"3":["정권","쌍권","보법"],"6":["철권","속권","포착"],"9":["집중","솔침","전진"],"12":["강골","교차","전환"],"15":["일심","연격","재진입"],"16":["송림권장","질풍연무"],"18":["금송","솔바람","돌파"],"20":["대송정권","송풍연권","솔바람보법"]},
  sig_slot:{"3":["행운","첫 회전","달콤"],"6":["세 쌍","회전","세공"],"9":["별의 기회","기대","꽝 방지"],"12":["세 잎","연장","저축"],"15":["다시 한 칸","급행","성벽"],"16":["행운의무대","보너스무대"],"18":["별빛","속행","안전"],"20":["슈퍼스타","피버타임","기적의한칸"]},
  sig_golden:{"3":["강슛","조준","기회"],"6":["발등","골문","재정비"],"9":["골잡이","정밀","리커버리"],"12":["강축","인사이드","추격"],"15":["결정력","궤도","기세"],"16":["홈그라운드","원투패스"],"18":["결승포","프리킥","찬스"],"20":["무회전","감아차기","골든골"]},
  sig_fencing:{"3":["바늘끝","넓은 스텝","침착"],"6":["날 세우기","사뿐한 발","칼받이"],"9":["명중의 결","반걸음","관찰"],"12":["점 찌르기","이탈","흘리기"],"15":["마침표","엇박자","역전 찌르기"],"16":["왕실 검로","겹달 결투장"],"18":["금별","무도회","봉쇄 해제"],"20":["일점관통","교대 연무","다시 앙가르드"]},
  sig_eclosion:{"3":["첫 실","눈 뜬 날개","가벼운 허물"],"6":["촘촘한 실","은빛 테두리","재정비"],"9":["이른 잠","얇은 칼날","비켜 날기"],"12":["한 겹 더","접힌 독니","긴 활공"],"15":["탈피 본능","마지막 깃","나비걸음"],"16":["비단 정원","인분의 회랑"],"18":["영역의 베틀","영역의 인분","영역의 바람"],"20":["월광 절단","두 나래의 춤","허물 가르기"]},
  sig_polarity:{"3":["두꺼운 철심","빠른 반전","전류 한 줄"],"6":["받침판","정류핀","긴 이음"],"9":["별의 껍질","전환 완충","전하 유지"],"12":["긴 수명","정류 회로","교차 반발"],"15":["겹철심","마지막 정렬","강전류"],"16":["철심 자기장","성광 자기장"],"18":["영역의 철갑","영역의 정류","영역의 교차"],"20":["양극 방벽","순환 전류","극점 충돌"]},
  sig_paint:{"3":["원색","넓적붓","잉크 자국"],"6":["겹칠","속건","전사"],"9":["깊은 색","롤러","번지기"],"12":["진한 밑칠","느린 건조","맞춤 잉크"],"15":["색의 메아리","접어 그리기","실크스크린"],"16":["거대한 붓","쌍붓 공방"],"18":["금분","대형 팔레트","무지개 인장"],"20":["한 방울의 우주","대칭 판화","두 번째 인쇄"]},
  sig_twin_shadow:{"3":["든든한 그림자","조금 더 함께","가벼운 그림자"],"6":["넓은 어깨","맞잡은 힘","빠른 재회"],"9":["첫 번째 방패","합일의 첫 일격","맞물린 걸음"],"12":["질긴 그림자","오래 맞잡기","끊기지 않는 재회"],"15":["끝까지 지켜줄게","둘이 모은 힘","다시 하나로"],"16":["쌍영수호","영합회랑"],"18":["영역의 수호","영역의 합일","영역의 귀환"],"20":["쌍영일체","교대하는 그림자","수호의 응축"]},
  sig_daldong:{"3":["밑간","앞치마 주머니","든든한 한 끼"],"6":["손끝 계량","빠른 장보기","단단한 집게"],"9":["진한 양념","재료 냄새","뜨거운 앞치마"],"12":["숙성의 시간","놓친 한 조각","장사의 내공"],"15":["비법 완성","마지막 장보기","불판 무게"],"16":["비법 양념장","사장님의 동선"],"18":["영역 손맛","영역 식재료","영역 장사"],"20":["사장님의 손맛","불판 삼연타","불판 뒤집기"]},
  sig_shooter:{"3":["기초 사격","넓은 렌즈","손에 익은 탄창"],"6":["단단한 탄두","긴 호흡","빠른 노리쇠"],"9":["집중 사격","명료한 조준점","준비된 한 발"],"12":["강철 탄두","끝까지 감시","빈틈 없는 장전"],"15":["침착한 사수","큰 접안렌즈","연속 실패 보정"],"16":["정밀 사격장","감시 초소"],"18":["영역 탄두","영역 감시","영역 장전"],"20":["일점격파","더블 탭","교차 감시"]},
  sig_rebound:{"3":["가벼운 발놀림","단단한 고무","질긴 고무"],"6":["빠른 가열","묵직한 가열","묵직한 중심"],"9":["달아오른 질주","뜨거운 정면승부","버티는 고무"],"12":["되살아나는 속도","고압 고무","충격 완화"],"15":["빨간 가속선","빨간 강타","단단한 중심"],"16":["가속체질","고압체질"],"18":["한계 가속","한계 압축","탄력 보존"],"20":["레드라인","고압단발","퀵리바운드"]},
  sig_bomb_reborn:{"16":["속성 도화선","압축 화약고"],"3":["빠른 점화","장약 충전","압력 고리"],"6":["재장전","고밀도 폭약","반발각"],"9":["짧은 도화","폭심 집중","벽 압박"],"12":["연속 부착 숙련","철갑 폭약","강한 폭압"],"15":["초단 심지","압축층","도탄 자세"],"18":["영역 점화","영역 폭심","영역 압박"],"20":["완전 기폭","이중 폭심","폭압왕"]},
  sig_current:{"16":["대밀물","대썰물"],"3":["첫 파도","되돌아오는 힘","넓은 물길"],"6":["밀물 가속","빠른 귀환","물결 안정"],"9":["전방 수압","반류 충격","물마루 정리"],"12":["고압 물줄기","조석 리듬","파도 확장"],"15":["밀물의 벽","썰물 응집","해류 보존"],"18":["영역 밀물","영역 썰물","영역 조석"],"20":["급류관통","갈래해류","대해일"]},
  sig_dice:{"16":["운명 고정","쌍주사위"],"3":["안정된 리듬","기초 반발","큰눈 집중"],"6":["재빠른 눈","벽의 주사위","빛나는 눈"],"9":["쌍연타","중력 방향","정면의 육면체"],"12":["안정 루트","큰 충격","한방 확률"],"15":["연타 완성","벽 뒤집기","최고의 눈"],"18":["영역 리듬","영역 충격","영역 강운"],"20":["연타의 운명","충격의 운명","강타의 운명"]},
  sig_mason:{"16":["요새연성","이중연성"],"3":["석벽 확장","충격 반사","빠른 연성"],"6":["석재 단단함","탄성 석벽","안정된 진"],"9":["요새 건축","압력 회수","정확한 배치"],"12":["이음매 강화","기울어진 벽","재연성"],"15":["장성 강화","벽꿍 위력","연성 가속"],"18":["영역 성벽","영역 반사","영역 지속"],"20":["불멸석벽","거울성벽","붕괴연성"]},
  sig_pendulum:{"16":["속진 진자","장진 진자"],"3":["가벼운 진동","넓은 호","중앙 강타"],"6":["황동 축","긴 현","관성 전달"],"9":["주기 조율","호의 끝","절정 타격"],"12":["흔들림 유지","장진 스윙","묵직한 반동"],"15":["정교한 진자","궤도 확장","금빛 추"],"18":["영역 속진","영역 장진","영역 추격"],"20":["절정의 추","쌍진 반향","공명 충격"]},
  sig_sporearmor:{"16":["맹독 군락","균사 갑주"],"3":["독성 증폭","껍질 경화","흩날림"],"6":["진한 포자","반응 갑주","넓은 갓"],"9":["균사독","포자 복구","오래 남는 향"],"12":["독의 응축","방패 겹","균사 낙하"],"15":["심층 독성","철갑 균사","균사 재생"],"18":["영역 맹독","영역 갑주","영역 군락"],"20":["대포자 개화","불멸의 균갑","군체 확산"]},
  sig_pure_basic:{"3":["단단한 핵","가벼운 튕김","바른 중심"],"6":["중량 압축","빠른 굴림","균형 잡기"],"9":["두꺼운 구피","높은 탄성","정확한 충돌"],"12":["무거운 정면","반사의 연속","흐트러지지 않는 중심"],"15":["밀도 완성","끊김 없는 굴림","정직한 강타"],"16":["중전차","완전체"],"18":["초밀도","내구 반발","초정밀 구체"],"20":["절대체","초탄성체","완전구체"]},
  sig_golden_spin:{"3":["균일한 회전","경쾌한 투척","접선 전달"],"6":["골든 리듬","빠른 철구","비틀린 일격"],"9":["회전 균형","곡면의 호","잔류 회전"],"12":["철구 연마","재투척 숙련","원심 반발"],"15":["황금비 집중","되튐 조절","회전의 축"],"16":["황금장방형","회전일체"],"18":["회전 증폭","연속 박자","파장 전달"],"20":["완전한 황금회전","쌍철구의 기적","무한회전의 계승"]},
  sig_vampire:{"3":["첫 갈증","잔혈 흡수","야행 본능"],"6":["송곳니 연마","안정된 혈맥","급습"],"9":["깊은 이빨","진홍 맥동","피의 분노"],"12":["빠른 물기","응축 생명력","어둠의 발걸음"],"15":["사냥 본능","혈액 보존","광란의 송곳니"],"16":["불사의 혈족","혈귀의 광란"],"18":["혈색 추격","핏빛 축복","피의 공명"],"20":["혈월의 포식","심홍 광란","피의 균형"]},
};
const expansion={
  sig_stormcloud:['낙뢰'],sig_blackfang:['사냥'],sig_tagbomb:['술래 폭발'],sig_baseball:['스윙'],
  sig_iai:['발도'],sig_siege:['곡사포'],sig_angler:['낚시'],sig_bido:['비도 투척'],sig_judge:['재판'],
  sig_potential:["전위차",["방전","거리","척력"],["절연붕괴","이중방전","척력폭주"]],
  sig_meteor:["유성 분사",["돌진","불꼬리","가속"],["궤도폭격","백색화염","연속낙하"]],
  sig_daesong:["송풍권",["한방","연타","추격"],["대송정권","송풍연권","솔바람보법"]],
  sig_slot:["트리플 릴",["행운","회전","보험"],["슈퍼스타","피버타임","기적의한칸"]],
  sig_golden:["골문 슈팅",["강슛","조준","기회"],["무회전","감아차기","골든골"]],
  sig_fencing:["투셰",["정밀","발놀림","리포스트"],["일점관통","교대 연무","다시 앙가르드"]],
  sig_eclosion:["고치와 두 날개",["비단","비늘가루","활공"],["월광 절단","두 나래의 춤","허물 가르기"]],
  sig_polarity:["주먹과 별",["철심","정류","교차"],["양극 방벽","순환 전류","극점 충돌"]],
  sig_paint:["스탬프 인쇄",["발색","붓질","도장"],["한 방울의 우주","대칭 판화","두 번째 인쇄"]],
  sig_twin_shadow:["반가면의 수호",["수호","합체","재회"],["쌍영일체","교대하는 그림자","수호의 응축"]],
  sig_daldong:["열네 가지 손맛",["손맛","장보기","내공"],["사장님의 손맛","불판 삼연타","불판 뒤집기"]],
  sig_shooter:["고정 스코프",["정밀","감시","장전"],["일점격파","더블 탭","교차 감시"]],
  sig_rebound:["벽 반사 열기",["가속","강타","탄력"],["레드라인","고압단발","퀵리바운드"]],
  sig_bomb_reborn:["부착 기폭",["도화","폭약","폭압"],["완전 기폭","이중 폭심","폭압왕"]],
  sig_current:["밀물과 썰물",["수압","회류","파폭"],["급류관통","갈래해류","대해일"]],
  sig_dice:["운명의 1~6",["연타","충격","강운"],["연타의 운명","충격의 운명","강타의 운명"]],
  sig_mason:["임시 연성벽",["장벽","반사","연성술"],["불멸석벽","거울성벽","붕괴연성"]],
  sig_pendulum:["천장 진자운동",["속진","진폭","충격"],["절정의 추","쌍진 반향","공명 충격"]],
  sig_sporearmor:["방어 포자갑옷",["독포자","갑주","균사"],["대포자 개화","불멸의 균갑","군체 확산"]],
  sig_pure_basic:['몸통 충돌'],
  sig_golden_spin:['회전 철구'],
  sig_vampire:['송곳니'],
  sig_brawler:["난투 연타",["속권","강권","보법"],["백렬난무","최후의 너클","파고드는 난타"]],
  sig_taichi:["태극 되치기",["유수","반격","회류"],["무극수","천지반격","음양교대"]],
  sig_rail:["레일 충각",["질주","충각","선회"],["종단질주","파쇄충각","반사연선"]],
  sig_bomb:["도화 폭발",["도화","폭압","도탄"],["초단도화","압축폭발","도화왕복"]],
  sig_one_punch:["거대 주먹",["강권","벽쇄","축권"],["필살정권","파성일격","완성된 정권"]],
  sig_balloon:["탄성 반발",["팽창","탄성","수축"],["왕풍선 충돌","슈퍼바운드","압축반격"]],
  sig_warlord:["잡아 메치기",["강완","회전","벽쇄"],["패왕메치기","천하회전","파성낙하"]]
};
const contacts={
  sig_stormcloud:'electric',sig_blackfang:'slash',sig_tagbomb:'blast',sig_baseball:'toll',
  sig_iai:'slash',sig_siege:'blast',sig_angler:'water',sig_bido:'slash',sig_judge:'toll',
  sig_potential:'beam',
  sig_meteor:'blast',
  sig_daesong:'jab',
  sig_slot:'blast',
  sig_golden:'ricochet',
  sig_fencing:'slash',sig_eclosion:'organic',sig_polarity:'parry',sig_paint:'blast',
  sig_twin_shadow:'parry',sig_daldong:'organic',sig_shooter:'ricochet',sig_rebound:'rubber',
  sig_bomb_reborn:'blast',
  sig_current:'beam',
  sig_dice:'ricochet',
  sig_mason:'rubble',
  sig_pendulum:'swing',
  sig_sporearmor:'organic',
  sig_pure_basic:'part',sig_golden_spin:'ricochet',sig_vampire:'slash',
  sig_brawler:'jab',sig_taichi:'parry',sig_rail:'skid',sig_bomb:'blast',
  sig_one_punch:'haymaker',sig_balloon:'rubber',sig_warlord:'swing',
  gomu_pirate:'stretch',muhahan:'refraction',
  mace:'rubble',seed:'organic',cue_master:'ricochet',scrap_mech:'part',crimson:'flame',
  frost:'ice',bolt:'electric',blade:'slash',portal:'teleport',summoner:'summon-hit',
  crystal:'glass',beam:'beam',prism:'prism-shot',gravity:'void',hourglass:'time'
};
const offsets={9:0,15:3,20:6};
const subOffsets={3:0,6:3,12:6,18:9};
const cache=new Map();
export function signatureStyle(id){
  if(typeof id!=='string'||!id)return;
  if(cache.has(id))return cache.get(id);
  const fields=id.split(':'),[prefix,job,stage,side]=fields;
  const added=Object.hasOwn(expansion,job)&&expansion[job];
  if(prefix!=='v3'||fields.length!==4||!added&&!Object.hasOwn(moves,job))return;
  if(added&&stage==='base'&&side==='a'){
    if(job==='sig_pure_basic'||job==='sig_rebound')return;
    const style={job,level:2,lane:0,side,contactLabel:added[0],sound:contacts[job]};
    cache.set(id,style);return style;
  }
  if(stage==='base'&&side==='a'&&(job==='gomu_pirate'||job==='muhahan')){
    const style={job,level:2,lane:0,side,contactLabel:job==='gomu_pirate'?'탄성 주먹':'간격 조율',sound:contacts[job]};
    cache.set(id,style);return style;
  }
  const domain=stage==='domain',level=domain?16:Number(stage),lane='abc'.indexOf(side);
  if(!domain&&(![3,6,9,12,15,18,20].includes(level)||stage!==String(level))||side.length!==1||lane<0||lane>(domain?1:2))return;
  if(added){
    const contactLabel=rosterLabels[job]?.[level]?.[lane]??(domain?undefined:level===20?added[2][lane]:added[1][lane]+' Lv.'+level);
    const move=offsets[level]!=null?contactLabel:undefined;
    const style={job,level,lane,side,domain,move,contactLabel,sound:contacts[job]};
    if(job==='sig_pure_basic'||job==='sig_rebound')style.passive=true;
    cache.set(id,style);return style;
  }
  const move=moves[job][offsets[level]+lane];
  const contactLabel=move||supporting[job][subOffsets[level]+lane];
  const style={job,level,lane,side,domain,move,contactLabel,sound:contacts[job]};
  cache.set(id,style);
  return style;
}

// The owner of a blocked hit is the defender. Never turn a charge,
// a rejected spawn, a blocked shot or 0 damage into a hit or a finisher.
export function signatureSignal(e,revision=0){
  const style=signatureStyle(e.abilityId);
  if(!style||style.passive)return;
  if(e.type==='hit'){
    if(!(e.damage>0))return;
    const end=revision<5&&!!e.decisive,first=(e.strike??1)===1;
    return {style,phase:'impact',end,first,weight:e.kind==='brawler-fist'&&e.final?2:end?3:first?style.level>=9?2:1:0};
  }
  if(e.type==='block'&&e.blocked>0||e.type==='heal'&&e.healing>0)
    return {style,phase:'resolve',weight:1};
  if(e.type==='signature-cue'||e.type==='signature'||e.type==='signature-warning'){
    const phase=e.phase==='link'||e.phase==='resolve'?e.phase:'setup';
    return {style,phase,weight:phase==='setup'?0:1};
  }
}

const cueWords={
  harvest:'수확',cushion:'쿠션','rail-charge':'쿠션',reassemble:'장갑 회수',reassembly:'재조립',
  'double-cue':'흰 공 가속',detach:'장갑 분리','seed-link':'덩굴 연결','vine-cross':'덩굴 접촉',
  'mace-rebound':'철퇴 반동','twin-strike':'쌍철퇴',split:'분열','pocket-return':'포켓 귀환',
  'return-wall':'벽 반동','mirror-gate':'거울 이동','castle-mirror':'성채 반사','fire-road':'불길 돌파',
  'ice-break':'얼음막 파괴',soul:'그림자 회수',spectrum:'세 색 섬광',eject:'위성 이탈',shatter:'서리 파쇄',
  discharge:'방전',trapdoor:'입구 전이',capture:'탄환 보관',deflect:'수정 반사',through:'관통파',
  fan:'파동 분리',retarget:'재조준',finale:'마무리탄',pincer:'협공',rewind:'위치 회귀',recall:'귀환'
};
export function noticeFor(e){
  const signal=e.signal;
  if(!signal||signal.phase==='setup'||!signal.weight)return;
  const {style,phase,first,end}=signal;
  if(phase==='impact'&&!first&&!end)return;
  if(e.type==='heal')return {priority:3,text:'회복 +'+e.healing};
  if(e.type==='block')return {priority:3,text:'방어 '+e.blocked};
  const title=(e.type==='signature-cue'&&(e.kind==='double-cue'&&phase==='resolve'?'더블 히트':cueWords[e.kind]))||style.contactLabel;
  if(!title)return;
  if(phase==='impact')return {priority:end?5:style.level>=15?4:2,text:title+(end?' · 결정타':' · 적중')};
  if(e.type==='signature'&&e.chain>1)return {priority:3,text:title+' · '+e.chain+'단 연계'};
  const n=Number.isInteger(e.count)&&e.count>0?e.count:0;
  return {priority:phase==='resolve'||n>1?3:1,text:title+(n&&(n>1||e.kind==='cushion'||e.kind==='harvest')?' ×'+n:'')};
}

// One line per fighter, anchored to the existing HUD. Only the first paid
// contact and the decisive hit of a root can take the line for damage.
export function bestNotice(events,id,now){
  let best=null;
  for(let i=events.length-1;i>=0;i--){
    const e=events[i];
    if(!e.notice||e.sourceId!==id||now-e.at>=620||e.at>now)continue;
    if(!best||best.priority<e.notice.priority)best=e.notice;
  }
  return best;
}

export function signatureSound(e){
  const s=e.signal;
  if(!s)return;
  if(s.phase==='impact'){
    if(!s.weight)return;
    if(s.end&&s.style.level===20)return 'coda';
    if(s.style.job==='seed'&&s.style.side==='b')return 'blossom';
    if(s.style.job==='frost'&&s.style.side==='c'||s.style.job==='crystal'&&s.style.side==='a')return 'parry';
    return s.style.sound;
  }
  if(e.type==='signature-warning')return 'windup';
  if(e.type==='signature'&&e.kind==='transcend')return 'release';
  if(e.type==='signature-cue'&&s.phase!=='setup'){
    if(['reassemble','reassembly'].includes(e.kind)&&s.phase==='resolve')return 'relock';
    if(e.kind==='harvest')return 'return';
    if(['rail-charge','cushion','double-cue'].includes(e.kind))return 'ricochet';
    return 'link';
  }
  if(e.type==='heal')return 'return';
  if(e.type==='block')return 'guard';
}
