import {damageBars,specialAwards} from './battle-awards.js';
import {scoreParts,scoreChange} from './league-score.js';
import {voidText} from './classroom-live.js';
import {button,esc,who,roundName} from './session-screens.js';
import {portrait,ballOf} from './ball-ui.js';
import {highlightButtons} from './broadcast-ui.js';
import {reviewIds} from './signature-lab.js';
import {clarityReport} from './clarity-report.js';
import {digits} from './clarity-themes.js';
import {matchMoment} from './packages/sim/replay.js';

import {duoOutcome} from './duo316.js';
const owns=(p,me)=>p.id===me.id||p.seats?.some(x=>x.id===me.id);
const names=(p,room)=>esc(p.seats?p.name:who(room,p.id,p.name));
const faces=row=>row.seats?'<div class="pair-faces">'+row.seats.map(p=>portrait({...p,targetDisplayLevel:p.displayLevel},'ball-portrait-hero')).join('')+'</div>':'';
const points=n=>Number(n).toLocaleString('ko-KR')+'점';
export function resultsList(room,me,rows,tournament,limit){
  const list=tournament?rows.filter(p=>p.rank<=limit):rows.slice(0,limit);
  const extras=rows.length-list.length;
  const entries=rows=>rows.map(p=>'<li'+(owns(p,me)?' class="ct-me"':'')+'><b>'+p.rank+'위</b><span>'+
    names(p,room)+(owns(p,me)?' · 나':'')+'</span><strong>'+
    (tournament?(p.wins||0)+'승':points(p.leagueScore??p.rating))+'</strong></li>').join('');
  return '<ol class="ct-list">'+entries(list)+'</ol>'+
    (tournament&&extras>0?'<details><summary>남은 대진 결과</summary><ol class="ct-list">'+entries(rows.slice(list.length))+'</ol></details>':'');
}

function awardsMarkup(room,awards){
  const titles={league:'리그',tournament:'토너먼트',combined:'통합'};
  const kinds=Object.keys(titles).filter(k=>awards[k]);
  const cards=kinds.map(kind=>{
    const rows=awards[kind],title=titles[kind]+' 우승';
    const hero=rows[0],name=v=>names(v,room);
    const info=v=>kind==='league'?points(v.leagueScore):
      kind==='tournament'?v.wins+'승':`리그 ${v.leagueRank}위 + 결선 ${v.tournamentRank}위 = ${v.sum}`;
    const bronze=rows.filter(v=>v.rank===3).length>1;
    const entries=rows.slice(1).map(v=>`<li><span>${bronze&&v.rank===3?'공동 ':''}${v.rank}위</span>
      <b>${name(v)}</b><small>${info(v)}</small></li>`).join('');
    return `<section class="sf-panel ct-podium title-${kind}" aria-label="${title}">
      <h3>${title}</h3>${hero?`${faces(hero)}<h2>${name(hero)}</h2><p>${info(hero)}</p>${scoreParts(hero)}
      <ol>${entries}</ol>`:'<p class="no-medal">공식 리그 경기 기록 없음</p>'}
    </section>`;
  });
  return '<section class="class-awards" aria-label="챔피언십">'+cards.join('')+'</section>';
}

function podium(room,rows,tournament){
  const winner=rows[0];
  if(!winner)return '<section class="sf-panel ct-podium"><p>수업 종료</p><h2>오늘의 학습 결과</h2></section>';
  const champ=room.players.find(p=>p.id===winner.id);
  const art=champ?.ballId?portrait(ballOf(champ),'ball-portrait-hero'):'';
  const top=tournament?rows.filter(p=>p.rank<=3):rows.slice(0,3);
  const peers=top.slice(1).map(p=>'<div><span>'+p.rank+'위</span> <strong>'+esc(who(room,p.id,p.name))+'</strong><small>'+
    (tournament?(p.wins||0)+'승':points(p.leagueScore??p.rating))+'</small></div>').join('');
  return '<section class="sf-panel ct-podium"><p>'+(tournament?'토너먼트':'우리 반')+' 우승</p>'+
    '<div class="sf-champion">'+art+'<h2>'+esc(who(room,winner.id,winner.name))+'</h2><p>'+
    (tournament?esc(winner.ballName||champ?.ballName||''):points(winner.leagueScore??winner.rating))+'</p></div>'+
    (peers?'<div class="ct-runners">'+peers+'</div>':'')+'</section>';
}

