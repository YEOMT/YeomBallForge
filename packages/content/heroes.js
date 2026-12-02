// HERO UNIVERSE: authoritative fixed-tick tuning and UI metadata. No RNG/economy.
const rows=[
['fuse_bomber','폭탄광','fire','폭탄을 튕겨 연쇄 폭발','굴러가는 폭탄은 주인도 맞습니다.','나도 맞아요 · 밀린 폭탄과 긴 도화선',2,'대형 도화선','residual_heat,wall_charge,stability',168,18,.65,39,'코믹',2,0,0],
['spark_alchemist','점화술사','fire','가루를 깔고 불꽃으로 점화','자기 불꽃이 가루에 닿을 때만 발화합니다.','점화 탄을 차단하거나 가루 밖으로 이동',2,'연소진','residual_heat,pulse_focus,stability',180,24,1,42,'마법',1,1,0],
['ember_pact','홍염계약자','fire','체력을 태워 잠깐 폭주','체력을 내고 뿔을 펼친 뒤 잠시 접힙니다.','체력 비용과 접힌 뿔의 빈틈',2,'붉은 맹약','residual_heat,impact_rhythm,stability',216,18,1.2,38,'히어로',0,0,2],
['tai_chi','태극권사','water','밀린 힘을 모아 되치기','전면에서 받은 충격 일부를 손바닥에 저장합니다.','약한 연타·뒤쪽·지속 피해',2,'대회전 되치기','guard_riposte,stability,wall_charge',180,18,.6,50,'히어로',0,0,1],
['bubble_crafter','거품장인','water','거품으로 밀고 터뜨리기','내구도가 있는 거품이 밀고 터져 물결을 냅니다.','거품을 일찍 파괴해 공간 유지 방해',2,'왕거품','reinforced_parts,wall_charge,stability',180,18,.7,23.4,'마법',0,1,0],
['iceberg_sculptor','빙산조각가','water','빙산을 밀어 길을 막기','양쪽이 밀 수 있는 얼음은 움직일 때만 때립니다.','빙산을 밀거나 파괴',2,'빙하선','reinforced_parts,wall_charge,stability',204,18,.7,16,'마법',0,1,0],
['magnet_lord','자기황제','lightning','쇠붙이 궤도를 휘게 하기','금속 태그 탄의 방향만 제한해서 바꿉니다.','에너지·비금속·몸체 접근',3,'극성 반전','pulse_focus,wall_charge,stability',180,18,.7,65,'히어로,메카',1,1,0],
['photon_disc','광륜라이더','lightning','벽을 타고 돌아오는 원반','두 벽 반사 뒤 실제로 돌아와야 다시 던집니다.','원반이 멀리 있을 때 접근',2,'광륜 항로','quick_return,wall_charge,stability',168,18,.6,7,'히어로',1,0,0],
['volt_yoyo','전격요요','lightning','요요를 뻗고 감아 때리기','머리가 뻗고 돌아오며 평소 줄에는 피해가 없습니다.','줄 안쪽과 측후방 접근',3,'전류 회수','quick_return,impact_rhythm,stability',120,18,.7,65,'히어로',0,0,2],
['sand_regent','모래군주','earth','모래로 막거나 큰손 공격','방어와 손 공격이 모래 세 칸을 함께 사용합니다.','연타로 모래를 먼저 소모',3,'사막 손아귀','guard_riposte,wall_charge,stability',180,30,1.1,64,'마법',0,0,1],
['scrap_mech','분해합체봇','earth','장갑이 벗겨지면 무기로','실제 직접 피해로 잃은 장갑이 무기로 바뀝니다.','공격 파츠가 늘수록 방어 감소',1,'최종 조립','long_reach,impact_rhythm,stability',90,18,.65,35,'메카',0,0,2],
['domino_builder','도미노설계자','earth','도미노를 쓰러뜨려 밀기','예고한 세 자리 중 한 칸씩 순차로 활성화합니다.','첫 칸 옆으로 회피',2,'왕도미노','pulse_focus,wall_charge,stability',180,24,.6,25,'코믹',0,1,0],
['symbiote','공생체','nature','잘려도 다시 자라는 촉수','두 촉수는 실제로 잘리고 재생까지 공격하지 못합니다.','넓은 공격으로 두 촉수를 절단',3,'공생 포효','reinforced_parts,impact_rhythm,stability',72,30,.6,48,'히어로',0,0,4],
['gulper','꿀꺽몬','nature','작은 탄을 먹고 크게 뱉기','작은 일반 탄을 먹으면 몸이 무거워지고 커집니다.','근접 베기·빔·커진 피격 면적',2,'왕꿀꺽포','pulse_focus,wall_charge,stability',168,18,.6,9,'코믹',1,0,0],
['burrower','굴착대장','nature','땅속으로 지나가 솟구치기','목적지를 예고하고 실제 경로로 이동합니다.','보이는 출구와 고정 후딜',2,'지각 돌파','pulse_focus,wall_charge,stability',210,21,.9,32,'코믹',0,0,1],
['flash_draw','섬광일섬','blade','길을 예고하고 단숨에 베기','고정 경로를 따라 벽에 반사하는 짧은 질주입니다.','예고를 피하고 회복 중 접근',2,'번쩍이는 세 꺾임','pulse_focus,wall_charge,stability',192,27,1.3,10,'히어로',0,0,1],
['duel_guard','결투기사','blade','칼로 받아치고 빈틈 찌르기','짧은 정면 패링 성공 때 반격권을 얻습니다.','측후방·빔·지속 피해',3,'결정 반격','guard_riposte,impact_rhythm,stability',108,13,.65,50,'히어로',0,0,2],
['crescent_reaper','그믐사신','blade','낫 끝으로 걸어 끌어오기','손잡이에는 피해가 없고 바깥 낫끝만 당깁니다.','낫 안쪽 사각과 느린 회전',2,'그믐 수확','long_reach,impact_rhythm,stability',72,18,.9,48,'마법',0,0,1],
['infinity_adept','무한술사','space','가까운 공격을 늦추고 밀기','장막 밖에서 안으로 들어온 대상만 세 번 늦춥니다.','빔·안쪽 공격·다수 작은 탄',3,'경계 압축','pulse_focus,wall_charge,stability',210,18,.7,65,'마법',0,1,0],
['chronarch','시공군주','space','작은 시간장을 잠깐 멈추기','좁은 원 안의 운동만 잠시 정지하며 시간은 흐릅니다.','긴 예고와 좁은 영역',2,'시계의 틈','pulse_focus,wall_charge,stability',240,30,.7,42,'마법',1,1,0],
['room_surgeon','공간외과의','space','구역 안 위치를 맞바꾸기','합법 좌표만 교환하고 원래 자리에 베기를 남깁니다.','구역 이탈과 막힌 출구',2,'공간 봉합','pulse_focus,wall_charge,stability',228,27,.9,82,'마법',0,1,0],
['trickster','장난꾸러기','summon','장난감 덫으로 퉁겨 보내기','스프링이 맞은 뒤 고정 지점으로 모루가 떨어집니다.','예고된 모루 밖으로 이동',2,'깜짝 상자','pulse_focus,wall_charge,stability',192,27,.85,26,'코믹',0,1,0],
['turret_engineer','기계공학자','summon','포탑을 지키면 더 강해짐','살아 있는 한 포탑이 유효 적중으로 성장합니다.','포탑 파괴 뒤 재설치 공백',2,'과충전 사격','reinforced_parts,pulse_focus,stability',120,12,.35,12,'메카',2,1,0],
['thread_puppet','실매듭인형사','summon','인형과 실로 협공하기','거리 제한과 내구도가 있는 인형을 회수해 다시 보냅니다.','인형 파괴와 실 절단',2,'거대 꼭두각시','reinforced_parts,quick_return,stability',120,18,.5,65,'마법',0,1,1],
['one_punch','원펀볼','common','오래 모아 한 방에 날리기','긴 충전과 고정 예고 뒤 한 번 펀치하고 쉽니다.','긴 준비·빗나감·긴 후딜',1,'진심 한 방','pulse_focus,wall_charge,stability',228,27,1.8,70,'히어로',0,0,1],
['cue_master','당구고수','common','큐볼을 쳐서 연쇄 충돌','양쪽이 움직이고 파괴할 수 있는 큐볼을 추진합니다.','큐볼을 멀리 밀거나 파괴',2,'쓰리쿠션','reinforced_parts,wall_charge,stability',168,18,.8,10,'코믹',0,1,0],
['wall_runner','벽타기선수','common','벽을 달리다 뛰어들기','외벽을 따라 달린 뒤 예고 방향으로 도약합니다.','벽 주변 장판과 도약 예고',2,'삼각 도약','pulse_focus,wall_charge,stability',180,15,1,11,'히어로',0,0,1],
['balloon_brawler','풍선투사','common','부풀렸다 바람으로 돌진','커진 몸은 더 잘 맞고 공기가 새면 일찍 분사합니다.','연타와 커진 피격 면적',2,'왕풍선','impact_rhythm,wall_charge,stability',180,30,.8,13,'코믹',0,0,0],
];
const colors={fire:'#c74731',water:'#147e9c',lightning:'#927018',earth:'#95643d',nature:'#367444',blade:'#6a55a2',space:'#7650a6',summon:'#855078',common:'#456476'};
export const HERO_PROFILES=Object.freeze(rows.map(([id,name,path,summary,description,weakness,goal,awakeningName,traits,cooldown,windup,power,range,themes,projectiles,fields,proxies])=>Object.freeze({id,name,path,summary,cardLine:summary,description,trigger:summary,weakness,goal,awakeningName,traits:Object.freeze(traits.split(',')),cooldown,windup,power,range,attackWidth:['flash_draw','wall_runner'].includes(id)?14:undefined,themes:Object.freeze(themes.split(',').map(t=>({'히어로':'hero','마법':'magic','메카':'mecha','코믹':'comic'}[t]))),combatStyle:Object.freeze(fields?['deploy',...(['chronarch','room_surgeon','magnet_lord','infinity_adept'].includes(id)?['control']:[])]:projectiles?['ranged']:['burrower','flash_draw','wall_runner','balloon_brawler'].includes(id)?['mobility','melee']:['tai_chi','sand_regent','duel_guard'].includes(id)?['defense','melee']:['melee']),budget:Object.freeze({projectiles,fields,proxies}),icon:'✦',glyph:'✦',portraitKey:id,element:['common','space','summon','blade'].includes(path)?'neutral':path,color:colors[path],hpScale:1,mass:1,speed:172,bodyPower:id==='one_punch'?.65:id==='photon_disc'?.78:1,hidden:false,renderMode:'hybrid',hero:true,orbit:['scrap_mech','crescent_reaper'].includes(id)?range:undefined,spin:.035})));
export const HEROES=Object.freeze(Object.fromEntries(HERO_PROFILES.map(p=>[p.id,p])));
export const HERO_IDS=Object.freeze(HERO_PROFILES.map(p=>p.id));
export const HERO_COMMON=Object.freeze(HERO_PROFILES.filter(p=>p.path==='common').map(p=>p.id));
export const isHero=value=>!!HEROES[typeof value==='string'?value:value?.classId];
