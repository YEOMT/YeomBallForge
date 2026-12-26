import {loss323} from './score323.js';
import {chartHints} from './matchup322.js';
import {esc,who} from './session-screens.js';

const number=n=>Math.round(n).toLocaleString('ko-KR');
export function damageBars(chart,viewer){
  if(!chart?.length)return '';
  const max=Math.max(1,...chart.map(row=>row.damage));
  return '<section class="damage319" aria-label="이번 경기 데미지"><strong>이번 경기 데미지</strong>'+
    chart.map(row=>'<div class="'+(row.id===viewer?'mine ':'')+(row.team==='B'?'second':'')+'">'+
      '<span>'+esc(row.name)+(row.id===viewer?' · 나':'')+'</span>'+
      '<i aria-hidden="true"><b style="width:'+100*row.damage/max+'%"></b></i>'+
      '<strong>'+number(row.damage)+'</strong></div>'+
      (row.riskDamage||row.ruleLoss?'<small>'+esc(row.name)+' · '+
        [row.riskDamage?'폭탄 사고 '+number(row.riskDamage):'',loss323(row.ruleLoss)].filter(Boolean).join(' · ')+'</small>':'' )).join('')+chartHints(chart,viewer)+'</section>';
}

const medals={
  dealt:['최강 화력상','누적 데미지'],
  taken:['강철 맷집상','받은 데미지'],
  hit:['한 방의 제왕','최강 한 방'],
  ko:['전광석화상','최단 시간 KO'],
  loss:['급사상','패배 시 생존'],
  peace:['평화상','최소 누적 데미지']
};
export function specialAwards(room,viewer){
  const rows=room.results?.battleAwards;
  if(!rows?.length)return '';
  return '<section class="honors319 sf-panel"><h2>오늘의 특별상</h2><p>리그와 결선 합산 · 공동 수상 가능</p><div>'+
    Object.keys(medals).map(key=>{
      const {winners=[],value}=rows.find(entry=>entry.key===key)??{};
      const [title,detail]=medals[key];
      if(!winners.length)return '<article><header>'+title+'</header><strong>기록 없음</strong><small>'+detail+'</small></article>';
      const amount=key==='loss'||key==='ko'?(value/60).toFixed(2)+'초':number(value);
      return '<article class="medal-'+key+(winners.includes(viewer)?' mine':'')+'"><header>'+title+'</header>'+
        '<strong>'+winners.map(id=>esc(who(room,id))).join(' · ')+'</strong><small>'+detail+' <b>'+amount+'</b></small></article>';
    }).join('')+'</div></section>';
}
