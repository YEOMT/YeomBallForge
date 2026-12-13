import {attendance,drainingText,voidText} from './classroom-live.js';
import {ArenaView} from './arena.js';
import {EndPresentation} from './end-presentation.js';
import {featuredMarkup,highlightButtons} from './broadcast-ui.js';
import {button,esc,who} from './session-screens.js';
import {portrait} from './ball-ui.js';

const participants=r=>r.players.filter(p=>!p.waiting);
const completed=p=>p.initialQuizComplete||p.initialQuestionCount>0&&p.initialAnswered===p.initialQuestionCount;
const pending=p=>p.pendingSlots>0||p.entryPreview?.pending;
export function nextAction(room){
  if(room.phase==='QUIZ')return '지금 강화 시작';
  if(room.phase==='FORGE'&&!room.choiceOnly)return room.settings.mode==='ranking'?'지금 자유시간 시작':'출전 마감';
  if(room.phase==='LOCKED')return '경기 시작';
  return '';
}

export function affectedCount(room){
  const active=participants(room);
  if(room.phase==='QUIZ')return active.filter(p=>!completed(p)).length;
  if(room.phase==='FORGE')return active.filter(pending).length;
  return active.length;
}

export function teacherControls(room,off){
  const items=[];
  if(room.phase==='LOBBY'){
    items.push(button('start','게임 시작','sf-primary',off||!attendance(room).online.length||!room.bank?.count));
  }else if(room.phase==='RESULTS'){
    return button('rematch','같은 설정으로 다시 시작','sf-primary',off)+button('close','방 닫기','sf-danger',off);
  }else{
    items.push(button(room.paused?'resumeGame':'pause',room.paused?'계속':'일시정지','',off));
    const label=nextAction(room);
    if(label)items.push(button('advance',label,'sf-primary',off||room.paused));
    if(room.phase==='ACTIVE')items.push(button('endRanking','수업 종료','sf-danger',off||room.paused));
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
  const next=quiz?'첫 강화':tournament?'대진 발표':'자유시간';
  return '<section class="sf-panel ct-prep" data-kind="'+(quiz?'quiz':'forge')+'">'+
    '<header><strong>'+label+'</strong><span>다음 · '+next+'</span></header>'+
    '<h2>'+heading+'</h2><time data-prep-clock></time><p>'+summary+'</p>'+
    '<progress value="'+(quiz?solved:ready)+'" max="'+Math.max(1,quiz?all:count)+'" aria-label="'+summary+'"></progress>'+
    '<dl class="ct-metrics">'+stats+'</dl></section>'+
    (room.choiceOnly?'':'<details class="sf-panel sf-learning ct-roster"><summary>학생별 진행 상황 · '+count+'명</summary><ul>'+
      [...offline,...online].map(p=>{
        const status=quiz?(p.answered?'응답 '+p.answered+'회 · 정답 '+(p.correct||0)+'개':'미응답'):
          (p.entryPreview?.label||'Lv.'+((p.level||0)+1))+(p.entryPreview?.ballName?' · '+p.entryPreview.ballName+' · '+p.entryPreview.reason:'')+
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
    this.s=s;
    this.ending=new EndPresentation(()=>this.updateFrame(s.lastFrame));
    root.innerHTML='<section class="ct-live">'+
      '<aside class="sf-panel ct-schedule"><h3>경기 목록</h3><p data-traffic></p><div data-live-selector></div><div data-live-featured></div></aside>'+
      '<main class="ct-window" data-rank-live><canvas hidden class="rank-canvas" width="960" height="640" aria-label="선택한 실시간 경기"></canvas>'+
      '<div class="sf-panel ct-progress" data-live-entry></div></main>'+
      '<aside class="sf-panel ct-leaders"><h3>학급 TOP 10</h3><ol class="rank-board"></ol></aside></section>';
    this.canvas=root.querySelector('canvas');
    this.nodes=Object.fromEntries(['traffic','live-selector','live-featured','live-entry'].map(id=>[id,root.querySelector('[data-'+id+']')]));
    this.board=root.querySelector('.rank-board');
  }
  update(){
    const rank=this.s.room.ranking;
    patch(this.board,rank.top10.map(p=>'<li><span>'+p.rank+'</span><strong>'+(p.lastBall?portrait(p.lastBall,'rank-badge'):'')+
      esc(who(this.s.room,p.id,p.name))+'</strong><b>'+p.rating+'</b></li>').join(''));
    this.updateFrame(this.s.lastFrame);
  }
  updateFrame(frame){
    if(!frame)return;
    const {room,options}=this.s;
    const rank=room.ranking;
    const live=frame.arenas?.[0];
    const matches=(frame.matches??rank.matches).filter(x=>!x.done);
    const current=frame.selectedResult;
    if(live||current&&this.ending.frame?.id!==current.matchId)this.ending.cancel();
    const started=!live&&!this.ending.frame&&this.ending.start(frame.finalArena,this.watchedId,undefined,room.runId);
    this.watchedId=live?.id??null;
    const arena=live||this.ending.frame;
    const finished=room.phase==='DRAINING';
    const traffic=finished?drainingText(rank):'진행 '+matches.length+'경기 · 매칭 대기 '+rank.queued+'명';
    const blocked=!finished&&rank.queued&&rank.queueNotice?'<br>경기 기록 보관 공간 대기 중':'';
    patch(this.nodes.traffic,esc(traffic)+blocked);
    patch(this.nodes['live-selector'],matches.map(m=>button('rankWatch',m.names.map((name,i)=>esc(who(room,m.ids?.[i],name))).join(' vs '),m.id===arena?.id?'sf-selected':'',false,m.id)).join(''));
    patch(this.nodes['live-featured'],featuredMarkup(rank.featured?.filter(p=>matches.some(m=>m.id===p.matchId))));
    this.canvas.hidden=!arena;this.nodes['live-entry'].hidden=!!arena;
    if(arena){
      this.view??=new ArenaView(this.canvas,{...options,playerId:null});
      this.view.setOptions(options);
      if(live||started)this.view.update(live??{...arena,receivedAt:this.ending.startedAt});
      return;
    }
    this.view?.destroy();this.view=null;
    const rows=participants(room);
    let title=finished?traffic:matches.length?'중계할 경기를 골라 주세요':'다음 대결을 기다려요';
    const answerCount=total(rows,'answered');
    let extra='<dl class="ct-metrics">'+metric('참가',rows.length+'명')+metric('누적 응답',answerCount+'회')+metric('대기',rank.queued+'명')+'</dl>';
    if(current){
      title=current.status==='void'?voidText(current):who(room,current.winnerId)+' 승리';
      extra=(matches.length?button('rankWatch','다음 경기 중계','sf-primary',false,matches[0].id):'')+
        (current.status==='void'?'':'<details><summary>방금 경기 기록</summary>'+button('replay','원본 재생','',false,current.matchId)+highlightButtons(current.matchId,current.highlights)+'</details>');
    }
    patch(this.nodes['live-entry'],'<p>'+(finished?'마무리':'자유시간')+'</p><h2>'+esc(title)+'</h2>'+extra);
  }
  destroy(){this.ending.cancel();this.view?.destroy();}
}
