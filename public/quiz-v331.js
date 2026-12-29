import {htmlEsc as esc} from './ball-ui.js';
import {quizTicketRules,nextStreakReward,streakReward} from './packages/content/signature-economy.js';

const key='ballforge-auto-next';
let auto=true;
try {auto=localStorage.getItem(key)!=='off';}catch{}
export function toggleAuto(){
  auto=!auto;
  try {localStorage.setItem(key,auto?'on':'off');}catch{}
  return auto;
}

// Only time spent looking at the same correct answer counts. A pause
// or background tab must never silently advance the question behind it.
export class QuizAdvance{
  constructor(root){
    this.root=root;
    this.down=e=>{
      const key=e.target.closest('[data-question-key]')?.dataset.questionKey;
      const touch=e.pointerType==='touch'&&e.target.closest('.sf-answer');
      const prev=this.lastTap,at=performance.now();
      // Keep tracking rapid taps on the disabled answer during auto-next.
      // A fresh tap elsewhere and keyboard activation are always available.
      const repeated=touch&&prev&&at-prev.at<260&&Math.hypot(e.clientX-prev.x,e.clientY-prev.y)<22;
      this.press={key,id:e.pointerId,repeated};
      this.lastTap=touch?{at,x:e.clientX,y:e.clientY}:null;
    };
    this.guard=e=>{
      if(!e.detail||!e.target.closest('.sf-answer'))return; // keyboard and assistive activation
      const key=e.target.closest('[data-question-key]')?.dataset.questionKey;
      const oldPress=this.press?.key&&this.press.id===e.pointerId&&this.press.key!==key;
      const r=this.lastNext;
      const late=r&&performance.now()<r.until&&e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
      if(oldPress||late||this.press?.repeated){e.preventDefault();e.stopImmediatePropagation();}
    };
    root?.addEventListener('pointerdown',this.down,true);
    root?.addEventListener('click',this.guard,true);
    this.resume=()=>this.schedule();
    document.addEventListener('visibilitychange',this.resume);
  }
  // Remember the retiring control's footprint before the quiz is patched.
  // A delayed tap there must not choose an answer beneath it. Other answers
  // are immediately available, even when a short screen causes reflow.
  beforeAdvance(){
    const r=this.root?.querySelector('.clear-quiz .sf-feedback button')?.getBoundingClientRect();
    this.lastNext=r&&{left:r.left,top:r.top,right:r.right,bottom:r.bottom,until:performance.now()+350};
  }
  clear(){clearTimeout(this.timer);this.timer=null;this.key=null;this.callback=null;this.started=null;}
  sync(id,enabled,callback){
    if(!id||!auto){this.clear();return;}
    if(id!==this.key){this.clear();this.key=id;this.left=500;}
    this.enabled=enabled;this.callback=callback;
    this.schedule();
  }
  schedule(){
    if(this.started!=null)this.left-=performance.now()-this.started;
    this.started=null;clearTimeout(this.timer);
    if(!this.key||!this.enabled||!auto||document.hidden)return;
    this.started=performance.now();
    this.timer=setTimeout(()=>{
      if(document.hidden){this.started=null;return;}
      const done=this.callback;
      this.clear();
      if(auto)done?.();
    },Math.max(0,this.left));
  }
  destroy(){
    this.clear();document.removeEventListener('visibilitychange',this.resume);
    this.root?.removeEventListener('pointerdown',this.down,true);
    this.root?.removeEventListener('click',this.guard,true);
  }
}

export function quizMarkup({q,feedback:f,answerAction,nextAction,active=true,number,total,correct,tickets,clock,streak,overdrive=false}){
  const {perCorrect,multiplier}=quizTicketRules(overdrive);
  const count=streak??f?.streak;
  const goal=Number.isSafeInteger(count)?count>=10?` · 10연속 달성! 계속 맞히면 매 문제 강화권 ${perCorrect+4*multiplier}장`:` · ${count}연속 · 다음 ${nextStreakReward(count)}연속부터 ${perCorrect+(1+streakReward(count))*multiplier}장`:'';
  const reward=f?.streakBonus?`정답 +${perCorrect}장 · 연속 정답 ${esc(f.streak)}회! 보너스 +${esc(f.streakBonus)}장`:
    `✓ 정답 +${esc(f?.awarded??perCorrect)}장`;
  const long=q.text.length>26||q.answers.some(a=>a.text.length>13);
  const answers=q.answers.map(({id,text},i)=>{
    const right=f&&text===f.correctText,wrong=f&&!f.correct&&String(id)===String(f.choice);
    return '<button type="button" class="sf-button sf-answer'+(right?' sf-correct':wrong?' sf-wrong':'')+
      '" data-action="'+answerAction+'" data-value="'+esc(id)+'" '+(!active||f?'disabled':'')+
      '><span>'+'ABCD'[i]+'</span><span>'+esc(text)+'</span>'+(right?'<b>✓ 정답</b>':wrong?'<b>× 내 선택</b>':'')+'</button>';
  }).join('');
  const explanation=f?.explanation||'';
  const extra=explanation&&!explanation.includes(q.text+'의 뜻')&&!explanation.startsWith('정답은 ')&&
    !(explanation.includes(q.text)&&explanation.includes(f.correctText));
  return `<section class="sf-quiz clear-quiz${long?' is-long':''}" data-question-key="${esc(q.attemptId??q.id)}">
    <header><strong data-quiz-count>문제 ${number}${total?' / '+total:''}</strong><time data-quiz-clock>${esc(clock??'')}</time><b>강화권 ${tickets}장</b></header>
    <div class="quiz-content">
      <div class="quiz-word"><h3>${esc(q.text)}</h3><small>${overdrive?'<b class="boost325">폭주 · </b>':''}정답 ${correct}개${goal}</small></div>
      <div class="sf-answers">${answers}</div>
      ${extra?'<details class="quiz-explanation"><summary>해설</summary>'+esc(explanation)+'</details>':''}
    </div>
    <div data-answer-feedback>
      ${f?'<div class="sf-feedback"><strong role="status">'+(f.correct?reward:'오답 · 다시 기억해 봐요')+'</strong><button type="button" class="sf-button sf-primary" data-action="'+nextAction+'" data-value="'+esc(q.attemptId??q.id)+'" '+(!active?'disabled':'')+'>다음 문제 →</button></div>':''}
      <button type="button" class="quiz-auto" data-action="quizAuto" aria-pressed="${auto}">정답 자동 넘김 · ${auto?'켬':'끔'}</button>
    </div>
  </section>`;
}
