import {CLASSES, ELEMENTS} from './packages/content/classes.js';
import {tierOf, publicLevel, MAX_LEVEL} from './packages/content/economy.js';
import {forgeQuote} from './packages/content/forge.js';
import {getBall, getBallChoices, PATHS} from './packages/content/balls.js';
import {compatibleTraits} from './packages/content/traits.js';
import {packPaths} from './packages/content/packs.js';
import {ballOf, ballCard, ballStats, combatIdentity, statLine, pathCards, pathLabel, elementMatchup, htmlEsc as esc} from './ball-ui.js';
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
  return `<details class="sf-next-preview"><summary>다음 Lv.${publicLevel(build.level+1)} 후보 · ${choices.length}종</summary><div class="sf-preview-grid">${choices.map(ball=>`<article><strong>${esc(ball.name)}</strong><small>${esc(ball.hidden?'히든':ball.common?'공용':pathLabel(ball.path))}</small><p>${esc(ball.trigger)}</p><span>${esc(ball.description)}</span></article>`).join('')}</div></details>`;
}
function candidateComparison(ball,build,receipt){
  const before=getBall(receipt?.before?.ballId||build.ballId),oldLevel=receipt?.previous??before?.level??build.level;
  const old=before?ballStats(before,oldLevel):null,next=ballStats(ball,ball.level);
  return '<details class="sf-candidate-detail"><summary>현재 공과 비교</summary>'+(before?'<p><b>현재 · '+esc(CLASSES[before.classId]?.name||before.name)+'</b><br>'+esc(before.description)+'</p>':'')+'<p><b>선택 후 · '+esc(CLASSES[ball.classId]?.name||ball.name)+'</b><br>'+esc(ball.description)+'</p><table><caption>기본 수치 · 특성 효과 제외</caption><thead><tr><th>능력</th><th>현재</th><th>선택 후</th></tr></thead><tbody>'+[['hp','HP'],['attack','기본 공격'],['speed','속도']].map(([key,label])=>'<tr><th>'+label+'</th><td>'+(old?.[key]??'—')+'</td><td>'+next[key]+'</td></tr>').join('')+'</tbody></table><p>약점 · '+esc(ball.weakness||CLASSES[ball.classId]?.weakness)+'</p></details>';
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
    return `<section class="sf-panel sf-ball-selection"><header class="sf-section-heading"><h3>싸우는 방식을 골라보세요</h3>${choices.length>recommended.length?button('allCandidates',all?'대표 공 보기':`모두 보기 · ${choices.length}종`,false,'','sf-candidate-toggle'):''}</header><div class="ball-choice-grid">${shown.map(ball=>`<div><small class="sf-candidate-reason">${ball.hidden?'히든 유지':ball.classId===current?'유지':ball.common?'공용':'다른 방식'}</small>${ballCard(ball,{action:'chooseBall',disabled:off,compact:true})}${candidateComparison(ball,b,receipt)}${button('demo','능력 보기',false,ball.id,'sf-demo-link')}${ball.tier<=3?button('awakeningDemo','영역 체험',false,ball.id,'sf-demo-link sf-awakening-demo'):''}</div>`).join('')}</div></section>`;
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
  const off=s.busy||!forgeChoiceAllowed(s.room,b,Date.now()+(s.serverOffset||0));
  const draining=s.room.phase==='DRAINING',needs=forgeNeedsChoice(b),fx=s.forgeFx;
  const complete=b.level>=MAX_LEVEL,normal=complete?null:forgeQuote(b,false),protectedQuote=!complete&&b.level>0?forgeQuote(b,true):null;
  const validTrait=compatibleTraits(b).find(t=>t.id===b.traitId);
  const level=publicLevel(b.level),resultLevel=receipt?.level!=null?publicLevel(receipt.level):21-(receipt?.tier??tier);
  const result=pendingReceipt?`<section class="sf-forge-result ${receipt.success?'sf-success':'sf-fail'} ${receipt.success&&resultLevel===20?'sf-master-success':receipt.success&&[11,16,18].includes(resultLevel)?'sf-milestone-success':''} ${s.options?.reduced?'sf-reduced-motion':''}" role="status" data-result-id="${esc(receipt.resultId)}"><h3>${receipt.success?'강화 성공!':receipt.protected?'보호 강화 · 레벨 유지':'강화 실패'}</h3><strong class="sf-result-tier">Lv.${resultLevel}</strong><p>강화권 ${receipt.ticketCost??receipt.totalCost??receipt.cost??receipt.quote?.totalCost??0}장 사용</p>${receipt.success&&resultLevel===18?'<p>영역 각성 해금 · 전투 중 게이지를 채우면 펼쳐져요.</p><figure class="sf-unlock-preview"><canvas data-domain-unlock-preview width="280" height="160" aria-label="영역 각성 외형 예시"></canvas><figcaption>선택 전 외형 예시 · 전투 발동 아님</figcaption></figure>':''}${button('ackForge','계속하기',off||!s.receiptReady,receipt.resultId,'sf-primary')}${!receipt.success&&b.level===0?'<p>다른 공을 쓰거나 문제를 풀어보세요.</p>':''}</section>`:'';
  const detail=`<details class="sf-ball-details"><summary>능력·약점·수치</summary><p>${esc(ball.name)} · ${esc(pathLabel(b.path))} · ${esc(ELEMENTS[b.element]?.name||'무속성')}</p>${b.pendingChoice?'':statLine(ball,b.level)}<p>${esc(elementMatchup(b.element))}</p><p>약점 · ${esc(ball.weakness||cl.weakness)}</p>${!b.pendingChoice?combatIdentity({...ball,tier}):''}</details>`;
  const core=`<section class="sf-panel sf-forge-core" style="--sf-ball:${esc(cl.color)}"><canvas data-emblem width="360" height="240" aria-label="내 공 외형"></canvas><h3><span class="sf-tier">Lv.${level}</span> ${esc(b.pendingChoice?'새 공 선택 중':cl.name)}</h3>${level>=18&&!b.pendingChoice?'<span class="sf-domain-unlocked">영역 각성 해금</span>':''}<p class="sf-core-action">${esc(cl.cardLine||cl.shortDescription||ball.trigger||cl.trigger)}</p>${validTrait?`<p class="sf-trait-badge">${esc(validTrait.name)}</p>`:''}<div class="sf-actions">${button('demo','능력 보기',false,ball.id)}${level>=18&&!b.pendingChoice?button('awakeningDemo','영역 체험',false,ball.id,'sf-awakening-demo'):''}${tier<=10&&!needs?button('editTrait','특성 변경',off):''}${button('codex','공 도감')}</div>${detail}</section>`;
  const blocked=off||draining||needs||pendingReceipt||!!fx;
  const attempt=(quote,protect)=>`<div class="sf-enhance-option"><button type="button" class="sf-button ${protect?'sf-protected-enhance':'sf-primary'}" data-action="${protect?'protectedEnhance':'enhance'}" data-quote="${esc(JSON.stringify(quote))}" ${blocked||b.tickets<quote.totalCost?'disabled':''}>${protect?'보호 강화':'일반 강화'} · ${quote.totalCost}장</button><p>${protect?`실패해도 Lv.${level} 유지`:`실패 시 Lv.${quote.failureDisplayLevel}`}</p></div>`;
  const work=`<section class="sf-panel sf-workbench"><header class="sf-section-heading"><h3>${complete?'성장 완료':'강화'}</h3></header>${!complete?`<div class="sf-target"><span>Lv.${level} → <b>Lv.${level+1}</b></span><span>성공 <b>${normal.chance}%</b></span></div><div class="sf-enhance-options">${attempt(normal,false)}${protectedQuote?attempt(protectedQuote,true):''}</div><p class="sf-note">성공·실패 모두 표시된 비용을 사용해요.</p>`:'<p>Lv.20 완성! 출전하거나 다른 공을 키워보세요.</p>'}<div class="sf-column-actions">${ranking?'':button('lock',`Lv.${level} 공 출전 확정`,off||pendingReceipt||needs||!!fx,'','sf-lock')}</div>${!complete&&b.tickets<normal.totalCost&&!pendingReceipt&&ranking?button('rankTab','문제 풀기',false,'quiz','sf-primary'):''}${!pendingReceipt&&!needs?preview(b):''}${needs||pendingReceipt?'<p class="sf-choice-alert">결과와 선택을 마치면 강화할 수 있어요.</p>':''}${b.storageLocked?'<p>보관 잠금 · 잠금을 해제하면 육성할 수 있어요.</p>':''}${b.locked?'<p>출전 중 · 다른 슬롯은 육성할 수 있어요.</p>':''}</section>`;
  return `<div class="sf-stack">${result}${pendingReceipt||fx?'':renderChoices(s)}<div class="sf-grid">${core}${work}</div></div>`;
}
