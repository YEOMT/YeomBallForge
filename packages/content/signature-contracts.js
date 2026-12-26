import {four323} from './signature-four323.js';
import {five321} from './signature-five321.js';
import {five315} from './signature-five315.js';
// The executable trigger/cooldown are resolved from the combat recipes in
// the auditor. Keeping the text side data-only avoids loading a second engine
// in the classroom. Lanes are A, B, C followed by the two domain counters.
import {SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from './signature-v3.js';

import {four313} from './signature-four313.js';
import {four314} from './signature-four314.js';
const lanes={
  ...Object.fromEntries([...four313,...four314,...five315,...five321,...four323].map(c=>[c.id,[...c.u.map(([lane])=>lane+'|'+c.counter),c.counter,c.counter]])),
  sig_bomb_reborn:["도화|접촉 전에 거리를 벌리기","폭약|접촉 전에 거리를 벌리기","폭압|접촉 전에 거리를 벌리기","접촉 전에 거리를 벌리기","접촉 전에 거리를 벌리기"],
  sig_current:["수압|돌아오는 물길을 피하기","회류|돌아오는 물길을 피하기","파폭|돌아오는 물길을 피하기","돌아오는 물길을 피하기","돌아오는 물길을 피하기"],
  sig_dice:["연타|눈이 뜨면 공격선에서 이탈","충격|눈이 뜨면 공격선에서 이탈","강운|눈이 뜨면 공격선에서 이탈","눈이 뜨면 공격선에서 이탈","눈이 뜨면 공격선에서 이탈"],
  sig_mason:["장벽|벽이 완성되기 전 통과","반사|벽이 완성되기 전 통과","연성술|벽이 완성되기 전 통과","벽이 완성되기 전 통과","벽이 완성되기 전 통과"],
  sig_pendulum:["속진|호의 끝에서 접근","진폭|호의 끝에서 접근","충격|호의 끝에서 접근","호의 끝에서 접근","호의 끝에서 접근"],
  sig_sporearmor:["독포자|구름에서 이탈 · 화염","갑주|구름에서 이탈 · 화염","균사|구름에서 이탈 · 화염","구름에서 이탈 · 화염","구름에서 이탈 · 화염"],
  sig_pure_basic:['중량|접촉 회피','탄성|벽 반사 경로 회피','완성|충돌 간격 유지','접촉 회피','반사 경로 회피'],
  sig_golden_spin:['회전|발사선 이탈','투척|벽 반사 경로 회피','반발|접촉 회피','발사선 이탈','영역 안 근접 회피'],
  sig_vampire:['송곳니|정면 이탈','흡혈|거리 유지','광란|저체력 근접 회피','송곳니 회피','거리 유지'],
  sig_brawler:["짧은 잔주먹|연타 도중 사거리 이탈","마지막 주먹|연타 도중 사거리 이탈","받아치기|연타 도중 사거리 이탈","연타 도중 사거리 이탈","연타 도중 사거리 이탈"],
  sig_taichi:["충격 저장|충격을 모으기 전에 견제","되치기|충격을 모으기 전에 견제","법선 회전|충격을 모으기 전에 견제","충격을 모으기 전에 견제","충격을 모으기 전에 견제"],
  sig_rail:["벽 활주|고정된 발사선 이탈","직선 충각|고정된 발사선 이탈","고정 선회|고정된 발사선 이탈","고정된 발사선 이탈","고정된 발사선 이탈"],
  sig_bomb:["도화 불꽃|도화가 끝나기 전에 되치기","폭발 반경|도화가 끝나기 전에 되치기","소유권 교대|도화가 끝나기 전에 되치기","도화가 끝나기 전에 되치기","도화가 끝나기 전에 되치기"],
  sig_one_punch:["직격|긴 재충전 중 접근","첫 벽 충돌|긴 재충전 중 접근","충전 완료|긴 재충전 중 접근","긴 재충전 중 접근","긴 재충전 중 접근"],
  sig_balloon:["팽창|부푼 몸체를 측면에서 공격","복원|부푼 몸체를 측면에서 공격","수축|부푼 몸체를 측면에서 공격","부푼 몸체를 측면에서 공격","부푼 몸체를 측면에서 공격"],
  sig_warlord:["잡기|던진 뒤 면역 시간 활용","회전|던진 뒤 면역 시간 활용","메치기|던진 뒤 면역 시간 활용","던진 뒤 면역 시간 활용","던진 뒤 면역 시간 활용"],
  gomu_pirate:['늘어난 팔의 끝|두 번째 주먹 전에 측면 이동','부푸는 코어와 낙하점|큰 주먹이 떨어질 곳에서 이탈','벽 반사와 회수선|되감기는 직선에서 이탈','튀어 오를 벽과 거리 유지','난사하는 갑판의 가로줄 이탈'],
  muhahan:['수렴하는 매듭|접힘 선에 수직으로 이동','직선 반격|반격 경로 옆으로 이탈','한 번 막는 장막|장막이 깨진 직후 접근','교대로 접히는 선 밖으로 이동','장막 사이의 빈 공간으로 우회'],
  mace:['철퇴 접촉|반동벽을 벗어나는 이동','반대쪽 철구의 회전|두 철구 사이 거리 유지','낙하 지점|균열이 솟기 전에 횡이동','반동벽에서 이탈','다음 지진 전에 균열 바깥으로 이동'],
  seed:['씨앗과 새싹 위치|덩굴 두 줄의 교차 피하기','개화 지점|개화 예고 밖에서 원거리 공격','회수물과 본체 접촉|열매 투하 전 위치 바꾸기','덩굴선 바깥에서 유지','앞선 개화가 끝난 자리로 회피'],
  cue_master:['흰 공과 벽 접촉|쿠션 뒤 진로를 바꾸는 밀기','보조공의 충돌|두 공의 예상 교점 이탈','큐의 조준|발사 후 반사각 벗어나기','벽 반사 전 궤도 변경','코너의 대각선 출구 이탈'],
  scrap_mech:['분리 장갑 위치|추적 파츠 사이 간격 이용','장갑 회수 경로|본체를 수리 경로 밖으로 밀기','장갑 손실|코어 노출 중 맞받아치기','벽의 자석에서 멀어지기','부품이 돌아오기 전 공격'],
  crimson:['불씨와 충돌 지점|폭심 이탈','이동 경로의 잔불|기존 화염 길 옆으로 회피','충돌과 벽 반사|반대벽의 재돌진 경로 이탈','벽 모서리를 피한 궤도','직전 불길을 가로지르지 않기'],
  frost:['냉기 중첩|근접 시간 줄이기','빙판 자국|자국에 수직으로 이탈','빙결막과 피격|파편 사거리 밖에서 공격','벽 근처 피하기','중앙 파동이 확산하기 전에 이탈'],
  bolt:['돌진 궤도|첫 돌진 뒤 측면으로 이동','전하와 전도핀|핀을 이은 선에서 이탈','충전과 종점|종점 근처를 비우기','전류 통로 사이로 이동','지연 표식에서 이탈'],
  blade:['회전 칼날|칼날 사거리 밖으로 이탈','귀환하는 초승달|검기의 돌아오는 경로를 피하기','비접촉 충전|충전 전에 밀착하기','양옆 공격을 번갈아 회피','표식이 쌓인 선 이탈'],
  portal:['출구 위치|기습 직후 출구 견제','입구와 상대 진입|열린 문 옆으로 우회','보관한 탄의 출구|탄이 돌아오기 전 이동','반대쪽 출구에서 거리 확보','문이 닫히기 전에 탈출'],
  summoner:['직전 본체 경로|기록된 궤도에서 이탈','표식 위치|추적 사이의 틈 이용','회수와 합체|재결합 전 근접하기','반대편 분신 위치 확인','추적체의 포위 틈으로 이동'],
  crystal:['방패와 날아오는 탄|첫 반사 뒤 후속 공격','파편 저장과 궤도|파편이 돌아오는 길에서 이탈','방벽 복구 시점|방패 옆에서 접근','첫 반사 이후 공격','재집결 전에 이동'],
  beam:['광선 중심선|조준 후 수직 이동','갈라진 파동|합류하는 끝점 이탈','재조준 주기|다음 조준 전에 방향 바꾸기','직전 광선의 경로 벗어나기','렌즈가 모이는 한 점 이탈'],
  prism:['분광과 벽 반사|여러 색 교점 이탈','빛의 회수 경로|집광점과 거리 유지','굴절점과 후속 선|꺾이는 각도 바깥으로 이동','분광선 틈 이용','빛이 겹치기 전 회피'],
  gravity:['인력 중심|우물 중첩 전에 이탈','궤도 이탈과 벽 반동|벽을 등지지 않는 궤도','위성 궤도|외곽 위성이 돌아올 때 근접','중앙 인력 밖의 경로 이용','벽 반동 후 재접근'],
  hourglass:['피격 기록|지연 반격선 바깥으로 이동','직전 경로|잔상과 본체 사이 이탈','저장된 귀환점|이전 위치에 장판 설치','과거 이동선 피하기','시차 표식 이탈']
};
const mechanics={
  'gomu_pirate:9:a':'piston-contact','gomu_pirate:15:a':'two-piston-contacts',
  'gomu_pirate:12:c':'piston-return','gomu_pirate:15:c':'wall-release',
  'muhahan:9:a':'fold-window','muhahan:15:a':'fold-return',
  'muhahan:9:c':'ward-intercept','muhahan:12:c':'ward-riposte',
  'mace:9:a':'wall-contact','mace:15:a':'rebound','mace:15:b':'paired-heads',
  'seed:15:c':'three-pickups','seed:9:b':'bloom','cue_master:9:b':'cue-contact',
  'cue_master:9:a':'second-bank','scrap_mech:9:b':'armor-recovery'
};
const index=new Map([...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS].map(p=>{
  const lane='abc'.indexOf(p.direction),domain=p.level===16;
  const [setup,counter]=lanes[p.classId][lane].split('|');
  const condition=mechanics[p.id.slice(3)];
  return [p.id,Object.freeze({id:p.id,level:p.level,setup:domain?p.name:setup,payoff:p.summary,
    condition,feedback:p.classId+'-'+(domain?'field':p.level)+'-'+p.direction,
    counterplay:domain?lanes[p.classId][lane+3]:counter})];
}));
export const contractFor=id=>index.get(id);
