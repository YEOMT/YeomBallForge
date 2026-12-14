import {augmentTrigger,signatureCooldown} from './packages/sim/signature-augments.js';
import {signatureStyle} from './signature-feedback.js';
import {AUGMENT_LEVELS} from './packages/content/signature-v3.js';

// Use the same trigger family as the server. The card text describes extra
// requirements such as range, prior hits or stored charges.
const triggers={hit:'적중 시',hurt:'피격 시',wall:'벽에 닿을 때','enemy-wall':'상대가 벽에 닿을 때',
  skill:'기본기 연계',slam:'벽 충돌 연계',domain:'영역 전개 중','domain-end':'영역 종료 직전'};
function playerText(text){
  return text.replaceAll('cooldown','재사용 대기시간').replaceAll('root당','발동당')
    .replaceAll('같은 root의','같은 공격의').replaceAll('매 tick','매 순간')
    .replaceAll('min(현재 남은 시간, 0.18초)이며 시간을 늘리지 않는다. ','')
    .replaceAll('총예산','총 추가 피해').replaceAll('예산','추가 피해')
    .replaceAll('범위를 넓혀 화면을 덮는 초월이 아니다.','')
    .replaceAll('기본 쿨타임을 우회하는 새 즉시 시전은 없다.','').trim();
}
export const passiveStage=level=>level===16?'각성(상시)':level===20?'초월(상시)':'상시 패시브';
export function choiceInfo(row,level,direction){
  const i='abc'.indexOf(direction);
  const passive=row.id==='sig_pure_basic';
  if(level===16){
    const [name,description]=row.a[i];
    return {name,description:row.ult?playerText(description):description,trigger:passive?passiveStage(level):'영역 전개'};
  }
  if(row.ult)return {name:row.pickNames?.[level]?.[i]??(level===20?row.ult[i]:row.u[i][0]),
    description:playerText(row.u[i][1+AUGMENT_LEVELS.indexOf(level)]),
    trigger:passive?passiveStage(level):
      row.pickNames?(level===20?'초월':level===18?'각성 중':row.id==='sig_golden_spin'?'회전 강화':'흡혈 강화'):
      level===20?'준비 후 다음 기술':level===18?'각성 영역 안에서':'기본기 강화'};
  const line=row.u[i],move=signatureStyle('v3:'+row.id+':'+level+':'+direction)?.move;
  const key=augmentTrigger(row.id,level,direction),cd=signatureCooldown(row.id,level,direction);
  const trigger=level===20?'초월 발동':triggers[key]||
    (cd>=2400?'조건 충족 시 1회':cd>1?'자동 · 재사용 '+Number((cd/60).toFixed(1))+'초':'조건 충족 시');
  return {name:move?line[0]+' · '+move:line[0],description:line[1+AUGMENT_LEVELS.indexOf(level)],trigger};
}
