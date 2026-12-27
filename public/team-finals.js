import {momentList} from './showreel324.js';
import {duoPreview} from './matchup322.js';
import {showFinal,winnerRibbon} from './finals324.js';
import {damageBars,specialAwards} from './battle-awards.js';
import {duoOutcome} from './duo316.js';
import {button,esc,who,cheerControls} from './session-screens.js';
import {portrait} from './ball-ui.js';
import {classResults,learning,resultsList} from './results-v331.js';
import {loadTeamArt} from './team-art.js';
import {reviewIds} from './signature-lab.js';

const titles={
  'reveal-ready':'팀 편성',consent:'대결 수락',revealing:'팀 공개',ready:'경기 준비',intro:'선수 입장',countdown:'카운트다운',
  live:'경기 중',holding:'경기 종료',result:'경기 결과',void:'경기 무효',finished:'팀 시상',unavailable:'팀전 구성 불가'
};
export const teamStageLabel=stage=>titles[stage]||'흑백 팀 결정전';
const teamName={black:'흑팀',white:'백팀'};
const role={regular:'일반 대원',vice1:'부대장 1',vice2:'부대장 2',captain:'대장',reserve:'예비 대원'};
const matchName={regular:'일반전',vice1:'부대장 1전',vice2:'부대장 2전',captain:'대장전'};
const points=m=>m.lockedPoints??m.points;
const badge=side=>'<span class="bw-flag bw-'+side+'" aria-hidden="true">'+teamName[side][0]+'</span>';
const playerName=(s,p)=>esc(p.seats||p.ai?p.name:who(s.room,p.id,p.name));
const orb=(p,large=false)=>p.seats?'<span class="pair-faces">'+p.seats.map(x=>orb(x)).join('')+'</span>':portrait({...p,targetDisplayLevel:p.displayLevel},large?'ball-portrait-hero':'');
const hasPlayer=(m,id)=>m.blackIds?.includes(id)||m.whiteIds?.includes(id)||m.blackId===id||m.whiteId===id;
const rosterOf=tf=>new Map(tf.teams.flatMap(t=>t.members.map(p=>[p.id,p])));
const matchOf=tf=>tf.matches?.find(m=>m.matchId===tf.currentMatchId);
const blocked=s=>s.busy||s.locked||s.room.paused;

function score(tf){
  const side=id=>'<div class="bw-'+id+'">'+badge(id)+'<b>'+teamName[id]+'</b><strong>'+tf.score[id]+'</strong></div>';
  return '<div class="bw-score" role="group" aria-label="흑팀 '+tf.score.black+'점, 백팀 '+tf.score.white+'점">'+side('black')+'<span>:</span>'+side('white')+'</div>';
}

const roundLabel=n=>n===2?'결승':n===4?'준결승':n+'강';
const groupName=(m,i)=>m.sides[i].map(p=>esc(p.name)).join(' × ')||
  (m.bye?'부전승':m.from?.[i]?m.from[i]+'경기 승자':'미정');
function roster(s,tf){
  if(tf.tournament)return tf.stage==='reveal-ready'?'<p class="bw-mine">두 사람이 함께 우승에 도전합니다.</p>':schedule(s,tf);

  // The server withholds the draft until release. Even a teacher preview must
  // not be visible on the projector before the reveal command.
  if(tf.stage==='reveal-ready'){
    return '<div class="bw-members">'+['black','white'].map(side=>'<section class="bw-'+side+'"><h3>'+badge(side)+
      teamName[side]+'</h3><div class="bw-unrevealed" aria-label="공개 대기"><i></i><b>?</b><i></i></div></section>').join('')+'</div>';
  }
  const n=tf.teams.reduce((sum,t)=>sum+t.members.length,0);
  return '<div class="bw-members">'+tf.teams.map(t=>{
    const reserve=t.members.some(p=>p.reserve);
    const heading=tf.winnerTeam?(tf.winnerTeam===t.id?' · 우승':' · 준우승'):'';
    const rows=t.members.map(p=>{
      const mine=p.id===s.me.id||p.seats?.some(x=>x.id===s.me.id);
      const delay=Math.round(2300*(p.leagueRank-1)/(n-1));
      return '<li style="--bw-delay:'+delay+'ms" class="'+(mine?'bw-me ':'')+(p.reserve?'bw-reserve':'')+'">'+
        orb(p)+'<span><strong>'+(mine?'<em>나</em> ':'')+playerName(s,p)+'</strong><small>Lv.'+
        p.displayLevel+' '+(p.seats?'평균':esc(p.ballName))+'</small></span><b data-role="'+p.role+'">'+role[p.role]+'</b></li>';
    }).join('');
    return '<section class="bw-'+t.id+'"><h3>'+badge(t.id)+teamName[t.id]+heading+
      '<small>'+t.members.length+(tf.paired?'듀오':'명')+' · 출전 '+t.members.filter(x=>!x.reserve).length+(tf.paired?'듀오':'명')+(reserve?' · 예비 1':'')+'</small></h3><ul>'+rows+'</ul></section>';
  }).join('')+'</div>';
}

