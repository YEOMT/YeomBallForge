import {focusLevels,focusText,progress318} from './packages/content/specialization318.js';
import {catalog} from './ball-catalog.js';
import {isTeamRoom} from './team-settings.js';
import {FINAL_BULK} from './packages/content/signature-stats.js';
import {effectiveDisplayLevel} from './packages/content/economy.js';
import {SIGNATURE_CLASSES as classes,SIGNATURE_ARCHIVE,AUGMENT_LEVELS,signatureName,SIGNATURE_RULESET} from './packages/content/signature-v3.js';
import {offeredClasses,signatureRef,NORMAL_OFFER_SIZE} from './packages/content/signature-build.js';
import {signatureResetRefund,signatureInvestedTickets} from './packages/content/signature-economy.js';
import {forgeQuote,buildReady} from './packages/content/forge.js';
import {forgeChoiceAllowed} from './classroom-flow.js';
import {signatureElement,SIGNATURE_ELEMENT_NAMES as names} from './packages/content/signature-elements.js';
import {htmlEsc as esc,portrait,weightLine,affinityLines} from './ball-ui.js';
import {choiceInfo,passiveStage} from './signature-choice.js';

const playStyle={
  sig_potential:'거리 충전',sig_meteor:'화염 분사',sig_daesong:'추격 격투',
  sig_polarity:'방어와 역습',sig_vampire:'흡혈 회복',sig_paint:'벽 도장',sig_balloon:'탄성 반발',
  hourglass:'시간 되감기',prism:'빛 굴절',sig_pendulum:'진자 타격',sig_twin_shadow:'분신 수호',
  sig_sporearmor:'포자 반격',sig_fencing:'급소 찌르기',
  sig_pure_basic:'몸통 승부',crimson:'벽 점화',frost:'얼음 장벽',bolt:'번개 돌진',mace:'회전 철퇴',
  seed:'씨앗 성장',blade:'초승달 베기',portal:'공간 이동',summoner:'혼령 소환',crystal:'수정 반사',
  beam:'직선 포격',cue_master:'쿠션 샷',scrap_mech:'장갑 분리',sig_brawler:'연속 주먹',sig_taichi:'힘 모아 반격',
  sig_rail:'벽 활주',sig_bomb_reborn:'부착 폭탄',sig_current:'왕복 파도',sig_dice:'여섯 눈',
  sig_mason:'벽 세우기',sig_shooter:'조준경 감시',sig_rebound:'반사 가속'
};
// A compact win condition keeps all four controls in view on a phone.
// The guide and accessible tooltip retain the full description.
const winPlan={
  sig_angler:'긴 낚싯줄로 당겨 강타',gomu_pirate:'벽에서 충전 후 주먹 연타',muhahan:'경계 침입 시 반격',
  sig_siege:'멈추면 예측 포격 3발',sig_warlord:'잡아 던져 벽 충돌',sig_golden_spin:'회전 완성 후 강타 2회',
  sig_daldong:'재료 14개로 초강화',sig_eclosion:'고치 수호 후 변신',sig_slot:'별 3개로 잭팟',
  sig_golden:'3골째 상대 탈락',sig_bido:'비도 회수 3타로 출혈',sig_judge:'죄목 3개로 재판',
  sig_stormcloud:'피뢰침 3개로 번개 감옥',sig_blackfang:'그림자에서 기습 물기',
  sig_tagbomb:'폭탄 전달 · 아군도 폭발',sig_baseball:'홈런 강타 · 3아웃 탈락'
};
const newcomers=new Set(['sig_potential','sig_meteor','sig_daesong']);
const candidates=b=>offeredClasses(b,true).map(id=>classes[id]);
const indexOf=letter=>'abc'.indexOf(letter);
const btn=(action,label,off=false,value='',style='')=>`<button type="button" class="sf-button ${style}" data-action="${action}" data-value="${esc(value)}" ${off?'disabled':''}>${label}</button>`;
export const isSignature=b=>b?.rulesetId===SIGNATURE_RULESET;
export const reference=b=>isSignature(b)?signatureRef(b):{};
export const pending=b=>!!(b?.pendingChoice||b?.lastForge&&!b.lastForge.acknowledged);
const key=b=>[b.instanceId,b.generation,b.revision,b.classOffer?.offerId,b.hiddenOffer?.offerId,b.lastForge?.resultId,b.pendingChoice].join('/');
const type=b=>b.pendingChoice==='augment'&&b.level===19?'finisher':b.pendingChoice;
const directions=['a','b','c'];
const label={bulk:'최종 체급 선택',class:'나의 공 선택',augment:'증강 선택',awakening:'영역 각성',finisher:'초월 선택'};
const milestone={3:'첫 증강',6:'보조 기술',9:'새 기술',12:'대응 기술',15:'연계 완성',16:'영역 각성',18:'영역 강화',20:'초월'};
const ok={bulk:'이 체급으로 확정',class:'이 공으로 확정',augment:'이 증강으로 확정',awakening:'이 영역으로 각성',finisher:'이 기술로 초월'};
const tile=(action,value,current,content,color,off)=>`<button type="button" class="sig-card" style="--accent:${esc(color)}" data-action="${action}" data-value="${esc(value)}" aria-pressed="${value===current}" ${off?'disabled':''}>${content}</button>`;

