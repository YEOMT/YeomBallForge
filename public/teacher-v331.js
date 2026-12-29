import {damageBars} from './battle-awards.js';
import {isDuo,composing,teacherOperation,namesFor,duoOutcome} from './duo316.js';
import {leagueTotal,scoreParts,scoreChange} from './league-score.js';
import {effectiveDisplayLevel} from './packages/content/economy.js';
import {countdownMarkup} from './classroom-playback.js';
import {attendance,drainingText,voidText} from './classroom-live.js';
import {ArenaView} from './arena.js';
import {EndPresentation} from './end-presentation.js';
import {featuredMarkup,highlightButtons} from './broadcast-ui.js';
import {button,esc,who} from './session-screens.js';
import {portrait} from './ball-ui.js';
import {AutoBroadcast} from './auto-broadcast.js';
import {createReplayFrameReader} from './packages/replay/frame-codec.js';

import {finalModeFor,isTeamRoom} from './team-settings.js';

const participants=r=>r.players.filter(p=>!p.waiting);
const completed=p=>p.initialQuizComplete||p.initialQuestionCount>0&&p.initialAnswered===p.initialQuestionCount;
const pending=p=>p.pendingSlots>0||p.entryPreview?.pending;
export function nextAction(room){
  if(room.phase==='LAST_PICK')return '선택 마감';
  if(room.phase==='QUIZ')return '지금 강화 시작';
  if(room.phase==='FORGE'&&!room.choiceOnly)return room.settings.mode==='ranking'?'지금 자유시간 시작':'출전 마감';
  if(room.phase==='LOCKED'&&!room.teamFinal&&!isTeamRoom(room))return '경기 시작';
  return '';
}

export function affectedCount(room){
  if(room.phase==='LAST_PICK')return room.lastPick.total-room.lastPick.selected;
  const active=participants(room);
  if(room.phase==='QUIZ')return active.filter(p=>!completed(p)).length;
  if(room.phase==='FORGE')return active.filter(pending).length;
  return active.length;
}

export function teacherControls(room,off){
  const items=[];
  if(isDuo(room)&&(room.phase==='LOBBY'||composing(room))){
    items.push(teacherOperation(room,off));
  }else if(room.phase==='LOBBY'){
    const {active,online}=attendance(room);
    const tooFew=isTeamRoom(room)&&active.length<2;
    items.push(button('start','게임 시작','sf-primary',off||!online.length||!room.bank?.count||tooFew));
  }else if(room.phase==='RESULTS'){
    return button('rematch','같은 설정으로 다시 시작','sf-primary',off)+button('close','방 닫기','sf-danger',off);
  }else{
    items.push(button(room.paused?'resumeGame':'pause',room.paused?'계속':'일시정지','',off));
    if(isDuo(room)&&['QUIZ','FORGE','ACTIVE'].includes(room.phase))items.push(button('duoManage','듀오 관리','',off));
    const label=nextAction(room);
    if(label&&!room.battle?.cupPresentation)items.push(button('advance',label,'sf-primary',off||room.paused));
    if(room.phase==='ACTIVE'){
      const final=finalModeFor(room.settings);
      const end=room.settings.lastPick?'리그 마감 · 최강의 한 수':final==='black_white'?'리그 마감 · 흑백 팀 결정전':final==='individual_tournament'?'리그 마감 · 토너먼트':'수업 종료';
      items.push(button('endRanking',end,'sf-danger',off||room.paused));
    }
  }
  return items.join('')+'<details class="sf-close-room"><summary>방 관리</summary>'+button('close','방 닫기','sf-danger',off)+'</details>';
}

