// Local test fixtures send the same optimistic preconditions as the teacher UI.
export function cupFields(room){
  const cp=room.cup??room.battle?.cupPresentation;
  return cp?{phaseRevision:room.phaseRevision,stageId:cp.stageId,channelRevision:cp.channelRevision}:{};
}

export function continueCup(room,now){
  if(room.cup?.stage!=='round-results')return;
  room.dispatch(room.teacher,{type:'advance',runId:room.runId,commandId:'round-'+room.cup.stageId,
    ...cupFields(room),confirm:true},now);
}