export function signatureDraft(b,action,value){
  return {key:key(b),kind:type(b),value:action==='sigPreview'?value:null};
}

// A draft is client-only. Bind it to the exact receipt and revision which
// generated the controls, so a refresh/replacement can never confirm a stale choice.
export function signatureCommand(b,draft){
  if(!draft?.value||draft.key!==key(b))return null;
  if(['class','hidden-offer'].includes(draft.kind)&&!candidates(b).some(row=>row.id===draft.value))return null;
  const fields={...signatureRef(b),resultId:b.lastForge?.resultId};
  if(draft.kind!==type(b))return null;
  if(b.pendingChoice==='hidden-offer')return ['hidden',{...fields,offerId:b.hiddenOffer.offerId,accept:true,classId:draft.value}];
  if(b.pendingChoice==='bulk'&&directions.includes(draft.value))return ['chooseBulk',{...fields,pick:draft.value}];
  if(b.pendingChoice==='class')return ['chooseClass',{...fields,classId:draft.value}];
  if(b.pendingChoice==='awakening'||b.pendingChoice==='augment')return [b.pendingChoice==='awakening'?'chooseAwakening':'chooseAugment',{...fields,pick:draft.value}];
  return null;
}

function focusLine(b,level,selected){
  const {count,focus}=progress318(b.augmentPicks,level);
  if(focus)return focus.toUpperCase()+' 특화 · '+focusText(b.classId,focus);
  if(selected&&count[selected]===3)return selected.toUpperCase()+' 특화 예정 · '+focusText(b.classId,selected);
  const ready=directions.find(k=>count[k]===3);
  if(ready&&!selected)return ready.toUpperCase()+' 선택 시 특화 · '+focusText(b.classId,ready);
  if(selected)return selected.toUpperCase()+' '+(count[selected]+1)+'/4 · 특화 시 '+focusText(b.classId,selected);
  return '같은 계열 4회 선택 시 특화 · 각성·초월 제외';
}
function buildList(b){
  const c=classes[b.classId]??SIGNATURE_ARCHIVE[b.classId];
  if(!c)return '';
  const rows=[];
  const add=(lv,title,first)=>{
    rows.push(`<li class="${lv>effectiveDisplayLevel(b)?'sig-dormant':''}"><strong>Lv.${lv} ${esc(title)}${lv>effectiveDisplayLevel(b)?' · 보유 · 현재 비활성':''}</strong><span>${esc(first)}</span></li>`);
  };
  for(const lv of [...AUGMENT_LEVELS,16].sort((a,b)=>a-b)){
    const pick=lv===16?b.awakeningPick:b.augmentPicks?.[lv];
    if(!pick)continue;
    const description=row=>{
      const info=choiceInfo(row,lv,pick,b);
      return [info.name,info.trigger,info.description].join(' · ');
    };
    add(lv,pick.toUpperCase(),description(c));
  }
  const bulk=FINAL_BULK[b.finalBulkPick??b.signature?.finalBulkPick];
  if(bulk&&effectiveDisplayLevel(b)===23)add(23,'MAX · '+bulk.name,bulk.description);
  const {focus}=progress318(b.augmentPicks,effectiveDisplayLevel(b));
  if(focus)rows.unshift(`<li class="spec318"><strong>${focus.toUpperCase()} 특화</strong><span>${esc(focusText(b.classId,focus))}</span></li>`);
  return rows.length?`<ul class="sig-path">${rows.join('')}</ul>`:'';
}
export function buildDetails(b,party=false){
  if(!isSignature(b))return '';
  const list=buildList(b);
  return `<details class="sig-details"><summary>능력치와 나의 성장 기록</summary>${weightLine(b,{party})}
    ${list||'<p>Lv.3에서 첫 증강을 선택해요.</p>'}</details>`;
}

