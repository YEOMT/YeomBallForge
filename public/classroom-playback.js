// Countdown follows the server's paused logical clock. No client timer can
// start a simulation, finish a match, or select its winner.
export function matchCountdown(frame){
  if(!frame)return 0;
  const selected=frame.arenas?.[0];
  // Tournament inter-round wait keeps the terminal arena visible for its KO.
  // The small next-round clock may continue; never cover that ending with 5→1.
  if(selected?.done)return 0;
  const match=frame.matches?.find(m=>m.id===selected?.id);
  const remaining=frame.countdownRemainingMs??match?.countdownRemainingMs;
  if(Number.isFinite(remaining))return Math.max(0,Math.ceil(remaining/1000));
  return frame.waitTicks>0?Math.ceil(frame.waitTicks/60):0;
}
export function countdownMarkup(frame,paused=false){
  const seconds=matchCountdown(frame);
  return seconds>0?'<span>'+(paused?'잠시 멈춤':'대결 준비')+'</span><strong>'+seconds+'</strong>':'';
}
export function canAutoQueue({enabled,phase,paused,currentMatch,queue,ready,busy,connected,visible,tab,modal}){
  return !!(enabled&&phase==='ACTIVE'&&!paused&&!currentMatch&&!queue&&ready&&!busy&&connected&&visible&&tab==='live'&&!modal);
}
