import {CLASSES, ELEMENTS} from './packages/content/classes.js';
import {tierOf, nextChance, MAX_LEVEL, SHIELD_COST, wardRequired} from './packages/content/economy.js';
import {getBall, getBallChoices, PATHS} from './packages/content/balls.js';
import {compatibleTraits} from './packages/content/traits.js';
import {packPaths} from './packages/content/packs.js';
import {ballOf, ballCard, combatIdentity, statLine, pathCards, pathLabel, elementMatchup, htmlEsc as esc} from './ball-ui.js';
import {forgeChoiceAllowed, recommendChoices} from './classroom-flow.js';

const button=(action,label,off=false,value='',style='')=>`<button type="button" class="sf-button ${style}" data-action="${action}" data-value="${esc(value)}" ${off?'disabled':''}>${label}</button>`;
const unresolvedHidden=b=>b.hiddenOffer && b.hiddenDecision==null;
export function forgeNeedsChoice(b){return !!(b.pendingChoice || b.pendingTrait || (b.level>=10&&!b.path) || unresolvedHidden(b) || (b.level>=10&&!b.traitId));}
export function forgeReceipt(s){return s.me.pendingForge || s.me.lastForge || null;}
// Preview only legal next-tier forms; no RNG, hidden offer or build mutation.
export function nextTierCandidates(build){
  if(build.level>=MAX_LEVEL)return [];
  const next={...build,level:build.level+1,pendingChoice:true};
  if(next.level<2)return [getBall('core-'+tierOf(next.level))];
  const paths=next.level>=10&&!next.path?packPaths(next.packId||'all'):[next.path];
  return [...new Map(paths.flatMap(path=>getBallChoices({...next,path})).map(ball=>[ball.id,ball])).values()];
}
function preview(build){
  const choices=nextTierCandidates(build);if(!choices.length)return '';
  return `<details class="sf-next-preview"><summary>다음 T${tierOf(build.level+1)} 후보 · ${choices.length}종 미리보기</summary><p class="sf-note">성공 후 선택할 수 있는 현재 팩의 후보입니다. 미발견 히든은 포함하지 않습니다.</p><div class="sf-preview-grid">${choices.map(ball=>`<article><strong>${esc(ball.name)}</strong><small>${esc(ball.hidden?'히든':ball.common?'공용':pathLabel(ball.path))}</small><p>${esc(ball.trigger)}</p><span>${esc(ball.description)}</span></article>`).join('')}</div></details>`;
}
export function renderChoices(s){
  const b=s.me,off=s.busy||!forgeChoiceAllowed(s.room,b,Date.now()+(s.serverOffset||0)),tier=tierOf(b.level);
  if(b.locked||b.storageLocked)return '';
  if(tier<=10&&!b.path)return `<section class="sf-panel sf-ball-selection"><h3>어떤 방식으로 싸울까요?</h3><p>한 경로를 골라 공을 살펴보세요.</p>${pathCards({disabled:off,paths:packPaths(b.packId||s.room.settings?.packId)})}</section>`;
  if(b.pendingChoice){
    const receipt=forgeReceipt(s),fixed=receipt?.immutableCandidates;
    const pool=fixed?(fixed.byPath?.[b.path]||fixed.balls):receipt?.candidates;
    const choices=getBallChoices(b).filter(ball=>!Array.isArray(pool)||!pool.length||pool.some(p=>(p.id||p)===ball.id));
    const current=receipt?.before?.classId||b.classId,recommended=tier<=10?recommendChoices(choices,current):choices;
    const all=Boolean(s.allCandidates),shown=all?choices:recommended;
    return `<section class="sf-panel sf-ball-selection"><header class="sf-section-heading"><h3>싸우는 방식을 골라보세요</h3>${choices.length>recommended.length?button('allCandidates',all?'대표 공 보기':`모두 보기 · ${choices.length}종`,false,'','sf-candidate-toggle'):''}</header><div class="ball-choice-grid">${shown.map(ball=>`<div><small class="sf-candidate-reason">${ball.hidden?'히든 유지':ball.classId===current?'유지':ball.common?'공용':'다른 방식'}</small>${ballCard(ball,{action:'chooseBall',disabled:off,compact:true})}${button('demo','능력 보기',false,ball.id,'sf-demo-link')}${ball.tier===1?button('awakeningDemo','T1 체험',false,ball.id,'sf-demo-link sf-awakening-demo'):''}</div>`).join('')}</div></section>`;
  }
  if(unresolvedHidden(b)){
    const h=CLASSES[b.hiddenOffer];
    return `<section class="sf-panel sf-hidden"><h3>${esc(h?.name||'히든 공')} 발견</h3><p>${esc(h?.description)}</p><div class="sf-actions">${button('hidden','히든 수락',off,'yes','sf-primary')}${button('hidden','현재 공 유지',off,'no')}</div></section>`;
  }
  if(tier<=10 && (!b.traitId||b.pendingTrait||s.editTrait))return `<section class="sf-panel sf-traits"><h3>전술 특성 하나</h3><p>장점과 대가를 보고 골라보세요.</p><div class="sf-trait-grid">${compatibleTraits(b).map(t=>`<button type="button" class="sf-trait ${b.traitId===t.id?'is-selected':''}" data-action="chooseTrait" data-value="${esc(t.id)}" ${off?'disabled':''}><strong>${esc(t.name)}</strong><span>${esc(t.description)}</span><small>${esc(t.tradeoff||t.cost||'')}</small></button>`).join('')}</div></section>`;
  return '';
}
export function renderForge(s,{ranking=false}={}){
  const b=s.me,tier=tierOf(b.level),ball=ballOf(b),cl=CLASSES[b.classId]||CLASSES.basic;
  const receipt=forgeReceipt(s),pendingReceipt=receipt&&!receipt.acknowledged;
  const need=wardRequired(b.level),missing=Math.max(0,need-(b.shields||0)),protectCost=1+missing*SHIELD_COST;
  const off=s.busy||!forgeChoiceAllowed(s.room,b,Date.now()+(s.serverOffset||0));
  const draining=s.room.phase==='DRAINING',needs=forgeNeedsChoice(b),fx=s.forgeFx;
  const failure=b.level===0?'T20 유지':b.level<10?`T${tier+1}로 하락`:'이 공을 T20으로 초기화';
  const validTrait=compatibleTraits(b).find(t=>t.id===b.traitId);
  const protect=need>0&&Boolean(s.protect),cost=protect?protectCost:1;
  const risk=protect?`무보호 실패 시 ${failure} · 지금은 보호 사용`:`실패하면 ${failure} · 보호 꺼짐`;
  const result= pendingReceipt ? `<section class="sf-forge-result ${receipt.success?'sf-success':'sf-fail'} ${receipt.success&&receipt.tier===1?'sf-master-success':receipt.success&&[10,5].includes(receipt.tier)?'sf-milestone-success':''} ${s.options?.reduced?'sf-reduced-motion':''}" role="status" data-result-id="${esc(receipt.resultId)}"><h3>${receipt.success?'강화 성공!':receipt.protected?'보호 성공 · 티어 유지':'강화 실패'}</h3><strong class="sf-result-tier">T${receipt.tier??tier}</strong><p>유지권 ${receipt.wardConsumed??receipt.wardsConsumed??0}개 사용 · 강화권 ${b.tickets}장 남음</p>${button('ackForge','계속하기',off||!s.receiptReady,receipt.resultId,'sf-primary')}${!receipt.success&&b.level===0?'<p>다른 공을 쓰거나 문제를 풀어보세요.</p>':''}</section>` : '';
  const detail=`<details class="sf-ball-details"><summary>능력·수치 자세히</summary><p>${esc(ball.name)} · ${esc(pathLabel(b.path))} · ${esc(ELEMENTS[b.element]?.name||'무속성')}</p>${b.pendingChoice?'':statLine(ball,b.level)}<p>${esc(elementMatchup(b.element))}</p><p>약점 · ${esc(ball.weakness||cl.weakness)}</p>${!b.pendingChoice?combatIdentity({...ball,tier}):''}</details>`;
  const core=`<section class="sf-panel sf-forge-core" style="--sf-ball:${esc(cl.color)}"><canvas data-emblem width="360" height="240" aria-label="내 공 외형"></canvas><h3><span class="sf-tier">T${tier}</span> ${esc(b.pendingChoice?'새 공 선택 중':cl.name)}</h3><p class="sf-core-action">${esc(cl.cardLine||cl.shortDescription||ball.trigger||cl.trigger)}</p>${validTrait?`<p class="sf-trait-badge">${esc(validTrait.name)}</p>`:''}<div class="sf-actions">${button('demo','능력 보기',false,ball.id)}${tier===1&&!b.pendingChoice?button('awakeningDemo','T1 체험',false,ball.id,'sf-awakening-demo'):''}${tier<=10&&!needs?button('editTrait','특성 변경',off):''}${button('codex','공 도감')}</div>${detail}</section>`;
  const work=`<section class="sf-panel sf-workbench"><header class="sf-section-heading"><h3>강화</h3><span>강화권 ${b.tickets||0}장</span></header>${tier>1?`<div class="sf-target"><span>T${tier} → <b>T${tier-1}</b></span><span>성공 <b>${nextChance(b.level)}%</b></span></div><p class="sf-risk">${risk}</p>${need>0?`<label class="sf-protection"><input type="checkbox" data-forge-protect ${protect?'checked':''} ${off||draining?'disabled':''}> 보호 사용 <span>보유 ${b.shields||0}개 · 필요 ${need}개</span></label>${protect?`<p class="sf-note sf-total-cost">부족 ${missing}개 × 2장 + 강화 1장 = <b>${protectCost}장</b><br>실패하면 유지권 ${need}개 사용 · 성공하면 유지권 보존</p>`:''}`:'<p class="sf-note">실패해도 T20 · 유지권이 필요 없어요.</p>'}`:'<h3>최종 T1 완성</h3>'}<div class="sf-column-actions">${tier>1?button(protect?'protectedEnhance':'enhance',`강화하기 · ${cost}장`,off||draining||needs||pendingReceipt||!!fx||b.tickets<cost,'',pendingReceipt||needs?'':'sf-primary'):''}${ranking?'':button('lock',`T${tier} 공 출전 확정`,off||pendingReceipt||needs||!!fx,'','sf-lock')}</div>${b.tickets<cost&&!pendingReceipt&&ranking?button('rankTab','문제 풀기',false,'quiz','sf-primary'):''}<details class="sf-forge-tools"><summary>유지권 구매·다음 공</summary>${button('buyShield','유지권 1개 구매 · 2장',off||draining||b.tickets<2||b.level>=MAX_LEVEL)}${!pendingReceipt&&!needs?preview(b):''}</details>${needs||pendingReceipt?'<p class="sf-choice-alert">결과와 선택을 마치면 강화할 수 있어요.</p>':''}${b.storageLocked?'<p>보관 잠금 · 잠금을 해제하면 육성할 수 있어요.</p>':''}${b.locked?'<p>출전 중 · 다른 슬롯은 육성할 수 있어요.</p>':''}</section>`;
  return `<div class="sf-stack">${result}${pendingReceipt||fx?'':renderChoices(s)}<div class="sf-grid">${core}${work}</div></div>`;
}