// The info control is a sibling, never a descendant of a purchase/choice target.
function offerCard(row,render){
  const element=signatureElement(row.id),name=esc(row.n[0]);
  const title=name+' <em class="sig-element">'+names[element]+'</em>';
  return `<div class="sig-candidate" data-kind="${element}">
    ${render(title)}
    <button type="button" class="sig-inspect" aria-expanded="false" aria-label="${name} 속성 정보">
      <span aria-hidden="true" class="sig-i">i</span>
      <span class="sig-tip"><b>${names[element]}</b>${affinityLines(element)}</span>
    </button>
  </div>`;
}

function choicePanel(b,draft,off,mode){
  const c=classes[b.classId]??SIGNATURE_ARCHIVE[b.classId];
  const grid=mode==='class',normal=candidates(b);
  const selected=grid?normal.find(row=>row.id===draft?.value)?.id:draft?.value;
  if(mode==='hidden-offer'){
    const offer=b.hiddenOffer,ids=offeredClasses(b,true);
    if(!offer||!ids.length)return '<section class="sig-pane" role="status">제안 확인 중</section>';
    const choice=ids.includes(selected)?selected:null;
    return `<section class="sig-pane sig-rare" data-decision="hidden-offer" data-offer-id="${esc(offer.offerId)}" aria-labelledby="sig-rare-title" style="--accent:#c597ff">
      <div class="sig-rare-head">
        <div class="sig-kicker">히든 등장률 4% · <time data-offer-end="${offer.expiresAt}"></time></div>
        <h3 id="sig-rare-title">히든 전직 찬스!</h3>
        <span>${ids.length}개 중 1개 선택 · Lv.2로 시작</span>
      </div>
      <div class="rare-picks" style="--offer-count:${ids.length}">${ids.map(id=>offerCard(classes[id],title=>
        `<button type="button" class="sf-button rare-pick" data-action="sigPreview" data-value="${esc(id)}" title="${esc(catalog[id].intro)}" aria-pressed="${id===choice}" ${off?'disabled':''}>
          ${portrait({classId:id,level:1},'sig-icon')}<b>${title}</b><small>${esc(winPlan[id]??catalog[id].intro)}</small>
        </button>`)).join('')}</div>
      <div class="sig-rare-terms">
        <strong>남은 강화권 ${b.tickets}장 유지</strong>
        <p>기존 성장 초기화 · 투자 강화권 환급 없음</p>
      </div>
      <div class="sig-rare-keep">${btn('hidden','현재 공 유지',off,'no')}
        ${btn('sigConfirm',choice?esc(classes[choice].n[0])+' 확정':'선택 확정',off||!choice,'','sf-primary')}
        <small>시간 종료 시 현재 공 유지</small></div>
    </section>`;
  }
  const lv=effectiveDisplayLevel(b);
  const ordinary=mode==='augment'&&focusLevels.includes(lv);
  const {count,focus}=progress318(b.augmentPicks,lv-1);
  const list=grid?normal.map(row=>offerCard(row,title=>tile('sigPreview',row.id,selected,
    (newcomers.has(row.id)?'<b class="sig-new">NEW</b>':'')+portrait({classId:row.id,level:b.level},'sig-icon')+`<strong>${title}</strong><small class="sig-style">${esc(playStyle[row.id]??catalog[row.id].style)}</small>`,row.c,off))):
    directions.slice(0,mode==='awakening'?2:3).map((pick,i)=>{
      const {name,description,trigger=''}=mode==='bulk'?FINAL_BULK[pick]:choiceInfo(c,b.level+1,pick,b);
      const badge=ordinary&&!focus?' '+(count[pick]+1)+'/4':'';
      return tile('sigPreview',pick,selected,
        `<div class="sig-stamp">${portrait(b,'sig-icon')}<b class="${badge?'progress318':''}${badge&&count[pick]===3?' ready':''}">${pick.toUpperCase()}${badge}</b></div><strong>${esc(name)}</strong><span><em>${esc(trigger)}</em> ${esc(description)}</span>`,
        ['#ffb260','#6fdcff','#bfadff'][i],off);
    });
  const passive=!grid&&mode!=='bulk'&&['sig_pure_basic','sig_rebound'].includes(c?.id);
  const title=passive?passiveStage(lv,c.id):label[mode];
  const detail=selected&&!grid&&mode!=='bulk'?choiceInfo(c,lv,selected,b).detail:null;
  const heading=mode==='bulk'?'Lv.23 MAX · '+title:grid?title:'Lv.'+lv+' '+(passive?title:milestone[lv]);
  const links=mode!=='bulk'&&!grid&&lv>3&&lv!==16?AUGMENT_LEVELS.filter(n=>n<lv&&b.augmentPicks?.[n]).map(n=>b.augmentPicks[n].toUpperCase()).join(' → '):'';
  return `<section class="sig-pane" data-decision="${mode}">
    <div class="sig-heading"><h3>${heading}</h3><span>${grid?'Lv.'+lv:esc(signatureName(b.classId,b.level))}</span></div>
    ${ordinary?`<p class="sig-combination spec318" aria-live="polite">${esc(focusLine(b,lv-1,selected))}</p>`:links?`<p class="sig-combination"><b>${esc(links)}</b>특화 횟수 제외</p>`:''}
    <div class="sig-options ${grid?'sig-classes':''}" role="group" aria-label="${title}">${list.join('')}</div>
    ${grid?'<p class="sig-preview-line" aria-live="polite">'+(selected?esc(catalog[selected].intro):'기본볼을 포함한 '+normal.length+'개 중 하나를 골라요.')+'</p>':''}
    <div class="sig-actions">${grid&&b.classOffer?.rerollsRemaining?btn('rerollClass','무료 다시 뽑기 · 1회',off):''}${btn('sigConfirm',mode==='class'&&selected?esc(classes[selected].n[0])+'로 시작':passive?'이 패시브로 확정':ok[mode],off||!selected,'','sf-primary')}</div>
    ${detail?'<details class="sig-choice-detail"><summary>효과 자세히</summary>'+esc(detail)+'</details>':''}
  </section>`;
}

