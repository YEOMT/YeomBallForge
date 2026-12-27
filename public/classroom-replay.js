import {openReplay,reserveLab} from './replay-lab.js';

// Keep the user's choice visible (and cancellable) during the network wait.
// openReplay owns the decoded reader after the server finishes sending chunks.
export async function receiveReplay(s,action,value,owner=s){
  const [matchId,highlightId]=action==='highlight'?JSON.parse(value):[value,null];
  const dialog=s.root.querySelector('dialog');
  const {runId,phase}=s.room,currentMatch=s.me.currentMatch;
  const request=reserveLab(dialog);
  if(!dialog.open){
    dialog.innerHTML='<section class="sf-modal" data-replay-pending><h2>경기 기록 받는 중</h2>'+
      '<p role="status" data-replay-status></p><form method="dialog"><button class="sf-button" value="cancel">취소</button></form></section>';
    dialog.showModal();
  }
  const closed=()=>{if(!dialog.open)s.connection.cancelReplay?.();};
  dialog.addEventListener('close',closed);
  try{
    const data=await s.connection.request('replay',{matchId});
    if(!request.current()||!dialog.open||owner.destroyed||s.destroyed||s.room.runId!==runId||
      s.room.phase!==phase||s.me.currentMatch!==currentMatch)return;
    const saved=[...(s.me.recentMatches??[]),...(s.room.teamFinal?.matches??[]),s.room.battle?.selectedResult]
      .find(m=>m?.matchId===matchId&&m.damageChart);
    await openReplay(dialog,data.record||data,{...s.options,highlightId,playerId:s.me.id,damageChart:saved?.damageChart});
  }catch(err){
    if(request.current()&&!s.destroyed&&dialog.open)s.notify(err.message);
  }finally{
    dialog.removeEventListener('close',closed);
    if(request.current()&&dialog.open&&dialog.querySelector('[data-replay-pending]'))dialog.close();
    request.dispose();
  }
}
