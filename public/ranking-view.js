import {challengeHint} from './matchup322.js';
import {damageBars} from './battle-awards.js';
import {ChallengeBoard} from './challenge-board.js';
import {isDuo,partnerInfo,duoEntry,duoBoard,myDuo,duoOutcome} from './duo316.js';
import {isTeamRoom} from './team-settings.js';
import {InvitePanel,invited} from './duel-invites.js';
import {countdownMarkup,canAutoQueue} from './classroom-playback.js';
import {signatureResetQuote} from './packages/content/signature-economy.js';
import {isSignature,resetSummary,installOfferGuard,reference,signatureDraft,signatureCommand,pending,buildDetails,riskKey,eligibleEntry} from './signature-forge.js';
import {displayLevelText} from './packages/content/economy.js';
import {ArenaView,drawEmblem} from './arena.js';
import {highlightButtons} from './broadcast-ui.js';
import {renderForge} from './forge-view.js';
import {ballOf,portrait,weightLine,pathLabel,htmlEsc as esc} from './ball-ui.js';
import {receiveReplay} from './classroom-replay.js';
import {drainingText,voidText,who} from './classroom-live.js';
import {ForegroundReceipt,forgeChoiceAllowed,forgeDisplayMs,rankChangeText,sameEntry} from './classroom-flow.js';
import {fillIcons} from './icons.js';
import {EndPresentation} from './end-presentation.js';

const btn=(action,label,value='',off=false,style='')=>`<button type="button" class="sf-button ${style}" data-action="${action}" data-value="${esc(value)}" ${off?'disabled':''}>${label}</button>`;
function patch(node,html){
  if(node._html===html)return;
  // Keep the pressed button, scroll position, focus and loaded images alive
  // on wallet-only updates. Changes to disabled states still take the normal path.
  const wallet=/강화권 [0-9]+장/g;
  if(node._html&&node._html.replace(wallet,'')===html.replace(wallet,'')){
    const value=html.match(wallet)?.[0];
    const amount=node.querySelector('.clear-quiz>header b,.sig-current .sig-wallet');
    if(amount&&value){amount.textContent=value;node._html=html;return;}
  }
  const opened=[...node.querySelectorAll('details')].map((d,i)=>d.open?i:-1);
  const focus=document.activeElement?.closest('[data-action]');
  const decision=node.querySelector('[data-decision]');
  const scroll=decision?.querySelector('.sig-options')?.scrollTop;
  node.innerHTML=html;node._html=html;
  const details=node.querySelectorAll('details');
  for(const i of opened)if(i>=0&&details[i])details[i].open=true;
  const next=node.querySelector('[data-decision]');
  if(next&&scroll&&decision.dataset.decision===next.dataset.decision)next.querySelector('.sig-options')?.scrollTo(0,scroll);
  if(focus&&!focus.isConnected)[...node.querySelectorAll('[data-action]')].find(n=>
    n.dataset.action===focus.dataset.action&&n.dataset.value===focus.dataset.value)?.focus({preventScroll:true});
}
import {leagueTotal,scoreParts,scoreChange} from './league-score.js';
const deltaText=value=>Number.isFinite(value)?`${value>0?'+':''}${value}점`:'점수 기록 없음';
function resultIcon(result,playerId){
  const summary=result?.players?result:result?.summary??result;
  const winner=summary?.players?.find(p=>p.id===(playerId??summary.winnerId));
  const ball=winner?.ballId&&ballOf(winner);
  return ball?portrait(ball,'ball-portrait-small result-icon'):'';
}
function initialRecordMarkup(m,team){
  if(m.initialRank==null)return '';
  const builds=team?(m.initialBuilds||[]).slice(0,1):m.initialBuilds||[];
  const rows=builds.map((b,i)=>`<li>${team?'내 공':'슬롯 '+(i+1)} · ${b?
    'Lv.'+displayLevelText(b)+' '+esc(ballOf(b).profileName||ballOf(b).name):'빈 슬롯'}</li>`).join('');
  return `<section class="rank-initial-record"><h4>첫 강화 기록</h4><p>${m.initialRank}위 · Lv.${m.initialLevel??1} · ${m.initialRating??1000}점</p>
    <p>첫 문제 정답 ${m.initialCorrect??0} / ${m.initialQuestionCount??0}</p><ul>${rows}</ul></section>`;
}
import {QuizAdvance,quizMarkup,toggleAuto} from './quiz-v331.js';
import {clarityReport} from './clarity-report.js';
import {digits} from './clarity-themes.js';
import {matchMoment,eventSummary} from './packages/sim/replay.js';
const rankLabel=m=>(m.achievements?.matches?'내 순위 ':'배치 ')+(m.rank??'—')+'위';
const entrySlot=m=>m.entryPreview?m.entryPreview.slotId:m.inventory?.battleSlotId;
const task=b=>!b?.lastForge?.acknowledged&&b?.lastForge?'강화 결과 확인':({
  bulk:'최종 체급 선택',class:'직업 선택',awakening:'각성 선택',augment:b?.level===19?'초월 선택':'증강 선택','hidden-offer':'히든 선택'
})[b?.pendingChoice]||'출전 준비';
function showResult(match,id,chart=true){
  if(match.result==='void'||match.status==='void')return '<h3>'+esc(voidText(match))+'</h3>';
  if(match.winnerTeamId){
    const p=match.players?.find(x=>x.id===id)||match.summary;
    const change=Number.isFinite(p?.delta)?'<p>우리 팀 실력 '+esc(p.ratingAfter)+'점 ('+(p.delta>0?'+':'')+esc(p.delta)+')</p>':'';
    return duoOutcome(match.outcome??match,match.players)+change+damageBars(match.damageChart,id);
  }
  const {method,scene,attack}=matchMoment(match,id,digits),win=match.result==='win';
  const saved=match.players?.find(x=>x.id===id)??match.summary;
  return `<div role="status" class="cp-result ${win?'won':'lost'}"><h3>${esc(method)} ${win?'승리':'패배'}</h3>
    ${scoreChange(saved)||`<strong>${saved?.ratingAfter??'—'}점 (${esc(deltaText(match.ratingDelta??saved?.delta))})</strong>`}
    <p data-result-rank>${esc(rankChangeText(saved))}</p>
    <p>${esc(scene)}</p>${attack?'<p class="cp-attack">'+esc(attack)+'</p>':''}${chart?damageBars(match.damageChart,id):""}${clarityReport(match,id)}</div>`;
}