const total=(rows,key)=>rows.reduce((n,p)=>n+(p[key]||0),0);
const metric=(label,value)=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>';
export function teacherPrep({room}){
  const {active:rows,offline,online,waiting:late}=attendance(room),count=rows.length;
  const quiz=room.phase==='QUIZ',tournament=room.settings.mode==='tournament';
  const finished=rows.filter(completed).length;
  const waiting=rows.filter(pending).length;
  const solved=total(rows,'answered');
  const all=total(rows,'initialQuestionCount')||count*room.settings.questionCount;
  const ready=rows.filter(p=>p.readySlots>0&&!pending(p)).length;
  const heading=room.choiceOnly?'마지막 선택':quiz?'문제를 풀고 있어요':'출전 준비';
  const stats=(quiz?metric('모두 푼 학생',finished+'명')+metric('미응답',rows.filter(p=>!p.answered).length+'명'):
    metric('준비 완료',ready+'명')+metric('미선택',waiting+'명'))+metric('재접속 대기',offline.length+'명');
  const lateRoster=late.length?'<details class="sf-panel sf-learning ct-roster"><summary>다음 판 대기 · '+late.length+'명</summary><ul>'+
    late.map(p=>'<li><b>'+esc(who(room,p.id))+'</b><span>'+(p.connected?'접속 중':'재접속 대기')+'</span></li>').join('')+'</ul></details>':'';
  const summary=room.choiceOnly?'선택 중 '+room.pendingStudents+'명':quiz?'전체 '+all+'문항 중 '+solved+'회 응답':count+'명 중 '+ready+'명 준비';
  const label=quiz?'문제':room.choiceOnly?'선택 마무리':'첫 강화';
  const next=quiz?'첫 강화':tournament?(room.settings.lastPick?'최강의 한 수':'대진 발표'):'자유시간';
  return '<section class="sf-panel ct-prep" data-kind="'+(quiz?'quiz':'forge')+'">'+
    '<header><strong>'+(room.settings.overdrive?'강화 폭주 · ':'')+label+'</strong><span>다음 · '+next+'</span></header>'+
    '<h2>'+heading+'</h2><time data-prep-clock></time><p>'+summary+'</p>'+
    '<progress value="'+(quiz?solved:ready)+'" max="'+Math.max(1,quiz?all:count)+'" aria-label="'+summary+'"></progress>'+
    '<dl class="ct-metrics">'+stats+'</dl></section>'+
    (room.choiceOnly?'':'<details class="sf-panel sf-learning ct-roster"><summary>학생별 진행 상황 · '+count+'명</summary><ul>'+
      [...offline,...online].map(p=>{
        const status=quiz?(p.answered?'응답 '+p.answered+'회 · 정답 '+(p.correct||0)+'개':'미응답'):
          (p.entryPreview?.label||'Lv.'+effectiveDisplayLevel(p))+(p.entryPreview?.ballName?' · '+p.entryPreview.ballName+' · '+p.entryPreview.reason:'')+
          (p.pendingSlots?' · 선택 대기 '+p.pendingSlots+'개':'');
        return '<li'+(!p.connected?' class="sf-offline"':'')+'><b>'+esc(who(room,p.id,p.name))+'</b><span>'+esc(status)+(p.connected?'':' · 재접속 대기')+'</span></li>';
      }).join('')+'</ul></details>'+lateRoster);
}

function patch(el,html){
  if(el._html===html)return;
  const old=el.contains(document.activeElement)?document.activeElement.dataset:null;
  el.innerHTML=html;el._html=html;
  if(old)[...el.querySelectorAll('[data-action]')].find(e=>e.dataset.action===old.action&&e.dataset.value===old.value)?.focus({preventScroll:true});
}

