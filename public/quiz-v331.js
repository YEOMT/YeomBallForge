import {htmlEsc as esc} from './ball-ui.js';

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
  constructor(){
    this.resume=()=>this.schedule();
    document.addEventListener('visibilitychange',this.resume);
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
  destroy(){this.clear();document.removeEventListener('visibilitychange',this.resume);}
}

export function quizMarkup({q,feedback:f,answerAction,nextAction,active=true,number,total,correct,tickets,clock}){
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
      <div class="quiz-word"><h3>${esc(q.text)}</h3><small>정답 ${correct}개</small></div>
      <div class="sf-answers">${answers}</div>
      ${extra?'<details class="quiz-explanation"><summary>해설</summary>'+esc(explanation)+'</details>':''}
    </div>
    <div data-answer-feedback>
      ${f?'<div class="sf-feedback"><strong role="status">'+(f.correct?'✓ 정답 +2장':'오답 · 다시 기억해 봐요')+'</strong><button type="button" class="sf-button sf-primary" data-action="'+nextAction+'" data-value="'+esc(q.attemptId??q.id)+'" '+(!active?'disabled':'')+'>다음 문제 →</button></div>':''}
      <button type="button" class="quiz-auto" data-action="quizAuto" aria-pressed="${auto}">정답 자동 넘김 · ${auto?'켬':'끔'}</button>
    </div>
  </section>`;
}
