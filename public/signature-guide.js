import {playSkill,skillCanvas} from './skill-demo324.js';
import {MOMENTS324} from './packages/content/moments324.js';
import {SIGNATURE_CLASSES as classes,SIGNATURE_ARCHIVE} from './packages/content/signature-v3.js';
import {SIGNATURE_CATALOG_ORDER,SIGNATURE_CYCLES,SIGNATURE_ELEMENT_NAMES as names,
  signatureElement} from './packages/content/signature-elements.js';
import {htmlEsc as esc,portrait,affinitySummary,affinityLines} from './ball-ui.js';
import {catalog,visibleCatalog} from './ball-catalog.js';

const stages=[[2,'기본'],[16,'각성'],[20,'초월']];
const unknown='<span class="sg-mystery" aria-label="미발견">???</span>';
const discovery=known=>visibleCatalog(classes,SIGNATURE_CATALOG_ORDER,known);
function face(c,level,detail=false){
  const ball={classId:c.id,level:level-1};
  const mobile=portrait(ball,'art-card'),info=catalog[c.id];
  const art=detail&&c.id==='sig_siege'?
    '<span>'+mobile+'<small>기동형</small></span><span class="sg-deployed" aria-label="공성볼 전개형">'+
    portrait({...ball,four:{form:'deployed'}},'art-card')+'<small>전개형</small></span>':mobile;
  const element=signatureElement(c.id);
  const affinity=detail?`<details class="sg-affinity" data-kind="${element}">
      <summary>${names[element]} · ${affinitySummary(element)}</summary>
      ${affinityLines(element)}
    </details>`:'';
  return art+`<span>${esc(c.n[0])}<small>${esc(info.style)}</small>${detail?'<small>'+esc(info.intro)+'</small>':''}${affinity}</span>`;
}
function cards(rows,level){
  return rows.map(c=>c.id?
    `<button type="button" class="sg-card${c.hidden?' sg-found':''}" data-guide-job="${c.id}" style="--accent:${c.c}" title="${esc(catalog[c.id].intro)}">${face(c,level)}</button>`:
    '<button type="button" class="sg-card is-secret" data-guide-job="?" disabled>'+unknown+'<span>???</span></button>'
  ).join('');
}
function archive(){
  const {id,n}=SIGNATURE_ARCHIVE.sig_bomb;
  return `<details class="sig-guide sg-archive"><summary>퇴역 기록 · ${esc(n[0])}</summary>
    <div class="sg-info"><div>${[2,16,20].map(lv=>portrait({classId:id,level:lv-1})).join('')}</div></div>
    <p>이전 경기에서 사용하던 폭탄볼의 모습이에요.</p></details>`;
}


