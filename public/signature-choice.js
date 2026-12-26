import {cardText,cardDetails} from './choice-copy.js';
import {augmentTrigger,signatureCooldown} from './packages/sim/signature-augments.js';
import {signatureStyle} from './signature-feedback.js';
import {AUGMENT_LEVELS} from './packages/content/signature-v3.js';

// Use the same trigger family as the server. The card text describes extra
// requirements such as range, prior hits or stored charges.
const triggers={hit:'적중 시',hurt:'피격 시',wall:'벽에 닿을 때','enemy-wall':'상대가 벽에 닿을 때',
  skill:'기본기 연계',slam:'벽 충돌 연계',domain:'영역 전개 중','domain-end':'영역 종료 직전'};
export const passiveStage=(level,id)=>level===20&&id==='sig_pure_basic'?'초월(6초 주기)':level===16?'각성(상시)':level===20?'초월(상시)':'상시 패시브';
export function choiceInfo(row,level,direction,build){
  const i='abc'.indexOf(direction);
  const id=row.id+':'+level+':'+direction;
  const copy=raw=>({description:cardText[id]??raw,...(cardDetails[id]?{detail:cardDetails[id]}:{})});
  if(row.id==='sig_slot'&&build&&direction==='a'&&[3,6,9,12,18].includes(level)){
    const jackpot=level===9||level===18;
    const before=(jackpot?2:16)+2*(jackpot?[9]:[3,6,12]).filter(l=>l<level&&build.augmentPicks?.[l]==='a').length;
    return {name:row.pickNames[level][0],trigger:level===18?'각성 중':row.base,
      description:(jackpot?'잭팟 ':'트리플 ')+before+'% → '+(before+(level===18?1:2))+'%'};
  }
  const passive=row.id==='sig_pure_basic'||row.id==='sig_rebound';
  if(level===16){
    const [name,description]=row.a[i];
    return {name,...copy(description),trigger:passive?passiveStage(level,row.id):'영역 전개'};
  }
  if(row.ult)return {name:row.pickNames?.[level]?.[i]??(level===20?row.ult[i]:row.u[i][0]),
    ...copy(row.u[i][1+AUGMENT_LEVELS.indexOf(level)]),
    trigger:passive?passiveStage(level,row.id):
      row.pickNames?(level===20?'초월':level===18?(row.counter?'내 영역 안에서':'각성 중'):row.id==='sig_golden_spin'?'회전 강화':row.id==='sig_vampire'?'흡혈 강화':row.base??'기본기 강화'):
      level===20?'준비 후 다음 기술':level===18?'각성 영역 안에서':'기본기 강화'};
  const line=row.u[i],move=signatureStyle('v3:'+row.id+':'+level+':'+direction)?.move;
  const key=augmentTrigger(row.id,level,direction),cd=signatureCooldown(row.id,level,direction);
  const trigger=level===20?'초월 발동':triggers[key]||
    (cd>=2400?'조건 충족 시 1회':cd>1?'자동 · 쿨타임 '+Number((cd/60).toFixed(1))+'초':'조건 충족 시');
  return {name:move?line[0]+' · '+move:line[0],...copy(line[1+AUGMENT_LEVELS.indexOf(level)]),trigger};
}
