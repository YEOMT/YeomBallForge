import {button,esc,roundName,who} from './session-screens.js';
import {portrait,ballOf} from './ball-ui.js';
import {effectiveDisplayLevel} from './packages/content/economy.js';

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
    <i aria-label="${player.seed}번 시드">${player.seed??''}</i>${portrait(player,'cup-face')}
    <div><b title="${esc(name)} · Lv.${effectiveDisplayLevel(player)} ${esc(player.ballName||ballOf(player).name)}">${id===viewer?'나 · ':''}${esc(name)}</b>
    <small>Lv.${effectiveDisplayLevel(player)} ${esc(player.ballName||ballOf(player).name)}</small></div>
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

function channelCards(s,frame){
  const cp=frame.cupPresentation;
  const options=frame.bracket.filter(m=>m.round===cp.round&&m.state==='playing'&&!m.done);
  const locked=frame.arenas.some(a=>a.done&&a.id===cp.selectedMatchId);
  return options.map(m=>{
    const selected=cp.selectedMatchId===m.id;
    const pair=m.ids.map(id=>s.room.players.find(p=>p.id===id));
    return `<button type="button" data-action="cupWatch" data-value="${esc(m.id)}" aria-pressed="${selected}"
      aria-label="${title(m)} 중계 · ${esc(m.ids.map(id=>who(s.room,id)).join(' 대 '))}" ${s.busy||s.room.paused||locked?'disabled':''}>
      <span class="cup-num">${number(m)}<small>${selected?'중계 중':'중계'}</small></span>
      <span class="cup-duo">${pair.map(p=>`<span>${portrait(p,'cup-face')}<b>${esc(who(s.room,p.id))}</b><small>Lv.${effectiveDisplayLevel(p)} ${esc(p.ballName||ballOf(p).name)}</small></span>`).join('')}</span>
    </button>`;
  }).join('');
}

export class CupBoard{
  constructor(cast){
    this.cast=cast;
    const {root}=cast;
    root.innerHTML=`<section class="cup-board">
      <header class="cup-heading"><div><h2 data-cup-title></h2><span data-cup-progress></span></div>
        <strong data-cup-time role="status"></strong><div data-cup-actions></div></header>
      <nav data-cup-channels aria-label="진행 중인 경기"></nav>
      <div class="cup-body"><div class="cup-screen" hidden><div class="cup-tools"></div>
        <div class="sf-stages" data-stages><button type="button" class="sf-button sf-exit-full" data-action="fullscreenExit">전체 화면 닫기</button></div>
      </div>
      <div class="cup-map"><nav data-cup-tabs aria-label="라운드 이동"></nav>
        <div class="cup-scroll" role="region" tabindex="0" aria-label="전체 대진표"><div class="cup-tree"></div></div>
      </div></div>
      <div class="cup-cheers"><div data-react></div><div data-cheers aria-live="polite"></div></div></section>`;
    const get=q=>root.querySelector(q);
    this.board=get('.cup-board');
    this.scroll=get('.cup-scroll');this.map=get('.cup-map');this.tree=get('.cup-tree');
    this.screen=get('.cup-screen');this.tools=get('.cup-tools');
    for(const k of ['title','time','progress','actions','channels','tabs'])this[k]=get('[data-cup-'+k+']');
    for(const k of ['stages','cheers','react'])cast[k]=get('[data-'+k+']');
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
    const live=cp.stage==='round-live',intro=cp.stage==='round-intro',result=cp.stage==='round-results';
    const channel=frame.arenas.find(a=>a.id===cp.selectedMatchId);
    const own=frame.arenas.find(a=>a.balls.some(b=>b.id===s.me.id));
    const arena=own??channel??(!s.teacher&&cp.roundSize===2?frame.arenas[0]:null);
    const onAir=!!arena,locked=room.paused||s.busy||!!channel?.done;
    const stageChanged=this.stageId!==cp.stageId;
    if(stageChanged)this.split=false;
    this.stageId=cp.stageId;
    this.board.dataset.stage=cp.stage;
    this.board.dataset.mode=cp.watchMode;
    const name=cp.roundSize===1?'단독 출전':roundName(cp.roundSize);
    set(this.title,name+' <span>'+ (result&&cp.roundSize===2?'결승 결과':phases[cp.stage])+'</span>');
    set(this.progress,rows.length?`<progress value="${done}" max="${rows.length}" aria-label="대진 진행률"></progress>${matches.length}경기 중 ${done-byes}경기 완료${byes?' · 부전승 '+byes+'명':''}`:'');
    const seconds=cp.remainingMs||(!onAir&&live&&frame.waitTicks?frame.waitTicks*1000/60:0);
    set(this.time,room.paused?'일시정지':seconds?Math.ceil(seconds/1000)+'초':onAir?own?'내 경기':'중계 중':'');
    let controls='';
    if(s.teacher&&live){
      controls=button('cupBracket','전체 대진표',cp.watchMode==='bracket'?'sf-selected':'',locked)+
        button('cupSelect','선택 경기 중계',cp.watchMode==='manual'?'sf-selected':'',locked||!rows.some(m=>m.state==='playing'))+
        button('cupAuto','자동 중계',cp.watchMode==='auto'?'sf-selected':'',locked);
    }else if(s.teacher&&(intro||result)){
      controls=button('cupAdvance',intro?'경기 시작':cp.roundSize===2?'시상 보기':'다음 라운드','sf-primary',!cp.canAdvance||s.busy);
    }
    const overview=!onAir&&frame.bracket.length>=15;
    this.board.classList.toggle('cup-overview',overview&&!this.detail);
    if(overview)controls=button('cupDetail',this.detail?'한눈에 보기':'상세 대진')+controls;
    set(this.actions,controls);
    const channelKey=[cp.bracketRevision,s.busy,room.paused,live].join('/');
    if(this.channelKey!==channelKey){
      this.channelKey=channelKey;
      set(this.channels,s.teacher&&live?channelCards(s,frame):'');
    }
    this.screen.hidden=!onAir;
    this.map.hidden=onAir&&!this.split;
    this.board.classList.toggle('cup-split',onAir&&this.split);
    if(!onAir&&document.fullscreenElement===cast.stages)document.exitFullscreen().catch(()=>{});
    set(this.tools,onAir?
      (s.teacher?button('cupSplit',this.split?'경기만 보기':'대진표 함께 보기'):'')+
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
    this.board.querySelector('.cup-cheers').hidden=!live;
    set(cast.react,live?['🔥','👏','⚡','💫'].map(e=>button('cheer',e,'sf-emoji',!!room.paused||Date.now()<(s.cheerUntil||0),e)).join(''):'');
    for(const b of cast.react.children)b.setAttribute('aria-label',b.textContent+' 응원');
    cast.refreshCheers();
  }
}
