import {four323} from './signature-four323.js';
import {five321} from './signature-five321.js';
// Recompute from earned ordinary choices only. A client, a stored loadout or
// a replay cannot grant bonuses by supplying an extra "specialized" field.
export const focusLevels=Object.freeze([3,6,9,12,15,18]);
export function progress318(picks,level=18){
  const count={a:0,b:0,c:0};
  for(const lv of focusLevels){
    const key=picks?.[lv];
    if(lv<=level&&(key==='a'||key==='b'||key==='c'))count[key]++;
  }
  return {count,focus:['a','b','c'].find(k=>count[k]>=4)};
}

// Original casts use the same physical objects for warning and hit tests.
// The bonus applies only to the selected lane, never to CC duration, the
// base attack, the area passive, reflected copies or a transcendent ability.
const damage=n=>Object.freeze({power:n,label:'계열 기술 데미지 +'+n+'%'});
const size=n=>Object.freeze({size:n,label:'계열 공격 범위 +'+n+'%'});
const haste=n=>Object.freeze({haste:n,label:'반복 기술 쿨타임 -'+n+'%'});
export const castFocus=Object.freeze({
  crimson:[damage(12),size(4),haste(12)],
  frost:[size(6),size(12),damage(17)],
  bolt:[haste(10),size(6),damage(5)],
  mace:[damage(14),size(6),damage(8)],
  seed:[size(9),size(12),haste(7)],
  blade:[damage(14),size(9),haste(6)],
  portal:[size(6),damage(14),haste(10)],
  summoner:[damage(13),size(5),haste(6)],
  crystal:[damage(14),size(4),size(15)],
  beam:[damage(14),size(5),haste(8)],
  cue_master:[size(13),damage(17),haste(6)],
  scrap_mech:[size(4),haste(16),damage(16)],
  prism:[size(12),damage(4),damage(15)],
  gravity:[size(6),damage(15),haste(6)],
  hourglass:[size(5),haste(10),damage(15)],
  gomu_pirate:[size(4),haste(5),damage(14)],
  muhahan:[damage(4),size(5),size(14)]
});

// Short descriptions of each adapter's conditional payoff. All percentage
// bonuses to a skill are measured against its base, unless explicitly stated.
const special={
  sig_brawler:['연타 쿨타임 -0.2초','마지막 주먹 넉백 +0.10','잽 사거리 증가 · 반동 감소'],
  sig_taichi:['힘 저장 효율 +12%','완충 반격 강화','저장 +1초 · 지연 반격 넉백 증가'],
  sig_rail:['활주 쿨타임 -0.2초','완주 넉백 +0.08','돌진 조준 강화'],
  sig_pure_basic:['최대HP·강인함 +4%','이동속도 +4% · 벽 반발력 +0.04','몸통 데미지 +4%'],
  sig_one_punch:['정면 강타 강화','벽 충돌 데미지 +18%','주먹 쿨타임 -0.4초'],
  sig_balloon:['작은 상대에게 탄성 강화','내 반발력 +0.08','탄성 쿨타임 -0.2초'],
  sig_warlord:['잡기 데미지 강화','회전 던지기 넉백 +0.08','벽 충돌 +0.2초 · 데미지 +8%'],
  sig_golden_spin:['마지막 꼭짓점 유도 강화','철구 쿨타임 -0.15초','황금회전 첫 넉백 강화'],
  sig_vampire:['송곳니 사거리 +5','HP 40% 미만 흡혈량 +20%','HP 40% 미만 쿨타임 -0.3초'],
  sig_bomb_reborn:['폭탄 쿨타임 추가 단축','폭발 범위 +12% · 위력 증가','폭발 넉백 +0.10'],
  sig_current:['첫 물결 넉백 +0.06','돌아오는 파도 강화','파도 너비 +8%'],
  sig_dice:['연타 주사위 강화','충격 주사위 강화','강운 주사위 정면 강화'],
  sig_mason:['장벽 지속 +0.4초','벽 충돌 넉백 +0.08','장벽 쿨타임 -0.25초'],
  sig_pendulum:['왕복 속도 +4%','끝점에서 가속 강화','최대 운동량 중앙 강타 강화'],
  sig_sporearmor:['마지막 독 피해 강화','갑주 재충전 -0.25초','구름 반경 +12%'],
  sig_twin_shadow:['분신 HP +본체 최대HP 4%','합체 첫 타격 강화','분신 재생 -0.6초'],
  sig_daldong:['완성 후 첫 강타 +12%','재료 획득 범위 증가','완성 후 넉백 +0.10'],
  sig_shooter:['첫 사격 데미지 강화','감시 시간 +0.2초','재장전 -0.2초'],
  sig_rebound:['벽 반사 후 가속 회복 강화','최대 열기 충돌 강화','강인함 +5%'],
  sig_fencing:['중앙 급소 강화','성공 후 가속 연장','실패 후 반격 강화'],
  sig_eclosion:['고치 내구도 +최대HP 3%','큰 날개 강화 · 막타 추가 강화','큰 날개 지속 +1초'],
  sig_polarity:['완벽 방어 후 첫 공격폼 타격 강화','폼 전환 대기 단축','교차 성공 후 반격 강화'],
  sig_paint:['무늬 일치 폭발 강화','물감 길이 증가 · 지속 +0.5초','도장 유지 +0.5초'],
  sig_potential:['장거리 방전 강화','원거리 초당 충전 +3','밀어내기 넉백 +0.08'],
  sig_meteor:['벽 반사 직후 정면 충돌 강화','불꼬리 연장 · 3타 강화','분사 시간 +0.2초'],
  sig_daesong:['정권 넉백 +0.08','잽 전타 성공 시 마무리 강화','추격 속도 +10%'],
  sig_slot:['트리플 이상 강화 시간 +0.5초','꽝 후 쿨타임 -0.2초','보석 보호막 +1%'],
  ...Object.fromEntries([...five321,...four323].map(c=>[c.id,c.focus.map(([name,summary])=>name+' · '+summary)])),
  sig_golden:['강슛 넉백 +0.12','골문 너비 +3%','실패 후 슛 쿨타임 -0.3초']
};
export function focusText(id,key){
  const i='abc'.indexOf(key);
  return castFocus[id]?.[i]?.label??special[id]?.[i]??'';
}
