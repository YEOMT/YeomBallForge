import {effectiveDisplayLevel} from './packages/content/economy.js';
import {SIGNATURE_CLASSES as classes,SIGNATURE_ARCHIVE,AUGMENT_LEVELS,signatureName,SIGNATURE_RULESET} from './packages/content/signature-v3.js';
import {signatureRef} from './packages/content/signature-build.js';
import {forgeQuote,buildReady} from './packages/content/forge.js';
import {forgeChoiceAllowed} from './classroom-flow.js';
import {htmlEsc as esc,portrait,weightLine} from './ball-ui.js';
import {choiceInfo,passiveStage} from './signature-choice.js';

const normal=Object.values(classes).filter(row=>!row.hidden);
const indexOf=letter=>'abc'.indexOf(letter);
const btn=(action,label,off=false,value='',style='')=>`<button type="button" class="sf-button ${style}" data-action="${action}" data-value="${esc(value)}" ${off?'disabled':''}>${label}</button>`;
export const isSignature=b=>b?.rulesetId===SIGNATURE_RULESET;
export const reference=b=>isSignature(b)?signatureRef(b):{};
export const pending=b=>!!(b?.pendingChoice||b?.lastForge&&!b.lastForge.acknowledged);
const key=b=>[b.instanceId,b.generation,b.revision,b.lastForge?.resultId,b.pendingChoice].join('/');
const type=b=>b.pendingChoice==='augment'&&b.level===19?'finisher':b.pendingChoice;
const directions=['a','b','c'];
const label={class:'나의 공 선택',augment:'증강 선택',awakening:'영역 각성',finisher:'초월 선택',change:'직업 변경'};
const milestone={3:'첫 증강',6:'보조 기술',9:'새 기술',12:'대응 기술',15:'연계 완성',16:'영역 각성',18:'영역 강화',20:'초월'};
const ok={class:'이 공으로 확정',augment:'이 증강으로 확정',awakening:'이 영역으로 각성',finisher:'이 기술로 초월',change:'변경권 1장 사용 · 확정'};
const tile=(action,value,current,content,color,off)=>`<button type="button" class="sig-card" style="--accent:${esc(color)}" data-action="${action}" data-value="${esc(value)}" aria-pressed="${value===current}" ${off?'disabled':''}>${content}</button>`;

export function signatureDraft(b,action,value,previous){
  const changing=action==='sigChange'||(previous?.key===key(b)&&previous.kind==='change');
  return {key:key(b),kind:changing?'change':type(b),value:action==='sigPreview'?value:null};
}

// A draft is client-only. Bind it to the exact receipt and revision which
// generated the controls, so a refresh/replacement can never confirm a stale choice.
export function signatureCommand(b,draft){
  if(!draft?.value||draft.key!==key(b))return null;
  if((draft.kind==='change'||draft.kind==='class')&&!normal.some(row=>row.id===draft.value))return null;
  const fields={...signatureRef(b),resultId:b.lastForge?.resultId};
  if(draft.kind==='change'&&!pending(b))return ['changeClass',{...signatureRef(b),classId:draft.value,confirm:true}];
  if(draft.kind!==type(b))return null;
  if(b.pendingChoice==='class')return ['chooseClass',{...fields,classId:draft.value}];
  if(b.pendingChoice==='awakening'||b.pendingChoice==='augment')return [b.pendingChoice==='awakening'?'chooseAwakening':'chooseAugment',{...fields,pick:draft.value}];
  return null;
}

