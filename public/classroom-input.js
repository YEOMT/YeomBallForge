// Keep the original intent across a live update, even with touch capture.
export function protectPresses(session){
  const root=session.root,controller=new AbortController();
  const on=(name,fn)=>root.addEventListener(name,fn,{capture:true,signal:controller.signal});
  let press;
  const cancel=()=>{press=null;};
  const control=el=>el?.closest('button[data-action],dialog button[value]');
  function identity(el){
    if(!el||el.disabled||el.closest('[inert]'))return;
    const r=session.room,rank=session.ranking,m=session.me;
    const quiz=el.closest('[data-question-key]');
    const b=quiz?null:el.dataset.action==='challenge'?rank?.battleSelected():rank?.selected()??m?.build;
    const activity=el.closest('.sf-quiz,.sig-forge,[data-decision],.rank-entry,.rank-board');
    return JSON.stringify([r?.runId,r?.phase,r?.phaseRevision,el.dataset.action,el.dataset.value??el.value,
      el.dataset.quote,quiz?.dataset.questionKey,
      el.closest('[data-decision]')?.dataset.decision,el.closest('[data-offer-id]')?.dataset.offerId,
      ...(activity?[rank?.tab,b?.slotId,b?.instanceId,b?.generation,b?.revision,b?.pendingChoice,
        b?.classOffer?.offerId,b?.lastForge?.resultId]:[])]);
  }
  on('pointerdown',e=>{
    cancel();
    if(!e.isPrimary||e.button!==0)return;
    const button=control(e.target);
    if(button)press={button,key:identity(button),id:e.pointerId};
  });
  on('pointercancel',cancel);
  // A live list can scroll independently of the pressed control. Only a
  // scroll of its own container can turn this press into a swipe.
  on('scroll',e=>{if(press&&e.target.contains(press.button))cancel();});
  window.addEventListener('blur',cancel,{signal:controller.signal});
  window.addEventListener('scroll',cancel,{signal:controller.signal});
  on('pointerup',e=>{
    const end=control(document.elementFromPoint(e.clientX,e.clientY));
    if(!press||press.id!==e.pointerId||end!==press.button||!press.key||identity(end)!==press.key)cancel();
    else press.released=true;
  });
  on('click',e=>{
    const button=control(e.target);
    if(!button||!e.detail&&!e.pointerType&&!e.sourceCapabilities?.firesTouchEvents)return;
    const valid=press?.released&&button===press.button&&press.key===identity(button);
    cancel();
    if(!valid){e.preventDefault();e.stopImmediatePropagation();}
  });
  return {cancel,destroy:()=>controller.abort()};
}

// Announcements never enter the layout of the current activity.
export function collectNews(s,room){
  if(s.newsRun!==room.runId){
    s.newsRun=room.runId;s.news=[];s.unread=0;s.newsSeen=new Set();
  }
  const btn=s.root.querySelector('[data-action=classNews]');
  const muted=s.options.announcements===false;
  btn.hidden=s.teacher||muted||!!room.teamFinal||room.phase==='RESULTS'||room.phase==='LAST_PICK';
  if(s.teacher)return;
  for(const item of room.announcements??[]){
    if(s.newsSeen.has(item.id))continue;
    s.newsSeen.add(item.id);
    if(muted)continue;
    s.news.unshift(item);s.unread++;
    if(s.news.length>20)s.news.pop();
  }
  const count=s.unread>9?'9+':String(s.unread||'');
  if(btn.lastElementChild.textContent!==count)btn.lastElementChild.textContent=count;
}