export class TeacherCast {
  constructor(root,s){
    this.s=s;this.manualLive=false;
    this.ending=new EndPresentation(()=>this.updateFrame(s.lastFrame));
    root.innerHTML='<section class="ct-live">'+
      '<aside class="sf-panel ct-schedule"><h3>경기 중계</h3><div data-watch-controls></div><p data-traffic></p><div data-live-selector></div><div data-live-featured></div></aside>'+
      '<main class="ct-window" data-rank-live><div class="match-countdown" data-match-countdown hidden></div><canvas hidden class="rank-canvas" width="960" height="640" aria-label="선택한 실시간 경기"></canvas>'+
      '<div class="sf-panel ct-progress" data-live-entry></div></main>'+
      '<aside class="sf-panel ct-leaders"><h3>실시간 리그점수</h3><ol class="rank-board"></ol></aside></section>';
    this.canvas=root.querySelector('canvas');
    this.nodes=Object.fromEntries(['traffic','live-selector','live-featured','live-entry','watch-controls','match-countdown'].map(id=>[id,root.querySelector('[data-'+id+']')]));
    this.board=root.querySelector('.rank-board');
    this.auto=new AutoBroadcast({
      request:matchId=>s.connection.request('replay',{matchId}),
      cancelRequest:()=>s.connection.cancelReplay(),
      makeReader:record=>createReplayFrameReader(record),
      makeView:options=>{this.canvas.hidden=false;this.nodes['live-entry'].hidden=true;return new ArenaView(this.canvas,{...options,playerId:null});},
      onChange:state=>{if(this.autoBroadcastEnabled())this.renderAuto(state);}
    });
    this.visibility=()=>this.auto.update({hidden:document.hidden});
    document.addEventListener('visibilitychange',this.visibility);
  }
  autoBroadcastEnabled(){return !this.manualLive&&this.s.room.ranking?.autoWatch!==false;}
  stopAutoBroadcast({manual=false}={}){if(manual)this.manualLive=true;this.auto.update({enabled:false});}
  resumeAutoBroadcast(){this.manualLive=false;this.ending.cancel();this.view?.destroy();this.view=null;}
  update(){
    const rank=this.s.room.ranking;
    patch(this.board,isDuo(this.s.room)?this.s.room.duo.duos.map(t=>'<li class="d316-team"><span>'+t.rank+'</span><strong>'+t.seats.map(p=>
      '<span>'+ (p.classId?portrait({...p,targetDisplayLevel:p.displayLevel},'rank-badge'):'')+esc(p.name)+' · '+(!p.online?'연결 대기':!p.ready?'선택 중':'Lv.'+p.displayLevel)+'</span>').join('')+
      '</strong><b>'+t.leagueScore+'</b>'+scoreParts(t)+'</li>').join(''):(rank.standings??rank.top10??[]).map(p=>'<li><span>'+p.rank+'</span><strong>'+(p.lastBall?portrait(p.lastBall,'rank-badge'):'')+
      esc(who(this.s.room,p.id,p.name))+'</strong><b>'+leagueTotal(p)+'</b>'+scoreParts(p)+'</li>').join(''));
    this.updateFrame(this.s.lastFrame);
  }
  updateFrame(frame){
    frame??={};
    const {room,options}=this.s;
    const rank=room.ranking;
    const matches=(frame.matches??rank.matches??[]).filter(x=>!x.done);
    const finished=room.phase==='DRAINING';
    const traffic=finished?drainingText(rank):isDuo(room)?
      '진행 '+matches.length+'경기 · 수락 대기 '+(rank.pendingInvites??0)+'건 · 출전 대기 '+(rank.approvedPairs??0)+'경기':'진행 '+matches.length+'경기 · 빠른 매칭 '+rank.queued+'명 · 수락 대기 '+(rank.pendingInvites??0)+'건'+(rank.approvedPairs?' · 전장 대기 '+rank.approvedPairs+'쌍':'');
    const blocked=!finished&&rank.queued&&rank.queueNotice?'<br>'+esc(rank.queueNotice):'';
    patch(this.nodes.traffic,esc(traffic)+blocked);
    const automatic=this.autoBroadcastEnabled();
    patch(this.nodes['watch-controls'],button('autoWatch',automatic?'자동 중계 켜짐':'자동 중계 꺼짐',automatic?'sf-selected':'')+'<small>'+(automatic?'자동 중계 · 경기 처음부터<br>완료된 공식 경기를 3, 2, 1 뒤 순서대로 보여 줍니다.':'경기를 선택하면 현재 진행 중인 장면을 봅니다.')+'</small>');
    const selected=automatic?this.auto.state.match?.matchId:frame.arenas?.[0]?.id;
    patch(this.nodes['live-selector'],matches.map(m=>button('rankWatch',namesFor(m.names.map((name,i)=>esc(who(room,m.ids?.[i],name)))),m.id===selected?'sf-selected':'',false,m.id)).join(''));
    patch(this.nodes['live-featured'],featuredMarkup(rank.featured?.filter(p=>matches.some(m=>m.id===p.matchId))));
    this.auto.update({runId:room.runId,enabled:automatic,connected:!this.s.locked,paused:room.paused,hidden:document.hidden,queue:rank.broadcastQueue??[],options});
    if(automatic){
      this.ending.cancel();this.watchedId=null;this.view?.destroy();this.view=null;
      this.renderAuto(this.auto.state);return;
    }
    const live=frame.arenas?.[0],current=frame.selectedResult;
    if(live||current&&this.ending.frame?.id!==current.matchId)this.ending.cancel();
    const started=!live&&!this.ending.frame&&this.ending.start(frame.finalArena,this.watchedId,undefined,room.runId);
    this.watchedId=live?.id??null;
    const arena=live||this.ending.frame;
    const countdown=countdownMarkup(frame,room.paused);
    patch(this.nodes['match-countdown'],countdown);this.nodes['match-countdown'].hidden=!countdown;
    this.canvas.setAttribute('aria-label','선택한 실시간 경기');
    this.canvas.parentElement.querySelector('[data-auto-broadcast-label]')?.remove();
    this.canvas.hidden=!arena;this.nodes['live-entry'].hidden=!!arena;
    if(arena){
      this.view??=new ArenaView(this.canvas,{...options,playerId:null});
      this.view.setOptions(options);
      if(live||started)this.view.update(live??{...arena,receivedAt:this.ending.startedAt});
      return;
    }
    this.view?.destroy();this.view=null;
    const rows=participants(room);
    let title=finished?traffic:matches.length?(automatic?'다음 경기를 준비하고 있어요':'중계할 경기를 골라 주세요'):'다음 대결을 기다려요';
    const answerCount=total(rows,'answered');
    let extra='<dl class="ct-metrics">'+metric('참가',rows.length+'명')+metric('누적 응답',answerCount+'회')+metric('대기',rank.queued+'명')+'</dl>';
    if(current){
      title=current.status==='void'?voidText(current):current.winnerTeamId?'듀오 경기 종료':who(room,current.winnerId)+(current.reasonCode==='golden_goal'?' 3골 승리':' 승리');
      extra=damageBars(current.damageChart)+duoOutcome(current.outcome??current,current.players)+(matches.length&&!automatic?button('rankWatch','다음 경기 중계','sf-primary',false,matches[0].id):automatic?'<p>다음 경기를 자동으로 이어 봅니다.</p>':'')+
        (current.status==='void'?'':'<details><summary>방금 경기 기록</summary>'+(current.players??[]).map(p=>'<div>'+esc(who(room,p.id))+scoreChange(p)+'</div>').join('')+button('replay','원본 재생','',false,current.matchId)+highlightButtons(current.matchId,current.highlights)+'</details>');
    }
    patch(this.nodes['live-entry'],'<p>'+(finished?'마무리':'자유시간')+'</p><h2>'+esc(title)+'</h2>'+extra);
  }
  renderAuto(state){
    const {room}=this.s,match=state.match;
    this.canvas.hidden=!state.hasView;this.nodes['live-entry'].hidden=state.hasView;
    this.canvas.setAttribute('aria-label','자동 중계 · 공식 경기 기록을 처음부터 재생');
    const names=namesFor((match?.participants??[]).map(p=>esc(who(room,p.id,p.name))));
    const label=state.paused?'기록 중계 · 잠시 멈춤':'기록 중계 · '+(names||'경기 처음부터');
    const overlay=state.hasView?(state.phase==='countdown'?'<span>'+label+'</span><strong>'+state.seconds+'</strong>':state.paused?'<span>'+label+'</span>':''):'';
    patch(this.nodes['match-countdown'],overlay);this.nodes['match-countdown'].hidden=!overlay;
    let title=isDuo(room)?(room.ranking.matches?.some(m=>!m.done)?'경기가 끝나면 처음부터 중계해요':'대결 탭에서 상대를 선택하세요'):'첫 경기 진행 중 · 끝나면 처음부터 자동 중계';
    if(state.phase==='loading')title='공식 경기 기록을 준비하고 있어요';
    else if(state.phase==='error')title='이 기록은 건너뛰고 다음 경기를 준비해요';
    else if(state.paused)title='자동 중계가 잠시 멈췄어요';
    else if(this.auto.seen.size)title='다음 경기 기록을 기다려요';
    else if(room.phase==='DRAINING')title='남은 경기의 기록을 기다려요';
    const detail=state.error?'<p>'+esc(state.error)+'</p>':names?'<p>'+names+'</p>':'';
    patch(this.nodes['live-entry'],'<p>자동 중계 · 경기 처음부터</p><h2>'+esc(title)+'</h2>'+detail+'<p>완료된 공식 경기의 기록 중계입니다. 학생들의 경기는 계속 진행됩니다.</p>');
    // Keep the delayed-record label visible during combat, outside the canvas.
    let badge=this.canvas.parentElement.querySelector('[data-auto-broadcast-label]');
    if(state.hasView){if(!badge){badge=document.createElement('p');badge.className='sf-note';badge.dataset.autoBroadcastLabel='';this.canvas.after(badge);}badge.textContent=(state.paused?'기록 중계 · 잠시 멈춤 · ':'기록 중계 · ')+namesFor((match?.participants??[]).map(p=>who(room,p.id,p.name)))+' · 처음부터 1배속';}
    else badge?.remove();
  }
  destroy(){document.removeEventListener('visibilitychange',this.visibility);this.auto.destroy();this.ending.cancel();this.view?.destroy();}
}
