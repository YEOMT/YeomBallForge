import {SIGNATURE_CLASSES as classes,SIGNATURE_ARCHIVE,AUGMENT_LEVELS,signatureName} from './packages/content/signature-v3.js';
import {htmlEsc as esc,portrait,weightLine} from './ball-ui.js';
import {choiceInfo,passiveStage} from './signature-choice.js';

// Match-up notes describe observable conditions. The balls move automatically.
const notes={
  sig_pure_basic:'패시브 · 고유 공격 없음. Lv.20 초월 이후 상시 저지불가: 피해는 받지만 공격에 밀리거나 이동이 막히지 않음.',
  sig_golden_spin:'움직이며 회전을 모아 철구를 던져요. 벽에 튕긴 철구도 맞히면 상대의 궤도를 비틀어요.',
  sig_vampire:'송곳니가 닿을 때 입힌 피해의 일부를 회복해요. 상대가 예고 범위를 벗어나면 물 수 없어요.',
  gomu_pirate:'주먹이 뻗은 뒤 반동으로 돌아와요. 연타와 큰 주먹은 궤도가 정해진 뒤 옆으로 빠지는 상대에게 빗나가기 쉬워요.',
  muhahan:'진로에 놓인 청백색 선으로 끌어당겨요. 장막은 접근이나 투사체를 한 번 막으면 깨져요.',
  crimson:'벽을 여러 번 찍고 돌아오는 궤도에서 강해요. 돌진 전에 감속시키는 빌드가 연속 충돌을 줄여요.',
  frost:'빙벽으로 진로를 좁히거나 한겨울의 눈에서 냉기를 쌓아요. 먼 거리에서 쏘는 투사체는 본체가 느려져도 날아가요.',
  bolt:'한 줄을 따라 돌진하거나 직전 위치에 표적을 남겨요. 표식이 떨어지기 전에 방향을 바꾸는 이동기가 유리해요.',
  mace:'추의 회전 반경과 벽 사이에 상대를 가두면 강력해요. 회전 반경 밖에서도 닿는 광선에 빈틈이 있어요.',
  seed:'씨앗이 남은 자리에 덩굴과 꽃이 이어져요. 자리를 자주 바꾸는 상대에게는 개화가 빗나갈 수 있어요.',
  blade:'초승달이 돌아오거나 표식이 겹칠 때 연속으로 베어요. 궤도가 만들어진 뒤 빠져나오는 순간 이동에 약해요.',
  portal:'벽에 닿을 때 이동하거나 양쪽에 시간차로 문을 열어요. 출구 근처에 남는 장판은 피하기 어려워요.',
  summoner:'그림자가 따라오거나 여러 방향에서 협공해요. 포위망이 완성되기 전 빠르게 파고드는 상대가 위협적이에요.',
  crystal:'들어오는 탄을 되돌리거나 여러 방향으로 파편을 날려요. 성채의 첫 반사가 끝나면 후속 공격이 통하기 쉬워요.',
  beam:'조준이 끝난 직선을 강하게 관통해요. 발사 직전에 옆으로 이동하는 상대에게 빗나갈 수 있어요.',
  cue_master:'흰 공이 다른 벽을 연달아 맞히면 강해져요. 쿠션 전에 궤도를 흔드는 밀기와 끌기가 변수를 만들어요.',
  scrap_mech:'분리된 장갑이 공격하고 회수할 때 방어 기회가 생겨요. 부품과 멀어지는 방향으로 밀리면 수리가 늦어져요.',
  prism:'빛을 나누거나 한 곳에 겹쳐요. 광선이 모인 지점을 빠르게 벗어나는 상대에게 집중 공격이 빗나가요.',
  gravity:'금빛 궤도에 감아 검은 핵에서 터뜨려요. 반발은 궤도를 따라 벽 쪽으로 비껴 나가요.',
  hourglass:'기록한 위치와 경로를 다시 사용해요. 같은 자리에 오래 남는 장판은 귀환 뒤에도 위험해요.'
};

// Resolve discovery before creating markup. An anonymous gallery has no
// participant and never receives the session's private list of discoveries.
const stages=[2,5,10,16,20];
function catalog(discovered){
  const approved=new Set(discovered);
  return Object.values(classes).map(c=>c.hidden&&!approved.has(c.id)
    ?{id:c.id,hidden:true,locked:true,name:c.n[0]}
    :{id:c.id,hidden:c.hidden,name:c.n[0],profile:c});
}
const unknown='<span class="sg-mystery" aria-label="미발견">???</span>';
function cards(rows,level){
  return rows.map(row=>{
    const image=row.locked?unknown:portrait({classId:row.id,level:level-1},'art-card');
    const caption=row.locked?'???':'Lv.'+level+' · '+esc(signatureName(row.id,level-1));
    return `<button type="button" class="sg-card${row.locked?' is-secret':''}" data-guide-job="${row.id}"
      style="--accent:${row.locked?'#818da5':row.profile.c}">${image}
      <span>${esc(row.name)}<small>${caption}</small></span></button>`;
  }).join('');
}
function detail(row,n){
  if(!row||row.locked)return unknown+'<strong>'+esc(row?.name||'???')+'</strong>'+
    '<p>기술 ??? · 능력 ??? · 각성 ??? · 초월 ???</p>';
  const c=row.profile;
  const lines=Array.from(n===16?'ab':'abc',d=>choiceInfo(c,n,d));
  const trail=stages.map(lv=>'<span><small>Lv.'+lv+'</small>'+esc(signatureName(row.id,lv-1))+'</span>').join('');
  return '<div>'+portrait({classId:row.id,level:n-1})+'<div><b>'+esc(signatureName(row.id,n-1))+
    '</b>'+weightLine({classId:row.id,level:n-1})+'<p>'+esc(notes[row.id]??c.intro??c.desc)+'</p></div></div>'+
    '<small>Lv.21 · 체력 +2.5% / 공격력 +1.5% &nbsp; Lv.22 · 체력 +5% / 공격력 +3% (Lv.20 기준)</small><div class="sg-evolution">'+trail+'</div><ol>'+lines.map(({name,description,trigger},i)=>
      '<li><b>'+'ABC'[i]+' · '+esc(name)+'</b><p>'+esc(trigger)+' · '+esc(description)+'</p></li>').join('')+'</ol>';
}

