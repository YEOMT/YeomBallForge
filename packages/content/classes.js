import {signatureBonus} from './signature-elements.js';
import { HERO_PROFILES } from './heroes.js';
import { NEW_PROFILES } from './new-profiles.js';
// World units and fixed 60 Hz ticks. These numbers are shared by the server and codex.
export const ELEMENTS = {
  dark: { id: 'dark', name: '어둠', icon: '☾', color: '#9864cf' },
  space: { id: 'space', name: '시공', icon: '◴', color: '#5476ce' },
  wind: { id: 'wind', name: '바람', icon: '≋', color: '#299ab9' },
  machine: { id: 'machine', name: '기계', icon: '⬢', color: '#828c27' },
  light: { id: 'light', name: '빛', icon: '✦', color: '#e2ad33' },
  neutral: { id: 'neutral', name: '공용', icon: '●', color: '#475569' },
  fire: { id: 'fire', name: '화염', icon: '▲', color: '#dc4a27', strong: 'nature', weak: 'water' },
  water: { id: 'water', name: '물결', icon: '≈', color: '#087db9', strong: 'fire', weak: 'lightning' },
  lightning: { id: 'lightning', name: '번개', icon: 'ϟ', color: '#b27700', strong: 'water', weak: 'earth' },
  earth: { id: 'earth', name: '대지', icon: '◆', color: '#935c35', strong: 'lightning', weak: 'nature' },
  nature: { id: 'nature', name: '자연', icon: '✳', color: '#31834a', strong: 'earth', weak: 'fire' },
};

function ball(id, name, element, icon, description, trigger, weakness, stats, hidden = false) {
  return {
    id, name, element, icon, glyph: icon, portraitKey: id, hidden, description, trigger, weakness,
    color: ELEMENTS[element].color, hpScale: 1, mass: 1, speed: 172, bodyPower: 1, ...stats,
  };
}

