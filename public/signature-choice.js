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
// Present the same figures without exposing server bookkeeping or QA notes.
// Keep the original contracts untouched for content audits and old recordings.
function descriptionFor(row,text,level){
  if(row.id==='sig_pure_basic'&&level===20)
    return text.replace(/^상시 패시브\. /,'').replace('초월 시전·추가 타격 없음.','초월 시전 없음.');
  if(!row.pickNames)return row.ult?playerText(text):text;
  return text
    .replace(/^상시 패시브\. /,'')
    .replace(/ 영역\/시간창\/스킬 발동 없음\.| 공격 기술 생성 없음\./g,'')
    .replace('각성 8초/유효 영역: ','8초 동안 내 영역에서 ')
    .replace('철구 유효 명중 피해 +18% 및 충전 시 정확한 φ 황금장방형 오버레이. 철구는 유도하지 않음.',
      '철구 피해 +18%. 충전 중 황금장방형이 나타나요.')
    .replace('본체 실제 몸통 충돌 때 추가 회전 피해 0.45×기본 공격력, 120틱 재사용·기존 몸통 root와 공유. 가짜 접촉·추적·지속 접촉 피해 금지.',
      '몸통 충돌 시 기본 공격력의 45%만큼 회전 피해 추가. 재사용 2초.')
    .replace('송곳니 유효 피해 회복 비율 기본 24%→39%, root 상한 6% 최대 HP, 경기 회복 상한 26% 최대 HP. 치명타 후 부활 없음.',
      '송곳니 회복률 24% → 39%. 회복 한도는 최대 HP의 1회 6%, 경기당 26%.')
    .replace('공격 root별 회복 상한 +최대 HP의 0.5%p.', '한 번에 회복할 수 있는 양이 최대 HP의 0.5%만큼 증가.')
    .replace('다음 정상 철구 발사 1회를 강화: 기술 예산 +35%, 회전 충격 명확히 강화. 초월 파츠 사용, 새 발사 6회 금지.',
      '다음 철구 한 발의 총 피해 한도 +35%. 회전 충격도 강해져요.')
    .replace('공유 총 기술 예산 최대 기본 샷의 1.65배, 각 탄은 별도 실제 궤적·판정, 자동 추적 금지.',
      '각 철구의 궤도는 다르고 합산 피해는 기본 발사의 최대 1.65배예요.')
    .replace('본 루트 기술 예산의','이 공격 피해 한도의')
    .replace('기술 예산','총 피해 한도')
    .replace(/0\.0([56]) J_ref/g,'기준 충격의 $1%')
    .replace('미명중 시 소모 규칙은 기존 READY 정책 따름.','빗나가도 초월은 소모돼요.')
    .replace('추가 접선 충격 +기준 충격의','추가 접선 충격은 기준 충격의')
    .replace('접선 충격 +기준 충격의','접선 충격 증가량은 기준 충격의')
    .replace(/ 후속 독립 공격 추가 금지\.| 다른 공격으로 흡혈 확장 금지\./g,'')
    .replace('유도 금지','유도 없음')
    .replace('전장 속도 상한 준수','최대 속도 유지')
    .replace('미명중·무효 적중이면 여운 없음.','빗나가면 추가 피해는 없어요.')
    .replace(/; /g,'. ').replace(/: /g,' · ').trim();
}
export const passiveStage=level=>level===16?'각성(상시)':level===20?'초월(상시)':'상시 패시브';
export function choiceInfo(row,level,direction){
  const i='abc'.indexOf(direction);
  const passive=row.id==='sig_pure_basic';
  if(level===16){
    const [name,description]=row.a[i];
    return {name,description:descriptionFor(row,description),trigger:passive?passiveStage(level):'영역 전개'};
  }
  if(row.ult)return {name:row.pickNames?.[level]?.[i]??(level===20?row.ult[i]:row.u[i][0]),
    description:descriptionFor(row,row.u[i][1+AUGMENT_LEVELS.indexOf(level)],level),
    trigger:passive?passiveStage(level):
      row.pickNames?(level===20?'초월':level===18?'각성 중':row.id==='sig_golden_spin'?'회전 강화':'흡혈 강화'):
      level===20?'준비 후 다음 기술':level===18?'각성 영역 안에서':'기본기 강화'};
  const line=row.u[i],move=signatureStyle('v3:'+row.id+':'+level+':'+direction)?.move;
  const key=augmentTrigger(row.id,level,direction),cd=signatureCooldown(row.id,level,direction);
  const trigger=level===20?'초월 발동':triggers[key]||
    (cd>=2400?'조건 충족 시 1회':cd>1?'자동 · 재사용 '+Number((cd/60).toFixed(1))+'초':'조건 충족 시');
  return {name:move?line[0]+' · '+move:line[0],description:line[1+AUGMENT_LEVELS.indexOf(level)],trigger};
}