function filter(key,id,text,selected=false){
  return `<button type="button" data-${key}="${id}" aria-pressed="${selected}">${text}</button>`;
}
function cycles(){
  return SIGNATURE_CYCLES.map(line=>'<div class="sg-cycle">'+[...line,line[0]]
    .map(id=>filter('element',id,names[id])).join('<span aria-hidden="true">→</span>')+'</div>').join('');
}
function listing(rows,level,element,rarity,lobby,query=''){
  const entries=rows.filter(c=>rarity==='all'||c.hidden===(rarity==='hidden'));
  const groups=[];
  // Anonymous placeholders never participate in element grouping or filtering.
  const known=entries.filter(c=>c.id&&(!query||c.n[0].includes(query)||catalog[c.id].alias?.includes(query)));
  const basic=known.find(c=>c.id==='sig_pure_basic');
  if(basic&&element==='all'){
    groups.push(`<div class="art-grid sg-basic">${cards([basic],level)}<span>무속성 · 상성 없음</span></div>`);
  }
  for(const key of Object.keys(names)){
    if(element!=='all'&&key!==element)continue;
    const members=known.filter(c=>(element!=='all'||c!==basic)&&signatureElement(c.id)===key);
    if(!members.length)continue;
    groups.push(`<section class="sg-group" data-kind="${key}">
      <h3>${names[key]}<span>${affinitySummary(key)}</span></h3>
      <div class="art-grid">${cards(members,level)}</div>
    </section>`);
  }
  if(!query&&element==='all'&&rarity!=='normal'){
    const hidden=entries.filter(c=>c.hidden),locked=hidden.filter(c=>!c.id);
    groups.push(`<section class="sg-group sg-locked">
      <h3>히든 <span>발견 ${hidden.length-locked.length} / ${hidden.length}</span></h3>
      ${locked.length?'<div class="art-grid">'+cards(locked,level)+'</div>':''}
    </section>`);
  }
  return (groups.join('')||'<p>발견한 공이 없습니다.</p>')+(!query&&lobby&&element==='all'&&rarity==='all'?archive():'');
}
export function guideMarkup(discovered){
  return `<section class="art-shelf">
    <div class="sg-cycle-panel" role="group" aria-label="속성">
      <div class="sg-rule"><strong>바로 다음 속성에 <b>데미지 +6%</b></strong>
        ${filter('element','all','전체',true)}${filter('element','neutral','무속성')}</div>
      <div class="sg-cycles">${cycles()}</div>
    </div>
    <input class="sg-search" type="search" aria-label="공 이름 검색" placeholder="공 이름 검색" maxlength="30">
    <div class="sg-controls">
      <div class="sg-filters" role="group" aria-label="종류">
        ${filter('rarity','all','모두',true)}${filter('rarity','normal','일반')}${filter('rarity','hidden','히든')}
      </div>
      <div class="art-stage" role="group" aria-label="외형">${stages.map(([n,title])=>filter('stage',n,title,n===2)).join('')}</div>
    </div>
    <div class="sg-zoom" hidden>
      <div aria-live="polite"></div>
      <section class="sg-skill" hidden>
        <p></p>
        ${skillCanvas}
      </section>
      <section class="sg-skill-tools"><button type="button" class="skill-replay" data-skill>기술 보기</button>
        <button type="button" data-shrink>확대 닫기</button></section>
    </div>
    <div data-shelf-list>${listing(discovery(discovered),2,'all','all',discovered===undefined)}</div>
  </section>`;
}
export function bindGuide(root,discovered){
  const shelf=root.querySelector('.art-shelf'),rows=discovery(discovered);
  const zoom=shelf.querySelector('.sg-zoom'),list=shelf.querySelector('[data-shelf-list]');
  let level=2,current,element='all',rarity='all',query='';
  const show=()=>{
    const open=zoom.querySelector('details')?.open;
    zoom.firstElementChild.innerHTML=face(current,level,true);
    if(open)zoom.querySelector('details').open=true;
  };
  function close(restore){
    zoom.querySelector('.sg-skill').hidden=true;
    zoom.querySelector('[data-skill]').textContent='기술 보기';
    const opener=list.querySelector('[data-guide-job="'+current.id+'"]');
    current=null;zoom.hidden=true;zoom.firstElementChild.replaceChildren();list.hidden=false;
    if(restore){opener.focus({preventScroll:true});opener.scrollIntoView({block:'nearest'});}
  }
  const update=()=>{list.innerHTML=listing(rows,level,element,rarity,discovered===undefined,query);};
  shelf.oninput=e=>{
    if(!e.target.matches('.sg-search'))return;
    if(current)close(false);
    query=e.target.value.trim();update();
  };
  shelf.onkeydown=e=>{
    if(e.key==='Escape'&&current){e.preventDefault();close(true);}
  };
  shelf.onclick=e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled||!shelf.contains(b))return;
    if(b.hasAttribute('data-skill')&&current){
      const panel=zoom.querySelector('.sg-skill');
      panel.hidden=false;panel.querySelector('p').textContent=MOMENTS324[current.id].preview;
      b.textContent='다시 보기';
      playSkill(panel.querySelector('canvas'),current.id);
      b.scrollIntoView({block:'nearest'});
      return;
    }
    if(b.hasAttribute('data-shrink')){if(current)close(true);return;}
    const key=b.dataset.element?'element':b.dataset.rarity?'rarity':b.dataset.stage?'stage':null;
    if(key){
      if(current&&key!=='stage')close(false);
      if(key==='element')element=b.dataset.element;
      if(key==='rarity')rarity=b.dataset.rarity;
      if(key==='stage')level=Number(b.dataset.stage);
      for(const el of shelf.querySelectorAll('[data-'+key+']'))
        el.setAttribute('aria-pressed',String(el.dataset[key]===b.dataset[key]));
      update();
      if(current)show();
      return;
    }
    const row=rows.find(c=>c.id&&c.id===b.dataset.guideJob);
    if(!row)return;
    current=row;list.hidden=true;zoom.hidden=false;show();
    zoom.querySelector('summary').focus({preventScroll:true});
    zoom.scrollIntoView({block:'nearest'});
  };
}