function buildList(b,other){
  const c=classes[b.classId]??SIGNATURE_ARCHIVE[b.classId];
  if(!c)return '';
  const rows=[];
  const add=(lv,title,first,second)=>{
    rows.push(`<li class="${lv>b.level+1?'sig-dormant':''}"><strong>Lv.${lv} ${esc(title)}${lv>b.level+1?' · 보유 · 현재 비활성':''}</strong><span>${esc(first)}</span>${other?`<span>→ ${esc(second)}</span>`:''}</li>`);
  };
  for(const lv of [...AUGMENT_LEVELS,16].sort((a,b)=>a-b)){
    const pick=lv===16?b.awakeningPick:b.augmentPicks?.[lv];
    if(!pick)continue;
    const description=row=>{
      const info=choiceInfo(row,lv,pick);
      return [info.name,info.trigger,info.description].join(' · ');
    };
    add(lv,pick.toUpperCase(),description(c),other&&description(other));
  }
  return rows.length?`<ul class="sig-path">${rows.join('')}</ul>`:'';
}
export function buildDetails(b){
  if(!isSignature(b))return '';
  const list=buildList(b);
  return `<details class="sig-details"><summary>능력치와 나의 성장 기록</summary>${weightLine(b)}
    ${list||'<p>Lv.3에서 첫 증강을 선택해요.</p>'}</details>`;
}

function choicePanel(b,draft,off,canChange,mode){
  const c=classes[b.classId]??SIGNATURE_ARCHIVE[b.classId];
  const grid=mode==='class'||mode==='change',change=mode==='change';
  const selected=grid?normal.find(row=>row.id===draft?.value)?.id:draft?.value;
  if(mode==='hidden-offer'){
    const offer=b.hiddenOffer,rare=classes[offer?.classId];
    if(!rare)return '<section class="sig-pane" role="status">제안을 확인하고 있어요.</section>';
    return `<section class="sig-pane sig-rare" data-decision="hidden-offer" style="--accent:${esc(rare.c)}"><div class="sig-kicker">히든 전직 찬스! · <time data-offer-end="${offer.expiresAt}"></time></div>
      ${portrait({classId:rare.id,level:1},'ball-portrait-hero')}<h3>${esc(rare.n[0])} 등장!</h3>
      <p><strong>Lv.2로 전직</strong> · 기존 증강과 각성, 초월, Lv.21·22 보너스는 초기화돼요.</p>
      <p>남은 강화권 ${b.tickets}장은 유지돼요. 이전 투자분은 환급되지 않아요.</p>
      <div class="sig-actions">${btn('hidden','지금 공 유지',off,'no')}${btn('hidden','Lv.2로 전직',off,'yes','sf-primary')}</div>
      <small>시간이 지나면 현재 공을 유지해요.</small></section>`;
  }
  const other=change&&classes[selected];
  const list=grid?normal.map(row=>tile('sigPreview',row.id,selected,
    portrait({classId:row.id,level:b.level},'sig-icon')+`<strong>${esc(row.n[0])}</strong>`,row.c,off||change&&row.id===b.classId)):
    directions.slice(0,mode==='awakening'?2:3).map((pick,i)=>{
      const {name,description,trigger}=choiceInfo(c,b.level+1,pick);
      return tile('sigPreview',pick,selected,
        `<div class="sig-stamp">${portrait(b,'sig-icon')}<b>${pick.toUpperCase()}</b></div><strong>${esc(name)}</strong><span><em>${esc(trigger)}</em> ${esc(description)}</span>`,
        ['#ffb260','#6fdcff','#bfadff'][i],off);
    });
  const comparison=other?`<div class="sig-compare"><strong>${esc(signatureName(b.classId,b.level))} → ${esc(signatureName(other.id,b.level))}</strong>
    <p>레벨과 증강·각성 방향을 유지해요.</p>${buildList(b,other)}</div>`:'';
  const lv=effectiveDisplayLevel(b);
  const passive=!grid&&c?.id==='sig_pure_basic';
  const title=passive?passiveStage(lv):label[mode];
  const heading=grid?title:'Lv.'+lv+' '+(passive?title:milestone[lv]);
  const links=!grid&&lv>3&&lv!==16?AUGMENT_LEVELS.filter(n=>n<lv&&b.augmentPicks?.[n]).map(n=>b.augmentPicks[n].toUpperCase()).join(' → '):'';
  return `<section class="sig-pane" data-decision="${mode}">
    <div class="sig-heading"><h3>${heading}</h3><span>${grid?'Lv.'+lv:esc(signatureName(b.classId,b.level))}</span></div>
    ${links?`<p class="sig-combination"><b>${esc(links)}</b>다른 방향도 선택 가능해요.</p>`:''}
    <div class="sig-options ${grid?'sig-classes':''}" role="group" aria-label="${title}">${list.join('')}</div>
    ${grid&&!change?'<p class="sig-preview-line" aria-live="polite">'+(selected?esc(classes[selected].intro??classes[selected].desc):'공을 골라 보세요')+'</p>':''}
    ${comparison}
    <div class="sig-actions">${change?btn('sigCancel','취소',off):''}${btn('sigConfirm',mode==='class'&&selected?esc(classes[selected].n[0])+'로 시작':passive?'이 패시브로 확정':ok[mode],off||!selected||change&&!canChange,'','sf-primary')}</div>
  </section>`;
}

