// A finished duel has already been scored. Only the viewer owns this clock.
// It runs at 1×, including in accelerated practice, and never sends a command.
export const FINISH_MS = 1500;
export const VICTORY_MS = 3000;
export const END_PRESENTATION_MS = FINISH_MS + VICTORY_MS;

export function hasDuelResult(frame) {
  return frame?.done === true && frame.mode !== 'rumble' && frame.balls?.length === 2 &&
    ['ko','decision_time','decision_double_ko'].includes(frame.outcome?.reason) &&
    frame.balls.some(b => b.id === frame.outcome.winnerId);
}

export class EndPresentation {
  constructor(onRelease, doc = globalThis.document) {
    this.onRelease = onRelease;
    this.doc = doc;
    this.frame = null;
    this.visibility = () => { if (this.doc.hidden) this.release(); };
  }
  start(frame, watchedId) {
    if (!hasDuelResult(frame) || !watchedId || watchedId !== frame.id || this.doc?.hidden) return false;
    if (this.frame?.id === frame.id) return true;
    this.cancel();
    this.frame = frame;
    this.doc?.addEventListener('visibilitychange', this.visibility);
    this.timer = setTimeout(() => {
      if (this.frame === frame) this.release();
    }, END_PRESENTATION_MS);
    return true;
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
