import {loss323} from './score323.js';
import {chartHints} from './matchup322.js';
import {esc,who} from './session-screens.js';
import {MOMENTS324} from './packages/content/moments324.js';

const number=n=>Math.round(n).toLocaleString('ko-KR');
export function momentText({unit},value){
  if(value===null&&unit==='초')return '미달성';
  if(!Number.isFinite(value)||value<0)return '';
  if(unit==='초')return value.toFixed(1)+'초';
  return number(value)+(unit==='damage'||unit==='HP'?'':unit);
}

function details(row,own){
  const m=row.moments,spec=MOMENTS324[m?.classId];
  if(!spec||!Array.isArray(m?.metrics))return '';
  const stats=spec.metrics.map(def=>{
    const value=m.metrics.find(v=>v?.metricId===def.metricId)?.value;
    const text=momentText(def,value);
    return text?'<span>'+def.label+' <b>'+text+'</b></span>':'';
  });
  if(stats.some(s=>!s))return '';
  const title=(own?'내 활약':(row.team?esc(row.team)+'팀 · ':'')+esc(row.name))+' · '+spec.name;
  return '<section class="moment324'+(own?' own324':'')+'"><strong>'+title+'</strong>'+
    '<div>'+stats.join('')+'</div>'+
    (m.scene?'<small>승부처 · '+esc(m.scene)+'</small>':'')+
    (m.loss?'<small>탈락 원인 · '+esc(m.loss)+'</small>':'')+'</section>';
}
export function matchDetails(chart,viewer){
  if(!chart?.some(row=>row.moments))return '';
  const mine=chart.find(row=>row.id===viewer);
  const rest=chart.filter(row=>row!==mine).map(row=>details(row,false)).join('');
  const teams=['A','B'].map(id=>chart.find(row=>row.team===id));
  const totals=teams.every(t=>Number.isFinite(t?.teamDamage))?
    '<small class="totals324">팀 합산 데미지 · '+teams.map(t=>t.team+'팀 '+number(t.teamDamage)).join(' / ')+'</small>':'';
  return totals+(mine?details(mine,true):'')+
    (rest?'<details class="other324"><summary>'+(mine?'다른 선수 활약':'선수별 활약')+'</summary>'+rest+'</details>':'');
}
export function damageBars(chart,viewer){
  if(!chart?.length)return '';
  const max=Math.max(1,...chart.map(row=>row.damage));
  return '<section class="damage319" aria-label="이번 경기 데미지"><strong>이번 경기 데미지</strong>'+
    chart.map(row=>'<div class="'+(row.id===viewer?'mine ':'')+(row.team==='B'?'second':'')+'">'+
      '<span>'+esc(row.name)+(row.id===viewer?' · 나':'')+'</span>'+
      '<i aria-hidden="true"><b style="width:'+100*row.damage/max+'%"></b></i>'+
      '<strong>'+number(row.damage)+'</strong></div>'+
      (row.riskDamage||row.ruleLoss&&!row.moments?.loss?'<small>'+esc(row.name)+' · '+
        [row.riskDamage?'폭탄 사고 '+number(row.riskDamage):'',row.moments?.loss?'':loss323(row.ruleLoss)].filter(Boolean).join(' · ')+'</small>':'' )).join('')+
    matchDetails(chart,viewer)+chartHints(chart,viewer)+'</section>';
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
