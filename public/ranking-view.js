import {isSignature,reference,signatureDraft,signatureCommand,pending,buildDetails} from './signature-forge.js';
import {publicLevel} from './packages/content/economy.js';
import {ArenaView,drawEmblem} from './arena.js';
import {featuredMarkup,highlightButtons} from './broadcast-ui.js';
import {renderForge,forgeNeedsChoice} from './forge-view.js';
import {ballOf,portrait,weightLine,pathLabel,htmlEsc as esc} from './ball-ui.js';
import {getBall,PATHS} from './packages/content/balls.js';
import {ELEMENTS} from './packages/content/classes.js';
import {tierOf} from './packages/content/economy.js';
import {compatibleTraits} from './packages/content/traits.js';
import {openReplay,reserveLab} from './replay-lab.js';
import {ForegroundReceipt,forgeChoiceAllowed,forgeDisplayMs,rankChangeText} from './classroom-flow.js';
import {fillIcons} from './icons.js';
import {EndPresentation} from './end-presentation.js';

const btn=(action,label,value='',off=false,style='')=>`<button type="button" class="sf-button ${style}" data-action="${action}" data-value="${esc(value)}" ${off?'disabled':''}>${label}</button>`;
function patch(node,html){if(node._html!==html){const opened=[...node.querySelectorAll('details')].map((d,i)=>d.open?i:-1),focus=document.activeElement?.closest('[data-action]'),action=focus?.dataset.action,value=focus?.dataset.value;node.innerHTML=html;node._html=html;for(const i of opened)if(i>=0&&node.querySelectorAll('details')[i])node.querySelectorAll('details')[i].open=true;if(action&&focus&&!focus.isConnected)[...node.querySelectorAll('[data-action]')].find(n=>n.dataset.action===action&&n.dataset.value===value)?.focus({preventScroll:true});}}
const snapshotBuild=slot=>({...slot,id:slot?.instanceId||'practice',name:'내 보관 공'});
const deltaText=value=>Number.isFinite(value)?`${value>0?'+':''}${value}점`:'점수 기록 없음';
function matchBall(result,playerId=result?.winnerId){
  const player=result?.players?.find(p=>p.id===playerId);
  return player?.ballName?' · '+esc(player.ballName):'';
}
function resultIcon(result,playerId){
  const summary=result?.players?result:result?.summary??result;
  const winner=summary?.players?.find(p=>p.id===(playerId??summary.winnerId));
  const ball=winner?.ballId&&ballOf(winner);
  return ball?portrait(ball,'ball-portrait-small result-icon'):'';
}
const resultVictory=result=>String(result?.reasonCode||result?.outcome?.reason||result?.reason||result?.summary?.reason||'').startsWith('decision')?'판정 승리':'KO 승리';
const initialRecordMarkup=m=>m.initialRank==null?'':`<section class="rank-initial-record"><h4>첫 강화 기록</h4><p>${m.initialRank}위 · Lv.${m.initialLevel??1} · ${m.initialRating??1000}점</p><p>첫 문제 정답 ${m.initialCorrect??0} / ${m.initialQuestionCount??0}</p><ul>${(m.initialBuilds||[]).map((b,i)=>`<li>슬롯 ${i+1} · ${b?`Lv.${publicLevel(b.level)} ${esc(ballOf(b).profileName||ballOf(b).name)}`:'빈 슬롯'}</li>`).join('')}</ul></section>`;
export class RankingView{
  constructor(root,session){
    this.ending=new EndPresentation(()=>this.renderLive());
    this.root=root;this.s=session;this.tab=session.teacher?'live':'quiz';this.answer=null;this.protect=false;this.localSlot=null;this.allCandidates=false;this.receiptSeen=new Map();
    root.innerHTML='<section class="ranking-app"><div class="rank-overview" data-rank-overview></div><nav class="rank-tabs" aria-label="수업 활동" data-rank-tabs></nav><div class="rank-layout"><aside class="rank-inventory" data-rank-inventory></aside><main class="rank-main" data-rank-main></main><aside class="rank-standings" data-rank-standings></aside></div><button class="sf-button rank-mobile-board" data-action="standings">학급 TOP 10 · 내 순위</button></section>';
    this.nodes=Object.fromEntries(['overview','tabs','inventory','main','standings'].map(k=>[k,root.querySelector(`[data-rank-${k}]`)]));
    this.change=e=>{if(e.target.matches('[data-forge-protect]')){this.protect=e.target.checked;this.update();}};root.addEventListener('change',this.change);
    this.ack=new ForegroundReceipt(()=>{const s=this.s,b=this.selected(),receipt=b?.lastForge;return {eligible:!s.teacher&&this.tab==='forge'&&!s.busy&&!s.networkMessage&&s.connection?.ready!==false&&receipt&&!receipt.acknowledged&&forgeChoiceAllowed(s.room,b,Date.now()+(s.serverOffset||0)),node:root.querySelector('[data-result-id]'),key:[s.room.runId,b?.slotId,receipt?.resultId].join(':'),slotId:b?.slotId,resultId:receipt?.resultId,delay:forgeDisplayMs(receipt,s.options?.reduced)};},c=>this.s.cmd('ackForge',{...reference(this.selected()),slotId:c.slotId,resultId:c.resultId}));
  }
  selected(){const inv=this.s.me.inventory;const id=this.localSlot??inv?.growSlotId??inv?.selectedSlotId??0;const b=inv?.slots?.[id];return b?{...b,tickets:inv.tickets,slotId:id,pendingForge:b.lastForge}:null;}
  battleSelected(){const inv=this.s.me.inventory,id=inv?.battleSlotId;if(!Number.isInteger(id))return null;const b=inv.slots?.[id];return b?{...b,slotId:id,tickets:inv.tickets}:null;}
  update(){
    const s=this.s,m=s.me,r=s.room,inv=m.inventory,own=this.selected(),active=r.phase==='ACTIVE'&&!r.paused,rank=r.ranking||{},preparing=['QUIZ','FORGE'].includes(r.phase),forgeOpen=['FORGE','ACTIVE'].includes(r.phase)&&!r.paused;
    if(this.phase!==r.phase){
      this.answer=null;this.submittingQuestion=null;
      if(preparing){this.tab=r.phase==='QUIZ'?'quiz':'forge';this.answer=null;this.submittingQuestion=null;}
      else if(['ACTIVE','RESULTS'].includes(r.phase))this.tab='live';
      if(r.phase==='ACTIVE'&&rank.seeded){this.initialAnnouncementUntil=Date.now()+2800;clearTimeout(this.seedTimer);this.seedTimer=setTimeout(()=>this.update(),2850);}
      this.phase=r.phase;
    }
    this.root.querySelector('.ranking-app').dataset.activity=this.tab;
    patch(this.nodes.overview,`<div><h2>${r.phase==='QUIZ'?'문제를 풀어요':r.phase==='FORGE'?'공을 강화해요':r.phase==='DRAINING'?'대결 마무리 중':r.phase==='RESULTS'?'수업 결과':s.teacher?'우리 반 랭킹':'우리 반 수업'}</h2>${r.phase==='DRAINING'?'<p>남은 선택과 진행 경기를 마쳐요.</p>':''}${Date.now()<(this.initialAnnouncementUntil||0)?`<p class="rank-seed-notice" role="status">첫 순위 발표${s.teacher?'':` · ${m.initialRank??'—'}위 · ${m.initialRating??1000}점`}</p>`:''}</div>${s.teacher?`<div class="rank-wallet"><strong>${r.players.length}/30명</strong><span>${preparing?'함께 준비 중':`대기 ${rank.queued??0}명 · 경기 ${(rank.matches||[]).filter(x=>!x.done).length}개`}</span></div>`:`<div class="rank-wallet"><strong>강화권 ${inv?.tickets??0}장</strong><span>${rank.seeded?`내 순위 ${m.rank||'—'}위 · ${m.rating??1000}점`:r.phase==='QUIZ'?'문제 풀이 중':'첫 강화 중'}</span></div>`}`);
    const tabs=s.teacher&&!preparing?[['live','선택 경기'],['roster','운영']]:[['quiz','문제'],['forge','강화'],['live','대결']];
    patch(this.nodes.tabs,tabs.map(([id,label])=>btn('rankTab',`<i data-icon="${{quiz:'book',forge:'hammer',live:'swords',roster:'users'}[id]}"></i>${label}`,id,preparing&&id!==this.tab,`rank-tab-${id} ${(this.tab===id||this.tab==='history'&&id==='live')?'sf-selected':''}`)).join(''));fillIcons();
    this.renderInventory(own,forgeOpen);
    this.renderStandings(rank,m);
    if(!s.teacher&&r.phase==='RESULTS'&&(m.autoFinalized||[]).length){
      if(!this.nodes.final){this.nodes.final=document.createElement('section');this.nodes.final.className='sf-panel rank-final';this.nodes.tabs.after(this.nodes.final);}
      patch(this.nodes.final,`<h3>종료 시 자동 확정한 공</h3><p>남은 선택을 현재 규칙의 기본 후보로 완료했습니다. 미응답 히든은 거절했습니다.</p><ul>${m.autoFinalized.map(x=>`<li>슬롯 ${x.slotId+1} · ${x.ballId?.startsWith('v3:')?esc(ballOf(x).name):esc(getBall(x.ballId)?.name||x.ballId)+' · '+esc(pathLabel(x.path))+' · '+esc(compatibleTraits(getBall(x.ballId)?.classId).find(t=>t.id===x.traitId)?.name||'특성 없음')}</li>`).join('')}</ul>`);
    }else if(this.nodes.final){this.nodes.final.remove();this.nodes.final=null;}
    this.nodes.inventory.hidden=s.teacher?false:this.tab!=='forge';
    this.nodes.standings.hidden=preparing;
    this.root.querySelector('.rank-layout').classList.toggle('rank-forging',!s.teacher&&this.tab==='forge');
    this.root.querySelector('.rank-mobile-board').textContent=`학급 TOP 10 · 내 순위 ${m.rank||'—'}위`;
    this.root.querySelector('.rank-mobile-board').hidden=preparing;
    if(s.teacher&&preparing){this.renderPreparation();return;}
    if(this.tab==='live'){this.ack.refresh();this.renderLive();return;}
    this.ending.cancel();this.view?.destroy();this.view=null;this.liveId=null;
    if(this.tab==='quiz')this.renderQuiz((active||r.phase==='QUIZ')&&!r.paused);
    if(this.tab==='forge'){
      if(!own){patch(this.nodes.main,'<section class="sf-panel sf-wait"><h3>빈 보관 슬롯입니다</h3><p>왼쪽에서 Lv.1 공을 무료로 생성하세요. 강화권은 재지급되지 않습니다.</p></section>');return;}
      const receipt=own.lastForge;if(receipt&&!receipt.acknowledged&&!this.receiptSeen.has(receipt.resultId)){this.receiptSeen.set(receipt.resultId,performance.now());if(this.receiptSeen.size>96)this.receiptSeen.delete(this.receiptSeen.keys().next().value);clearTimeout(this.receiptTimer);this.receiptTimer=setTimeout(()=>this.update(),forgeDisplayMs(receipt,s.options?.reduced)+1);}
      const model={...s,me:own,draft:this.draft,changePasses:inv.changePasses,editTrait:this.editTrait,receiptReady:!receipt||performance.now()-(this.receiptSeen.get(receipt.resultId)||0)>=forgeDisplayMs(receipt,s.options?.reduced),protect:this.protect,allCandidates:this.allCandidates};
      const deadline=r.phase==='FORGE'&&r.settings.mode==='tournament'&&pending(own)
        ?'<p class="sig-deadline" role="status">출전 마감 <time data-prep-clock></time> · 결정을 마치지 않으면 다른 완성 공이나 기본 공으로 출전해요.</p>':'';
      patch(this.nodes.main,deadline+renderForge(model,{ranking:true})+(r.phase==='FORGE'&&!pending(own)&&this.draft?.kind!=='change'?this.battlePickerMarkup():''));
      s.updateClock?.();const canvas=this.nodes.main.querySelector('[data-emblem]');if(canvas&&!canvas.dataset.drawn){canvas.dataset.drawn='true';drawEmblem(canvas,own);}
    }
    if(this.tab==='history')this.renderHistory();this.ack.refresh();
    if(this.tab==='roster')patch(this.nodes.main,`<section class="sf-panel"><h3>참가·연결 상태</h3><ul class="sf-roster">${r.players.map(p=>`<li><strong>${esc(p.name)}</strong><span>${p.connected?'연결됨':'재접속 대기'} · ${p.waiting?'다음 판 대기':p.currentMatch?'경기 중':p.queued?'대기열':'수업 중'}</span></li>`).join('')}</ul></section>`);
  }
  renderPreparation(){
    const s=this.s,r=s.room,quiz=r.phase==='QUIZ',players=r.players.filter(p=>!p.waiting),ordered=quiz?players:[...players].sort((a,b)=>(b.level||0)-(a.level||0));
    const missing=players.filter(p=>p.pendingSlots>0).length;
    const counter=quiz?players.reduce((sum,p)=>sum+(p.initialAnswered??0),0)+'회 응답':
      '선택 대기 '+missing+'명 · 출전 가능 '+players.filter(p=>p.readySlots>0).length+'명';
    patch(this.nodes.main,`<section class="sf-panel rank-preparation">
      <span class="sf-kicker">${quiz?'문제 시간':'첫 강화 시간'}</span>
      <h2>${quiz?'문제를 풀고 강화권을 모아요':'출전할 공을 키워요'}</h2>
      <time data-prep-clock aria-label="현재 단계 남은 시간"></time>
      <p>${players.length}명 · ${counter}</p>
      <h3>${quiz?'학습 현황':'성장 현황 · 임시 순서'}</h3>
      <ol class="rank-prep-roster">${ordered.map(p=>`<li><strong>${esc(p.name)}</strong>
        <span>${quiz?`${p.initialAnswered??p.answered??0}문항 · 정답 ${p.initialCorrect??p.correct??0}`:
          'Lv.'+publicLevel(p.level||0)+(p.pendingSlots?' · 선택 대기':'')}${!p.connected?' · 재접속 대기':''}</span>
        ${!quiz&&p.entry?'<small>출전 '+(p.selectedSlot+1)+' · Lv.'+publicLevel(p.entry.level)+' '+esc(p.entry.ballName)+'</small>':''}
      </li>`).join('')}</ol>${quiz?'':`<p class="sf-note">${r.settings.mode==='tournament'?'미선택 시 다른 완성 공이나 기본 공으로 출전해요.':'강화 시간이 끝나면 서버에서 첫 순위를 확정합니다.'}</p>`}</section>`);
    s.updateClock?.();
  }
  renderInventory(own,active){
    const s=this.s,m=s.me,inv=m.inventory;
    if(s.teacher){patch(this.nodes.inventory,`<section class="sf-panel"><h3>수업 운영</h3><p>${s.room.paused?'잠시 멈췄어요':'선택한 한 경기를 중계합니다.'}</p>${s.room.phase==='ACTIVE'?btn('endRanking','수업 종료','',s.busy,'sf-danger'):''}</section>`);return;}
    if(!inv)return;
    patch(this.nodes.inventory,`<section class="sf-panel"><header class="sf-section-heading"><h3>내 공</h3><span>${inv.changePasses?'직업 변경권 1장':'두 슬롯'}</span></header><div class="rank-slots">${inv.slots.map((b,i)=>b?`<article class="rank-slot ${own?.slotId===i?'selected':''}">${btn('selectSlot',`${portrait(ballOf(b),'ball-portrait-small')}<span><small>슬롯 ${i+1} · Lv.${publicLevel(b.level)}</small><strong>${esc(ballOf(b).profileName||ballOf(b).name)}</strong></span>`,i,false)}<small>${b.locked?'출전 중':b.storageLocked?'보관 잠금':own?.slotId===i?'육성':'보관'}${inv.battleSlotId===i?' · 출전':''}${pending(b)?' · 결정 필요':''}</small><details class="slot-menu"><summary aria-label="슬롯 ${i+1} 관리">관리</summary>${btn('storageLock',b.storageLocked?'잠금 해제':'보관 잠금',i,s.busy||b.locked||!active)}${btn('resetBall','Lv.1 초기화',i,s.busy||b.locked||b.storageLocked||!active)}${btn('deleteBall','슬롯 비우기',i,s.busy||b.locked||b.storageLocked||!active)}</details></article>`:`<article class="rank-slot rank-empty"><span>빈 슬롯 ${i+1}</span>${btn('createBall','+ 새 공',i,s.busy||!active)}</article>`).join('')}</div></section>`);
  }
  boardMarkup(rank,m){return `<ol class="rank-board">${(rank.top10||[]).map((p,i)=>`<li class="${p.id===m.id?'mine':''}"><span>${p.rank||i+1}</span><strong>${p.lastBall?portrait(p.lastBall,'rank-badge'):''}${esc(p.name)}
      ${p.lastBall?`<small class="rank-last">Lv.${publicLevel(p.lastBall.level)} ${esc(p.lastBall.ballName)}${weightLine(p.lastBall)}</small>`:''}</strong><b>${p.rating??1000}</b></li>`).join('')||'<li class="rank-board-empty">첫 경기를 기다립니다.</li>'}</ol>${!this.s.teacher?`<p class="rank-own">내 순위 ${m.rank||'—'}위 · ${m.rating??1000}점</p>`:''}`;}
  renderStandings(rank,m){
    const html=this.boardMarkup(rank,m),best=m.inventory?.highestBuild,records=m.combatRecords||{};
    const personal=[best?'최고 성장 · Lv.'+publicLevel(best.level)+' '+(ballOf(best).profileName||ballOf(best).name):null,records.firstDomain?'첫 영역 각성 · '+(records.firstDomain.tick/60).toFixed(1)+'초':null,records.maxHit?'최대 유효 타격 · '+Number(records.maxHit.damage.toFixed(1))+(records.wallSlams?' / 벽꿍 '+records.wallSlams+'회':''):null].filter(Boolean).slice(0,3);
    patch(this.nodes.standings,`<section class="sf-panel"><header class="sf-section-heading"><h3>학급 TOP 10</h3><span>점수</span></header>${html}</section>${!this.s.teacher?`<details class="sf-panel rank-goals"><summary>이번 수업의 나</summary><div class="rank-records">${personal.map(line=>'<p>'+esc(line)+'</p>').join('')||'<p>공을 키우고 대결하면 기록이 남아요.</p>'}</div>${initialRecordMarkup(m)}<p>개인 최고 ${m.bestRating??m.rating??1000}점</p></details>`:''}`);
    const panel=this.s.root.querySelector('dialog[open] [data-mobile-standings]');if(panel)patch(panel,html+'<div class="rank-records">'+personal.map(line=>'<p>'+esc(line)+'</p>').join('')+'</div>'+initialRecordMarkup(m));
  }
  renderQuiz(active){
    const m=this.s.me,feed=this.answer,q=feed?.question||this.submittingQuestion||m.question;
    if(!q){const initial=this.s.room.phase==='QUIZ';patch(this.nodes.main,`<section class="sf-panel sf-wait"><h3>${initial&&m.initialQuizComplete?'문제를 모두 풀었어요':'다음 문제 준비 중'}</h3><p>${initial?'강화 시간이 시작될 때까지 함께 기다려요.':m.quizWaitMs>0?`약 ${Math.ceil(m.quizWaitMs/1000)}초 뒤 다시 풀 수 있어요.`:'공을 키우거나 대결해 보세요.'}</p>${initial?'':btn('nextQuestion','다음 문제','',!active||this.s.busy||m.quizWaitMs>0)+btn('rankTab','강화','forge')+btn('rankTab','랭킹 도전','live')}</section>`);return;}
    const key=q.attemptId||q.id;
    if(this.nodes.main.querySelector('.sf-quiz')?.dataset.questionKey!==key){
      this.nodes.main.innerHTML=`<section class="sf-panel sf-quiz" data-question-key="${esc(key)}"><p class="quiz-bank">${this.s.room.bankIsDefault?'중3~고1 영단어 · 50문항 문제은행':'선생님 문제은행 · '+m.initialQuestionCount+'문항'}</p><div class="sf-quiz-meta"><b data-quiz-count></b><span>정답마다 +2장</span></div><h3>${esc(q.text)}</h3><div class="sf-answers">${q.answers.map((a,i)=>btn('rankAnswer',`<span>${'ABCD'[i]}</span><span>${esc(a.text)}</span>`,a.id,false,'sf-answer')).join('')}</div><div data-answer-feedback></div></section>`;this.nodes.main._html=null;
    }
    const root=this.nodes.main;
    const initial=this.s.room.phase==='QUIZ',total=m.initialQuestionCount||this.s.room.settings.questionCount;
    const number=(initial?m.initialAnswered:m.answered)||0;
    root.querySelector('[data-quiz-count]').textContent='문제 '+(number+(feed?0:1))+(initial?' / '+total:'')+' · 정답 '+(m.correct||0);
    for(const button of root.querySelectorAll('[data-action=rankAnswer]')){
      const a=q.answers.find(x=>x.id===button.dataset.value);button.disabled=!active||this.s.busy||!!feed;
      button.classList.toggle('sf-correct',Boolean(feed&&feed.correctText===a?.text));button.classList.toggle('sf-wrong',Boolean(feed&&feed.choice===a?.id&&feed.correctText!==a?.text));
    }
    const explain=feed?.explanation||'정답과 보기를 다시 비교해 보세요.';
    const feedback=feed?`<div class="sf-feedback" role="status"><b>${feed.correct?'정답 +2장':`정답은 ${esc(feed.correctText)}`}</b>${explain.length>140?`<details><summary>해설 읽기</summary><p>${esc(explain)}</p></details>`:`<p>${esc(explain)}</p>`}${btn('rankNext',this.s.room.phase==='QUIZ'&&m.initialQuizComplete?'풀이 완료':'다음 문제','',!active||this.s.busy,'sf-primary')}</div>`:'';
    patch(root.querySelector('[data-answer-feedback]'),feedback);
  }
  renderLive(){
    const s=this.s,m=s.me,matches=s.room.ranking?.matches||[];
    // A watch command can deliver a focused packet before the next full state.
    // Both carry only this viewer's authorized arena.
    const b=s.lastFrame||s.room.battle,live=b?.arenas?.[0];
    if(live || (b?.selectedResult && b.selectedResult.matchId!==this.ending.frame?.id)) this.ending.cancel();
    const started=!live && !this.ending.frame && this.ending.start(b?.finalArena,this.liveId);
    this.liveId=live?.id??null;
    const arena=live||this.ending.frame;
    if(!this.nodes.main.querySelector('[data-rank-live]')){
      this.nodes.main.innerHTML='<section class="sf-panel rank-live" data-rank-live><div data-live-selector></div><div class="rank-live-title" data-live-title></div><div data-live-entry></div><canvas class="rank-canvas" width="960" height="640" aria-label="선택한 실시간 경기"></canvas><div data-live-status></div><div data-live-featured></div><div data-live-history></div></section>';this.nodes.main._html=null;
    }
    const root=this.nodes.main;
    patch(root.querySelector('[data-live-featured]'),s.teacher?featuredMarkup(s.room.ranking?.featured):'');
    patch(root.querySelector('[data-live-selector]'),s.teacher?`<div class="sf-match-tabs">${matches.map(x=>btn('rankWatch',esc((x.names||[]).join(' vs ')+(x.done?' · 종료':'')),x.id,false,x.id===arena?.id?'sf-selected':'')).join('')}</div>`:'');
    patch(root.querySelector('[data-live-title]'),`<h3>${arena?esc(arena.balls.map(p=>p.name).join(' vs ')):b?.selectedResult?'경기 결과':m.queue?'상대를 찾고 있어요':s.teacher?'중계할 경기를 골라주세요':'내 공으로 대결해요'}</h3>`);
    const own=this.battleSelected(),active=s.room.phase==='ACTIVE'&&!s.room.paused,latest=m.recentMatches?.[0],moment=latest?.highlights?.[0];
    patch(root.querySelector('[data-live-entry]'),s.teacher||arena?'':`<div class="rank-entry">${own?'<small>출전 공 · 슬롯 '+(own.slotId+1)+'</small>'+portrait(ballOf(own))+`<h4>Lv.${publicLevel(own.level)} ${esc(ballOf(own).name)}</h4>${isSignature(own)?weightLine(own):''}`:''}${m.queue?btn('cancelQueue','대기 취소','',s.busy||!active):own&&isSignature(own)&&pending(own)?btn('selectSlot','다음 선택 완료',own.slotId,s.busy||!active,'sf-primary'):own?btn('queue',latest?'한 번 더':'랭킹 도전',own.slotId,s.busy||!active||!!m.currentMatch||forgeNeedsChoice(own)||(own.lastForge&&!own.lastForge.acknowledged),'sf-primary'):btn('battlePicker','출전 공 선택','',false,'sf-primary')}${this.pickBattle||!own?this.battlePickerMarkup():buildDetails(own)}${latest?`<p>${latest.result==='win'?resultIcon(latest):''}${esc(({win:resultVictory(latest),loss:'패배',void:'무효 경기'})[latest.result]||'경기 종료')} · ${esc(deltaText(latest.ratingDelta))}${matchBall(latest,m.id)} · 내 순위 ${m.rank||'—'}위</p><p data-result-rank>${esc(rankChangeText(latest.summary))}</p><p class="rank-result-moment">${esc(moment?.label||summaryLines(latest.summary)[0]||'')}${Number.isFinite(moment?.damage)?' · 실제 피해 '+Number(moment.damage.toFixed(1)):''}</p>${moment?'<div class="sf-actions">'+highlightButtons(latest.matchId,[moment])+'</div>':''}`:''}<div class="sf-actions">${btn('battlePicker','출전 공 바꾸기')}${btn('rankTab','문제 풀기','quiz')}</div></div><section class="rank-inline-board"><h4>학급 TOP 10</h4>${this.boardMarkup(s.room.ranking||{},m)}</section>`);
    patch(root.querySelector('[data-live-history]'),s.teacher?'':`<div class="sf-actions">${btn('rankTab','최근 경기','history')}</div>`);
    patch(root.querySelector('[data-live-status]'),b?.selectedResult?`<p>${resultIcon(b.selectedResult)}확정 결과 · ${esc(b.selectedResult.status==='void'?'무효 경기':(b.selectedResult.participants?.find(p=>p.id===b.selectedResult.winnerId)?.name||'승자')+' · '+resultVictory(b.selectedResult))}${matchBall(b.selectedResult)}</p>${b.selectedResult.status==='void'?`<p>${esc(b.selectedResult.reason||'승점 변동이 없는 경기입니다.')}</p>`:''}<div class="sf-actions">${btn('replay','이 경기 원본 재생',b.selectedResult.matchId)}${highlightButtons(b.selectedResult.matchId,b.selectedResult.highlights)}</div>`:arena?.done?'<p>경기 종료 · 최근 경기에서 결과와 원본 재생을 볼 수 있습니다.</p>':`<p class="sf-note">${esc(s.room.ranking?.queueNotice||(s.teacher?'원하는 경기를 선택해 송출하세요.':m.currentMatch?'문제 풀기 탭으로 이동해도 경기는 계속됩니다.':'준비된 상대가 없으면 기다리거나 퀴즈를 풀 수 있습니다.'))}</p>`);
    const canvas=root.querySelector('canvas');
    canvas.hidden=!arena;
    root.querySelector('[data-live-status]').hidden=!!this.ending.frame;
    if(arena){
      this.view??=new ArenaView(canvas,{...s.options,playerId:s.teacher?null:m.id});
      this.view.setOptions(s.options);
      if(live||started)this.view.update(arena);
    }else{this.view?.destroy();this.view=null;}
  }
  updateFrame(frame){this.s.lastFrame=frame;if(this.tab==='live')this.renderLive();}
  renderHistory(){
    const list=this.s.me.recentMatches||[];
    patch(this.nodes.main,`<section class="sf-panel"><h3>최근 경기에서 다음 선택을 찾으세요</h3><p>현재 수업의 서버 기록입니다. 리플레이와 연습은 점수·강화권을 지급하지 않습니다.</p>${list.map(x=>`<article class="rank-history"><header><h4>${resultIcon(x,x.opponent?.id)}${esc(typeof x.opponent==='string'?x.opponent:x.opponent?.name||'최근 상대')} · ${esc(({win:resultVictory(x),loss:'패배',void:'무효'})[x.result]||'경기 종료')}</h4><strong>${esc(deltaText(x.ratingDelta))}</strong></header><p data-result-rank>${esc(rankChangeText(x.summary))}</p>
      ${x.summary?.ballName?`<p>내 공 · ${esc(x.summary.ballName)}${matchBall(x,x.opponent?.id)}</p>`:''}${summaryLines(x.summary).slice(0,3).map(line=>`<p>${esc(line)}</p>`).join('')}<div class="sf-actions">${btn('retryMatch','같은 공 재도전',x.matchId,this.s.busy||this.s.room.paused||this.s.room.phase!=='ACTIVE'||!!this.s.me.queue||!!this.s.me.currentMatch,'sf-primary')}${btn('replay','원본 재생',x.matchId)}${highlightButtons(x.matchId,x.highlights)}${btn('rankTab','보관 공 선택','forge')}${btn('rankTab','문제 풀기','quiz')}</div></article>`).join('')||'<div class="sf-empty">완료한 정식 경기 기록이 여기에 남습니다.</div>'}</section>`);
  }
  battlePickerMarkup(){
    const m=this.s.me,inv=m.inventory,off=this.s.busy||!['FORGE','ACTIVE'].includes(this.s.room.phase)||this.s.room.paused||!!m.queue||!!m.currentMatch;
    return '<section class="rank-battle-selection"><h4>어떤 공으로 출전할까요?</h4><div class="rank-battle-picks">'+(inv?.slots||[]).map((b,i)=>b?btn('selectBattleSlot',portrait(ballOf(b))+'<strong>'+esc(ballOf(b).profileName||ballOf(b).name)+'</strong><small>슬롯 '+(i+1)+' · Lv.'+publicLevel(b.level)+'</small><span>'+(inv.battleSlotId===i?'출전 선택됨':'이 공으로 출전')+'</span>',i,off||b.locked||forgeNeedsChoice(b)||(b.lastForge&&!b.lastForge.acknowledged),inv.battleSlotId===i?'sf-selected':''):'<div class="rank-empty">빈 슬롯 '+(i+1)+'</div>').join('')+'</div>'+btn('rankTab','공 육성하기','forge')+'</section>';
  }
  async action(action,value,quote=null){
    const s=this.s,m=s.me,b=this.selected(),slotId=b?.slotId??0,resultId=b?.lastForge?.resultId;
    if(['sigChange','sigCancel','sigPreview','sigConfirm'].includes(action)){
      if(!isSignature(b)||s.busy)return true;
      if(action==='sigConfirm'){
        const command=signatureCommand(b,this.draft);
        if(command)await s.cmd(...command,()=>{this.draft=null;});
        return true;
      }
      this.draft=action==='sigCancel'?null:signatureDraft(b,action,value,this.draft);
      this.update();
      if(action==='sigChange')this.nodes.main.scrollIntoView({block:'start'});
      return true;
    }
    if(action==='rankTab'){if(['QUIZ','FORGE'].includes(s.room.phase)||!['quiz','forge','live','history','roster'].includes(value))return true;this.tab=value;this.ack.cancel();this.update();return true;}
    if(action==='standings'){if(['QUIZ','FORGE'].includes(s.room.phase))return true;if(this.tab!=='live'){this.tab='live';this.update();return true;}s.modal('학급 TOP 10',`<div data-mobile-standings>${this.boardMarkup(s.room.ranking||{},m)}${initialRecordMarkup(m)}</div>`);return true;}
    if(action==='allCandidates'){this.allCandidates=!this.allCandidates;this.update();return true;}
    if(action==='clearSlotFilters'){
      this.renderInventory(b,s.room.phase==='ACTIVE'&&!s.room.paused);return true;
    }
    if(action==='recoverForge'){
      if(b?.lastForge&&!b.lastForge.acknowledged)await s.cmd('ackForge',{...reference(b),slotId,resultId});
      this.tab=value==='quiz'?'quiz':'forge';this.update();if(value==='store'){await this.action('clearSlotFilters');this.nodes.inventory.scrollIntoView({block:'center'});}return true;
    }
    if(action==='battlePicker'){this.pickBattle=!this.pickBattle;this.tab='live';this.update();return true;}
    if(action==='selectBattleSlot'){
      const id=Number(value),current=m.inventory?.slots?.[id];if(!current)return true;
      await s.cmd('selectBattleSlot',{...reference(current),slotId:id,instanceId:current.instanceId,buildRevision:current.revision});this.pickBattle=false;if(s.room.phase==='ACTIVE')this.tab='live';this.update();return true;
    }
    if(action==='retryMatch'){
      if(this.retrying)return true;this.retrying=true;
      try{
        const recent=m.recentMatches?.find(x=>x.matchId===value),previous=recent?.summary;
        const index=m.inventory.slots.findIndex(x=>x&&x.instanceId===previous?.instanceId);
        if(index<0){this.pickBattle=true;this.tab='live';this.update();s.notify('이 경기에 출전했던 공이 없습니다. 출전 공을 다시 선택하세요.');return true;}
        const current=m.inventory.slots[index];
        if(m.inventory.battleSlotId===null){this.pickBattle=true;this.tab='live';this.update();s.notify('출전 선택이 해제됐습니다. 현재 공을 다시 골라주세요.');return true;}
        if(forgeNeedsChoice(current)||(current.lastForge&&!current.lastForge.acknowledged)){await s.cmd('selectSlot',{...reference(current),slotId:index});this.localSlot=index;this.tab='forge';this.update();s.notify('결과 확인과 선택을 마친 뒤 출전할 수 있어요.');return true;}
        const identity={...reference(current),slotId:index,instanceId:current.instanceId,buildRevision:current.revision};
        await s.cmd('selectBattleSlot',identity);this.tab='live';this.pickBattle=false;this.update();
        if(['ballId','level','traitId','path'].some(k=>previous[k]!==current[k])){s.notify('공이 성장했습니다. 현재 공을 확인하고 대결하기를 눌러주세요.');return true;}
        await s.cmd('queue',identity);
      }catch(e){s.notify(e.message);}finally{this.retrying=false;}return true;
    }
    if(action==='selectSlot'){this.draft=null;this.editTrait=false;this.allCandidates=false;this.ack.cancel();this.localSlot=Number(value);if(['FORGE','ACTIVE'].includes(s.room.phase)&&!s.room.paused&&!s.networkMessage)await s.cmd('selectSlot',{...reference(m.inventory.slots[Number(value)]),slotId:Number(value)});this.tab='forge';this.update();return true;}
    if(action==='createBall'){await s.cmd(action,{slotId:Number(value),generation:m.inventory.generations?.[Number(value)]},()=>{this.localSlot=Number(value);this.draft=null;});return true;}
    if(action==='storageLock'){const x=m.inventory.slots[Number(value)];await s.cmd(action,{...reference(x),slotId:Number(value),enabled:!x.storageLocked});return true;}
    if(action==='resetBall'||action==='deleteBall'){const selected=m.inventory.battleSlotId===Number(value);if(await s.modal(action==='resetBall'?'이 공을 Lv.1으로 초기화할까요?':'이 공을 삭제할까요?',`<p>이 공의 성장과 선택이 사라집니다. 다른 슬롯과 강화권은 유지됩니다.</p>${selected?'<p><strong>출전 선택한 공입니다. 출전 공을 다시 선택해야 합니다.</strong></p>':''}`,action==='resetBall'?'초기화':'삭제'))await s.cmd(action,{...reference(m.inventory.slots[Number(value)]),slotId:Number(value)},()=>{this.localSlot=null;this.draft=null;});return true;}
    if(action==='queue'||action==='cancelQueue'){const chosen=this.battleSelected();if(action==='queue'&&!chosen){this.pickBattle=true;this.update();return true;}await s.cmd(action,action==='queue'?{...reference(chosen),slotId:chosen.slotId,instanceId:chosen.instanceId,buildRevision:chosen.revision}:{});return true;}
    if(action==='rankAnswer'){if(this.answer||this.submittingQuestion||!m.question)return true;const question=m.question,phase=s.room.phase;this.submittingQuestion=question;try{await s.cmd('answer',{questionId:question.id,attemptId:question.attemptId,answerId:value},data=>{if(s.room.phase===phase)this.answer={...data,question,choice:value};});}finally{this.submittingQuestion=null;this.update();}return true;}
    if(action==='rankNext'){this.answer=null;this.update();if(!s.me.question)await s.cmd('nextQuestion');return true;}
    if(action==='nextQuestion'){await s.cmd(action);return true;}
    if(action==='rankWatch'){await s.cmd('watch',{matchId:value});return true;}
    if(action==='endRanking'){const minutes=Math.ceil((s.room.ranking?.remainingMs||0)/60000),matches=(s.room.ranking?.matches||[]).filter(x=>!x.done).length;if(await s.modal('수업을 마칠까요?',`<p>남은 시간 약 ${minutes}분 · 진행 경기 ${matches}개</p><p>새 문제·강화·매칭을 마감하고 진행 경기와 남은 선택을 마칩니다.</p>`,'수업 종료'))await s.cmd('endSession',{confirm:true});return true;}
    if(action==='editTrait'){this.editTrait=!this.editTrait;this.update();return true;}
    if(['demo','awakeningDemo','codex','compare'].includes(action))return true;
    if(['highlight','replay'].includes(action)){
      const [matchId,highlightId]=action==='highlight'?JSON.parse(value):[value,null],runId=s.room.runId,currentMatch=s.me.currentMatch;
      const dialog=s.root.querySelector('dialog'),request=reserveLab(dialog);
      try{const data=await s.connection.request('replay',{matchId});if(!request.current()||s.destroyed||s.room.runId!==runId||s.me.currentMatch!==currentMatch)return true;const record=data.record||data;
        await openReplay(dialog,record,{...s.options,highlightId});
      }catch(e){if(request.current()&&!s.destroyed)s.notify(e.message);}finally{request.dispose();}return true;
    }
    if(['enhance','protectedEnhance','ackForge','choosePath','chooseBall','hidden','chooseTrait'].includes(action)){
      const fields={...reference(b),slotId,resultId};
      if(action==='choosePath')fields.pathId=value;
      if(action==='chooseBall')fields.ballId=value;
      if(action==='chooseTrait')fields.traitId=value;
      if(action==='hidden'){fields.accept=value==='yes';if(isSignature(b))fields.offerId=b.hiddenOffer?.offerId;}
      if(action==='ackForge')fields.resultId=value;
      if(action==='enhance'||action==='protectedEnhance'){fields.protect=action==='protectedEnhance';fields.quote=quote;}
      await s.cmd(action==='protectedEnhance'?'enhance':action,fields,()=>{if(action==='chooseTrait')this.editTrait=false;if(['choosePath','chooseBall'].includes(action))this.allCandidates=false;if(['enhance','protectedEnhance'].includes(action)&&this.tab==='forge')requestAnimationFrame(()=>this.nodes.main.querySelector('[data-result-id]')?.scrollIntoView({block:'center',behavior:'instant'}));});return true;
    }
    return false;
  }
  destroy(){this.ending.cancel();clearTimeout(this.receiptTimer);clearTimeout(this.seedTimer);this.ack.destroy();this.view?.destroy();this.root.removeEventListener('change',this.change);}
}
export function summaryLines(summary){
  if(!summary)return [];
  if(Array.isArray(summary))return summary.map(x=>typeof x==='string'?x:x.text||x.label||eventSummary(x));
  if(summary.highlights)return summaryLines(summary.highlights);
  if(summary.lines)return summaryLines(summary.lines);
  const labels={damage:'유효 피해',received:'받은 피해',blocked:'방어량',hits:'유효 타격',directHits:'직접 타격',wallDamage:'벽 충돌 피해',blocks:'방어 횟수',healed:'회복량'};return Object.entries(summary).filter(([k,v])=>labels[k]&&typeof v==='number').map(([k,v])=>`${labels[k]} ${Math.round(v*10)/10}`);
}

function eventSummary(x){const names={mace:'철퇴 강타',wallslam:'벽 충돌',blade:'검격',trinity:'회전 검격',body:'몸체 충돌',beam:'차지 포격',dash:'돌진',icewave:'서리 파동','ice-shatter':'빙결 파쇄',familiar:'소환 공격',absorb:'흡수',block:'유효 방어','largest-hit':'가장 큰 피격',burn:'화상',poison:'독'};return (names[x.kind]||'기술 적중')+(x.count!=null?' '+x.count+'회':'')+(x.damage!=null?' · 피해 '+Math.round(x.damage*10)/10:'')+(x.blocked!=null?' · 방어량 '+Math.round(x.blocked*10)/10:'');}
