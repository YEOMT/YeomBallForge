// A finished duel has already been scored. Only the viewer owns this clock.
// It runs at 1×, including in accelerated practice, and never sends a command.
export const FINISH_MS = 1500;
export const VICTORY_MS = 3000;
export const END_PRESENTATION_MS = FINISH_MS + VICTORY_MS;

export function hasDuelResult(frame) {
  return frame?.done === true && frame.mode !== 'rumble' && frame.balls?.length === 2 &&
    ['ko','decision_time','decision_double_ko','golden_goal'].includes(frame.outcome?.reason) &&
    frame.balls.some(b => b.id === frame.outcome.winnerId);
}

export class EndPresentation {
  constructor(onRelease, doc = globalThis.document) {
    this.onRelease = onRelease;
    this.doc = doc;
    this.frame = null;
    this.visibility = () => { if (this.doc.hidden) this.release(); };
  }
  start(frame, watchedId, receivedAt, runId='') {
    const duo=frame?.done&&frame.mode==='duo'&&frame.outcome?.winnerTeamId;
    if ((!duo&&!hasDuelResult(frame)) || frame.skipEndAnimation || !watchedId || watchedId !== frame.id || this.doc?.hidden) return false;
    const key=JSON.stringify([runId,frame.id,frame.tick]);
    if (this.key===key) return !!this.frame;
    this.cancel();
    this.key=key;
    const now=performance.now();
    this.startedAt=Number.isFinite(receivedAt)?Math.min(now,receivedAt):now;
    const remaining=END_PRESENTATION_MS-(now-this.startedAt);
    if(remaining<=0)return false;
    this.frame=frame;
    this.doc?.addEventListener('visibilitychange', this.visibility);
    this.timer=setTimeout(()=>{
      if(this.frame===frame)this.release();
    },Math.ceil(remaining));
    return true;
  }
  reset() {
    this.cancel();
    this.key=null;
  }
  release() {
    if (!this.frame) return;
    this.cancel();
    this.onRelease();
  }
  cancel() {
    if (!this.frame) return;
    clearTimeout(this.timer);
    this.doc?.removeEventListener('visibilitychange', this.visibility);
    this.frame = null;
  }
}

// RESULTS is a state change, not a second animation trigger. Transfer only
// the time still owed to the canvas that was visible on this connection.
export function retainResult(session,old,clock){
  const {room,cast,ranking,broadcast,me}=session;
  if(session.locked||!session.attached||!old||old.runId!==room.runId||
     room.phase!=='RESULTS'||!['ACTIVE','DRAINING','BATTLE'].includes(old.phase))return false;
  const source=cast??(ranking?.tab==='live'?ranking:null)??broadcast;
  const id=source?.ending?.frame?.id??source?.watchedId??source?.liveId;
  const view=source?.views?.get(id)?.view??source?.view;
  if(!id||view?.latest?.id!==id||view.canvas?.hidden||view.latest.skipEndAnimation)return false;
  const battle=room.battle;
  if(battle?.selectedResult&&(battle.selectedResult.matchId!==id||battle.selectedResult.status==='void'))return false;
  const incoming=battle?.finalArena??battle?.arenas?.find(a=>a.id===id);
  const frame=incoming??view.latest;
  if(!hasDuelResult(frame)||frame.id!==id||frame.tick<view.latest.tick||
    (view.latest.done&&frame.tick!==view.latest.tick)||
    (me.role!=='teacher'&&battle?.mode==='ranking'&&!frame.balls.some(b=>b.id===me.id)))return false;
  const start=view.finish?.start??source.ending?.startedAt;
  if(!clock.start(frame,id,start,room.runId))return false;
  source.ending?.cancel();
  if(!view.latest.done)view.update({...frame,receivedAt:clock.startedAt});
  return true;
}