export const eligibleEntry=b=>!!b&&!b.locked&&buildReady(b);

// The wallet is shared. Another slot can change both it and the one-time
// safeguard without changing the selected ball's own level.
export function riskKey(b,quote){
  if(!isSignature(b)||!eligibleEntry(b)||b.storageLocked)return null;
  const q=forgeQuote(b,false);
  if(!q.available||b.tickets<q.totalCost||q.sourceDisplayLevel-q.failureDisplayLevel<5)return null;
  if(quote&&Object.keys(q).some(k=>q[k]!==quote[k]))return null;
  return JSON.stringify([q,b.tickets]);
}

// Keep the online dialog and practice confirmation on the same ledger.
export function resetSummary(b,team=false){
  return [
    signatureName(b.classId,b.level)+' · Lv.'+effectiveDisplayLevel(b)+' · '+(b.hidden?'히든':'일반')+' 공',
    '이 공에 사용한 강화권 '+signatureInvestedTickets(b)+'장 중 '+signatureResetRefund(b)+'장 환급 (60%, 소수점 버림)',
    '현재 직업과 히든, 증강·각성·초월, 추가 레벨과 체급 보너스를 포기해요.',
    'Lv.1로 돌아갑니다. 다음 강화 성공 시 일반 공 '+NORMAL_OFFER_SIZE+'개 중 하나를 고르세요.'+(team?'':' 출전 공도 다시 지정하세요.')
  ];
}
export function signatureForge(s){
  const b=s.me,lv=effectiveDisplayLevel(b),c=classes[b.classId]??SIGNATURE_ARCHIVE[b.classId],receipt=b.lastForge;
  const off=s.busy||!forgeChoiceAllowed(s.room,b,Date.now()+(s.serverOffset||0));
  const blocked=off||s.room.choiceOnly||s.room.phase==='DRAINING';
  const draft=s.draft?.key===key(b)?s.draft:null;
  const mode=type(b);
  const name=esc(signatureName(b.classId,b.level));
  const wrap=html=>`<div class="sig-forge ${s.options?.reduced?'sig-reduced':''}" style="--accent:${esc(c?.c||'#caef70')}">${html}</div>`;
  if(receipt&&!receipt.acknowledged){
    const success=receipt.success;
    const from=receipt.before?.ballName,to=receipt.after?.ballName;
    const evolved=success&&[5,10,16,20].includes(lv)&&from&&to&&from!==to;
    const title=success?'강화 성공!':'강화 실패 · Lv.'+lv+(receipt.protected||receipt.previous===receipt.level?' 유지':'로 하락');
    const note=success?(['sig_pure_basic','sig_rebound'].includes(c?.id)&&[16,20].includes(lv)?passiveStage(lv,c.id)+' 해금':lv===20?'초월 달성':lv===16?'영역 각성 해금':lv===2&&!c?'직업을 골라요':evolved?'':name)
      :receipt.safeguard?'안전장치 사용 → Lv.9':receipt.previous>receipt.level?'직업과 선택은 남아 있어요':'';
    return wrap(`<section data-result-id="${esc(receipt.resultId)}" class="sig-pane sig-receipt ${success?'sig-up':''}" role="status">
      <h3>${title}</h3><strong class="sf-result-tier">Lv.${lv}${lv===23?' MAX':''}</strong>
      ${evolved?`<div class="sig-evolved"><span>${esc(from)}</span> → <strong>${esc(to)}</strong></div>`:''}
      <p>${note?note+' · ':''}강화권 ${receipt.ticketCost??receipt.totalCost??receipt.quote?.totalCost}장 사용</p>
      ${btn('ackForge',s.pendingCommand?.type==='ackForge'?'확인 중…':!s.receiptReady?'결과 표시 중…':'계속하기',off||!s.receiptReady,receipt.resultId,'sf-primary')}</section>`);
  }
  if(s.room.choiceOnly&&!mode)return wrap('<section class="sig-pane"><h3>출전 준비 완료</h3></section>');
  if(mode&&!b.storageLocked&&!b.locked)return wrap(choicePanel(b,draft,off,mode));
  const normal=forgeQuote(b,false),safe=forgeQuote(b,true);
  const risk=riskKey(b);
  const confirming=!blocked&&risk&&risk===s.confirmRisk;
  const risky=safe.available&&lv-normal.failureDisplayLevel>=2;
  const choice=(quote,protect)=>{
    const selected=protect===risky;
    const cost=quote.totalCost;
    const outcome=protect?'실패해도 유지':quote.safeguard?'안전장치 사용 → Lv.9':quote.failureDisplayLevel===lv?'실패해도 유지':'실패 시 Lv.'+quote.failureDisplayLevel+' (−'+(lv-quote.failureDisplayLevel)+')';
    return `<button type="button" class="sf-button sig-pay ${protect?'safe':'normal'} ${selected?'recommended':''}"
      data-action="${protect?'protectedEnhance':risk?'askRisk':'enhance'}" data-quote="${esc(JSON.stringify(quote))}"
      ${blocked||b.tickets<cost?'disabled':''}>
      <strong>${protect?'보호':'일반'} 강화 · ${cost}장${protect&&risky?' <em>권장</em>':''}</strong>
      <small>${outcome}</small></button>`;
  };
  const deficit=(safe.available?safe:normal).totalCost-b.tickets;
  const short=deficit>0?`<div class="sig-short"><span>${deficit}장 부족 · 정답 ${Math.ceil(deficit/2)}개면 ${safe.available?'보호':'강화'} 가능</span>
    ${s.room.phase==='ACTIVE'?btn('rankTab','문제 풀기',blocked,'quiz'):s.room.phase==='FORGE'&&eligibleEntry(b)?'<small>현재 공으로 출전 가능</small>':''}</div>`:'';
  const payment=confirming?`<div class="sig-risk">
      <strong role="alert">Lv.${lv} → 실패 시 Lv.${normal.failureDisplayLevel} (−${lv-normal.failureDisplayLevel})</strong>
      <div class="sig-attempt">${btn('cancelRisk','취소')}
        <button type="button" class="sf-button" data-action="riskPay" data-quote="${esc(JSON.stringify(normal))}">일반 계속 · ${normal.totalCost}장</button>
      </div></div>`:`<div class="sig-attempt">${choice(normal,false)}${safe.available?choice(safe,true):''}</div>`;
  const options=lv===23?'<div class="sig-final-bulk"><strong>Lv.23 MAX · '+(FINAL_BULK[b.finalBulkPick]?.name??'체급 선택 대기')+'</strong><small>'+(FINAL_BULK[b.finalBulkPick]?.description??'')+'</small></div>':
    `<div class="sig-heading"><strong>Lv.${lv} → Lv.${lv+1}</strong><span role="status">${s.pendingCommand?.type==='enhance'?'강화 중…':'성공 '+normal.chance+'%'}</span></div>
    ${lv>=20?'<small>Lv.20 대비 체력 +'+((lv-19)*2.5)+'% · 공격력 +'+((lv-19)*1.5)+'%'+(lv===22?' · 최종 체급 선택':'')+'</small>':''}
    ${short}${payment}`;
  return wrap(`<section class="sig-pane sig-bench"><div class="sig-current">
    <canvas data-emblem width="200" height="200" aria-label="${name}"></canvas>
    <div><small>${isTeamRoom(s.room)?'내 공':'슬롯 '+(b.slotId+1)} · Lv.${lv}${lv===23?' MAX':''}${b.hidden?' · 히든':''}${s.isEntry&&eligibleEntry(b)?' <b class="entry-badge">출전 중</b>':''}</small><h3>${name}</h3>
    <small class="sig-wallet">강화권 ${b.tickets}장</small>
    ${progress318(b.augmentPicks,lv).focus?`<small class="spec318">${esc(focusLine(b,lv))}</small>`:''}
    ${['sig_pure_basic','sig_rebound'].includes(c?.id)?'<small>패시브 · 고유 공격 없음</small>':''}
    ${b.awakeningPick&&lv>=16?`<small>${['sig_pure_basic','sig_rebound'].includes(c?.id)?passiveStage(16):'영역'} · ${esc(c.a[indexOf(b.awakeningPick)][0])}</small>`:''}</div>
    ${c&&b.classLocked&&lv>=2?btn('resetBall','Lv.1 초기화 · 강화권 60% 환급<small>예상 환급 +'+signatureResetRefund(b)+'장</small>',blocked||b.locked||b.storageLocked||s.resetBlocked||s.networkMessage||s.connection?.ready===false,b.slotId,'sig-reset'):''}</div>
    ${b.locked?isTeamRoom(s.room)?'<p>경기가 끝나면 다시 강화할 수 있어요.</p>':'<p>출전 중 · 다른 공을 육성할 수 있어요.</p>':b.storageLocked?'<p>보관 잠금을 해제하면 육성할 수 있어요.</p>':options}
    ${buildDetails(b,!!s.room.duo)}</section>`);
}
export function refreshOfferClock(root,clock){
  const node=root.querySelector('[data-offer-end]');
  if(node)node.textContent=Math.max(0,Math.ceil((Number(node.dataset.offerEnd)-clock)/1000))+'초';
}