function records(room,me){
  const selected=room.battle?.selectedResult;
  const tournament=room.settings.mode==='tournament'||room.ranking?.finalsStarted;
  const matches=tournament&&me.role==='teacher'?(selected?[selected]:[]):me.recentMatches?.length?me.recentMatches:selected?[selected]:[];
  if(!matches.length)return '';
  const items=matches.map(match=>{
    const valid=match.status!=='void'&&match.result!=='void';
    const name=match.opponent?who(room,match.opponent.id,match.opponent.name):match.participants?.map(p=>who(room,p.id,p.name)).join(' vs ')||'경기 기록';
    if(match.mode==='duo')return '<article>'+duoOutcome(match.outcome,match.players)+damageBars(match.damageChart,me.id)+
      (valid&&match.replayAvailable?button('replay','원본 재생','',false,match.matchId):esc(valid?'':voidText(match)))+'</article>';
    const moment=matchMoment(match,me.role==='teacher'?match.winnerId:me.id,digits);
    const outcome=me.role==='teacher'?'':match.result==='win'?'승리':match.result==='loss'?'패배':'';
    return '<article><strong>'+esc(name)+' · '+(valid?esc(moment.method)+' '+outcome:esc(voidText(match)))+'</strong>'+
      (valid?scoreChange(match.players?.find(p=>p.id===me.id))+'<p>'+esc(moment.scene)+'</p>'+(moment.attack?'<p>'+esc(moment.attack)+'</p>':'')+
        damageBars(match.damageChart,me.id)+clarityReport(match,me.role==='teacher'?match.winnerId:me.id)+
        (tournament||match.replayAvailable===false?'':'<div class="sf-actions">'+button('replay','원본 재생','',false,match.matchId)+highlightButtons(match.matchId,match.highlights)+'</div>'):'')+'</article>';
  }).join('');
  return '<details class="sf-panel ct-records"><summary>'+(me.role==='teacher'?'최근 경기 기록':'내 기록')+'</summary>'+items+'</details>';
}

export function learning(room){
  const players=room.players.filter(p=>!p.waiting);
  const sum=field=>players.reduce((n,p)=>n+(p[field]||0),0);
  return '<section class="sf-panel ct-study"><h3>학습 합계</h3><dl class="ct-metrics"><div><dt>참가</dt><dd>'+players.length+
    '명</dd></div><div><dt>전체 응답</dt><dd>'+sum('answered')+'회</dd></div><div><dt>정답</dt><dd>'+sum('correct')+'개</dd></div></dl>'+
    '<details class="sf-learning"><summary>학생별 학습 기록</summary><div class="sf-table-wrap"><table>'+
    '<thead><tr><th>참가자</th><th>응답</th><th>정답</th></tr></thead><tbody>'+
    players.map(p=>'<tr><td>'+esc(who(room,p.id,p.name))+'</td><td>'+(p.answered||0)+'</td><td>'+(p.correct||0)+'</td></tr>').join('')+
    '</tbody></table></div></details></section>';
}

function personal(room,me,rows,tournament){
  const place=rows.find(p=>owns(p,me));
  const rank=place?place.rank+'위':'미출전';
  let line=(me.wins||0)+'승 '+(me.losses||0)+'패';
  if(tournament){
    const last=room.battle?.bracket?.filter(m=>m.ids.includes(me.id)&&!m.bye).at(-1);
    const opponent=last?.ids.find(id=>id!==me.id);
    line=place?.seats?place.wins+'승 · '+place.name:opponent?roundName(last.roundSize)+' · 상대 '+who(room,opponent):place?'단독 출전':'';
  }
  const wrong=(me.wrongAnswers||[]).slice(0,3);
  return '<section class="sf-panel ct-personal"><h2>'+esc(who(room,me.id,me.name))+' · 최종 결과</h2>'+
    '<strong>'+rank+'</strong>'+(tournament?'':'<b>'+(me.leagueScore==null?'':'리그점수 ')+points(me.leagueScore??me.rating)+'</b>'+scoreParts(me))+
    '<dl><div><dt>'+(tournament?'진출 단계':'내 전적')+'</dt><dd>'+esc(line)+'</dd></div>'+
    '<div><dt>정답</dt><dd>'+(me.correct||0)+' / '+(me.answered||0)+'</dd></div></dl>'+
    (reviewIds(me.acceptedHidden).length?button('reviewHidden','연습해 보기','sf-primary'):'')+
    (wrong.length?'<details class="ct-review"><summary>오답 '+wrong.length+'개 복습</summary><ol>'+
      wrong.map(q=>'<li><span>'+esc(q.text)+'</span><b>'+esc(q.correctText)+'</b></li>').join('')+'</ol></details>':'')+'</section>';
}

// Only consume this run's frozen standings. The live TOP 10, last duel and
// current inventory have no authority to select the class winner.
export function classResults({room,me,teacher}){
  const tournament=room.settings.mode==='tournament'||room.ranking?.finalsStarted===true;
  const rows=room.results?.[tournament?'tournament':'ranking']||[];
  const table=rows.length?'<section class="sf-panel ct-finals"><h3>'+(tournament?'토너먼트 순위':'최종 리그 순위')+'</h3>'+
    resultsList(room,me,rows,tournament,10)+'</section>':'';
  const awards=room.results?.awards;
  return '<div class="ct-results '+(teacher?'ct-host-results':'ct-my-results')+'">'+
    (awards?awardsMarkup(room,awards):'')+specialAwards(room,me.id)+'<div>'+
    (!teacher&&!me.waiting?personal(room,me,rows,tournament):'')+(awards?'':podium(room,rows,tournament))+
    (teacher?learning(room):'')+records(room,me)+'</div><div>'+table+
    (room.results?.league?.length?'<details class="sf-panel ct-finals"><summary>토너먼트 시드 · 리그 최종 순위</summary>'+resultsList(room,me,room.results.league,false,30)+'</details>':'')+'</div></div>';
}