function lineup(s,m,players){
  if(m.sides?.[0].length===2){
    const side=(list,i)=>'<section class="pair-lineup pair-side-'+i+'"><b>'+(s.room.teamFinal.tournament?['A팀','B팀'][i]:['흑팀','백팀'][i])+'</b>'+
      list.map(p=>'<div>'+orb(p)+'<span><strong>'+esc(p.name)+(s.me.id===p.id?' · 나':'')+'</strong><small>Lv.'+
        p.displayLevel+' '+esc(p.ballName??'')+'</small></span></div>').join('')+'</section>';
    const names=new Map(m.sides.flat().map(p=>[p.id,p.name]));
    const participants=m.outcome?.players.map(p=>({...p,name:names.get(p.id)}));
    return '<div class="pair-lineups">'+m.sides.map(side).join('')+'</div>'+
      (s.room.teamFinal.stage==='ready'?duoPreview(m.sides,s.me.id):'')+duoOutcome(m.outcome,participants)+
      (m.reason?'<p class="bw-mine">'+esc(m.reason)+'</p>':'');
  }
  const seat=side=>{
    const p=players.get(m[side+'Id']);
    return '<div class="bw-seat bw-'+side+'">'+orb(p,true)+'<b>'+teamName[side]+' · '+role[p.role]+'</b>'+
      '<strong>'+playerName(s,p)+(s.me.id===p.id?' (나)':'')+'</strong><span>Lv.'+p.displayLevel+' '+esc(p.ballName)+'</span></div>';
  };
  return '<section class="bw-duo">'+seat('black')+'<i>VS</i>'+seat('white')+'</section>';
}

function personal(s,tf,players,final=false){
  if(s.teacher)return '';
  if(tf.tournament||tf.paired||tf.matches.some(m=>m.blackIds?.length>1)){
    const m=tf.matches.filter(m=>hasPlayer(m,s.me.id)).at(-1);
    if(!m)return '<p class="bw-mine">이번 결선은 관전 중입니다.</p>';
    const i=m.blackIds.includes(s.me.id)?0:1;
    const result=m.winnerTeam?(m.winnerTeam===['black','white'][i]?'승리':'패배'):m.bye?'부전승':
      m.status==='intro'?'선수 입장':m.status==='live'?'경기 중':'대기';
    return '<p class="bw-mine">'+(tf.tournament?roundLabel(m.roundSize):teamName[['black','white'][i]])+' · '+groupName(m,i)+' · '+result+'</p>';
  }
  const team=tf.teams.find(t=>t.members.some(p=>p.id===s.me.id));
  if(!team)return '<p class="bw-mine">이번 결선은 관전 중입니다.</p>';
  const p=players.get(s.me.id),m=tf.matches.find(m=>hasPlayer(m,p.id));
  const lead='<b>'+teamName[team.id]+' · '+role[p.role]+'</b>';
  let note=final?'출전 없음':'팀을 응원해요';
  if(m){
    const rival=players.get(m.blackId===p.id?m.whiteId:m.blackId);
    note=(m.matchId===tf.currentMatchId&&!final?'이번 경기':m.order+'경기')+' · 상대 '+playerName(s,rival);
    if(m.winnerId)note+=' · '+(m.winnerId===p.id?'승리 +'+points(m)+'점':'패배 +0점');
  }
  const league=s.room.results?.league?.find(row=>row.id===p.id);
  return '<section class="bw-mine bw-'+team.id+'">'+lead+'<span>'+note+'</span>'+
    (final?'<span>리그 '+p.leagueRank+'위 · '+(league?.leagueScore??s.me.leagueScore??0)+'점 · 정답 '+
      (s.me.correct??0)+' / '+(s.me.answered??0)+'</span>'+
      (reviewIds(s.me.acceptedHidden).length?button('reviewHidden','연습해 보기'):''):'')+'</section>';
}

