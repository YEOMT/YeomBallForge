import {damageBars} from './battle-awards.js';
import {showFinal,winnerRibbon} from './finals324.js';
import {preloadCores} from './visual-assets.js';
import {countdownMarkup} from './classroom-playback.js';
import {button,esc,roundName,who,cheerControls} from './session-screens.js';
import {portrait,ballOf} from './ball-ui.js';
import {displayLevelText} from './packages/content/economy.js';

const phases={'round-intro':'대진 발표','round-live':'경기 진행 중','last-ko-hold':'마지막 경기 종료','round-results':'라운드 결과'};
const number=m=>String(m.pair+1).padStart(2,'0');
const title=m=>roundName(m.roundSize)+' '+(m.pair+1)+'경기';
const state=m=>m.bye?'부전승':m.done?'완료':m.state==='playing'?'진행 중':'대기';
const set=(node,html)=>{if(node._html!==html){node._html=html;node.innerHTML=html;}};

function entrant(room,viewer,m,index,prev){
  // A future slot can show only a server-confirmed predecessor. Do not
  // reorder the first round, calculate seeds, or use scores to move names.
  const source=prev?.[m.pair*2+index];
  const id=m.ids[index]??(source?.done?source.winnerId:null);
  const player=room.players.find(p=>p.id===id);
  if(!player)return '<div class="cup-row cup-empty">'+(m.bye?'부전승':source?title(source)+' 승자':'대기')+'</div>';
  const name=who(room,id),win=id===m.winnerId;
  return `<div class="cup-row ${win?'is-winner':''} ${id===viewer?'is-mine':''}">
    <i class="cup-seed" aria-label="${player.seed}번 시드" title="#${player.seed} 시드">${player.seed?'#'+player.seed:''}<span> 시드</span></i>${portrait(player,'cup-face')}
    <div><b title="${esc(name)} · Lv.${displayLevelText(player)} ${esc(player.ballName||ballOf(player).name)}">${id===viewer?'나 · ':''}${esc(name)}</b>
    <small>Lv.${displayLevelText(player)} ${esc(player.ballName||ballOf(player).name)}</small></div>
    ${win?'<strong>'+(m.bye?'진출':m.roundSize===2?'우승':'승')+'</strong>':m.done?'<small>패</small>':''}
  </div>`;
}
export function treeMarkup(room,viewer,frame){
  const {cupPresentation:cp,bracket}=frame;
  if(!bracket.length){
    const p=room.players.find(p=>!p.waiting);
    return p?'<article class="cup-solo">'+portrait(p,'cup-face')+'<h3>'+esc(who(room,p.id))+'</h3><p>단독 출전</p></article>':'';
  }
  const columns=[];
  for(const row of bracket)(columns[row.round-1]??=[]).push(row);
  return columns.map((rows,i)=>{
    const current=rows[0].round===cp.round;
    return `<section class="cup-col ${current?'is-current':''}" data-round-col="${i+1}" data-pairs="${rows.length}" aria-label="${roundName(rows[0].roundSize)}">
      <h3>${roundName(rows[0].roundSize)}${current?'<em>현재</em>':''}</h3>
      <div class="cup-pairs">${rows.map(m=>{
        const watching=m.id===cp.selectedMatchId;
        const badge=watching?'중계 중':state(m);
        return `<div class="cup-slot ${m.winnerId?'advanced':''}">
          <article data-pair="${m.pair+1}" class="cup-pair ${m.state} ${watching?'on-air':''}" aria-label="${title(m)} · ${badge}">
            <div class="cup-card-head"><b>${number(m)}<em>경기</em></b><span>${badge}</span></div>
            ${entrant(room,viewer,m,0,columns[i-1])}${entrant(room,viewer,m,1,columns[i-1])}
          </article></div>`;
      }).join('')}</div></section>`;
  }).join('');
}

const replayStages=new Set(['round-live','last-ko-hold','round-results']);
const watchLabels={unwatched:'미시청',playing:'재생 중',watched:'시청 완료'};
const blocked=s=>s.busy||s.room.paused||s.networkMessage||s.connection?.ready===false;

