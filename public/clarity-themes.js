// The palette is shared by cast badges, damage ink and HP receipts.
export const themes=Object.freeze(Object.fromEntries([
  ['basic','#A0B1CA','#354359','round','정자'],
  ['crimson','#FF6A32','#651D12','rush','위로 튀는 불씨'],
  ['frost','#73E2FF','#133D6E','edge','얇은 서리 모서리'],
  ['bolt','#FFE23C','#533414','rush','짧은 사선 섬광'],
  ['mace','#FFA354','#502915','heavy','구리색 압인'],
  ['seed','#91E756','#144A2C','round','새싹 끝점'],
  ['blade','#C7B3FF','#3D285E','rush','은빛 초승달'],
  ['portal','#F585FF','#54135F','edge','얇은 쌍괄호'],
  ['summoner','#B5A2FF','#2D214F','round','그림자 받침'],
  ['crystal','#54F1D9','#0F4854','edge','결정 윗면'],
  ['beam','#58BAFF','#0C326B','rush','수평 빛살'],
  ['cue_master','#36DC9B','#123B31','round','큐볼 점'],
  ['scrap_mech','#FFAF6A','#213147','heavy','강철 골격'],
  ['prism','#FF9CCB','#552554','edge','양쪽 분광선'],
  ['gravity','#FFC866','#30204F','heavy','자흑색 궤도'],
  ['hourglass','#EFD390','#574021','edge','모래 눈금'],
  ['gomu_pirate','#FF766D','#551729','round','가로 탄성'],
  ['sig_brawler','#FF9763','#632617','rush','짧은 잽'],
  ['sig_taichi','#8DE9FF','#173F68','round','회전 방어'],
  ['sig_rail','#63F9DC','#173F4B','rush','벽 질주'],
  ['sig_bomb','#FFB151','#632E1C','heavy','파편'],
  ['sig_one_punch','#FFDD72','#691E46','heavy','정권'],
  ['sig_balloon','#FF9FD0','#632341','round','탄성'],
  ["sig_bomb_reborn","#FF8148","#612934","heavy","부착 기폭"],
  ["sig_current","#35CDFF","#104567","round","밀물과 썰물"],
  ["sig_dice","#FFCA79","#642847","heavy","운명의 1~6"],
  ["sig_mason","#FFC970","#593521","heavy","임시 연성벽"],
  ["sig_pendulum","#FFE36E","#573716","heavy","천장 진자운동"],
  ["sig_twin_shadow","#5BF1DF","#183A49","edge","반가면의 수호"],
  ["sig_daldong","#FFD371","#572619","round","열네 가지 손맛"],
  ["sig_shooter","#FFE088","#523111","edge","고정 스코프"],
  ["sig_potential","#75EDF9","#152442","edge","전위차"],
  ["sig_meteor","#FF8656","#152442","heavy","유성 분사"],
  ["sig_daesong","#87DC96","#152442","heavy","송풍권"],
  ["sig_slot","#FD8BC3","#152442","round","트리플 릴"],
  ["sig_golden","#FFCB49","#152442","round","골문 슈팅"],
  ["sig_fencing","#E5BD69","#152442","round","투셰"],
  ["sig_eclosion","#A6E5D2","#152442","round","고치와 두 날개"],
  ["sig_polarity","#50CEFB","#152442","heavy","주먹과 별"],
  ["sig_paint","#FA58BC","#152442","round","스탬프 인쇄"],
  ["sig_rebound","#FF8885","#511423","heavy","벽 반사 열기"],
  ["sig_sporearmor","#A5E872","#224631","round","방어 포자갑옷"],
  ['sig_pure_basic','#86D7FF','#154379','round','몸통 충돌'],
  ['sig_golden_spin','#F7D256','#594310','heavy','회전 철구'],
  ['sig_vampire','#FF6487','#541634','heavy','송곳니'],
  ['sig_warlord','#D7B5FF','#461E54','heavy','잡기'],
  ['sig_stormcloud','#79C9FF','#19265C','edge','삼각뇌옥'],
  ['sig_blackfang','#C690FA','#321443','rush','그림자 사냥'],
  ['sig_tagbomb','#FF826D','#641833','round','폭탄 돌리기'],
  ['sig_baseball','#9DBEFF','#24397A','heavy','타격'],
  ['sig_iai','#79DBFF','#103865','edge','발도'],
  ['sig_siege','#CDD955','#393b14','heavy','곡사포'],
  ['sig_angler','#44DFC9','#103f4a','round','낚시'],
  ['sig_bido','#DE6AFF','#42144e','rush','비도 투척'],
  ['sig_judge','#F6C865','#562518','heavy','재판'],
  ['muhahan','#48E7FF','#102D62','edge','얇은 경계선'],
].map(([id,color,outline,face,motif])=>[id,Object.freeze({id,color,outline,face,motif})])));
export const themeFor=id=>Object.hasOwn(themes,id)?themes[id]:themes.basic;
export const readoutTiming=Object.freeze({"castMs":660,"domainMs":880,"transcendMs":960,"castGapMs":550,"burstMaxTickDelta":9,"receiptMs":850,"flightMs":560,"largeFlightMs":740,"infoMaxPerFighter":1,"damageMaxPerTarget":2});
// Only display amounts cross this boundary. Never change the event ledger.
export function digits(n,revision=7){
  if(!Number.isFinite(n)||n<=0)return '';
  if(revision<7)return n<.05?'<0.1':(Math.round((n+Number.EPSILON)*10)/10).toFixed(1);
  return n<.5?'':String(Math.round(n));
}
export function addDamage(a,b){
  return Number.isSafeInteger(a*10)&&Number.isSafeInteger(b*10)?(a*10+b*10)/10:a+b;
}
export function numberFont(face,size){
  switch(face){
    case 'heavy':return '900 '+size+'px "Arial Black","Segoe UI",sans-serif';
    case 'rush':return 'italic 800 '+size+'px "Barlow Condensed",Impact,sans-serif';
    case 'edge':return 'bold '+size+'px Consolas,"Courier New",monospace';
    default:return '400 '+size+'px "Lilita One","Arial Black",sans-serif';
  }
}