export function duoBracket(s,tf){
  const rounds=new Map();
  for(const m of tf.matches){
    if(!rounds.has(m.roundSize))rounds.set(m.roundSize,[]);
    rounds.get(m.roundSize).push(m);
  }
  const current=tf.stage==='finished'?null:tf.currentMatchId;
  return '<div class="tree319" style="--pairs:'+Math.max(1,...[...rounds.values()].map(r=>r.length))+'" tabindex="0" role="region" aria-label="듀오 토너먼트 대진표">'+
    [...rounds].map(([size,matches])=>'<section><h3>'+roundLabel(size)+
      (matches.some(m=>m.matchId===current)?' <small>현재</small>':'')+'</h3><div>'+
      matches.map(m=>{
        const active=m.matchId===current;
        const status=m.bye?'부전승':m.forfeit?'기권승':m.winnerTeam?size===2?'우승':'진출':active?teamStageLabel(tf.stage):'대기';
        return '<div class="branch319"><article'+(active?' aria-current="step"':'')+'>'+
          '<header><b>'+m.order+'경기</b><span>'+status+'</span></header>'+
          ['black','white'].map((side,i)=>{
            const own=m[side+'Ids']?.includes(s.me.id),win=m.winnerTeam===side;
            return '<div class="'+(win?'winner ':'')+(own?'own':'')+'"><span>'+groupName(m,i)+'</span>'+
              (own?'<small>우리 팀</small>':'')+(win?'<b>승</b>':'')+'</div>';
          }).join('')+
          (m.replayAvailable?button('replay','다시보기','',s.locked,m.matchId):'')+'</article></div>';
      }).join('')+'</div></section>').join('')+'</div>';
}

function schedule(s,tf,players){
  if(tf.tournament)return duoBracket(s,tf);
  if(tf.paired||tf.matches.some(m=>m.blackIds?.length>1)){
    return '<ol class="bw-schedule pair-schedule">'+tf.matches.map(m=>{
      const title=(tf.tournament?roundLabel(m.roundSize):matchName[m.kind])+' · '+m.order+'경기';
      const label=m.bye?'부전승':m.forfeit?'기권승':tf.tournament?m.winnerTeam?'진출':'':points(m)+'점';
      return '<li'+(m.matchId===tf.currentMatchId&&tf.stage!=='finished'?' aria-current="step"':'')+
        (hasPlayer(m,s.me.id)?' class="bw-own"':'')+'><span class="bw-kind">'+title+'</span>'+
        [0,1].map(i=>'<span class="pair-bracket-seat '+(m.winnerTeam===['black','white'][i]?'pair-win':'')+'">'+
          groupName(m,i)+'</span>').join('')+'<small>'+label+'</small>'+
        (m.replayAvailable?button('replay','다시보기','',s.locked,m.matchId):'')+'</li>';
    }).join('')+'</ol>';
  }
  const canReplay=!['countdown','live','holding'].includes(tf.stage);
  return '<ol class="bw-schedule">'+tf.matches.map(m=>{
    const current=tf.stage!=='finished'&&tf.currentMatchId===m.matchId;
    const seat=side=>'<span class="bw-side">'+(m.winnerTeam===side?'<b>승</b> ':'')+
      playerName(s,players.get(m[side+'Id']))+'</span>';
    const earned=m.winnerTeam?teamName[m.winnerTeam]+' +'+points(m):'+'+points(m)+'점';
    const replay=m.replayAvailable&&canReplay?button('replay','다시보기','',s.locked,m.matchId):'';
    return '<li'+(current?' aria-current="step"':'')+' class="'+(hasPlayer(m,s.me.id)?'bw-own':'')+'">'+
      '<span class="bw-kind">'+m.order+' · '+matchName[m.kind]+'</span>'+seat('black')+'<i>vs</i>'+seat('white')+
      '<span class="bw-earned">'+(current&&!m.winnerId?teamStageLabel(tf.stage)+' · ':'')+earned+'</span>'+replay+'</li>';
  }).join('')+'</ol>';
}