export function channelCards(s,frame){
  const cp=frame.cupPresentation;
  if(!s.teacher||!replayStages.has(cp.stage))return '';
  const options=frame.bracket.filter(m=>m.round===cp.round&&!m.bye);
  return options.map(m=>{
    // A double tap on a newly selected card must never restart playback.
    // Restart is a separate, explicit control outside this list.
    const selected=cp.selectedMatchId===m.id;
    const pair=m.ids.map(id=>s.room.players.find(p=>p.id===id));
    const names=m.ids.map(id=>who(s.room,id)).join(' 대 ');
    const state=watchLabels[m.viewState]??'미시청';
    const action=selected?'중계 중':m.canWatch?'처음부터 보기':'경기 준비 중';
    return `<button type="button" data-action="cupWatch" data-value="${esc(m.id)}" aria-pressed="${selected}"
      aria-label="${title(m)} · ${esc(names)} · ${state} · ${action}" ${blocked(s)||!m.canWatch||selected?'disabled':''}>
      <span class="cup-num">${number(m)}<small>${state}</small></span>
      <span class="cup-duo">${pair.map(p=>p?`<span>${portrait(p,'cup-face')}<b>${esc(who(s.room,p.id))}</b><small>Lv.${displayLevelText(p)}</small></span>`:'').join('')}</span>
      <span class="cup-pick">${action}</span>
    </button>`;
  }).join('');
}

export function cupControls(s,cp){
  if(!s.teacher)return '';
  const off=blocked(s)||cp.skipping||cp.skipHold;
  const intro=cp.stage==='round-intro';
  const advance=intro?(cp.finalists?'입장 건너뛰기':'경기 시작'):cp.roundSize<=2?'시상 보기':'다음 라운드';
  let controls=button('cupAdvance',advance,'sf-primary',off||!cp.canAdvance);
  if(replayStages.has(cp.stage)){
    if(cp.skipping||cp.skipHold)controls+='<strong role="status">'+(cp.skipping?'스킵 처리 중…':'승리 판정 확정')+'</strong>';
    if(cp.canSkip)controls+=button('cupSkipResult','현재 경기 결과 바로 보기','',off);
    if(cp.selectedMatchId)controls+=button('cupRestart','처음부터 보기','',off,cp.selectedMatchId);
    controls+=button('cupAuto',cp.watchMode==='auto'?'자동 중계 끄기':'자동 중계 켜기',cp.watchMode==='auto'?'sf-selected':'',off);
    if(cp.selectedMatchId)controls+=button('cupBracket','대진표로 전환','',off);
  }
  return controls;
}

function nowMarkup(s,frame,arena){
  const cp=frame.cupPresentation;
  const match=frame.bracket.find(row=>row.id===arena?.id);
  if(!match)return '';
  const next=frame.bracket.find(row=>row.round===cp.round+1&&row.pair===Math.floor(match.pair/2));
  const names=match.ids.map(id=>esc(who(s.room,id))).join(' · ');
  const onward=next?'다음 · '+title(next):'결승';
  return `<div><strong>${title(match)}</strong><small>${onward}</small></div><b>${names}</b>`;
}

