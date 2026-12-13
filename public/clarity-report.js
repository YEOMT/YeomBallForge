import {digits} from './clarity-themes.js';
import {moveText} from './packages/sim/replay.js';
import {htmlEsc as esc} from './ball-ui.js';

export function clarityReport(match,id){
  const report=match?.clarity;
  if(!report)return '';
  const name=who=>esc(match.participants?.find(b=>b.id===who)?.name||match.players?.find(b=>b.id===who)?.name||'—');
  const focus=match.players?.some(b=>b.id===id)?id:match.winnerId;
  const top=report.top.filter(m=>m.sourceId===focus);
  const feed=report.recent.map(e=>`<li><time>${(e.tick/60).toFixed(2)}초</time>
    <span>${name(e.sourceId)} → ${name(e.targetId)}<br>${esc(e.name)}</span>
    <b>${digits(e.blocked??e.damage)?(e.blocked!=null?'방어 ':'피해 ')+digits(e.blocked??e.damage):''}</b></li>`).join('');
  return `<details class="clarity-log"><summary>기술 기여도 · 마지막 4초</summary>
    <h4>${name(focus)} · 피해 상위 기술</h4>
    <ol>${top.map(m=>'<li>'+esc(moveText(m,digits))+'</li>').join('')||'<li>유효 타격 없음</li>'}</ol>
    <h4>마지막 4초</h4><ol class="clarity-feed">${feed||'<li>타격 없음</li>'}</ol></details>`;
}