function archive(){
  const {id,n}=SIGNATURE_ARCHIVE.sig_bomb;
  return `<details class="sig-guide sg-archive"><summary>퇴역 기록 · ${esc(n[0])}</summary>
    <div class="sg-info"><div>${[2,16,20].map(lv=>portrait({classId:id,level:lv-1})).join('')}</div></div>
    <p>이전 경기의 모습이에요. 새 경기에서는 기본볼을 선택할 수 있어요.</p></details>`;
}

function stageLabel(n,id){
  const name=id==='sig_pure_basic'?passiveStage(n):({9:'새 기술',15:'연계 완성',16:'영역 각성',20:'초월'}[n]||'증강');
  return 'Lv.'+n+' '+name;
}

export function guideMarkup(discovered=[]){
  const rows=catalog(discovered);
  const jobs=rows.map(c=>'<option value="'+c.id+'">'+(c.hidden?'히든 · ':'')+esc(c.name)+'</option>');
  const levels=[...AUGMENT_LEVELS,16].sort((a,b)=>a-b).map(n=>
    '<option value="'+n+'"'+(n===16?' selected':'')+ '>'+stageLabel(n)+'</option>');
  return `<section class="art-shelf">
    <div class="art-toolbar"><div role="group" aria-label="이미지 크기">${[32,40,48,64].map(n=>
      '<button type="button" data-size="'+n+'" aria-pressed="'+(n===64)+'">'+n+' px</button>').join('')}</div>
      <button type="button" data-paper aria-pressed="false">밝은 배경</button></div>
    <div class="art-stage" role="group" aria-label="진화 단계">${stages.map(n=>
      '<button type="button" data-stage="'+n+'" aria-pressed="'+(n===2)+'">Lv.'+n+'</button>').join('')}</div>
    <details class="sig-guide"><summary>전투 도감 · 기술과 상성</summary>
      <div class="sg-pick"><select aria-label="도감 직업">${jobs.join('')}</select>
      <select aria-label="도감 단계">${levels.join('')}</select></div><div class="sg-info" aria-live="polite"></div></details>
    <h3>일반 <small>${rows.filter(r=>!r.hidden).length}</small></h3><div class="art-grid">${cards(rows.filter(r=>!r.hidden),2)}</div>
    <h3>히든 <small>발견 ${rows.filter(r=>r.hidden&&!r.locked).length} / ${rows.filter(r=>r.hidden).length}</small></h3>
    <div class="art-grid art-rare">${cards(rows.filter(r=>r.hidden),2)}</div>
    ${archive()}
  </section>`;
}
export function bindGuide(root,discovered=[]){
  const rows=catalog(discovered),shelf=root.querySelector('.art-shelf');
  const guide=shelf.querySelector('.sig-guide');
  const [job,level]=guide.querySelectorAll('select');
  const render=()=>{
    const row=rows.find(c=>c.id===job.value);
    const panel=guide.querySelector('.sg-info');
    panel.style.setProperty('--job',row?.profile?.c||'#818da5');
    level.disabled=!row||row.locked;
    for(const option of level.options)option.textContent=stageLabel(Number(option.value),row?.id);
    panel.classList.toggle('is-secret',level.disabled);
    panel.innerHTML=detail(row,Number(level.value));
  };
  guide.ontoggle=()=>{if(guide.open)render();};
  job.onchange=level.onchange=render;
  shelf.onclick=e=>{
    const button=e.target.closest('button');
    if(!button||!shelf.contains(button))return;
    const {guideJob,stage,size}=button.dataset;
    if(guideJob){
      job.value=guideJob;
      guide.open=true;render();
      job.focus({preventScroll:true});guide.scrollIntoView({block:'start'});
      return;
    }
    if(stage||size){
      for(const b of button.parentElement.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===button));
      if(size)shelf.style.setProperty('--diameter',size+'px');
      if(stage)for(const grid of shelf.querySelectorAll('.art-grid')){
        grid.innerHTML=cards(rows.filter(r=>r.hidden===grid.classList.contains('art-rare')),Number(stage));
      }
    }else if(button.hasAttribute('data-paper')){
      button.setAttribute('aria-pressed',String(shelf.classList.toggle('paper')));
    }
  };
}