function controls(s,tf,m){
  const off=blocked(s);
  if(tf.stage==='reveal-ready')return s.teacher?button('teamReveal',tf.tournament?'대진 공개':'팀 공개','sf-primary',off)+(tf.canChooseCup?'<span>예비 1듀오</span>'+button('teamChooseCup','전원 토너먼트로 변경','',off):''):'<p>선생님이 곧 팀을 공개합니다.</p>';
  if(tf.stage==='revealing')return button(s.teacher?'teamReveal':'teamSkip','연출 건너뛰기','',off);
  const cup=tf.paired&&tf.tournament;
  if(!s.teacher)return cup&&m&&['ready','void'].includes(tf.stage)?
    '<b>'+(hasPlayer(m,s.me.id)?'우리 팀 출전 대기':'경기 관전')+'</b>':'';
  const notice=tf.offline?.length?'<span>연결 끊김 · '+tf.offline.map(esc).join(', ')+' · 확정한 공으로 출전</span>':'';
  if(tf.stage==='void')return notice+button('teamStartMatch','같은 경기 재시도','sf-primary',off||!tf.canStart)+
    button('teamStop','리그 결과로 종료','sf-danger',off);
  if(tf.stage==='intro')return button('teamSkipIntro','입장 건너뛰기','sf-primary',off||!tf.canSkipIntro);
  if(tf.stage==='live')return button('teamSkipResult',tf.skipping?'스킵 처리 중…':'현재 경기 결과 바로 보기','',off||!tf.canSkip);
  if(tf.stage==='holding')return '<strong role="status">승리 판정 확정</strong>';
  if(tf.stage==='result')return button('teamNext',m.order===tf.matches.length?'시상 진행':'다음 경기','sf-primary',off||!tf.canNext);
  if(tf.stage!=='ready')return '';
  const values=m.kind==='captain'?[2,3,4,5]:[1,2,3,4];
  const pick=tf.canSetPoints?'<div class="bw-points" role="group" aria-label="이번 경기 승리 배점"><b>승리 배점</b>'+
    values.map(value=>'<button type="button" class="sf-button" data-action="teamSetPoints" data-value="'+value+
      '" aria-pressed="'+(value===m.points)+'"'+(off?' disabled':'')+'>'+value+'점</button>').join('')+'</div>':'';
  return notice+pick+button('teamStartMatch','이번 경기 시작','sf-primary',off||!tf.canStart);
}

function heading(tf,m){
  if(tf.tournament){
    return '<div class="bw-intro"><small>DUO BATTLE</small><h2>듀오 토너먼트</h2>'+
      (m?'<p>'+roundLabel(m.roundSize)+' · '+m.order+'경기'+(m.winnerTeam?' · '+groupName(m,m.winnerTeam==='black'?0:1)+' 승리':'')+'</p>':'')+'</div>';
  }
  if(!m){
    const bouts=tf.stage==='revealing'?tf.matches:[];
    const sequence=[...new Set(bouts.map(row=>row.kind==='regular'?'일반 대원전':
      row.kind==='captain'?'대장전':'부대장전'))].join(' → ');
    return '<div class="bw-intro"><small>리그 순위 기반 균형 드래프트</small><h2>흑백 팀 결정전</h2>'+
      (sequence?'<p>'+sequence+'</p>':'')+'</div>';
  }
  const earned=m.winnerTeam&&(tf.stage==='holding'||tf.stage==='result');
  return '<div class="bw-heading">'+score(tf)+'<div class="bw-bout"><span>'+m.order+' / '+tf.matches.length+
    '경기 · '+matchName[m.kind]+'</span><strong>'+(earned?teamName[m.winnerTeam]+(m.reasonCode==='golden_goal'?' 3골 승리':' 승리'):tf.stage==='void'?'경기 무효':'이번 경기 승리')+
    (tf.stage!=='void'?' +'+points(m)+'점':' · 점수 없음')+'</strong></div></div>';
}

