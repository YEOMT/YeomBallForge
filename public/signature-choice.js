import {augmentTrigger,signatureCooldown} from './packages/sim/signature-augments.js';
import {signatureStyle} from './signature-feedback.js';
import {AUGMENT_LEVELS} from './packages/content/signature-v3.js';

// Use the same trigger family as the server. The card text describes extra
// requirements such as range, prior hits or stored charges.
const triggers={hit:'적중 시',hurt:'피격 시',wall:'벽에 닿을 때','enemy-wall':'상대가 벽에 닿을 때',
  skill:'기본기 연계',slam:'벽 충돌 연계',domain:'영역 전개 중','domain-end':'영역 종료 직전'};
export function choiceInfo(row,level,direction){
  const i='abc'.indexOf(direction);
  if(level===16){
    const [name,description]=row.a[i];
    return {name,description,trigger:'영역 전개'};
  }
  const line=row.u[i],move=signatureStyle('v3:'+row.id+':'+level+':'+direction)?.move;
  const key=augmentTrigger(row.id,level,direction),cd=signatureCooldown(row.id,level,direction);
  const trigger=level===20?'초월 발동':triggers[key]||
    (cd>=2400?'조건 충족 시 1회':cd>1?'자동 · 재사용 '+Number((cd/60).toFixed(1))+'초':'조건 충족 시');
  return {name:move?line[0]+' · '+move:line[0],description:line[1+AUGMENT_LEVELS.indexOf(level)],trigger};
}