export const CLASSES = {
  basic: ball('basic', '원형 코어', 'neutral', '●', '반사 운동으로 몸체를 부딪쳐 피해를 준다.', '몸체 접촉', '원거리 공격이 없다.', { bodyPower: 1.12 }),
  crimson: ball('crimson', '홍련돌격구', 'fire', '▲', '벽에서 코어를 충전한 뒤 몸체 충돌로 밀어내고 화상을 남긴다.', '벽 반사 후 첫 충돌', '충전된 코어를 직접 부딪쳐야 한다.', { speed: 187, power: 1.05, burnTicks: 96, burnPower: .10, push: 180, bodyPower: .86 }),
  ring: ball('ring', '화염륜구', 'fire', '✹', '두 개의 회전 화염 날이 각각 근접한 상대를 벤다.', '날 끝 접촉', '화염 날보다 멀리 있는 적을 공격할 수 없다.', { bodyPower: .93, orbit: 25, weaponR: 6, spin: .070, cooldown: 40, power: .69 }),
  tide: ball('tide', '해일수호구', 'water', '≈', '진행 방향의 방패가 피해를 줄이고 두 번 막으면 반격 파동을 낸다.', '전면 방어 두 번', '뒤에서 맞거나 방어 간격 중에 맞으면 피해를 받는다.', { speed: 164, bodyPower: .91, block: .39, blockCooldown: 29, range: 76, power: .88, maxTargets: 3, push: 92 }),
  cannon: ball('cannon', '파동포구', 'water', '◉', '반사 때 압력을 모아 진행 방향으로 두 상대까지 관통하는 탄환을 쏜다.', '벽 반사 두 번', '발사 후 탄환 방향은 바뀌지 않는다.', { bodyPower: 1.09, power: 1.58, shotSpeed: 290, shotLife: 76, shotR: 8, maxTargets: 2, cooldown: 50, push: 36 }),
  bolt: ball('bolt', '뇌광질주구', 'lightning', 'ϟ', '충전 예고가 끝나면 가까운 적이 있던 곳을 향해 직선으로 질주한다.', '주기적 충전 후 직선 돌진', '질주 중에는 목표 방향을 바꾸지 못한다.', { bodyPower: 1.13, speed: 175, dashSpeed: 390, dashTicks: 30, windup: 24, cooldown: 115, power: 2.10 }),
  magnet: ball('magnet', '자력궤도구', 'lightning', '⊕', '근거리 적에게 방전하고 주변 다른 적 두 명까지 약해지는 번개를 잇는다.', '전극 충전 후 사거리 진입', '근처 대상이 없으면 방전할 수 없다.', { bodyPower: .67, range: 62, chainRange: 80, maxTargets: 3, cooldown: 127, power: .68, falloff: .53, orbit: 21, spin: .053, weaponR: 4 }),
  mace: ball('mace', '거암철퇴구', 'earth', '⬢', '철퇴 머리로 적을 밀친 뒤 벽에 부딪치면 한 번 더 피해를 준다.', '회전 철퇴 머리 적중', '느린 회전 궤도의 안쪽에 사각이 있다.', { bodyPower: .88, mass: 1.24, speed: 155, orbit: 31, spin: .048, weaponR: 8, power: 1.18, cooldown: 54, push: 215, wallPower: .32, wallTicks: 29 }),
  crystal: ball('crystal', '결정방벽구', 'earth', '◇', '정면의 결정이 공격을 줄이고 파편으로 반격한다. 날아온 탄은 한 번 반사한다.', '준비된 결정으로 전면 방어', '뒤쪽과 재충전 중의 공격에 취약하다.', { bodyPower: .80, block: .43, blockCooldown: 120, shotSpeed: 290, shotR: 5, shotLife: 55, power: .75, maxTargets: 1 }),
  thorn: ball('thorn', '가시덩굴구', 'nature', '✳', '회전 가시가 독을 묻힌다. 독은 두 겹까지 쌓이고 마지막 접촉으로 지속시간이 갱신된다.', '짧은 가시 궤도 접촉', '독 피해는 시간에 걸쳐 적용된다.', { bodyPower: .84, orbit: 21, spin: .064, weaponR: 6, cooldown: 44, power: .40, poisonPower: .23, poisonTicks: 150, stacks: 2 }),
  seed: ball('seed', '씨앗포구', 'nature', '✤', '이동 경로에 남긴 씨앗이 적의 접근이나 수명 만료 때 발아해 최대 세 적을 친다.', '접근 또는 씨앗 만료', '발아 범위 밖의 적은 피해를 받지 않는다.', { bodyPower: .71, cooldown: 98, armTicks: 20, life: 180, range: 35, triggerRange: 27, maxTargets: 3, power: .85 }),
  prism: ball('prism', '프리즘 분광구', 'neutral', '✧', '방향이 조금씩 다른 세 분광탄을 한 묶음으로 발사한다.', '프리즘 충전 완료', '발사 후 산개해 먼 적에게 모두 맞히기 어렵다.', { bodyPower: .64, cooldown: 137, shotSpeed: 230, shotLife: 76, shotR: 5, maxTargets: 1, power: .45, color: '#e1a1ff' }, true),
  gravity: ball('gravity', '중력 성단구', 'neutral', '◎', '짧은 중력장이 가까운 적 세 공의 궤도를 당기고 중심에서 폭발한다.', '중력장 주기 도달', '중심 범위를 벗어나면 마지막 타격을 피한다.', { bodyPower: .99, cooldown: 135, life: 42, range: 85, coreRange: 47, maxTargets: 3, pull: 14, power: 1.05, color: '#b1a0ff' }, true),
  hourglass: ball('hourglass', '시간유리구', 'neutral', '⌛', '직접 피격 시 피해 일부를 막고 잔상에 기록된 공격자를 잠시 뒤 반격한다.', '잔상 준비 후 직접 피격', '반격에는 재충전 시간이 필요하다.', { bodyPower: .64, block: .34, blockCooldown: 130, delay: 26, power: .68, color: '#8ce6d6' }, true),
  blade: ball('blade', '월광검사', 'neutral', '☾', '검이 휘둘러질 때 초승달 검기를 날려 직선 위의 상대를 벤다.', '검기 주기 도달', '검기를 쏜 다음 방향을 바꾸지 못한다.', { cooldown: 90, power: 1.15, shotSpeed: 310, shotLife: 55, shotR: 8, maxTargets: 2, bodyPower: .82, color: '#6d58ba' }),
  trinity: ball('trinity', '삼중검객', 'neutral', '✥', '세 자루의 검이 서로 다른 각도에서 회전하며 교차하는 검무를 만든다.', '회전 검 끝 접촉', '짧은 사거리와 공유 재적중 간격이 있다.', { orbit: 26, spin: .058, weaponR: 5, power: .65, cooldown: 48, bodyPower: .82, color: '#397e73' }),
  ninja: ball('ninja', '잔영닌자', 'neutral', '影', '분신 같은 잔상을 남기고 예고한 방향으로 빠르게 돌진한다.', '인술 충전 후 돌진', '돌진 궤도는 직선이며 잔상은 별도 생존자가 아니다.', { cooldown: 130, windup: 20, dashTicks: 25, dashSpeed: 405, power: 1.7, bodyPower: .78, color: '#65568b' }),
  elastic: ball('elastic', '탄성주먹', 'neutral', '拳', '늘어나는 주먹으로 닿기 어려운 적을 때리고 반동으로 몸을 튕긴다.', '주먹 사거리 안의 적 포착', '늘어난 주먹의 옆과 뒤에는 사각이 있다.', { range: 90, cooldown: 75, power: 1.1, push: 145, bodyPower: .82, color: '#cf6750' }),
  beam: ball('beam', '파동수련자', 'neutral', '気', '기운을 모은 다음 한 줄의 긴 파동포를 방출한다.', '충전 예고 뒤 직선 발사', '발사 전 충전 시간이 길다.', { cooldown: 150, windup: 36, range: 310, power: 1.45, bodyPower: .70, color: '#267fb0' }),
  frost: ball('frost', '서리왕관', 'water', '❄', '차가운 결정 파동이 주변 공에 피해를 주고 잠시 속도를 낮춘다.', '서리 코어 충전', '영구 빙결은 없으며 멀리 있는 적은 닿지 않는다.', { cooldown: 135, range: 80, power: .65, slowTicks: 90, slowFactor: .62, bodyPower: .86, color: '#2689aa' }),
  portal: ball('portal', '공간접기', 'neutral', '◈', '공간 문을 접어 상대 주변으로 이동하고 짧은 공간 타격을 남긴다.', '공간 문 재충전', '문을 연속으로 사용할 수 없고 출구가 표시된다.', { cooldown: 145, power: 1.05, bodyPower: .83, color: '#7c49b7' }),
  summoner: ball('summoner', '그림자계약자', 'neutral', '召', '그림자 사역마처럼 움직이는 짧은 유도 공격으로 협공한다.', '계약 인장 충전', '소환 공격의 수와 수명이 제한된다.', { cooldown: 110, shotSpeed: 245, shotLife: 50, shotR: 6, power: .50, maxTargets: 1, bodyPower: .77, color: '#785085' }),
  chain: ball('chain', '사슬사냥꾼', 'neutral', '⛓', '사슬을 맞힌 상대를 잠깐 당겨 다음 충돌 기회를 만든다.', '사슬 사거리 진입', '당기는 힘은 짧고 벽을 통과하지 못한다.', { cooldown: 110, range: 110, power: .60, pull: 140, bodyPower: .90, color: '#536b81' }),
  idol: ball('idol', '공명아이돌', 'neutral', '♪', '음표가 모이면 동심원 음파로 가까운 적들을 두드린다.', '공명 박자 도달', '음파 사거리 밖의 적은 맞지 않는다.', { cooldown: 105, range: 95, power: .65, maxTargets: 3, bodyPower: .83, color: '#b84885' }),
  star: ball('star', '별먹이', 'neutral', '★', '가까운 탄환의 힘을 받아 별빛 반격으로 되돌린다.', '별 코어 충전', '별빛 반격에는 재사용 시간이 있다.', { cooldown: 115, power: .90, shotSpeed: 260, shotLife: 60, shotR: 6, maxTargets: 2, bodyPower: .87, color: '#a96e17' }),
  berserk: ball('berserk', '한계돌파자', 'neutral', '闘', '주기적으로 힘을 폭발시켜 강한 충돌을 노리는 맨손 격투 공이다.', '투지 폭발', '강한 순간이 끝나면 다시 충전해야 한다.', { cooldown: 120, power: .95, bodyPower: .95, speed: 182, color: '#b44048' }),
};