export class RankingView{
  constructor(root,session){
    this.ending=new EndPresentation(()=>this.renderLive());
    this.root=root;this.s=session;this.tab=session.teacher?'live':'quiz';this.answer=null;this.protect=false;this.localSlot=null;this.allCandidates=false;this.receiptSeen=new Map();this.autoMatches=false;
    root.innerHTML='<section class="ranking-app"><div class="rank-overview" data-rank-overview></div><nav class="rank-tabs" aria-label="수업 활동" data-rank-tabs></nav><div data-rank-partner></div><div class="rank-layout"><aside class="rank-inventory" data-rank-inventory></aside><main class="rank-main" data-rank-main></main><aside class="rank-standings" data-rank-standings></aside></div></section>';
    this.invite=new InvitePanel(session,root);
    this.auto=new QuizAdvance(root);
    this.nodes=Object.fromEntries(['partner','overview','tabs','inventory','main','standings'].map(k=>[k,root.querySelector(`[data-rank-${k}]`)]));
    this.offerGuard=installOfferGuard(this.nodes.main);
    this.change=e=>{if(!this.s.networkMessage&&this.s.connection?.ready!==false&&e.target.matches('[data-forge-protect]')){this.protect=e.target.checked;this.update();}};root.addEventListener('change',this.change);
    this.ack=new ForegroundReceipt(()=>{const s=this.s,b=this.selected(),receipt=b?.lastForge;return {eligible:!s.teacher&&this.tab==='forge'&&!s.busy&&!s.networkMessage&&s.connection?.ready!==false&&receipt&&!receipt.acknowledged&&forgeChoiceAllowed(s.room,b,Date.now()+(s.serverOffset||0)),node:root.querySelector('[data-result-id]'),key:[s.room.runId,b?.slotId,receipt?.resultId].join(':'),slotId:b?.slotId,resultId:receipt?.resultId,delay:forgeDisplayMs(receipt,s.options?.reduced)};},c=>this.s.cmd('ackForge',{...reference(this.selected()),slotId:c.slotId,resultId:c.resultId}));
  }
  selected(){const inv=this.s.me.inventory;const id=isTeamRoom(this.s.room)?0:this.localSlot??inv?.growSlotId??inv?.selectedSlotId??0;const b=inv?.slots?.[id];return b?{...b,tickets:inv.tickets,slotId:id,pendingForge:b.lastForge}:null;}
  battleSelected(){const inv=this.s.me.inventory,id=inv?.battleSlotId;if(!Number.isInteger(id)||(isTeamRoom(this.s.room)&&id!==0))return null;const b=inv.slots?.[id];return b?{...b,slotId:id,tickets:inv.tickets}:null;}
  update(){
    if(this.destroyed)return;
    const s=this.s,m=s.me,r=s.room,inv=m.inventory,rank=r.ranking||{},preparing=['QUIZ','FORGE'].includes(r.phase);
    const active=r.phase==='ACTIVE'&&!r.paused,forgeOpen=(active||r.phase==='FORGE'&&!r.paused)&&!r.choiceOnly;
    const entered=this.phase!==r.phase,queue=m.choiceSlots??[];
    // Once the five-second choice window closes, a pending slot can still
    // exist while the last duel drains. Only the server can reopen that slot.
    const next=queue[0]??(isTeamRoom(r)&&r.phase==='DRAINING'?-1:inv?.slots.findIndex(b=>pending(b)));
    if(entered||m.currentMatch&&!this.inMatch||r.choiceOnly&&!this.closing){
      s.root.querySelector('dialog[open]:has([data-mobile-standings])')?.close();
      this.pickBattle=false;
    }
    if(entered){
      this.answer=null;this.submittingQuestion=null;this.waitingAttempt=null;this.auto.clear();
      if(preparing)this.tab=r.phase==='QUIZ'?'quiz':'forge';
      if(r.phase==='FORGE'&&next>=0)this.localSlot=next;
      if(r.phase==='ACTIVE'){
        this.tab=!m.currentMatch&&next>=0?'forge':'live';
        if(next>=0)this.localSlot=next;
        if((this.phase??s.previousPhase)==='FORGE'&&this.announced!==r.runId){
          this.announced=r.runId;this.initialAnnouncementUntil=Date.now()+2600;
          clearTimeout(this.seedTimer);this.seedTimer=setTimeout(()=>this.update(),2640);
        }
      }
      this.phase=r.phase;
    }
    this.closing=r.choiceOnly;
    if(r.choiceOnly||r.phase==='DRAINING'){
      this.tab=m.currentMatch||r.phase==='DRAINING'&&next<0?'live':'forge';
      if(next>=0&&next!==this.localSlot){this.ack.cancel();this.localSlot=next;}
    }
    if(m.currentMatch&&!this.inMatch)this.tab='live';
    this.inMatch=m.currentMatch;
    if(m.currentMatch||m.queue)this.autoAwaiting=false;
    if(r.phase!=='ACTIVE'||r.paused||invited(m)||(m.recentMatches?.[0]?.status==='void'&&this.previousMatch!==m.recentMatches[0].matchId)){
      this.autoMatches=false;clearTimeout(this.autoQueueTimer);this.autoQueueTimer=null;
    }
    this.previousMatch=m.recentMatches?.[0]?.matchId;
    this.invite.update();
    this.scheduleAutoQueue();
    const own=this.selected(),app=this.root.querySelector('.ranking-app');
    if(this.confirmRisk&&(entered||!forgeOpen||s.busy||s.networkMessage||this.tab!=='forge'||this.confirmRisk!==riskKey(own)))this.confirmRisk=null;
    app.dataset.activity=this.tab;
    if(this.tab!=='live'){app.classList.remove('cp-fighting');this.boardVisible=false;}
    app.classList.toggle('cp-deciding',!!own&&this.tab==='forge'&&pending(own));
    app.classList.toggle('cp-closing',!!r.choiceOnly||r.phase==='DRAINING');
    const inQuiz=this.tab==='quiz',title=r.choiceOnly?(queue.length?'선택 마무리':'출전 준비 완료'):
      r.phase==='FORGE'?(r.settings.overdrive?'강화 폭주':'첫 강화'):r.phase==='DRAINING'?esc(drainingText(rank)):'자유시간';
    patch(this.nodes.partner,isDuo(r)&&!m.currentMatch?partnerInfo(s):'');
    const announce=!isDuo(r)&&r.phase==='ACTIVE'&&!m.currentMatch&&Date.now()<(this.initialAnnouncementUntil||0);
    const inline=this.tab==='live'&&!isDuo(r);
    const score=r.phase==='ACTIVE'&&!inline?btn('standings',(isDuo(r)?'우리 팀 '+(myDuo(s)?.rank||'—')+'위':rankLabel(m))+' ›','',false,'rank-open'):'';
    const wallet=inQuiz?'':'<b>강화권 '+(inv?.tickets??0)+'장</b>';
    patch(this.nodes.overview,`${!inQuiz?'<div><h2>'+title+'</h2><time data-prep-clock></time></div>':''}${wallet}${score}
      ${announce?'<p class="cp-seed" role="status">첫 순위 '+m.initialRank+'위 · '+m.initialRating+'점</p>':''}`);
    this.nodes.overview.hidden=inQuiz&&preparing;
    this.nodes.tabs.hidden=r.phase!=='ACTIVE';
    const tabs=[['quiz','문제'],['forge','강화'],['live','대결']];
    patch(this.nodes.tabs,r.phase!=='ACTIVE'?'':tabs.map(([id,label])=>btn('rankTab',`<i data-icon="${{quiz:'book',forge:'hammer',live:'swords'}[id]}"></i>${label}`,id,false,`rank-tab-${id} ${this.tab===id||this.tab==='history'&&id==='live'?'sf-selected':''}`)).join(''));
    fillIcons(this.nodes.tabs);
    if(!inQuiz){this.auto.clear();this.answer=null;}
    // The forge itself is the only ball card in a team classroom.
    this.nodes.inventory.hidden=isTeamRoom(r)||this.tab!=='forge'||r.choiceOnly||r.phase==='DRAINING'||app.classList.contains('cp-deciding');
    this.nodes.standings.hidden=inline||r.phase!=='ACTIVE';
    this.root.querySelector('.rank-layout').classList.toggle('rank-forging',!this.nodes.inventory.hidden);
    if(!this.nodes.inventory.hidden)this.renderInventory(own,forgeOpen);
    if(!this.nodes.standings.hidden)this.renderStandings(rank,m);
    if(this.tab==='live'){this.boardState=null;this.ack.refresh();this.renderLive();s.updateClock();return;}
    this.ending.cancel();this.view?.destroy();this.view=null;this.liveId=null;
    if(inQuiz)this.renderQuiz((active||r.phase==='QUIZ')&&!r.paused);
    if(this.tab==='forge'){
      const label=isTeamRoom(r)?'':m.entryPreview?.label;
      const entry=label?'<p class="cp-preview">'+esc(label)+'</p>':'';
      if(r.choiceOnly&&!queue.length){
        this.ack.cancel();patch(this.nodes.main,'<section class="sf-panel cp-ready"><h3>출전 준비 완료</h3>'+entry+'</section>');s.updateClock();return;
      }
      if(!own){
        patch(this.nodes.main,isTeamRoom(r)?'<section class="sf-panel sf-wait"><h3>내 공을 확인하고 있어요.</h3></section>':
          '<section class="sf-panel sf-wait"><h3>빈 보관 슬롯입니다</h3><p>새 공을 만들어 보세요.</p></section>');
        return;
      }
      const receipt=own.lastForge;
      // A slot change can cancel another receipt's timer. Always re-arm
      // the remaining delay, including when a background timer fires early.
      clearTimeout(this.receiptTimer);
      let receiptReady=true;
      if(receipt&&!receipt.acknowledged){
        const id=receipt.resultId,now=performance.now();
        if(!this.receiptSeen.has(id)){
          this.receiptSeen.set(id,now);
          if(this.receiptSeen.size>96)this.receiptSeen.delete(this.receiptSeen.keys().next().value);
        }
        const left=forgeDisplayMs(receipt,s.options?.reduced)-(now-this.receiptSeen.get(id));
        receiptReady=left<=0;
        if(!receiptReady)this.receiptTimer=setTimeout(()=>this.update(),Math.ceil(left)+1);
      }
      const isEntry=entrySlot(m)===own.slotId,solo=inv.slots.filter(Boolean).length===1;
      const model={...s,me:own,isEntry,confirmRisk:this.confirmRisk,draft:this.draft,resetBlocked:!!(m.currentMatch||m.queue||invited(m)), editTrait:this.editTrait,
        receiptReady:receiptReady&&!s.networkMessage&&s.connection?.ready!==false,protect:this.protect,allCandidates:this.allCandidates};
      const open=!pending(own)&&forgeOpen;
      const toBattle=open&&r.phase==='ACTIVE'&&own.level===19?
        (isTeamRoom(r)||inv.battleSlotId===own.slotId?btn('rankTab','대결하기','live',false,'sf-primary'):btn('selectBattleSlot','출전 공 지정',own.slotId,!!m.queue||!!m.currentMatch||s.busy,'sf-primary')):'';
      const picker=open&&r.phase==='FORGE'&&!(solo&&isEntry&&eligibleEntry(own))?this.battlePickerMarkup():'';
      patch(this.nodes.main,entry+renderForge(model,{ranking:true})+toBattle+picker);
      const stage=this.nodes.main.querySelector('[data-decision]')?.dataset.decision;
      if(this.previousStage!==stage&&stage){
        this.nodes.main.querySelector('[data-decision]')?.scrollIntoView({block:'nearest',behavior:'instant'});
      }
      this.previousStage=stage;
      this.offerGuard.sync();
      const canvas=this.nodes.main.querySelector('[data-emblem]');
      if(canvas&&!canvas.dataset.drawn){canvas.dataset.drawn='true';drawEmblem(canvas,own);}
    }
    if(this.tab==='history')this.renderHistory();
    this.ack.refresh();s.updateClock?.();
  }
  renderInventory(own,active){
    const s=this.s,m=s.me,inv=m.inventory;
    if(!inv||isTeamRoom(s.room))return;
    patch(this.nodes.inventory,`<section class="sf-panel"><header class="sf-section-heading"><h3>내 공</h3><span>두 슬롯</span></header><div class="rank-slots">${inv.slots.map((b,i)=>b?`<article class="rank-slot ${own?.slotId===i?'selected':''}">${btn('selectSlot',`${portrait(ballOf(b),'ball-portrait-small')}<span><small>슬롯 ${i+1} · Lv.${displayLevelText(b)}</small><strong>${esc(ballOf(b).profileName||ballOf(b).name)}</strong></span>`,i,false)}<small>${b.locked?'경기 잠금':!eligibleEntry(b)?task(b)+' 필요':b.storageLocked?'보관 잠금':own?.slotId===i?'키우는 공':'보관'}${entrySlot(m)===i&&eligibleEntry(b)?' · 출전 중':''}</small><details class="slot-menu"><summary aria-label="슬롯 ${i+1} 관리">관리</summary>${btn('storageLock',b.storageLocked?'잠금 해제':'보관 잠금',i,s.busy||b.locked||!active)}${isSignature(b)?'':btn('resetBall','Lv.1 초기화',i,s.busy||b.locked||b.storageLocked||!active)}${btn('deleteBall','슬롯 비우기',i,s.busy||b.locked||b.storageLocked||!active)}</details></article>`:`<article class="rank-slot rank-empty"><span>빈 슬롯 ${i+1}</span>${btn('createBall','+ 새 공',i,s.busy||!active)}</article>`).join('')}</div></section>`);
  }
  challengeReady(rows,m){
    return !this.sendingTo&&!this.joining&&!isDuo(this.s.room)&&this.s.room.phase==='ACTIVE'&&
      !this.s.locked&&!this.s.busy&&!this.s.room.paused&&!invited(m)&&!m.choiceSlots?.length&&
      !m.currentMatch&&!m.queue&&rows.find(p=>p.id===m.id)?.status!=='finishing'&&eligibleEntry(this.battleSelected());
  }
  boardMarkup(rank,m){
    if(isDuo(this.s.room))return duoBoard(this.s);
    const rows=rank.standings??rank.top10??[];
    const finishing=rows.find(p=>p.id===m.id)?.status==='finishing';
    const meReady=this.challengeReady(rows,m),chosen=this.battleSelected();
    return `<ol class="rank-board rank-full-board">${rows.map((p,i)=>{
      const art=p.entryBall??p.lastBall,mine=p.id===m.id;
      const label=mine?'나':p.availabilityLabel??(p.connected===false?'재접속 대기':'');
      const off=!meReady||p.challengeable!==true;
      const labelAction=this.s.room.phase&&this.s.room.phase!=='ACTIVE'?'마감':
        m.outgoingChallenge?.opponent.id===p.id?'수락 대기':this.sendingTo===p.id?'신청 중':
        p.challengeable?'도전 신청':'바쁨';
      return `<li class="${mine?'mine':''}"><span>${p.rank||i+1}</span><strong>${art?portrait(art,'rank-badge'):''}${esc(who(this.s.room,p.id,p.name))}
        ${art?`<small class="rank-last">Lv.${displayLevelText(art)} ${esc(art.ballName||ballOf(art).name)}</small>`:''}<small class="rank-availability">${esc(label)}</small>${mine?'':challengeHint(chosen,p.entryBall)}${scoreParts(p)}</strong>
        <div class="rank-challenge-cell"><b>${leagueTotal(p)}</b>${mine?'':`<button type="button" class="sf-button rank-challenge" data-action="challenge" data-value="${esc(p.id)}" ${off?'disabled':''} aria-label="${esc(who(this.s.room,p.id,p.name))}에게 도전 신청" title="${esc(!meReady?(finishing?'경기 결과 연출이 끝나면 도전할 수 있어요.':isTeamRoom(this.s.room)?'강화와 선택을 마치고 대기를 해제하세요.':'출전 공을 선택하고 대기를 마쳐 주세요.'):p.challengeReason||'이 상대에게 도전')}">${labelAction}</button>`}</div></li>`;
    }).join('')||'<li class="rank-board-empty">첫 순위를 준비하고 있어요.</li>'}</ol>`;
  }
  renderStandings(rank,m){
    if(isDuo(this.s.room)){
      const board=this.boardMarkup(rank,m);
      patch(this.nodes.standings,'<section class="sf-panel"><h3>듀오 순위</h3>'+board+'</section>');
      const el=this.s.root.querySelector('dialog[open] [data-mobile-standings]');
      if(el)patch(el,board);
      return;
    }
    const html=this.boardMarkup(rank,m),best=m.inventory?.highestBuild,records=m.combatRecords||{};
    const personal=[best?'최고 성장 · Lv.'+displayLevelText(best)+' '+(ballOf(best).profileName||ballOf(best).name):null,records.firstDomain?'첫 영역 각성 · '+(records.firstDomain.tick/60).toFixed(1)+'초':null,digits(records.maxHit?.damage)?'최대 유효 타격 · '+digits(records.maxHit.damage)+(records.wallSlams?' / 벽꿍 '+records.wallSlams+'회':''):null].filter(Boolean).slice(0,3);
    patch(this.nodes.standings,`<section class="sf-panel"><header class="sf-section-heading"><h3>실시간 전체 순위</h3><span>리그점수</span></header>${html}</section>${!this.s.teacher?`<details class="sf-panel rank-goals"><summary>이번 수업의 나</summary><div class="rank-records">${personal.map(line=>'<p>'+esc(line)+'</p>').join('')||'<p>공을 키우고 대결하면 기록이 남아요.</p>'}</div>${initialRecordMarkup(m,isTeamRoom(this.s.room))}<p>최고 실력 ${m.bestRating??m.rating??1000}점</p></details>`:''}`);
    const panel=this.s.root.querySelector('dialog[open] [data-mobile-standings]');if(panel)patch(panel,html+'<div class="rank-records">'+personal.map(line=>'<p>'+esc(line)+'</p>').join('')+'</div>'+initialRecordMarkup(m,isTeamRoom(this.s.room)));
  }
  renderQuiz(active){
    const s=this.s,m=s.me,f=this.answer,q=f?.question||this.submittingQuestion||m.question;
    const initial=s.room.phase==='QUIZ',inv=m.inventory;
    const enabled=active&&!s.busy&&!s.networkMessage&&s.connection?.ready!==false&&!this.submittingQuestion;
    const id=f?.question?.attemptId;
    this.auto.sync(f?.correct?id:null,enabled&&!s.root.querySelector('dialog[open]'),()=>this.nextAnswer(id));
    if(!q){
      const done=initial&&m.initialQuizComplete;
      patch(this.nodes.main,`<section class="sf-panel sf-wait"><h3>${done?'모두 풀었어요':'다음 문제 준비 중'}</h3>
        ${done?`<p>강화권 ${inv.tickets}장${m.streakBonusTotal?' · 연속 보상 +'+m.streakBonusTotal+'장 포함':''}</p>`:''}
        ${initial?'강화까지 <time data-quiz-clock></time>':(m.quizWaitMs>0?'<p>약 '+Math.ceil(m.quizWaitMs/1000)+'초 뒤 다시 풀 수 있어요</p>':'')+btn('rankTab','강화로 이동','forge',false,'sf-primary')}</section>`);
      return;
    }
    const key=q.attemptId;
    if(key!==this.waitingAttempt)this.waitingAttempt=null;
    const number=(initial?m.initialAnswered:m.answered)||0;
    const panel=this.nodes.main;
    if(panel.querySelector('.sf-quiz')?.dataset.questionKey!==key)panel._html=null;
    const old=panel.querySelector('.quiz-content');
    const scroll=old?.parentElement.dataset.questionKey===key?old.scrollTop:0;
    patch(panel,quizMarkup({q,feedback:f,overdrive:s.room.settings.overdrive,answerAction:'rankAnswer',nextAction:'rankNext',
      active:enabled&&this.waitingAttempt!==key,number:number+(!f&&q===m.question?1:0),
      total:initial?m.initialQuestionCount:null,correct:m.correct||0,tickets:inv.tickets,streak:m.quizStreak}));
    const content=panel.querySelector('.quiz-content');
    if(scroll&&content!==old)content.scrollTop=scroll;
  }
  nextAnswer(id){
    if(this.destroyed||this.s.networkMessage||this.s.connection?.ready===false||!id||this.answer?.question.attemptId!==id||this.s.room.paused||this.tab!=='quiz')return;
    this.auto.beforeAdvance();this.waitingAttempt=id;this.answer=null;this.auto.clear();this.update();
    this.nodes.main.querySelector('.quiz-content')?.scrollTo(0,0);
  }
  quickCandidate(){
    const selected=this.battleSelected(),inv=this.s.me.inventory;
    if(selected)return eligibleEntry(selected)&&(!selected.lastForge||selected.lastForge.acknowledged)?selected:null;
    if(!inv||inv.battleSelectionMade||isTeamRoom(this.s.room))return null;
    const ready=inv.slots.flatMap((b,i)=>eligibleEntry(b)&&!b.storageLocked&&(!b.lastForge||b.lastForge.acknowledged)?[{...b,slotId:i}]:[]);
    return ready.length===1?ready[0]:null;
  }
  stopAuto(){
    this.autoMatches=false;this.autoAwaiting=false;clearTimeout(this.autoQueueTimer);this.autoQueueTimer=null;
  }
  async quick(){
    const s=this.s,b=this.quickCandidate(),run=s.room.runId;
    const available=()=>!this.destroyed&&!s.locked&&!s.busy&&this.tab==='live'&&s.room.phase==='ACTIVE'&&
      !s.room.paused&&s.room.runId===run&&!invited(s.me)&&!s.me.queue&&!s.me.currentMatch&&!this.ending.frame;
    if(!b||this.joining||!available())return;
    this.joining=true;
    const ref={...reference(b),slotId:b.slotId,instanceId:b.instanceId,buildRevision:b.revision};
    try{
      if(!this.battleSelected()){
        let ok=false;
        await s.cmd('selectBattleSlot',{...ref,soleEntry:true},()=>{ok=true;});
        if(!ok||!available())return;
        // The ACK may precede the next owner snapshot. Never substitute a
        // newly created/revised slot in the second request.
        const current=s.me.inventory.slots[b.slotId],chosen=s.me.inventory.battleSlotId;
        if((chosen!=null&&chosen!==b.slotId)||current?.instanceId!==b.instanceId||
            current.generation!==b.generation||current.revision!==b.revision||current.storageLocked||!eligibleEntry(current)){
          s.notify('출전 공이 바뀌었어요. 다시 선택하세요.');return;
        }
      }
      this.queueTap=performance.now();
      await s.cmd('queue',ref);
    }finally{this.joining=false;if(!this.destroyed)this.update();}
  }
  entryMarkup(){
    const s=this.s,m=s.me,last=m.recentMatches?.[0],ready=this.quickCandidate(),selected=this.battleSelected()??ready;
    if(s.room.phase==='DRAINING')return last?showResult(last,m.id):'<p>랭킹을 정리하고 있어요</p>';
    const off=s.busy||s.room.paused||!!invited(m)||this.joining||!!m.currentMatch;
    const preview=selected?'<div class="cp-entry-ball">'+portrait(ballOf(selected))+'<div><small>'+(isTeamRoom(s.room)?'내 공':'출전 공 · '+(selected.slotId+1)+'번')+'</small><h4>Lv.'+displayLevelText(selected)+' '+esc(ballOf(selected).name)+'</h4></div></div>':'';
    if(m.queue){
      const seconds=Math.max(0,Math.floor((s.room.ranking.clockMs-m.queue.queuedAt)/1000));
      return '<div class="rank-entry quick-wait">'+preview+'<p role="status">상대 찾는 중 · '+seconds+'초</p>'+btn('cancelQueue','대기 취소','',off)+'</div>';
    }
    if(this.pickBattle&&!isTeamRoom(s.room))return '<div class="rank-entry">'+this.battlePickerMarkup()+btn('battlePicker','닫기')+'</div>';
    if(invited(m))return preview;
    if(isDuo(s.room))return duoEntry(s)+'<div class="sf-actions">'+(isTeamRoom(s.room)?'':btn('battlePicker',this.battleSelected()?'출전 공 변경':'출전 공 선택'))+
      btn('rankTab','강화','forge')+btn('rankTab','문제','quiz')+'</div>'+(last?showResult(last,m.id):'');
    const guidance=ready?'':isTeamRoom(s.room)?'강화 탭에서 선택을 마쳐 주세요.':selected&&pending(selected)?'선택을 마치면 대전할 수 있어요.':'출전 공을 선택하면 대전할 수 있어요.';
    const primary=btn('queue',last?'다시 빠른 대전':'빠른 대전',ready?.slotId??'',off||!ready,'sf-primary quick-start');
    const picker=isTeamRoom(s.room)?'':btn('battlePicker',this.battleSelected()?'공 바꾸기':'출전 공 선택','',off);
    return '<div class="rank-entry quick-entry">'+preview+primary+picker+
      (guidance?'<p class="quick-help">'+guidance+'</p>':'')+'</div>'+damageBars(last?.damageChart,m.id);
  }
  renderLive(){
    if(this.destroyed||this.tab!=='live')return;
    const s=this.s,m=s.me;
    const b=s.lastFrame||s.room.battle,live=b?.arenas?.[0];
    if(live)this.ending.cancel();
    const started=!live&&!this.ending.frame&&this.ending.start(b?.finalArena,this.liveId,undefined,s.room.runId);
    this.liveId=live?.id??null;
    const arena=live||this.ending.frame;
    this.root.querySelector('.ranking-app').classList.toggle('cp-fighting',!!arena);
    if(!this.nodes.main.querySelector('[data-rank-live]')){
      this.nodes.main.innerHTML='<section class="sf-panel rank-live" data-rank-live><div data-live-controls></div><div data-live-entry></div><div class="match-countdown" data-match-countdown hidden></div><canvas class="rank-canvas" width="960" height="640" aria-label="실시간 경기"></canvas><div data-live-history></div></section>';
      this.nodes.main._html=null;
    }
    const root=this.nodes.main;
    const toggle=!isDuo(s.room)&&s.room.phase==='ACTIVE'&&!arena&&!this.pickBattle&&!invited(m)&&!m.queue&&this.battleSelected();
    patch(root.querySelector('[data-live-controls]'),toggle?
      '<button type="button" class="quick-auto" role="switch" aria-checked="'+!!this.autoMatches+
      '" data-action="autoMatches" '+(s.busy||s.room.paused||!this.quickCandidate()?'disabled':'')+'>자동 대전 <span aria-hidden="true"></span></button>':'');
    const countdown=root.querySelector('[data-match-countdown]');
    const countdownHTML=countdownMarkup(b,s.room.paused);
    patch(countdown,countdownHTML);countdown.hidden=!countdownHTML;
    patch(root.querySelector('[data-live-entry]'),arena?'':this.entryMarkup());
    const history=root.querySelector('[data-live-history]');
    const show=!arena&&!isDuo(s.room)&&s.room.phase==='ACTIVE'&&!this.pickBattle&&!m.queue&&!m.currentMatch&&!invited(m);
    root.querySelector('[data-rank-live]').classList.toggle('has-board',show);
    if(show){
      this.board??=new ChallengeBoard(this);
      if(this.board.el.parentNode!==history.parentNode)history.before(this.board.el);
      this.board.el.hidden=false;
      if(this.boardState!==s.room||this.boardBusy!==s.busy||!this.boardVisible)this.board.update();
      this.boardBusy=s.busy;this.boardState=s.room;
    }else if(this.board)this.board.el.hidden=true;
    this.boardVisible=show;
    const last=m.recentMatches?.[0];
    const records=last?btn('rankTab','최근 경기 · 다시 보기','history'):'';
    patch(history,arena||s.room.phase!=='ACTIVE'?'':show?
      '<details><summary>내 점수와 최근 경기</summary><b>리그점수 '+leagueTotal(m)+'</b>'+scoreParts(m)+
      (last?showResult(last,m.id,false):'')+records+'</details>':records);
    const canvas=root.querySelector('canvas');
    canvas.hidden=!arena;
    if(arena){
      this.view??=new ArenaView(canvas,{...s.options,playerId:s.teacher?null:m.id});
      this.view.setOptions(s.options);
      if(live||started)this.view.update(live??{...arena,receivedAt:this.ending.startedAt});
    }else{this.view?.destroy();this.view=null;}
  }
  updateFrame(frame){this.s.lastFrame=frame;if(this.tab==='live')this.renderLive();}
  renderHistory(){
    const m=this.s.me,list=m.recentMatches||[];
    const blocked=this.s.busy||this.s.room.paused||this.s.room.phase!=='ACTIVE'||!!m.queue||!!m.currentMatch;
    const rows=list.map(x=>{
      const opponent=isDuo(this.s.room)?(x.participants?.filter(p=>p.teamId!==x.summary?.teamId).map(p=>p.name).join(' × ')||'듀오 경기'):who(this.s.room,x.opponent?.id,x.opponent?.name||'최근 상대');
      const actions=isDuo(this.s.room)?btn('rankTab','대결로','live')+(x.replayAvailable===false||x.status==='void'?'':btn('replay','원본 재생',x.matchId)+highlightButtons(x.matchId,x.highlights)):btn('retryMatch','다시 빠른 대전',x.matchId,blocked,'sf-primary')+
        (x.status==='void'?'':x.replayAvailable===false?'<small>이전 영상은 정리했어요. 경기 결과는 유지됩니다.</small>':btn('replay','원본 재생',x.matchId)+highlightButtons(x.matchId,x.highlights))+
        btn('rankTab',isTeamRoom(this.s.room)?'내 공 강화':'보관 공 선택','forge')+btn('rankTab','문제 풀기','quiz');
      const mine=x.summary?.ballName?'<p>내 공 · '+esc(x.summary.ballName)+'</p>':'';
      return '<article class="rank-history"><header><h4>'+resultIcon(x,x.opponent?.id)+esc(opponent)+'</h4></header>'+
        showResult(x,m.id)+mine+'<div class="sf-actions">'+actions+'</div></article>';
    });
    patch(this.nodes.main,'<section class="sf-panel"><h3>최근 경기</h3>'+
      (rows.join('')||'<div class="sf-empty">아직 완료한 경기가 없어요.</div>')+'</section>');
  }
  battlePickerMarkup(){
    if(isTeamRoom(this.s.room))return '';
    const m=this.s.me,inv=m.inventory,chosen=entrySlot(m),off=this.s.busy||!['FORGE','ACTIVE'].includes(this.s.room.phase)||this.s.room.paused||!!m.queue||!!m.currentMatch;
    const picks=(inv?.slots||[]).map((b,i)=>{
      if(!b)return '<div class="rank-empty">빈 슬롯 '+(i+1)+'</div>';
      const ready=eligibleEntry(b),selected=ready&&chosen===i;
      const recent=m.recentMatches?.[0];
      const suggested=chosen==null&&ready&&!b.storageLocked&&recent&&sameEntry(recent,{...b,slotId:i});
      const label=b.locked?'경기 잠금':!ready?task(b)+' 필요':selected?'출전 중':suggested?'지난 출전 공':'이 공으로 출전';
      return btn('selectBattleSlot',portrait(ballOf(b))+'<strong>'+esc(ballOf(b).profileName||ballOf(b).name)+
        '</strong><small>슬롯 '+(i+1)+' · Lv.'+displayLevelText(b)+(b.storageLocked?' · 보관 잠금':'')+
        '</small><span>'+label+'</span>',i,off||!ready,selected?'sf-selected':'');
    }).join('');
    return '<section class="rank-battle-selection"><h4>어떤 공으로 출전할까요?</h4><div class="rank-battle-picks">'+
      picks+'</div>'+(this.s.room.phase==='ACTIVE'?btn('rankTab','공 육성하기','forge'):'')+'</section>';
  }
  async action(action,value,quote=null){
    if(this.destroyed||this.s.networkMessage||this.s.connection?.ready===false)return true;
    const s=this.s,m=s.me,b=this.selected(),slotId=b?.slotId??0,resultId=b?.lastForge?.resultId;
    if(isTeamRoom(s.room)){
      if(['battlePicker','selectBattleSlot','selectSlot','createBall','storageLock','deleteBall','clearSlotFilters'].includes(action))return true;
      if(action==='resetBall'&&Number(value)!==0)return true;
    }
    if(action==='askRisk'||action==='cancelRisk'){
      this.confirmRisk=action==='askRisk'&&quote?riskKey(b,quote):null;
      this.update();return true;
    }
    if(action==='riskPay'){
      const valid=this.confirmRisk&&quote&&this.confirmRisk===riskKey(b,quote);
      this.confirmRisk=null;
      if(!valid){this.update();return true;}
      action='enhance';
    }else if(action==='enhance'&&riskKey(b))return true;
    else if(action==='selectSlot')this.confirmRisk=null;
    if(['sigPreview','sigConfirm'].includes(action)){
      if(!isSignature(b)||s.busy)return true;
      if(action==='sigConfirm'){
        const command=signatureCommand(b,this.draft);
        if(command)await s.cmd(...command,()=>{this.draft=null;});
        return true;
      }
      this.draft=signatureDraft(b,action,value);
      this.update();
      return true;
    }
    if(['acceptInvite','declineInvite','cancelInvite'].includes(action)){
      await this.invite.act(action,value);return true;
    }
    if(invited(m)&&['queue','challenge','autoMatches','retryMatch'].includes(action))return true;
    if(action==='autoMatches'){
      if(s.busy||s.room.paused||this.joining||m.queue||m.currentMatch||!this.battleSelected())return true;
      this.autoMatches=!this.autoMatches;this.autoAwaiting=false;this.autoAttempted=null;
      clearTimeout(this.autoQueueTimer);this.autoQueueTimer=null;
      if(!this.autoMatches&&m.queue)await s.cmd('cancelQueue');
      this.update();return true;
    }
    if(action==='challenge'){
      const opponent=(s.room.ranking.standings??[]).find(p=>p.id===value);
      const chosen=this.battleSelected();
      if(!this.challengeReady(s.room.ranking.standings??[],m)||value===m.id||!opponent?.challengeable)return true;
      this.autoMatches=false;clearTimeout(this.autoQueueTimer);this.autoQueueTimer=null;
      s.root.querySelector('dialog[open]:has([data-mobile-standings])')?.close();
      this.tab='live';
      this.sendingTo=value;
      try{await s.cmd('challenge',{...reference(chosen),targetId:value});}finally{this.sendingTo=null;this.board?.update();}
      this.update();return true;
    }
    if(action==='rankTab'){
      if(s.room.phase!=='ACTIVE'||!['quiz','forge','live','history'].includes(value))return true;
      if(this.tab!==value){if(value!=='live'){this.autoMatches=false;clearTimeout(this.autoQueueTimer);this.autoQueueTimer=null;}this.tab=value;this.pickBattle=false;this.ack.cancel();this.update();window.scrollTo(0,0);}
      return true;
    }
    if(action==='standings'){
      this.nodes.overview.querySelector('.rank-open')?.focus({preventScroll:true});
      if(s.room.phase!=='ACTIVE')return true;
      const modal=s.modal('실시간 전체 순위',`<div data-mobile-standings>${this.boardMarkup(s.room.ranking||{},m)}</div>`);
      this.auto.sync(this.answer?.correct?this.answer.question.attemptId:null,false,()=>{});
      await modal;this.update();return true;
    }
    if(action==='allCandidates'){this.allCandidates=!this.allCandidates;this.update();return true;}
    if(action==='clearSlotFilters'){
      this.renderInventory(b,s.room.phase==='ACTIVE'&&!s.room.paused);return true;
    }
    if(action==='recoverForge'){
      if(b?.lastForge&&!b.lastForge.acknowledged)await s.cmd('ackForge',{...reference(b),slotId,resultId});
      this.tab=value==='quiz'?'quiz':'forge';this.update();if(value==='store'){await this.action('clearSlotFilters');this.nodes.inventory.scrollIntoView({block:'center'});}return true;
    }
    if(action==='battlePicker'){this.stopAuto();this.pickBattle=!this.pickBattle;this.tab='live';this.update();return true;}
    if(action==='selectBattleSlot'){
      this.stopAuto();
      const id=Number(value),current=m.inventory?.slots?.[id];if(!current)return true;
      await s.cmd('selectBattleSlot',{...reference(current),slotId:id,instanceId:current.instanceId,buildRevision:current.revision},()=>{
        this.confirmedFor=m.recentMatches?.[0]?.matchId;
        this.pickBattle=false;
      });if(s.room.phase==='ACTIVE')this.tab='live';this.update();return true;
    }
    if(action==='retryMatch'){
      if(this.retrying||m.currentMatch||m.queue||s.room.phase!=='ACTIVE'||s.room.paused||s.busy)return true;
      const prev=m.recentMatches?.find(x=>x.matchId===value);
      const current=this.battleSelected();
      this.tab='live';
      if(!eligibleEntry(current)||!sameEntry(prev,current)){
        if(isTeamRoom(s.room)){
          this.tab=eligibleEntry(current)?'live':'forge';this.update();
          s.notify('내 공이 바뀌었어요. 확인한 뒤 빠른 대전을 눌러 주세요.');return true;
        }
        this.pickBattle=true;this.update();s.notify('출전할 공을 확인해 주세요.');return true;
      }
      this.retrying=true;
      try{await s.cmd('queue',reference(current));}finally{this.retrying=false;}
      return true;
    }
    if(action==='selectSlot'){this.draft=null;this.editTrait=false;this.allCandidates=false;this.ack.cancel();this.localSlot=Number(value);if(['FORGE','ACTIVE'].includes(s.room.phase)&&!s.room.paused&&!s.networkMessage)await s.cmd('selectSlot',{...reference(m.inventory.slots[Number(value)]),slotId:Number(value)});this.tab='forge';this.update();return true;}
    if(action==='createBall'){await s.cmd(action,{slotId:Number(value),generation:m.inventory.generations?.[Number(value)]},()=>{this.localSlot=Number(value);this.draft=null;});return true;}
    if(action==='storageLock'){const x=m.inventory.slots[Number(value)];await s.cmd(action,{...reference(x),slotId:Number(value),enabled:!x.storageLocked});return true;}
    if(action==='resetBall'||action==='deleteBall'){
      const id=Number(value),target=m.inventory.slots[id],reset=action==='resetBall';
      if(!target||target.locked||target.storageLocked||s.busy)return true;
      if(reset&&isSignature(target)){
        if(id!==slotId||!target.classLocked||pending(target)||m.currentMatch||m.queue||invited(m)||
          !['ACTIVE','FORGE'].includes(s.room.phase)||s.room.paused||s.room.choiceOnly)return true;
        const fields={...reference(target),slotId:id,confirm:true,quote:signatureResetQuote(target)};
        const content='<div class="sig-reset-info">'+resetSummary(target,isTeamRoom(s.room)).map(line=>'<p>'+esc(line)+'</p>').join('')+'</div>';
        if(await s.modal('Lv.1로 초기화할까요?',content,'초기화 확정'))
          await s.cmd(action,fields,()=>{this.localSlot=id;this.draft=null;this.confirmRisk=null;});
        return true;
      }
      const loss='<p>이 공의 성장과 선택이 사라집니다.</p>'+(reset?'':'<p>슬롯 삭제는 강화권을 돌려주지 않습니다.</p>');
      const notice=m.inventory.battleSlotId===id?'<p><strong>출전 공을 다시 선택해야 합니다.</strong></p>':'';
      if(await s.modal(reset?'이 공을 Lv.1으로 초기화할까요?':'이 공을 삭제할까요?',loss+notice,reset?'초기화':'삭제'))
        await s.cmd(action,{...reference(target),slotId:id},()=>{this.localSlot=null;this.draft=null;});
      return true;
    }
    if(action==='queue'){await this.quick();return true;}
    if(action==='cancelQueue'){
      if(s.busy||!m.queue||performance.now()-this.queueTap<340)return true;
      this.stopAuto();await s.cmd('cancelQueue');return true;
    }
    if(action==='quizAuto'){toggleAuto();this.update();return true;}
    if(action==='rankAnswer'){
      const q=m.question;
      if(this.answer||this.submittingQuestion||!q||s.busy||this.waitingAttempt===q.attemptId||
        this.tab!=='quiz'||s.room.paused||!q.answers.some(a=>String(a.id)===value))return true;
      const phase=s.room.phase;
      this.submittingQuestion=q;
      try{
        await s.cmd('answer',{questionId:q.id,attemptId:q.attemptId,answerId:value},data=>{
          if(s.room.phase===phase&&this.tab==='quiz'&&this.submittingQuestion===q)
            this.answer={...data,question:q,choice:value};
        });
      }finally{this.submittingQuestion=null;this.update();}
      return true;
    }
    if(action==='rankNext'){this.nextAnswer(value);return true;}
    if(action==='nextQuestion'){await s.cmd(action);return true;}
    if(action==='editTrait'){this.editTrait=!this.editTrait;this.update();return true;}
    if(['demo','awakeningDemo','codex','compare'].includes(action))return true;
    if(['highlight','replay'].includes(action)){
      if(s.room.phase==='ACTIVE')await receiveReplay(s,action,value,this);
      return true;
    }
    if(['enhance','protectedEnhance','ackForge','rerollClass','choosePath','chooseBall','hidden','chooseTrait'].includes(action)){
      const fields={...reference(b),slotId,resultId};
      if(action==='choosePath')fields.pathId=value;
      if(action==='chooseBall')fields.ballId=value;
      if(action==='chooseTrait')fields.traitId=value;
      if(action==='hidden'&&isSignature(b)&&(!b.hiddenOffer||s.busy||(value!=='no'&&!(b.hiddenOffer.candidates??[b.hiddenOffer.classId]).includes(value))))return true;
      if(action==='hidden'){fields.accept=value==='yes';if(isSignature(b)){fields.offerId=b.hiddenOffer.offerId;fields.accept=value!=='no';if(fields.accept)fields.classId=value;}}
      if(action==='ackForge')fields.resultId=value;
      if(action==='enhance'||action==='protectedEnhance'){fields.protect=action==='protectedEnhance';fields.quote=quote;}
      await s.cmd(action==='protectedEnhance'?'enhance':action,fields,()=>{if(action==='chooseTrait')this.editTrait=false;if(['choosePath','chooseBall'].includes(action))this.allCandidates=false;if(['enhance','protectedEnhance'].includes(action)&&this.tab==='forge')requestAnimationFrame(()=>this.nodes.main.querySelector('[data-result-id]')?.scrollIntoView({block:'center',behavior:'instant'}));});return true;
    }
    return false;
  }
  autoQueueEligible(){
    const s=this.s,m=s.me;
    return !this.sendingTo&&!this.joining&&!invited(m)&&canAutoQueue({enabled:this.autoMatches&&!this.autoAwaiting,phase:s.room.phase,paused:s.room.paused,
      currentMatch:m.currentMatch,queue:m.queue,ready:eligibleEntry(this.battleSelected()),busy:s.busy,
      connected:!s.networkMessage&&s.connection?.ready!==false,visible:!document.hidden,tab:this.tab,
      modal:!!s.root.querySelector('dialog[open]')});
  }
  scheduleAutoQueue(){
    if(!this.autoQueueEligible()){clearTimeout(this.autoQueueTimer);this.autoQueueTimer=null;return;}
    const last=this.s.me.recentMatches?.[0]?.matchId??'first';
    if(this.autoAttempted===last||this.autoQueueTimer)return;
    if(this.autoResult!==last){this.autoResult=last;this.autoResultAt=performance.now();}
    const delay=last==='first'?100:Math.max(100,4700-(performance.now()-this.autoResultAt));
    this.autoQueueTimer=setTimeout(async()=>{
      this.autoQueueTimer=null;
      if(this.destroyed||!this.autoQueueEligible()||this.ending.frame)return;
      const chosen=this.battleSelected();
      this.autoAttempted=last;this.autoAwaiting=true;let accepted=false;
      await this.s.cmd('queue',reference(chosen),()=>{accepted=true;});
      if(!accepted){this.autoAwaiting=false;this.autoMatches=false;this.update();}
    },delay);
  }
  destroy(){this.board?.destroy();this.offerGuard.destroy();this.invite.destroy();this.destroyed=true;clearTimeout(this.autoQueueTimer);this.auto.destroy();this.ending.cancel();clearTimeout(this.receiptTimer);clearTimeout(this.seedTimer);this.ack.destroy();this.view?.destroy();this.root.removeEventListener('change',this.change);}
}
export function summaryLines(summary){
  if(!summary)return [];
  if(Array.isArray(summary))return summary.map(x=>typeof x==='string'?x:x.text||x.label||eventSummary(x,digits));
  if(summary.highlights)return summaryLines(summary.highlights);
  if(summary.lines)return summaryLines(summary.lines);
  const labels={damage:'유효 피해',received:'받은 피해',blocked:'방어량',hits:'유효 타격',directHits:'직접 타격',wallDamage:'벽 충돌 피해',blocks:'방어 횟수',healed:'회복량'};return Object.entries(summary).filter(([k,v])=>labels[k]&&digits(v)).map(([k,v])=>`${labels[k]} ${digits(v)}`);
}