function replace(node,html){
  if(node._html===html)return;
  const focus=node.contains(document.activeElement)?document.activeElement.dataset:null;
  node.innerHTML=html;node._html=html;
  if(focus?.action)[...node.querySelectorAll('button')].find(b=>b.dataset.action===focus.action&&b.dataset.value===focus.value)
    ?.focus({preventScroll:true});
}

// A single Broadcast owns the canvas, impact feedback, KO, replay cursor and
// spectator reactions. Only the server advances a stage or changes a score.
export class TeamBoard {
  constructor(cast){
    this.cast=cast;
    const root=cast.root;
    root.innerHTML=`<div class="bw-finals">
      <div class="bw-board">
        <div data-bw-title aria-live="polite" aria-atomic="true"></div>
        <div class="bw-message" role="status"></div>
        <div class="bw-controls"></div>
        <div data-final hidden></div>
        <div data-team-winner></div>
        <div class="bw-vs"></div>
        <div class="sf-stages bw-screen" data-stages hidden>
          <button type="button" class="sf-button sf-exit-full" data-action="fullscreenExit">전체 화면 닫기</button>
        </div>
        <div class="bw-draft"></div>
        <div class="bw-personal"></div>
        <div class="bw-support">
          <div class="bw-cheers" data-cheers aria-live="polite"></div>
          <div class="bw-react"></div><div class="bw-tools"></div>
        </div>
      </div>
      <div class="bw-rail">
        <details class="bw-fixtures" open><summary>경기 순서와 결과</summary><div></div></details>
        <details class="bw-squads"><summary>흑백 팀 명단</summary><div></div></details>
      </div>
    </div>`;
    const find=selector=>root.querySelector(selector);
    cast.stages=find('[data-stages]');cast.cheers=find('[data-cheers]');
    this.el=find('.bw-finals');this.title=find('[data-bw-title]');
    this.poster=find('[data-final]');this.winner=find('[data-team-winner]');
    for(const key of ['vs','draft','controls','personal','support','tools','react','fixtures','squads','message','rail'])
      this[key]=find('.bw-'+key);
  }

  async action(action,value){
    const s=this.cast.s,{room}=s,tf=room.teamFinal;
    if(!tf||blocked(s))return;
    if(action==='teamSkip'){
      this.skipped=true;this.el.classList.add('bw-still');this.controls.hidden=true;
      return;
    }
    if(!s.teacher)return;
    const fields={runId:room.runId,phaseRevision:room.phaseRevision,stageRevision:tf.stageRevision,matchId:tf.currentMatchId??null};
    if(action==='teamChooseCup'||action==='teamForfeit'){
      const choose=action==='teamChooseCup';
      const names=choose?'예비 듀오 없이 모두 출전합니다.':groupName(matchOf(tf),value==='black'?0:1)+'의 상대가 승리합니다.';
      if(await s.modal(choose?'토너먼트로 변경할까요?':'기권을 확정할까요?','<p>'+names+'</p>',choose?'변경':'기권 확정')&&
         s.room.runId===fields.runId&&s.room.teamFinal?.stageRevision===fields.stageRevision)
        return s.cmd(action,{...fields,confirm:true,...(!choose?{side:value}:{})});
      return;
    }
    if(action==='teamStop'&&tf.stage==='void'){
      if(await s.modal('팀 결선을 종료할까요?','<p>팀 우승 없이 리그 결과로 마칩니다.</p>','리그 결과로 종료')&&
        s.room.runId===fields.runId&&s.room.teamFinal?.stageRevision===fields.stageRevision)
        return s.cmd('endSession',{...fields,phase:room.phase,confirm:true});
      return;
    }
    if(action==='teamSetPoints'&&tf.canSetPoints){
      fields.points=Number(value);
      if(fields.points===matchOf(tf)?.points)return;
    }else if(!(action==='teamReveal'&&['reveal-ready','revealing'].includes(tf.stage))&&
             !(action==='teamSkipIntro'&&tf.canSkipIntro)&&
             !(action==='teamSkipResult'&&tf.canSkip)&&!(action==='teamStartMatch'&&tf.canStart)&&!(action==='teamNext'&&tf.canNext))return;
    return s.cmd(action,fields);
  }