// Match a pointer gesture to one button on one offer, even across DOM swaps.
// Keyboard / assistive activation has no preceding pointer and detail === 0.
export function installOfferGuard(root){
  let panel,unlockAt,pressed,previous=[];
  const decision=event=>event.target.closest('[data-offer-id] button:is([data-action="hidden"],[data-action="sigConfirm"])');
  function sync(){
    const next=root.querySelector('[data-offer-id]');
    if(next===panel)return;
    const same=next&&panel&&next.dataset.offerId===panel.dataset.offerId;
    panel=next;
    pressed=null;
    if(!panel||same)return;
    unlockAt=performance.now()+450;
    // Keep the cards aligned. Guard the previous payment region in time.
    if(panel.querySelectorAll('.rare-pick').length>1)return;
    // The same panel can follow different layouts, zoom settings and scroll
    // positions. Leave the old payment strip empty if a decision would land there.
    for(const button of panel.querySelectorAll('button[data-action="hidden"]')){
      const box=button.getBoundingClientRect();
      const shift=Math.max(0,...previous.filter(r=>r.left<box.right&&r.right>box.left&&r.top<box.bottom&&r.bottom>box.top)
        .map(r=>r.bottom-box.top+16));
      if(!shift)continue;
      if(button.dataset.value==='no'){
        const terms=panel.querySelector('.sig-rare-terms');
        terms.style.minHeight=(terms.getBoundingClientRect().height+shift)+'px';
      }else button.style.marginTop=shift+'px';
    }
  }
  function down(event){
    pressed=null;
    if(event.target.closest('.sig-pay,[data-action="riskPay"]')){
      previous=[...root.querySelectorAll('.sig-pay,[data-action="riskPay"]')].map(el=>el.getBoundingClientRect());
      return;
    }
    const button=decision(event);
    if(performance.now()<unlockAt+400&&previous.some(r=>event.clientX>=r.left&&event.clientX<=r.right&&
      event.clientY>=r.top&&event.clientY<=r.bottom))return;
    if(button&&event.isPrimary&&event.button===0&&panel?.contains(button)&&performance.now()>=unlockAt)
      pressed={button,id:event.pointerId};
  }
  function up(event){
    if(!pressed||pressed.id!==event.pointerId||pressed.button!==decision(event)||
       !pressed.button.contains(document.elementFromPoint(event.clientX,event.clientY)))cancel();
    else pressed.released=true;
  }
  function cancel(){pressed=null;}
  function click(event){
    const inspect=event.target.closest('.sig-inspect');
    if(inspect){
      event.stopImmediatePropagation();
      inspect.setAttribute('aria-expanded',String(inspect.getAttribute('aria-expanded')!=='true'));
      return;
    }
    const button=decision(event);
    if(!button)return;
    const explicit=event.detail===0&&!event.pointerType&&!event.sourceCapabilities?.firesTouchEvents;
    const valid=panel?.contains(button)&&(explicit||(pressed?.released&&pressed.button===button));
    cancel();
    if(!valid){event.preventDefault();event.stopImmediatePropagation();}
  }
  function focusin({target}){
    if(target.matches('.sig-inspect:focus-visible'))target.setAttribute('aria-expanded','true');
  }
  function focusout({target}){
    if(target.matches('.sig-inspect'))target.setAttribute('aria-expanded','false');
  }
  function keydown(event){
    if(event.key==='Escape'&&event.target.matches('.sig-inspect[aria-expanded=true]')){
      event.preventDefault();
      event.target.setAttribute('aria-expanded','false');
    }
  }
  const handlers={pointerdown:down,pointerup:up,pointercancel:cancel,click,focusin,focusout,keydown};
  for(const [name,handle] of Object.entries(handlers))root.addEventListener(name,handle,true);
  return {sync,destroy(){
    for(const [name,handle] of Object.entries(handlers))root.removeEventListener(name,handle,true);
  }};
}
