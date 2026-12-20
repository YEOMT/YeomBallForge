import {SIGNATURE_CLASSES as classes,SIGNATURE_ARCHIVE} from './packages/content/signature-v3.js';
import {htmlEsc as esc,portrait} from './ball-ui.js';

const concepts={
  crimson:'벽을 타고 불길을 두르는 불꽃 돌격수',
  frost:'차가운 얼음벽으로 길을 좁히는 수비수',
  bolt:'번개처럼 내달려 한 줄을 가르는 돌격수',
  mace:'묵직한 쇠추를 휘둘러 빈틈을 노리는 투사',
  seed:'씨앗에서 덩굴과 꽃을 피워 길을 막는 정원사',
  blade:'되돌아오는 초승달로 연이어 베는 검사',
  portal:'차원문을 넘나들며 허를 찌르는 여행자',
  summoner:'작은 혼령을 불러 함께 싸우는 소환사',
  crystal:'수정으로 공격을 튕겨 내고 파편을 흩뿌리는 수호자',
  beam:'일직선으로 모은 파동을 쏘는 저격수',
  cue_master:'흰 공을 벽에 튕겨 빈틈을 노리는 묘기꾼',
  scrap_mech:'장갑을 분리해 싸우고 회수하는 기계 전사',
  sig_brawler:'몸이 맞닿는 순간 연속 주먹을 터뜨리는 격투가',
  sig_taichi:'음과 양의 흐름을 모아 되받아치는 무술가',
  sig_rail:'벽을 질주하다 궤도를 꺾어 돌진하는 충각형 볼',
  sig_twin_shadow:'분신으로 공격을 막고 합체로 반격하는 쌍둥이',
  sig_daldong:'열네 가지 재료를 모아 상대를 마지막 재료로 삼는 요리사',
  sig_shooter:'조준경에 들어온 상대를 노리는 명사수',
  sig_potential:'떨어져 있을수록 빨리 충전하고, 완충하면 번개를 방전해요.',
  sig_meteor:'뜨겁게 가속하며 앞에서는 들이받고 뒤에서는 불꽃 꼬리로 공격해요.',
  sig_daesong:'상대를 쫓아가 방향을 잡고 빠른 잽과 묵직한 정권을 날려요.',
  sig_slot:'세 릴을 돌려 같은 그림이 맞으면 회복하거나 특별한 힘을 얻어요.',
  sig_golden:'상대를 골대로 튕겨 넣어 세 골을 넣으면 체력과 관계없이 이겨요.',
  sig_fencing:'번갈아 열리는 금빛 급소를 찌르는 검사',
  sig_eclosion:'고치에서 깨어나 날개로 스쳐 베는 나비',
  sig_polarity:'주먹과 별을 번갈아 막고 역습하는 수호자',
  sig_paint:'벽에 칠한 무늬와 도장을 맞추는 화가',
  sig_rebound:'벽에서 튕길수록 빨라지고 강해지는 돌격수',
  sig_pure_basic:'단단한 몸으로 정면 승부를 거는 힘의 달인',
  prism:'빛을 흩고 모아 상대를 압박하는 굴절형 볼',
  gravity:'검은 핵으로 상대의 궤도를 휘게 하는 중력술사',
  hourglass:'지나온 길을 되감아 다시 덮치는 시간 여행자',
  gomu_pirate:'길게 늘어나는 주먹과 반동으로 싸우는 해적',
  muhahan:'공간을 당기고 밀어 거리를 바꾸는 조율사',
  sig_one_punch:'정면에 온 힘을 실어 한 방을 노리는 승부사',
  sig_balloon:'부풀었다 튕겨 나가며 반격하는 탄성형 볼',
  sig_warlord:'상대를 붙잡아 내리꽂는 힘의 투사',
  sig_golden_spin:'회전을 모은 철구로 궤도를 비트는 투척수',
  sig_vampire:'송곳니로 상대를 물어 생명력을 되찾는 흡혈형 볼',
  sig_bomb_reborn:'맞부딪친 상대에게 시한폭탄을 붙이는 폭파 전문가',
  sig_current:'밀려갔다 돌아오는 파도로 두 번 노리는 파도꾼',
  sig_dice:'주사위 눈에 따라 공격이 달라지는 승부사',
  sig_mason:'벽을 세워 공과 투사체를 튕겨 내는 연성술사',
  sig_pendulum:'천장에 매달려 큰 호를 그리며 내리치는 시계추',
  sig_sporearmor:'공격을 받아 내고 독구름을 퍼뜨리는 포자 갑옷'
};
const stages=[[2,'기본'],[16,'각성'],[20,'초월']];
const unknown='<span class="sg-mystery" aria-label="미발견">???</span>';
function catalog(discovered){
  const known=new Set(discovered);
  return Object.values(classes).map(c=>c.hidden&&!known.has(c.id)?{hidden:true}:c);
}
function face(c,level){
  return portrait({classId:c.id,level:level-1},'art-card')+
    '<span>'+esc(c.n[0])+'<small>'+esc(concepts[c.id])+'</small></span>';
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

// The lobby has no discovery state. Retired artwork stays in its own archive there.
export function guideMarkup(discovered){
  const rows=catalog(discovered),normal=rows.filter(c=>!c.hidden),rare=rows.filter(c=>c.hidden);
  return `<section class="art-shelf">
    <div class="art-stage" role="group" aria-label="외형">${stages.map(([n,title])=>
      '<button type="button" data-stage="'+n+'" aria-pressed="'+(n===2)+'">'+title+'</button>').join('')}</div>
    <div class="sg-zoom" hidden>
      <div aria-live="polite"></div>
      <button type="button" data-shrink>확대 닫기</button>
    </div>
    <div data-shelf-list>
      <h3>일반 <small>${normal.length}</small></h3><div class="art-grid">${cards(normal,2)}</div>
      <h3>히든 <small>발견 ${rare.filter(c=>c.id).length} / ${rare.length}</small></h3>
      <div class="art-grid art-rare">${cards(rare,2)}</div>
      ${discovered===undefined?archive():''}
    </div>
  </section>`;
}
export function bindGuide(root,discovered){
  const shelf=root.querySelector('.art-shelf'),rows=catalog(discovered);
  const zoom=shelf.querySelector('.sg-zoom'),list=shelf.querySelector('[data-shelf-list]');
  let level=2,current;
  const show=()=>{zoom.firstElementChild.innerHTML=face(current,level);};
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
    if(b.dataset.stage){
      level=Number(b.dataset.stage);
      for(const el of shelf.querySelectorAll('[data-stage]'))el.setAttribute('aria-pressed',String(el===b));
      for(const grid of list.querySelectorAll('.art-grid')){
        grid.innerHTML=cards(rows.filter(c=>!!c.hidden===grid.classList.contains('art-rare')),level);
      }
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