  update(b){
    const cast=this.cast,s=cast.s,{room,options}=s,tf=room.teamFinal;
    if(!tf)return;
    const {stage}=tf,m=matchOf(tf);
    const draft=stage==='reveal-ready'||stage==='revealing';
    const live=stage==='live'||stage==='holding';
    const airing=live&&b?.arenas?.length;
    if(draft)loadTeamArt('teamLobby');
    if(this.el.dataset.stage!==stage){
      this.el.dataset.stage=stage;
      if(stage==='revealing'){
        const elapsed=Math.max(0,3000-(tf.remainingMs??3000));
        this.el.style.setProperty('--bw-seek',elapsed+'ms');
      }
      if(!draft&&this.matchId!==m?.matchId){
        this.matchId=m?.matchId;
        this.fixtures.open=true;this.squads.open=false;
      }
      if(!live&&document.fullscreenElement===cast.stages)document.exitFullscreen().catch(()=>{});
      if(s.attached)window.scrollTo({top:0,behavior:'instant'});
    }
    this.el.classList.toggle('bw-still',!!(options.low||options.reduced||this.skipped));
    this.el.classList.toggle('bw-paused',!!room.paused);
    this.el.classList.toggle('bw-prime',!!m&&m.kind!=='regular');
    this.el.classList.toggle('duo-tree319',!!tf.tournament&&!airing);
    this.rail.hidden=draft;
    showFinal(this.poster,stage==='intro'?m.sides:null,tf.tournament?'duo':'captain',b?.introRemainingMs??tf.remainingMs,s);
    const title=this.fixtures.querySelector('summary');
    if(title)title.textContent=tf.tournament?'듀오 토너먼트 대진표':'경기 순서와 결과';
    this.squads.hidden=!!tf.tournament;
    this.support.hidden=draft;
    this.controls.hidden=stage==='revealing'&&this.skipped;
    if(b?.playbackId&&cast.playbackId!==b.playbackId){
      cast.syncArenas([]);cast.playbackId=b.playbackId;
    }
    cast.stages.hidden=!airing;
    cast.syncArenas(airing?[b.arenas[0]]:[]);
    // 10 Hz battle packets only update the arena and the countdown. The
    // server's stage revision owns the roster, lineup and points controls.
    if(stage==='countdown'){
      const seconds=Math.max(1,Math.ceil((b?.countdownRemainingMs??tf.remainingMs)/1000));
      replace(this.message,'<strong>'+(room.paused?'잠시 멈춤':seconds)+'</strong>');
    }else replace(this.message,stage==='void'?esc(tf.error||'기록을 검증하지 못했습니다. 같은 출전 공으로 다시 시도하세요.'):'');
    const key=[tf.stageRevision,stage,tf.canSkipIntro,JSON.stringify(tf.offline),tf.consent?.seats?.map(x=>+x.accepted).join(''),tf.consent?.status,Math.ceil((tf.consent?.remainingMs??0)/1000),s.busy,s.locked,s.teacher,room.paused,options.sound,options.reduced,
      Date.now()<s.cheerUntil,m?.points,m?.winnerId,tf.canSetPoints,tf.canStart,tf.canNext].join('/');
    if(this.key===key)return;
    this.key=key;
    replace(this.title,stage==='intro'?'':heading(tf,m));
    replace(this.controls,controls(s,tf,m));
    replace(this.draft,draft?roster(s,tf):'');
    if(draft||!m)return;
    const players=rosterOf(tf);
    const decisive=tf.tournament?m.roundSize===2:m.kind==='captain';
    const won=decisive&&m.winnerTeam&&(stage==='holding'||stage==='result');
    replace(this.winner,won?winnerRibbon(tf.tournament?'듀오 결승 우승':'대장전 승리 · '+teamName[m.winnerTeam],
      m.sides[m.winnerTeam==='black'?0:1]):'');
    replace(this.vs,live||stage==='intro'?'':lineup(s,m,players)+damageBars(m.damageChart,s.me.id));
    replace(this.personal,personal(s,tf,players));
    replace(this.fixtures.querySelector('div'),schedule(s,tf,players));
    replace(this.squads.querySelector('div'),tf.tournament?'':roster(s,tf));
    // Keep a long desktop fixture list on the new pairing, without taking
    // scroll control away from anyone checking an older result mid-match.
    const list=this.fixtures.querySelector('.bw-schedule,.tree319');
    if(this.scrolledList!==list){
      this.scrolledList=list;
      const current=list?.querySelector('[aria-current]');
      if(current&&list.scrollWidth>list.clientWidth){
        list.scrollLeft+=current.getBoundingClientRect().left-list.getBoundingClientRect().left-12;
      }
      if(current&&list.scrollHeight>list.clientHeight){
        const top=current.getBoundingClientRect().top-list.getBoundingClientRect().top;
        if(top<44||top+current.offsetHeight>list.clientHeight)list.scrollTop+=top-list.clientHeight*.4;
      }
    }
    const cool=blocked(s)||Date.now()<(s.cheerUntil||0);
    replace(this.react,cheerControls(cool));
    for(const btn of this.react.querySelectorAll('button'))btn.setAttribute('aria-label',btn.textContent+' 응원');
    replace(this.tools,live?(document.fullscreenEnabled?button('fullscreen','전체 화면'):'')+
      button('audio',options.sound?'소리 켜짐':'소리 꺼짐')+button('effects',options.reduced?'간소 효과':'기본 효과'):'');
    cast.refreshCheers();
  }
}