for (const profile of [...NEW_PROFILES,...HERO_PROFILES]) CLASSES[profile.id] = profile;

// Keep the 78-profile pre-signature catalogue and its replay IDs unchanged.
// These two profiles use the signature clock and its shared damage budgets.
export const SIGNATURE_PROFILES = Object.freeze({
  sig_potential: ball('sig_potential','전위볼','lightning','ϟ',
    '떨어져 있을수록 빨리 충전하고, 완충하면 번개를 방전해요.','전위차','전극이 하얘질 때 접근',{"hpScale":1,"bodyPower":1.105,"mass":0.95,"speed":191.58,"color":"#75EDF9"}),
  sig_meteor: ball('sig_meteor','메테오볼','fire','☄',
    '뜨겁게 가속하며 앞에서는 들이받고 뒤에서는 불꽃 꼬리로 공격해요.','유성 분사','점화 중 옆으로 회피',{"hpScale":1,"bodyPower":1.3,"mass":1.04,"speed":189.72,"color":"#FF8656"}),
  sig_daesong: ball('sig_daesong','대송볼','nature','松',
    '상대를 쫓아가 방향을 잡고 빠른 잽과 묵직한 정권을 날려요.','송풍권','방향이 고정되면 옆으로 이탈',{"hpScale":1,"bodyPower":1.235,"mass":1,"speed":191.58,"color":"#87DC96"}),
  sig_slot: ball('sig_slot','슬롯볼','neutral','★',
    '세 릴을 돌려 같은 그림이 맞으면 회복하거나 특별한 힘을 얻어요.','트리플 릴','당첨 효과가 끝난 뒤 접근',{"hpScale":1,"bodyPower":1.3,"mass":1,"speed":186,"color":"#FD8BC3"},true),
  sig_stormcloud: ball('sig_stormcloud','먹구름볼','lightning','△',
    '피뢰침 세 개로 번개 감옥 완성','삼각뇌옥','불이 들어오면 삼각형 밖으로 탈출',{hpScale:1.0,mass:0.9,speed:189,color:'#79C9FF'},true),
  sig_blackfang: ball('sig_blackfang','흑아볼','dark','∧',
    '그림자에서 튀어나와 한입','그림자 사냥','붉은 눈이 뜨면 사냥 직전 역습',{hpScale:0.73,mass:0.8,speed:181,color:'#C690FA'},true),
  sig_tagbomb: ball('sig_tagbomb','술래볼','neutral','◎',
    '아군도 조심! 마지막에 들고 있으면 폭발','폭탄 돌리기','마지막 1초에 폭탄 돌려주기',{hpScale:1.1,mass:0.95,speed:189,color:'#FF826D'},true),
  sig_baseball: ball('sig_baseball','야구볼','neutral','◇',
    '볼 다음 한 방 강화 · 3아웃 탈락','타격','배트 끝을 피하고 파울 유도',{hpScale:1.05,mass:1.1,speed:163,color:'#9DBEFF'},true),
  sig_iai: ball('sig_iai','발도볼','wind','╱',
    '스치면 발도 · 검기 3개로 절공일섬','발도','정면 충돌로 발도 차단 · 일섬 예고선 이탈',{"hpScale":1.01,"bodyPower":1.02,"mass":0.97,"speed":192,"color":"#79DBFF"},false),
  sig_siege: ball('sig_siege','공성볼','machine','◉',
    '이동하다 멈춰서 예측 포격 3발','곡사포','포신 아래로 파고들기 · 착탄 원 이탈',{"hpScale":1.08,"bodyPower":1.08,"mass":1.12,"speed":166,"color":"#CDD955"},true),
  sig_angler: ball('sig_angler','낚시볼','water','∿',
    '멀어질수록 팽팽해진 줄로 당겨 충돌','낚시','줄이 느슨할 때 접근 · 당긴 직후 충돌 피하기',{"hpScale":1.05,"bodyPower":1.16,"mass":1.04,"speed":181,"color":"#44DFC9"},true),
  sig_bido: ball('sig_bido','비도볼','wind','◈',
    '벽에 꽂힌 비도 4개 회수 · 3개 적중 시 출혈','비도 투척','회수선이 겹치는 곳에서 벗어나기',{"hpScale":1,"bodyPower":1,"mass":0.94,"speed":190,"color":"#DE6AFF"},true),
  sig_judge: ball('sig_judge','재판볼','light','⚖',
    '죄목 3개면 재판 · 강한 한 방으로 이의 제기','재판','망치가 내려오기 전에 강한 일격',{"hpScale":1.09,"bodyPower":1.08,"mass":1.06,"speed":174,"color":"#F6C865"},true),
  sig_golden: ball('sig_golden','골든볼','neutral','✦',
    '상대를 골대로 튕겨 넣어 세 골을 넣으면 체력과 관계없이 이겨요.','골문 슈팅','골대를 벗어난 방향으로 반사',{"hpScale":1,"bodyPower":1.235,"mass":1,"speed":189.72,"color":"#FFCB49"},true),
  sig_fencing: ball('sig_fencing','펜싱볼','neutral','✧',
    '상대의 금빛 급소에 부딪치면 찌르고 반대편에 새 급소를 열어요.','투셰','별의 반대쪽으로 접근',{"hpScale":1.032,"bodyPower":1.34,"mass":0.98,"speed":191,"color":"#E5BD69"}),
  sig_eclosion: ball('sig_eclosion','우화볼','nature','❀',
    '가까이 스쳐 피해를 줘요. 고치를 지키면 강한 날개 두 장을 얻어요.','고치와 두 날개','고치가 풀리기 전에 공격',{"hpScale":1.096,"bodyPower":1.40,"mass":0.98,"speed":188,"color":"#A6E5D2"},true),
  sig_polarity: ball('sig_polarity','극성볼','neutral','✷',
    '몸통과 기술을 번갈아 막아 맞물림을 준비한 뒤 몸통으로 역습해요.','주먹과 별','같은 계열의 연속 공격',{"hpScale":1.06,"bodyPower":1.30,"mass":1.08,"speed":178,"color":"#50CEFB"}),
  sig_paint: ball('sig_paint','페인트볼','neutral','✿',
    '벽을 칠하고 몸통으로 도장을 찍어요. 같은 무늬의 벽에 닿으면 크게 터져요.','스탬프 인쇄','칠하지 않은 벽으로 이동',{"hpScale":1.03,"bodyPower":1.32,"mass":1.02,"speed":186,"color":"#FA58BC"}),
  sig_twin_shadow: ball('sig_twin_shadow','쌍영볼','neutral','◐',
    '분신이 먼저 맞은 공격을 막고, 본체와 만나면 합체해요.','반가면의 수호','합체가 풀릴 때 접근',{hpScale:1,mass:1.03,bodyPower:1.37,speed:181,color:'#54ECD6'}),
  sig_daldong: ball('sig_daldong','달동볼','neutral','✦',
    '재료 14개를 모으면 더 강하게 튕겨내요.','열네 가지 손맛','재료를 모으기 전에 압박',{hpScale:1.09,mass:1.1,bodyPower:1.23,speed:185,color:'#F8AB4B'},true),
  sig_shooter: ball('sig_shooter','사격볼','neutral','◎',
    '조준 원 안으로 들어온 상대에게만 사격해요.','고정 스코프','감시 원 밖으로 빠져나가기',{hpScale:1.03,mass:1,bodyPower:1.17,speed:174,color:'#FFC645'}),
  sig_rebound: ball('sig_rebound','탄성볼','neutral','●',
    '벽을 튕기며 모은 열기를 다음 몸통 충돌에 쏟아요.','벽 반사 열기','열기가 낮을 때 충돌',{hpScale:1.045,mass:1.06,bodyPower:1.42,speed:194.4,color:'#FF494B'}),
  sig_bomb_reborn: ball('sig_bomb_reborn','폭탄볼','neutral','✸',
    '부딪친 상대에게 작은 폭탄을 붙입니다.','부착 기폭','접촉 전에 거리를 벌리기',{hpScale:1,mass:1,bodyPower:0.88,speed:172,color:'#FF8148'}),
  sig_current: ball('sig_current','조류볼','water','≈',
    '앞으로 나아간 물결이 다시 돌아옵니다.','밀물과 썰물','돌아오는 물길을 피하기',{hpScale:0.98,mass:0.97,bodyPower:0.86,speed:182,color:'#35CDFF'}),
  sig_dice: ball('sig_dice','주사볼','neutral','⚄',
    '주사위 눈이 다음 공격을 정합니다.','운명의 1~6','눈이 뜨면 공격선에서 이탈',{hpScale:1,mass:1,bodyPower:0.88,speed:174,color:'#FFCA79'}),
  sig_mason: ball('sig_mason','연성볼','earth','▦',
    '짧은 돌벽을 세워 공의 궤도를 바꿉니다.','임시 연성벽','벽이 완성되기 전 통과',{hpScale:1.06,mass:1.07,bodyPower:0.82,speed:160,color:'#FFC970'}),
  sig_pendulum: ball('sig_pendulum','진자볼','neutral','◈',
    '천장에 매달려 큰 호를 그리며 왕복합니다.','천장 진자운동','호의 끝에서 접근',{hpScale:1.07,mass:1.07,bodyPower:1.02,speed:172,color:'#FFE36E'}),
  sig_sporearmor: ball('sig_sporearmor','포자볼','nature','♣',
    '피격을 견디며 포자를 흩뿌립니다.','방어 포자갑옷','구름에서 이탈 · 화염',{hpScale:1.1,mass:1.04,bodyPower:0.76,speed:163,color:'#A5E872'}),
  sig_pure_basic: ball('sig_pure_basic','기본볼','neutral','●',
    '고유 공격 없이 몸통 충돌로 싸운다.','상시 패시브','접촉을 피하는 원거리 공격',
    {spawn:{hpScale:1.3344,bodyPower:1.61,mass:1.21,speed:180},
      hpScale:1.62,mass:1.38,bodyPower:1.90,speed:185,color:'#86D7FF'}),
  sig_golden_spin: ball('sig_golden_spin','황금회전볼','neutral','◎',
    '이동으로 채운 회전력을 철구에 싣는다.','철구 투척','예고선에서 벗어나기',
    {hpScale:.98,mass:1,bodyPower:.86,speed:174,steel:{"cooldown":133,"speed":345,"warning":14,"curve":10,"bounces":1,"power":[0.81,1.24,1.63,2.75]},color:'#F7D256'},true),
  sig_vampire: ball('sig_vampire','흡혈볼','neutral','◆',
    '송곳니로 입힌 피해의 일부를 회복한다.','송곳니','예고 중 거리를 벌리기',
    {hpScale:1,mass:.98,bodyPower:.90,speed:172,fang:{"range":116,"cooldown":114,"warning":11,"power":[1.15,1.65,2.25,3.75],"rate":0.24,"cap":0.2},color:'#FF6487'}),
  sig_brawler: ball('sig_brawler', '난투볼', 'neutral', '✊',
    '몸 충돌 → 짧은 범위의 주먹 4회 → 마지막 예정 주먹이 명중하면 추가 반발.', '몸통 접촉', '연타 도중 사거리 이탈', {color:'#ff6939'}),
  sig_taichi: ball('sig_taichi', '태극볼', 'neutral', '☯',
    '실제 몸 충돌의 충격 저장 → 다음 새로운 몸 충돌에서 저장한 충격을 비틀어 반환.', '충격 저장 후 재접촉', '충격을 모으기 전에 견제', {color:'#72deff'}),
  sig_rail: ball('sig_rail', '레일볼', 'neutral', '➤',
    '벽을 따라 약 0.42초 활주 → 0.15초 전 발사 방향 예고 → 고정 각도로 튕겨 나와 첫 몸 충돌에 충각.', '벽 활주 후 발사', '고정된 발사선 이탈', {color:'#12e8ca'}),
  sig_bomb: ball('sig_bomb', '폭탄볼', 'neutral', '✸',
    '실제 몸 충돌 → 접촉 지점 옆으로 작은 폭탄 하나가 굴러 나옴 → 공·벽에 튕김 → 되치면 소유 색이 바뀜 → 짧은 도화 끝에 한 번 꽝.', '접촉으로 폭탄 생성', '도화가 끝나기 전에 되치기', {color:'#ff9739'}),
  sig_one_punch: ball('sig_one_punch', '일격볼', 'neutral', '★',
    '준비된 거대한 주먹 → 실제 몸 충돌 바로 그 tick에 꽝 → 잔상을 끌고 빠르게 반발 → 첫 실제 벽 충돌에서 묵직한 후속.', '재충전 후 몸통 접촉', '긴 재충전 중 접근', {color:'#f5c248'}, false),
  sig_balloon: ball('sig_balloon', '풍선볼', 'neutral', '◯',
    '큰 풍선 몸체로 충돌 → 충돌 방향으로 납작해짐 → 원형으로 펴지며 양쪽이 통통 튕김 → 자신의 첫 벽 반사까지 탄성 여운.', '탄성 반발', '부푼 몸체를 측면에서 공격', {color:'#ff83b3', speed:165.12, mass:.90}),
  sig_warlord: ball('sig_warlord', '투신볼', 'neutral', '⚡',
    '실제 몸 충돌 → 큰 두 손이 상대를 약 0.18초 잡음 → 짧게 돌려 고정 방향으로 메침 → 첫 실제 벽 충돌에서 쿵.', '근접 잡기', '던진 뒤 면역 시간 활용', {color:'#c18bff'}, true),
  gomu_pirate: ball('gomu_pirate', '고무해적볼', 'neutral', '✪',
    '팔을 늘여 주먹을 꽂고 적중 반동으로 물러난 뒤 부푼 주먹을 날린다.',
    '사거리 진입 시 직선 주먹', '주먹이 뻗기 전에 옆으로 피하면 반동 연타가 끊긴다.',
    {speed:180, mass:.97, bodyPower:.8, range:130, cooldown:93, color:'#e35739'}, true),
  muhahan: ball('muhahan', '무하한볼', 'neutral', '◌',
    '예고한 선으로 끌어당기고 접근이나 투사체를 한 번 막는다.',
    '공간 접기와 장막을 번갈아 전개', '장막이 깨지거나 사라진 뒤 접근하면 된다.',
    {speed:163, mass:1.04, bodyPower:.81, cooldown:64, color:'#675ad8'}, true),
});

export const COMBAT = Object.freeze({
  hz: 60, bodyCooldown: 36, radius: 17, speedCap: 425, hpBase: 200, hpPerLevel: 6,
  attackBase: 10, attackPerLevel: .5, projectileLimit: 120, fieldLimit: 30,
  projectilesPerOwner: 6, fieldsPerOwner: 3, eventBuffer: 128, concurrentDuels: 4,
  duelSeconds: 40, finalSeconds: 40, rumbleSeconds: 120, intermissionSeconds: 5,
  burningStart:30, burningInitial:1.35, burningFinal:1.60,
  // Retained only for the disabled legacy rumble simulator/replay tooling.
  rumblePressure: 90, shrinkFrom: 45,
});

// Historical arenas keep the original two-argument rule.
export function advantage(attacker, defender, signature = false) {
  if (signature) return signatureBonus(attacker,defender);
  const element = ELEMENTS[attacker];
  if (element?.strong === defender) return 1.20;
  if (element?.weak === defender) return .85;
  return 1;
}
