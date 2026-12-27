import {scenes,choosePoster,stepPoster,backdrop} from './assets/ui/opening324/manifest.js';
import {SIGNATURE_CLASSES as classes} from './packages/content/signature-v3.js';
import {signatureElement,SIGNATURE_ELEMENT_NAMES as elements} from './packages/content/signature-elements.js';
import {MOMENTS324} from './packages/content/moments324.js';
import {resolveBallVisual} from './visual-assets.js';
import {htmlEsc as esc} from './ball-ui.js';
import {playSkill,skillCanvas} from './skill-demo324.js';

// Centers are percentages of the 4:3 safe area. Hit boxes follow the face,
// not the variable transparent padding around each class's artwork.
const leads=[[32,52,31,-10],[68,47,31,10]];
const eight=[...leads,[50,15,15,6],[16,17,17,-9],[83,14,15,11],[85,81,16,12],[25,86,15,-13],[55,83,17,7]];
const six=[...leads,[43,15,17,7],[12,21,17,-9],[85,16,17,9],[57,82,19,-6]];
const regular=scenes.filter(s=>s.cast.length);

function actor(id,index,layout,large){
  const [x,y,width,rotate]=layout[index],main=index<2;
  const v=resolveBallVisual({classId:id,level:1}),card=main&&large;
  const name=classes[id].n[0];
  const style=`left:${x}%;top:${y}%;width:${width}%;--tilt:${rotate}deg;--accent:${v.accent};--offset:${-index*.61}s;--image:${100/(v.bodyDiameter||.82)}%`;
  return `<button class="star-actor" data-star="${id}" aria-label="${esc(name)} 기술 보기" style="${style}">
    <img data-ball-fallback="${id}" data-ball-stage="${v.stage}" data-ball-kind="${card?'card':'icon'}"
      alt="" decoding="async" fetchpriority="${main?'high':'auto'}" src="${esc(card?v.cardUrl:v.iconUrl)}">
    <b>${esc(name)}</b>
  </button>`;
}

export function createOpening(home,preferences,openGuide){
  const root=home.querySelector('[data-opening]'),stage=root.querySelector('.star-scene');
  const cast=root.querySelector('.star-cast'),preview=root.querySelector('.star-preview');
  const backdropLayer=root.querySelector('.star-backdrop');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const inactive=()=>home.hidden||document.hidden||!!document.querySelector('dialog[open]');
  let scene,opener,stop;

  function closePreview(focus=true){
    if(!opener)return;
    stop?.();
    preview.hidden=true;preview.replaceChildren();
    cast.hidden=false;
    if(focus)opener.focus({preventScroll:true});
    opener=null;
  }
  function showPreview(button){
    const id=button.dataset.star;
    const name=classes[id].n[0],element=elements[signatureElement(id)];
    opener=button;
    cast.hidden=true;
    preview.innerHTML=`<div role="status"><strong>${esc(name)}</strong><span>${esc(element)}</span>
      <p>${esc(MOMENTS324[id].preview)}</p></div>${skillCanvas}
      <div class="star-tools"><button data-replay-skill>다시 보기</button><button data-detail>볼 도감</button><button data-close-skill>닫기</button></div>`;
    preview.hidden=false;
    const replay=preview.querySelector('[data-replay-skill]');
    const play=()=>{
      stop?.();
      replay.hidden=root.classList.contains('still');
      stop=playSkill(preview.querySelector('canvas'),id,{image:button.querySelector('img')});
    };
    preview.querySelector('[data-close-skill]').onclick=()=>closePreview();
    preview.querySelector('[data-detail]').onclick=()=>{
      closePreview();openGuide(id);
    };
    replay.onclick=play;
    play();
    preview.querySelector('[data-close-skill]').focus({preventScroll:true});
  }
  function render(){
    const secret=!scene.cast.length;
    root.dataset.poster=scene.id;
    root.classList.toggle('secret',secret);
    const size=stage.getBoundingClientRect().width;
    const image=new Image();
    image.alt='';image.decoding='async';image.fetchPriority='high';
    image.onerror=()=>image.remove();
    image.src=backdrop(scene,size,window.devicePixelRatio);
    backdropLayer.replaceChildren(image);
    const layout=scene.cast.length===8?eight:six;
    cast.innerHTML=scene.cast.map((id,i)=>actor(id,i,layout,size>450)).join('');
    root.querySelector('[data-scene-title]').textContent=scene.title;
    root.querySelector('.star-dots').innerHTML=secret?'<i class="rare"></i>':
      regular.map(p=>'<i'+(p===scene?' class="current"':'')+'></i>').join('');
    home.querySelector('[data-poster-hint]').textContent=secret?'화살표로 다음 포스터를 확인하세요.':'공을 눌러 기술을 확인하세요.';
  }
  function activate(){
    const prefs=preferences();
    const still=!!(prefs.low||prefs.reduced||reduce.matches);
    root.classList.toggle('still',still);
    root.classList.toggle('paused',inactive());
    if(opener){
      preview.querySelector('[data-replay-skill]').hidden=still;
      if(still||inactive())stop?.();
    }
    if(inactive()||scene)return;
    // The one presentation draw has no reference to a match or its seed.
    const draw=globalThis.crypto?.getRandomValues?.(new Uint32Array(1))[0]??0;
    scene=choosePoster(draw*100/2**32);
    render();
  }
  function change(step){
    if(!scene||inactive())return;
    const moveFocus=cast.contains(document.activeElement)||preview.contains(document.activeElement);
    closePreview(false);
    scene=stepPoster(scene,step);
    render();
    if(moveFocus)root.querySelector('[data-step="'+step+'"]').focus({preventScroll:true});
  }
  root.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>change(Number(b.dataset.step)));
  cast.onclick=e=>{
    const button=e.target.closest('[data-star]');
    if(button)showPreview(button);
  };
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.altKey||e.metaKey||e.ctrlKey||e.isComposing||inactive()||
       e.target.closest('input,textarea,select,[contenteditable]'))return;
    if(e.key==='Escape'&&opener){e.preventDefault();closePreview();return;}
    if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
    e.preventDefault();
    change(e.key==='ArrowRight'?1:-1);
  });
  window.addEventListener('forge-settings',activate);
  reduce.addEventListener('change',activate);
  document.addEventListener('visibilitychange',activate);
  const observer=new MutationObserver(activate);
  observer.observe(home,{attributes:true,attributeFilter:['hidden']});
  observer.observe(document.querySelector('#overlay'),{attributes:true,attributeFilter:['open']});
  return {activate};
}
