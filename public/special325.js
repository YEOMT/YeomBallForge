import {lastPickById} from './packages/content/last-pick.js';
import {htmlEsc as esc} from './ball-ui.js';
import {finalModeFor} from './team-settings.js';

const hasFinal=cfg=>cfg.mode==='tournament'||finalModeFor(cfg)!=='league_only';

// Native form controls continue to work with keyboard navigation and touch.
// Both values must be transmitted explicitly when a checked rule is turned off.
export function settingsFields(form){
  const fields=Object.fromEntries(new FormData(form));
  for(const name of ['lastPick','overdrive']){
    const el=form.elements.namedItem(name);
    if(el)fields[name]=el.checked&&!el.disabled;
  }
  return fields;
}
export function specialSettings(cfg){
  const active=hasFinal(cfg);
  const option=(key,title,detail,off=false)=>
    '<label class="rule325"><input type="checkbox" name="'+key+'"'+
    (cfg[key]&&!off?' checked':'')+(off?' disabled':'')+
    '><span><b>'+title+'</b><small>'+detail+'</small></span></label>';
  return '<div class="rules325" role="group" aria-label="특별 규칙">'+
    option('overdrive','강화 폭주','시작 50장 · 정답 보상 2배')+
    option('lastPick','최강의 한 수',active?'결선 전 15초 · 3개 중 1개 선택':'결선이 있는 수업에서만 사용',!active)+'</div>';
}
export function specialNotice(cfg){
  const labels=[];
  if(cfg.overdrive)labels.push('<b>강화 폭주</b> 시작 50장 · 정답 보상 2배');
  if(cfg.lastPick&&hasFinal(cfg))labels.push('<b>최강의 한 수</b> 결선 직전 특별 증강 선택');
  return labels.map(text=>'<p class="rule-notice325">'+text+'</p>').join('');
}

const marks={
  'last-stand':'M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8 12h2l2-4 2 7 1-3h2',
  glass:'M3 9 8 3h8l5 6-9 12ZM3 9h18M8 3l4 6-2 4 3 2-1 6',
  giant:'M12 21 4 13C-2 6 7-1 12 6c5-7 14 0 8 7ZM7 11h3l2-3 2 6 1-3h2',
  berserk:'M4 5 11 9l-4 4-3-2ZM20 5 13 9l4 4 3-2ZM6 16l6 5 6-5M9 15l3 2 3-2',
  opener:'M3 10 21 3l-7 18-2-9ZM12 12l9-9M7 15l-4 4M10 18l-3 3',
  late:'M6 3h12M6 21h12M8 3v4l4 5 4-5V3M8 21v-4l4-5 4 5v4M9 18h6',
  fortress:'M3 21V4h4v4h3V4h4v4h3V4h4v17ZM10 21v-6a2 2 0 0 1 4 0v6',
  accelerate:'M3 5l6 7-6 7M9 5l6 7-6 7M15 5l6 7-6 7',
  execute:'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16ZM12 2v6M22 12h-6M12 22v-6M2 12h6M11 12h2',
  survive:'M3 13h5l3-8 3 14 2-6h5M4 8l2-3h1M20 8l-2-3h-1M6 17l3 3M18 17l-2 2'
};
function card(pick,button,disabled){
  const inside='<i><svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="'+marks[pick.id]+'"/></svg></i>'+
    '<span><small>'+esc(pick.category)+'</small><strong>'+esc(pick.name)+'</strong><span>'+esc(pick.desc)+'</span></span>';
  const attrs=' class="perk325" data-category="'+esc(pick.category)+'"';
  return button?'<button type="button"'+attrs+' data-action="chooseLastPick" data-value="'+esc(pick.id)+'"'+(disabled?' disabled':'')+'>'+inside+'</button>':
    '<div'+attrs+'>'+inside+'</div>';
}

export function lastPickScreen({room,me,teacher,busy,locked}){
  const {selected,total}=room.lastPick;
  const banner='<h2>최강의 한 수</h2>';
  const tally='<div class="tally325"><strong>'+selected+' <span>/ '+total+'명</span></strong><progress value="'+selected+'" max="'+Math.max(1,total)+'" aria-label="선택 완료"></progress></div>';
  let body;
  if(teacher){
    body='<p>결선 증강 선택 중</p>'+tally+'<p>시간 종료 또는 마감 시 미선택자는 첫 카드 적용</p>';
  }else if(!me.lastPick){
    body='<p>출전 선수 선택 중</p>'+tally;
  }else{
    const {choices,chosenId}=me.lastPick;
    const chosen=lastPickById(chosenId);
    if(chosen){
      body='<p role="status">선택 완료 · 결선 모든 경기에 적용</p><div class="hand325 fixed325">'+card(chosen,false)+'</div>';
    }else{
      body='<p>한 장 선택 · 결선 내내 유지</p><div class="hand325">'+
        choices.map(lastPickById).filter(Boolean).map(p=>card(p,true,busy||locked||room.paused)).join('')+'</div>'+
        '<p class="foot325">선택 즉시 확정 · 시간 종료 시 첫 카드 적용</p>';
    }
  }
  return '<section class="last325">'+banner+body+'</section>';
}

export function perkLabel(id){
  const pick=lastPickById(id);
  return pick?'<em class="stars-perk" title="'+esc(pick.desc)+'">'+esc(pick.name)+'</em>':'';
}