export const eligibleEntry=b=>!!b&&!b.locked&&buildReady(b);

// The wallet is shared. Another slot can change both it and the one-time
// safeguard without changing the selected ball's own level.
export function riskKey(b,quote){
  if(!isSignature(b)||!eligibleEntry(b)||b.storageLocked)return null;
  const q=forgeQuote(b,false);
  if(!q.available||b.tickets<q.totalCost||!q.safeguardUsed||q.sourceDisplayLevel<11||q.failureDisplayLevel!==2)return null;
  if(quote&&Object.keys(q).some(k=>q[k]!==quote[k]))return null;
  return JSON.stringify([q,b.tickets]);
}

export function signatureForge(s){
  const b=s.me,lv=effectiveDisplayLevel(b),c=classes[b.classId]??SIGNATURE_ARCHIVE[b.classId],receipt=b.lastForge;
  const off=s.busy||!forgeChoiceAllowed(s.room,b,Date.now()+(s.serverOffset||0));
  const blocked=off||s.room.choiceOnly||s.room.phase==='DRAINING',canChange=!!(c&&s.changePasses&&!pending(b)&&!blocked);
  const draft=s.draft?.key===key(b)?s.draft:null;
  const mode=draft?.kind==='change'&&!pending(b)?'change':type(b);
  const name=esc(signatureName(b.classId,b.level));
  const wrap=html=>`<div class="sig-forge ${s.options?.reduced?'sig-reduced':''}" style="--accent:${esc(c?.c||'#caef70')}">${html}</div>`;
  if(receipt&&!receipt.acknowledged){
    const success=receipt.success;
    const from=receipt.before?.ballName,to=receipt.after?.ballName;
    const evolved=success&&[5,10,16,20].includes(lv)&&from&&to&&from!==to;
    const title=success?'강화 성공!':'강화 실패 · Lv.'+lv+(receipt.protected||receipt.previous===receipt.level?' 유지':'로 하락');
    const note=success?(c?.id==='sig_pure_basic'&&[16,20].includes(lv)?passiveStage(lv)+' 해금':lv===20?'초월 달성':lv===16?'영역 각성 해금':lv===2&&!c?'직업을 골라요':evolved?'':name)
      :receipt.safeguard?'안전장치 사용 → Lv.9':receipt.previous>receipt.level?'직업과 선택은 남아 있어요':'';
    return wrap(`<section data-result-id="${esc(receipt.resultId)}" class="sig-pane sig-receipt ${success?'sig-up':''}" role="status">
      <h3>${title}</h3><strong class="sf-result-tier">Lv.${lv}</strong>
      ${evolved?`<div class="sig-evolved"><span>${esc(from)}</span> → <strong>${esc(to)}</strong></div>`:''}
      <p>${note?note+' · ':''}강화권 ${receipt.ticketCost??receipt.totalCost??receipt.quote?.totalCost}장 사용</p>
      ${receipt.refundedTickets>0?'<p class="sig-refund">다시 도전할 수 있도록 강화권 <strong>'+receipt.refundedTickets+'장</strong> 환급</p>':''}
      ${btn('ackForge','계속하기',off||!s.receiptReady,receipt.resultId,'sf-primary')}</section>`);
  }
  if(s.room.choiceOnly&&!mode)return wrap('<section class="sig-pane"><h3>출전 준비 완료</h3></section>');
  if(mode&&!b.storageLocked&&!b.locked)return wrap(choicePanel(b,draft,off,canChange,mode));
  const normal=forgeQuote(b,false),safe=forgeQuote(b,true);
  const risk=riskKey(b);
  const confirming=!blocked&&risk&&risk===s.confirmRisk;
  const risky=safe.available&&lv-normal.failureDisplayLevel>=2;
  const choice=(quote,protect)=>{
    const selected=protect===risky;
    const cost=quote.totalCost;
    const outcome=protect?'실패해도 유지':quote.safeguard?'안전장치 사용 → Lv.9':quote.failureDisplayLevel===lv?'실패해도 유지':'실패하면 Lv.'+quote.failureDisplayLevel;
    return `<button type="button" class="sf-button sig-pay ${protect?'safe':'normal'} ${selected?'recommended':''}"
      data-action="${protect?'protectedEnhance':risk?'askRisk':'enhance'}" data-quote="${esc(JSON.stringify(quote))}"
      ${blocked||b.tickets<cost?'disabled':''}>
      <strong>${protect?'보호':'일반'} 강화 · ${cost}장${protect&&risky?' <em>권장</em>':''}</strong>
      <small>${outcome}${quote.failureRefundTickets>0?` · 초기화 시 ${quote.failureRefundTickets}장 환급`:""}</small></button>`;
  };
  const deficit=(safe.available?safe:normal).totalCost-b.tickets;
  const short=deficit>0?`<div class="sig-short"><span>${deficit}장 부족 · 정답 ${Math.ceil(deficit/2)}개면 ${safe.available?'보호':'강화'} 가능</span>
    ${s.room.phase==='ACTIVE'?btn('rankTab','문제 풀기',blocked,'quiz'):s.room.phase==='FORGE'&&eligibleEntry(b)?'<small>현재 공으로 출전 가능</small>':''}</div>`:'';
  const payment=confirming?`<div class="sig-risk">
      <strong role="alert">실패하면 Lv.2</strong>
      <div class="sig-attempt">${btn('cancelRisk','취소')}
        <button type="button" class="sf-button" data-action="riskPay" data-quote="${esc(JSON.stringify(normal))}">일반 계속 · ${normal.totalCost}장</button>
      </div></div>`:`<div class="sig-attempt">${choice(normal,false)}${safe.available?choice(safe,true):''}</div>`;
  const options=lv===22?'<button type="button" class="sf-button" disabled>Lv.22 최고 레벨 · 강화 완료</button>':
    `<div class="sig-heading"><strong>Lv.${lv} → Lv.${lv+1}</strong><span>성공 ${normal.chance}%</span></div>
    ${lv>=20?'<small>Lv.20 대비 체력 +'+(lv===20?'2.5':'5')+'% · 공격력 +'+(lv===20?'1.5':'3')+'%</small>':''}
    ${short}${payment}`;
  return wrap(`<section class="sig-pane sig-bench"><div class="sig-current">
    <canvas data-emblem width="200" height="200" aria-label="${name}"></canvas>
    <div><small>슬롯 ${b.slotId+1} · Lv.${lv}${b.hidden?' · 히든':''}${s.isEntry&&eligibleEntry(b)?' <b class="entry-badge">출전 중</b>':''}</small><h3>${name}</h3>
    <small class="sig-wallet">강화권 ${b.tickets}장</small>
    ${c?.id==='sig_pure_basic'?'<small>패시브 · 고유 공격 없음</small>':''}
    ${b.awakeningPick&&lv>=16?`<small>${c?.id==='sig_pure_basic'?passiveStage(16):'영역'} · ${esc(c.a[indexOf(b.awakeningPick)][0])}</small>`:''}</div>
    ${c&&s.changePasses?btn('sigChange','직업 변경 · 1장',!canChange):''}</div>
    ${b.locked?'<p>출전 중 · 다른 공을 육성할 수 있어요.</p>':b.storageLocked?'<p>보관 잠금을 해제하면 육성할 수 있어요.</p>':options}
    ${buildDetails(b)}</section>`);
}
export function refreshOfferClock(root,clock){
  const node=root.querySelector('[data-offer-end]');
  if(node)node.textContent=Math.max(0,Math.ceil((Number(node.dataset.offerEnd)-clock)/1000))+'초';
}
