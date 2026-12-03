import {ArenaView,drawEmblem} from './arena.js';
import {createDemoArena} from './packages/sim/demo.js';
import {stepArena,arenaSnapshot} from './packages/sim/arena.js';
import {getBall} from './packages/content/balls.js';
import {fillIcons} from './icons.js';
const activeTours=new WeakMap();

export function openLobbyTour(dialog, options={}){
  activeTours.get(dialog)?.();
  const before=document.activeElement;
  dialog.innerHTML='<section class="sf-modal sf-lobby-demo"><h2>문제 → 강화 → 자동 대결</h2><p data-tour-caption role="status">정답을 맞히면 강화권 +2</p><div class="tour-scenes'+(options.reduced?' tour-static':'')+'"><section data-tour-scene="quiz"><h3>① 정답! 강화권 +2</h3><div class="tour-tickets" aria-label="시연 지갑 10장에서 12장"><b>10장</b><span><i data-icon="book"></i>+1</span><span><i data-icon="book"></i>+1</span><strong>12장</strong></div></section><section data-tour-scene="forge" hidden><h3>② 연습 강화 성공 · Lv.2 → Lv.3</h3><div class="tour-forge"><figure><canvas data-tour-before width="240" height="220" aria-label="강화 전 Lv.2 기본 공"></canvas><figcaption>Lv.2 기본 공</figcaption></figure><b aria-hidden="true">→</b><figure><canvas data-tour-after width="240" height="220" aria-label="강화 성공 뒤 선택한 Lv.3 철퇴 공"></canvas><figcaption>Lv.3 철퇴 공 선택</figcaption></figure></div></section><section data-tour-scene="battle" hidden><h3>③ 내가 고른 공의 자동 대결</h3><canvas data-tour-battle width="960" height="640" aria-label="지갑을 바꾸지 않는 무음 연습 전투"></canvas></section></div><p class="sf-note">성공 장면 예시 · 내 강화권과 공은 그대로예요.</p><form method="dialog"><button class="sf-button">닫기</button></form></section>';
  if(!dialog.open)dialog.showModal();fillIcons(dialog);
  const ball=getBall('common-18-mace'),build={id:'tour',name:'나의 공',ballId:ball.id,classId:ball.classId,level:2,path:ball.path,element:ball.element};
  function drawForge(){drawEmblem(dialog.querySelector('[data-tour-before]'),{ballId:'core-19',classId:'basic',level:1});drawEmblem(dialog.querySelector('[data-tour-after]'),build);}
  const arena=createDemoArena(build),canvas=dialog.querySelector('[data-tour-battle]'),caption=dialog.querySelector('[data-tour-caption]'),scenes=[...dialog.querySelectorAll('[data-tour-scene]')];
  const view=new ArenaView(canvas,{...options,sound:false,music:false,shake:false}),start=performance.now();
  let frame,done=false,stage=-1;
  function end(){if(done)return;done=true;cancelAnimationFrame(frame);view.destroy();dialog.removeEventListener('close',onClose);if(activeTours.get(dialog)===end)activeTours.delete(dialog);if(before?.isConnected)before.focus({preventScroll:true});}
  function onClose(){if(!dialog.open)end();}
  activeTours.set(dialog,end);dialog.addEventListener('close',onClose);
  if(options.reduced){scenes.forEach(n=>n.hidden=false);drawForge();dialog.dataset.tourStage='static';caption.textContent='정답 +2장 → 공 강화 → 자동 대결';for(let i=0;i<90;i++)stepArena(arena);view.update(arenaSnapshot(arena));return;}
  function tick(now){
    if(done||!dialog.open)return end();
    const elapsed=now-start,next=Math.min(2,Math.floor(elapsed/2000));
    if(next!==stage){stage=next;scenes.forEach((n,i)=>n.hidden=i!==stage);if(stage===1)drawForge();dialog.dataset.tourStage=scenes[stage].dataset.tourScene;caption.textContent=['정답을 맞히면 강화권 +2','강화에 성공하고 공을 골라요','내가 고른 공이 스스로 싸워요'][stage];}
    const target=Math.max(0,Math.min(120,Math.floor((elapsed-4000)*60/1000)));
    while(arena.tick<target&&!arena.done)stepArena(arena);
    view.update(arenaSnapshot(arena));
    if(elapsed<6000)frame=requestAnimationFrame(tick);else caption.textContent='이제 선생님이 시작하면 문제를 풀어요.';
  }
  frame=requestAnimationFrame(tick);
}