export function teamResults(s){
  const {room,me}=s,tf=room.teamFinal;
  if(tf.tournament&&tf.stage==='finished')return classResults(s)+
    '<details open class="sf-panel"><summary>전체 대진과 다시보기</summary>'+schedule(s,tf,new Map())+'</details>';
  const rows=room.results?.league??room.results?.ranking??[];
  const league=rows.length?'<details class="sf-panel ct-finals"><summary>최종 리그 순위</summary>'+
    resultsList(room,me,rows,false,30)+'</details>':'';
  if(tf.stage!=='finished'||!tf.winnerTeam)return '<section class="bw-finals" data-stage="unavailable">'+
    '<div class="sf-panel"><h2>팀전 구성 불가</h2><p>'+esc(tf.error||'팀 결선을 진행할 수 없어 리그 결과로 마쳤습니다.')+
    '</p></div>'+league+'</section>';
  loadTeamArt('teamResults');
  const winners=tf.teams.find(t=>t.id===tf.winnerTeam);
  const players=rosterOf(tf);
  const leaders=['vice1','captain','vice2'].map(key=>winners.members.find(p=>p.role===key)).filter(Boolean);
  const trophy='<svg class="bw-crown" aria-hidden="true" viewBox="0 0 56 56" fill="currentColor">'+
    '<path d="M13 6h30v6h8v4q0 14-14 14l2-4q8 0 8-10h-4q0 15-12 19v8h8v4H17v-4h8v-8Q13 31 13 16H9q0 10 8 10l2 4Q5 30 5 16v-4h8zm0 43h30v3H13z"/>'+
    '<path fill="#1c2536" d="m28 11 2.6 5.5 6 .8-4.4 4.3 1.1 6L28 24.7l-5.3 2.9 1.1-6-4.4-4.3 6-.8z"/></svg>';
  const headline='<div class="bw-award bw-'+tf.winnerTeam+'">'+trophy+
    '<h2>'+teamName[tf.winnerTeam]+' 우승</h2>'+score(tf)+'<p>'+(tf.tieBreak==='captain'?'동점':'총점 우위')+
    (tf.captainWinner?' · 대장전 승리 '+teamName[tf.captainWinner]:'')+
    '</p><div class="bw-reps">'+leaders.map(p=>'<figure class="bw-'+p.role+'">'+orb(p,true)+
      '<figcaption><b>'+role[p.role]+'</b><strong>'+playerName(s,p)+'</strong></figcaption></figure>').join('')+'</div></div>';
  return '<div class="bw-finals'+(s.options?.reduced||s.options?.low?' bw-still':'')+'" data-stage="finished"><div class="bw-board">'+headline+
    momentList(room,s.teacher)+personal(s,tf,players,true)+specialAwards(room,me.id)+'<details open><summary>팀 시상 명단</summary>'+roster(s,tf)+'</details></div>'+
    '<div class="bw-rail"><details open><summary>경기 결과</summary>'+schedule(s,tf,players)+'</details>'+
    league+(s.teacher?learning(room):'')+'</div></div>';
}
