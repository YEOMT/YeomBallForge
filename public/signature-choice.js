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
// New classes keep the original balance contract in content. Convert the
// engineering terms for cards, keeping the authored numbers in one place.
function sixDescription(text){
  return text
    .replace('두 눈의 약화 효과를 하나의 원루트 피해 예산에서 조합','두 눈의 효과를 조금씩 약하게 합쳐 공격')
    .replace('불법 위치일 때 동일 시드 후보 1개 더 시도(미설치 페널티 금지)','설치할 수 없으면 다른 위치 1개 더 확인')
    .replace('상대 보호막에 적중해도 정상 피해 예산 소모, ','보호막에도 적용. ')
    .replace('목표 재조준 금지','처음 정한 방향 유지')
    .replace('폭발 범위 연출 좁게, 피해','작은 폭발로 피해')
    .replace('원예산 공유','남은 피해량만큼')
    .replace('다음 유효 포자 강화/잔여예산 소멸폭산','다음 포자 강화. 사라질 때 남은 독 피해만큼 폭발')
    .replace('두 기폭에 배분','비율로 나눠 두 번 폭발')
    .replace('유효 θ최대','최대 진폭')
    .replace('θ 진폭','진폭')
    .replace('시점 고정','방향 고정')
    .replace('각 루트의','포자 한 발의')
    .replace('같은 루트','추가 피해')
    .replace('루트당','발동당')
    .replace('다음 역방향 실제 재충돌에만 후속','반대로 돌아올 때 다시 부딪치면 후속타')
    .replace('반발 방향의 벽쪽 편향','벽을 향한 반발 각도')
    .replace('실제 벽 후속 1회 상한 안에서','벽 충돌 1회')
    .replace('벽과 공 중앙 여유 보존','벽과의 거리 유지')
    .replace('왕복 주파수','왕복 속도')
    .replace('주파수','왕복 속도')
    .replace('아웃바운드','나가는 물결')
    .replace('쿨다운',' 대기시간')
    .replace('실적중','적중')
    .replace('직접타','직접 공격')
    .replace('첫 진짜 벽 충돌','첫 벽 충돌')
    .replace('실중앙','중앙')
    .replace('보장, 해당 1회 공격 예산','확정, 해당 공격 1회 피해 ')
    .replace('다음 두 번 유지','두 번 더 유지')
    .replace('영역안 굴림 눈','영역 안에서 나온 눈')
    .replace('영역내','영역 안')
    .replace('출발/귀환','밀물/썰물')
    .replace('독+','독 피해 +')
    .replace('좁은 반경증가','독 범위 소폭 증가')
    .replace('합계 총예산 공유','두 벽이 피해량을 나눠 사용')
    .replace('독예산','독 피해')
    .replace('기폭예산','폭발 피해')
    .replace('DOT 총예산','총 독 피해')
    .replace('총예산','총 피해')
    .replace('예산','피해')
    .replace('DOT','지속 피해')
    .replace('지속 피해 피해','지속 피해')
    .replace('유한 보호와 포자 반격','잠시 보호 후 포자로 반격')
    .replace('영역 내 합법 파도','영역 안 물결')
    .replace('동시수 2개 유지','동시 최대 2개')
    .replace('절대 상한 유지','최대 길이 제한')
    .replace('총 폭 상한 준수','최대 폭 제한')
    .replace('최대 angular speed 준수','최대 회전 속도 제한')
    .replace('서버 고정','방향 고정')
    .replace('벽 clearance 재검증','벽과의 거리 유지')
    .replace('(영역 종료 시 강제 경계 검사)','')
    .replace(' (순간이동 금지)','')
    .replace('실접촉','충돌')
    .replace('실제 ','')
    .replace('유효 ','')
    .replace('적격 ','')
    .replace('총+','총 피해 +')
    .replace(/ +/g,' ').trim();
}
// Present the same figures without exposing server bookkeeping or QA notes.
// Keep the original contracts untouched for content audits and old recordings.
function descriptionFor(row,text,level){
  if(row.pickNames&&row.base)return sixDescription(text);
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
  const passive=row.id==='sig_pure_basic'||row.id==='sig_rebound';
  if(level===16){
    const [name,description]=row.a[i];
    return {name,description:descriptionFor(row,description),trigger:passive?passiveStage(level):'영역 전개'};
  }
  if(row.ult)return {name:row.pickNames?.[level]?.[i]??(level===20?row.ult[i]:row.u[i][0]),
    description:descriptionFor(row,row.u[i][1+AUGMENT_LEVELS.indexOf(level)],level),
    trigger:passive?passiveStage(level):
      row.pickNames?(level===20?'초월':level===18?'각성 중':row.id==='sig_golden_spin'?'회전 강화':row.id==='sig_vampire'?'흡혈 강화':row.base??'기본기 강화'):
      level===20?'준비 후 다음 기술':level===18?'각성 영역 안에서':'기본기 강화'};
  const line=row.u[i],move=signatureStyle('v3:'+row.id+':'+level+':'+direction)?.move;
  const key=augmentTrigger(row.id,level,direction),cd=signatureCooldown(row.id,level,direction);
  const trigger=level===20?'초월 발동':triggers[key]||
    (cd>=2400?'조건 충족 시 1회':cd>1?'자동 · 재사용 '+Number((cd/60).toFixed(1))+'초':'조건 충족 시');
  return {name:move?line[0]+' · '+move:line[0],description:line[1+AUGMENT_LEVELS.indexOf(level)],trigger};
}