export class CupBoard{
  constructor(cast){
    this.cast=cast;
    const {root}=cast;
    root.innerHTML=`<section class="cup-board">
      <div class="cup-screen" hidden>
        <div class="sf-stages" data-stages>
          <div class="match-countdown" data-match-countdown hidden></div>
          <button type="button" class="sf-button sf-exit-full" data-action="fullscreenExit">전체 화면 닫기</button>
        </div>
      </div>
      <aside class="cup-panel">
        <header class="cup-heading"><div><h2 data-cup-title></h2><span data-cup-progress></span></div>
          <strong data-cup-time role="status"></strong></header>
        <div data-cup-now></div>
        <div data-cup-winner></div>
        <div data-cup-actions></div><div data-cup-damage></div>
        <div class="cup-tools"></div>
        <div class="cup-cheers"><div data-react></div><div data-cheers aria-live="polite"></div></div>
        <nav data-cup-channels aria-label="이번 라운드 중계 선택"></nav>
      </aside>
      <div data-final hidden></div>
      <div class="cup-map"><nav data-cup-tabs aria-label="라운드 이동"></nav>
        <div class="cup-scroll" role="region" tabindex="0" aria-label="전체 대진표"><div class="cup-tree"></div></div>
      </div></section>`;
    const get=q=>root.querySelector(q);
    this.damage=get('[data-cup-damage]');this.board=get('.cup-board');
    this.poster=get('[data-final]');this.winner=get('[data-cup-winner]');
    this.scroll=get('.cup-scroll');this.map=get('.cup-map');this.tree=get('.cup-tree');
    this.countdown=get('[data-match-countdown]');
    this.screen=get('.cup-screen');this.tools=get('.cup-tools');
    for(const k of ['title','time','now','progress','actions','channels','tabs'])this[k]=get('[data-cup-'+k+']');
    for(const k of ['stages','cheers','react'])cast[k]=get('[data-'+k+']');
    const warm=e=>{
      const card=e.target.closest('[data-action=cupWatch]');
      if(card&&!card.disabled)this.preloadPair(cast.latest?.bracket.find(m=>m.id===card.dataset.value));
    };
    this.channels.addEventListener('pointerdown',warm);
    this.channels.addEventListener('focusin',warm);
  }
  preloadPair(match){
    if(!match||match.bye||this.cast.s.options?.skin==='orb')return;
    const {room}=this.cast.s;
    void preloadCores(match.ids.map(id=>room.players.find(p=>p.id===id)).filter(Boolean));
  }
  go(round,manual=false){
    const col=this.tree.querySelector('[data-round-col="'+round+'"]');
    if(!col)return;
    this.tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.value===round)));
    const x=col.getBoundingClientRect().left-this.scroll.getBoundingClientRect().left+this.scroll.scrollLeft;
    this.scroll.scrollLeft=x-(this.scroll.clientWidth-col.clientWidth)/2;
    const own=col.querySelector('.is-mine')?.closest('.cup-pair');
    const focus=own??col.querySelector('.on-air,.playing')??(manual?col.querySelector('.cup-pair'):null);
    const y=focus?focus.getBoundingClientRect().top-this.scroll.getBoundingClientRect().top+this.scroll.scrollTop+focus.clientHeight/2:this.scroll.scrollHeight/2;
    this.scroll.scrollTop=y-this.scroll.clientHeight/2;
  }
  update(frame){
    const cast=this.cast,s=cast.s,room=s.room,cp=frame.cupPresentation;
    const rows=frame.bracket.filter(m=>m.round===cp.round),done=rows.filter(m=>m.done).length;
    const matches=rows.filter(m=>!m.bye),byes=rows.length-matches.length;
    const intro=cp.stage==='round-intro',result=cp.stage==='round-results';
    // The server already chose a single timeline. A pupil can be watching their
    // own *completed* match again via the host so identity is not a view mode.
    const arena=frame.arenas[0],onAir=!!arena;
    const stageChanged=this.stageId!==cp.stageId;
    if(stageChanged&&intro)this.preloadPair(s.teacher?matches[0]:matches.find(m=>m.ids.includes(s.me.id)));
    if(this.airRound!==cp.round)this.split=false;
    this.airRound=cp.round;
    this.stageId=cp.stageId;
    this.board.dataset.stage=cp.stage;
    this.board.dataset.mode=cp.watchMode;
    this.board.dataset.view=cp.view;
    const name=cp.roundSize===1?'단독 출전':roundName(cp.roundSize);
    const label=onAir?(cp.view==='own'?'자기 경기 시청':'교사 중계'):
      result&&cp.roundSize===2?'결승 결과':phases[cp.stage];
    set(this.title,name+' <span>'+label+'</span>');
    set(this.progress,rows.length?`<progress value="${done}" max="${rows.length}" aria-label="대진 진행률"></progress>${matches.length}경기 중 ${done-byes}경기 완료${byes?' · 부전승 '+byes+'명':''}`:'');
    set(this.time,room.paused?'일시정지':intro&&cp.remainingMs?Math.ceil(cp.remainingMs/1000)+'초':'');
    set(this.now,nowMarkup(s,frame,arena));
    const countdown=onAir?countdownMarkup(frame,room.paused):'';
    set(this.countdown,countdown);this.countdown.hidden=!countdown;
    let controls=cupControls(s,cp);
    const final=intro&&cp.finalists?.length===2&&matches.length===1;
    showFinal(this.poster,final?cp.finalists.map(p=>[p]):null,'solo',cp.remainingMs,s);
    const winnerId=cp.roundSize===2&&matches[0]?.winnerId;
    const champ=winnerId&&room.players.find(p=>p.id===winnerId);
    set(this.winner,champ&&(result||arena?.done)?winnerRibbon('개인 결승 우승',[champ]):'');
    const overview=!onAir&&!final&&frame.bracket.length>=15;
    this.board.classList.toggle('cup-overview',overview&&!this.detail);
    if(overview)controls=button('cupDetail',this.detail?'한눈에 보기':'상세 대진')+controls;
    set(this.actions,controls);
    set(this.damage,damageBars(frame.damageChart,s.me.id));
    const channelKey=[cp.stageId,cp.channelRevision,cp.bracketRevision,cp.canSkip,cp.skipping,cp.skipHold,blocked(s)].join('/');
    if(this.channelKey!==channelKey){
      this.channelKey=channelKey;
      set(this.channels,channelCards(s,frame));
    }
    this.screen.hidden=!onAir;
    this.map.hidden=!!final||onAir&&!this.split;
    this.channels.hidden=onAir&&this.split;
    this.board.classList.toggle('cup-air',onAir);
    this.board.classList.toggle('cup-list',!!this.channels.childElementCount);
    this.board.classList.toggle('cup-split',onAir&&this.split);
    if(!onAir&&document.fullscreenElement===cast.stages)document.exitFullscreen().catch(()=>{});
    set(this.tools,onAir?
      button('cupSplit',this.split?'대진표 접기':'대진표 함께 보기')+
      (document.fullscreenEnabled?button('fullscreen','전체 화면'):'')+
      button('audio',s.options.sound?'소리 켜짐':'소리 꺼짐')+
      button('shake',s.options.shake?'흔들림 켜짐':'흔들림 꺼짐')+
      button('effects',s.options.reduced?'간소 효과':'기본 효과'):'');
    cast.syncArenas(onAir?[arena]:[]);
    if(this.revision!==cp.bracketRevision){
      this.revision=cp.bracketRevision;
      const tabs=frame.bracket.filter(m=>m.pair===0);
      if(!this.tabs.children.length)set(this.tabs,tabs.map(m=>button('cupRound',roundName(m.roundSize),'',false,m.round)).join(''));
      this.tree.style.setProperty('--columns',Math.max(1,tabs.length));
      this.tree.style.setProperty('--count',Math.max(1,frame.bracket.filter(m=>m.round===1).length));
      set(this.tree,treeMarkup(room,s.me.id,frame));
    }
    if(!this.map.hidden&&(this.round!==cp.round||this.mapHidden||stageChanged)){
      this.go(cp.round);
      this.round=cp.round;
    }
    if(onAir&&arena.id!==this.onAirId)window.scrollTo({top:0,behavior:'instant'});
    this.onAirId=arena?.id;
    this.mapHidden=this.map.hidden;
    const cheer=onAir&&replayStages.has(cp.stage);
    this.board.querySelector('.cup-cheers').hidden=!cheer;
    set(cast.react,cheer?cheerControls(!!room.paused||Date.now()<(s.cheerUntil||0)):'');
    for(const b of cast.react.children)b.setAttribute('aria-label',b.textContent+' 응원');
    cast.refreshCheers();
  }
}
