import {SIGNATURE_CLASSES as classes,SIGNATURE_ARCHIVE} from './packages/content/signature-v3.js';
import {htmlEsc as esc,portrait} from './ball-ui.js';

import {catalog as display} from './ball-catalog.js';
import {ELEMENTS} from './packages/content/classes.js';
import {signatureElement} from './packages/content/economy.js';

const names={fire:'불',water:'물',lightning:'번개',earth:'대지',nature:'자연',wind:'바람',light:'빛',machine:'기계',neutral:'무속성'};
const elementLabel=id=>ELEMENTS[id].icon+' '+names[id];
const stages=[[2,'기본'],[16,'각성'],[20,'초월']];
const unknown='<span class="sg-mystery" aria-label="미발견">???</span>';
function catalog(discovered){
  const known=new Set(discovered);
  return Object.keys(display).map(id=>classes[id]).map(c=>c.hidden&&!known.has(c.id)?{hidden:true}:c);
}
function face(c,level,compare=false){
  const ball={classId:c.id,level:level-1};
  const mobile=portrait(ball,'art-card');
  const art=compare&&c.id==='sig_siege'?
    '<span>'+mobile+'<small>기동형</small></span><span class="sg-deployed" aria-label="공성볼 전개형">'+
    portrait({...ball,four:{form:'deployed'}},'art-card')+'<small>전개형</small></span>':mobile;
  return art+
    '<span>'+esc(c.n[0])+'<small>'+esc(elementLabel(signatureElement(c.id))+' · '+display[c.id].style)+'</small><small>'+esc(display[c.id].intro)+'</small></span>';
}
function cards(rows,level){
  return rows.map(c=>c.id?
    '<button type="button" class="sg-card" data-guide-job="'+c.id+'" style="--accent:'+c.c+'">'+face(c,level)+'</button>':
    '<button type="button" class="sg-card is-secret" data-guide-job="?" disabled>'+unknown+'<span>???<small>???</small></span></button>'
  ).join('');
}
function archive(){
  const {id,n}=SIGNATURE_ARCHIVE.sig_bomb;
  return `<details class="sig-guide sg-archive"><summary>퇴역 기록 · ${esc(n[0])}</summary>
    <div class="sg-info"><div>${[2,16,20].map(lv=>portrait({classId:id,level:lv-1})).join('')}</div></div>
    <p>이전 경기에서 사용하던 폭탄볼의 모습이에요.</p></details>`;
}

function filterGroup(key,labels,label){
  return '<div class="sg-filters" role="group" aria-label="'+label+'">'+Object.entries(labels).map(([id,text])=>
    '<button type="button" data-'+key+'="'+id+'" aria-pressed="'+(id==='all')+'">'+text+'</button>').join('')+'</div>';
}
function listing(rows,level,element,rarity,lobby){
  // Unknown entries carry no identity. Never infer their type through counts.
  const visible=rows.filter(c=>element==='all'||c.id&&signatureElement(c.id)===element);
  const normal=visible.filter(c=>!c.hidden),rare=visible.filter(c=>c.hidden);
  const e=ELEMENTS[element];
  const hint=e?elementLabel(element)+(e.strong?' · '+names[e.strong]+'에 강함 / '+names[e.weak]+'에 약함':' · 유리하거나 불리한 속성 없음'):'';
  const groups=[];
  if(rarity!=='hidden'&&normal.length)groups.push('<h3>일반 <small>'+normal.length+'</small></h3><div class="art-grid">'+cards(normal,level)+'</div>');
  if(rarity!=='normal'&&rare.length)groups.push('<h3>히든 <small>발견 '+rare.filter(c=>c.id).length+
    (element==='all'?' / '+rare.length:'')+'</small></h3><div class="art-grid art-rare">'+cards(rare,level)+'</div>');
  return (hint?'<p class="sg-hint">'+hint+'</p>':'')+(groups.join('')||'<p>발견한 공이 없습니다.</p>')+
    (lobby&&element==='all'&&rarity==='all'?archive():'');
}
export function guideMarkup(discovered){
  return `<section class="art-shelf">
    ${filterGroup('element',{all:'전체',...Object.fromEntries(Object.keys(names).map(id=>[id,elementLabel(id)]))},'속성')}
    ${filterGroup('rarity',{all:'모두',normal:'일반',hidden:'히든'},'종류')}
    <div class="art-stage" role="group" aria-label="외형">${stages.map(([n,title])=>
      '<button type="button" data-stage="'+n+'" aria-pressed="'+(n===2)+'">'+title+'</button>').join('')}</div>
    <div class="sg-zoom" hidden>
      <div aria-live="polite"></div>
      <button type="button" data-shrink>확대 닫기</button>
    </div>
    <div data-shelf-list>${listing(catalog(discovered),2,'all','all',discovered===undefined)}</div>
  </section>`;
}
export function bindGuide(root,discovered){
  const shelf=root.querySelector('.art-shelf'),rows=catalog(discovered);
  const zoom=shelf.querySelector('.sg-zoom'),list=shelf.querySelector('[data-shelf-list]');
  let level=2,current,element='all',rarity='all';
  const show=()=>{zoom.firstElementChild.innerHTML=face(current,level,true);};
  const close=()=>{
    const opener=list.querySelector('[data-guide-job="'+current.id+'"]');
    current=null;zoom.hidden=true;zoom.firstElementChild.replaceChildren();list.hidden=false;
    opener.focus();opener.scrollIntoView({block:'nearest'});
  };
  shelf.onkeydown=e=>{
    if(e.key==='Escape'&&current){e.preventDefault();close();}
  };
  shelf.onclick=e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled||!shelf.contains(b))return;
    if(b.hasAttribute('data-shrink')){if(current)close();return;}
    const key=b.dataset.element?'element':b.dataset.rarity?'rarity':null;
    if(key){
      if(current)close();
      if(key==='element')element=b.dataset.element;
      else rarity=b.dataset.rarity;
      for(const el of shelf.querySelectorAll('[data-'+key+']'))el.setAttribute('aria-pressed',String(el===b));
      list.innerHTML=listing(rows,level,element,rarity,discovered===undefined);
      return;
    }
    if(b.dataset.stage){
      level=Number(b.dataset.stage);
      for(const el of shelf.querySelectorAll('[data-stage]'))el.setAttribute('aria-pressed',String(el===b));
      list.innerHTML=listing(rows,level,element,rarity,discovered===undefined);
      if(current)show();
      return;
    }
    const row=rows.find(c=>c.id&&c.id===b.dataset.guideJob);
    if(!row)return;
    current=row;list.hidden=true;zoom.hidden=false;show();
    zoom.querySelector('button').focus({preventScroll:true});
    shelf.scrollIntoView({block:'start'});
  };
}
