// Presentation rules only. The server remains authoritative for every command.
export function rankChangeText(summary) {
  const before=summary?.rankBefore,after=summary?.rankAfter;
  if(!Number.isInteger(before)||before<1||!Number.isInteger(after)||after<1)return '';
  const change=before-after;
  return `이번 경기 순위 ${before}위 → ${after}위 · ${change===0?'유지':Math.abs(change)+'계단 '+(change>0?'상승':'하락')}`;
}

// A queue lock and release both increment revision. Compare the visible build
// with the settled entry instead. Dormant choices and storage locks don't play.
export function sameEntry(match,current){
  const prev=match?.entryIdentity,b=match?.summary;
  if(!prev||!b||!current||prev.slotId!==current.slotId||prev.instanceId!==current.instanceId||
     prev.generation!==current.generation||b.classId!==current.classId||b.level!==current.level)return false;
  if(b.level>=15&&b.awakeningPick!==current.awakeningPick)return false;
  return Object.entries(b.augmentPicks||{}).every(([lv,pick])=>current.augmentPicks?.[lv]===pick);
}

export function forgeChoiceAllowed(room, build, serverNow = Date.now()) {
  if (!room || !build || room.paused || build.locked || build.storageLocked) return false;
  if (room.phase === 'ACTIVE') return room.ranking?.remainingMs !== 0;
  if (room.phase === 'DRAINING') return (room.ranking?.remainingMs ?? room.remainingMs ?? 0) > 0;
  if (room.phase === 'FORGE'&&room.choiceOnly)return room.choiceEndsAt>(room.ranking?.clockMs??0)+Math.max(0,serverNow-room.serverTime);
  if (room.phase === 'FORGE') return room.deadline == null || room.deadline > serverNow;
  return false;
}

export function forgeDisplayMs(receipt, reduced = false) {
  // Visible reading time remains intact even when motion is reduced.
  if(typeof receipt?.version==='string'&&receipt.version.startsWith('signature-economy-'))return Math.max(400,receipt.readyAt-receipt.createdAt);
  return receipt?.success && [10, 5, 3, 1].includes(receipt.tier) ? 750 : 400;
}

// Rotate *visible* legal candidates only. An immutable receipt seed survives
// reconnects and toggling the full list. This consumes no forge or battle RNG.
export function recommendChoices(choices, currentClassId, offerKey = '') {
  if (choices.length <= 3) return choices;
  const ordinary = choices.filter(x => !x.hidden);
  const offered = [];
  function take(pool, role) {
    const options = pool.filter(x => !offered.includes(x));
    if (!options.length) return;
    let value = 0;
    if (offerKey) {
      value = 2166136261;
      for (const ch of offerKey + '/' + role) value = Math.imul(value ^ ch.charCodeAt(0), 16777619);
      value ^= value >>> 16;
    }
    offered.push(options[(value >>> 0) % options.length]);
  }
  const current = choices.find(x => x.classId === currentClassId);
  const family = ordinary.filter(x => !x.common);
  if (current) offered.push(current);
  else take(family, 'start');
  take(family, 'family');
  take(ordinary.filter(x => x.common), 'common');
  while (offered.length < 3 && ordinary.some(x => !offered.includes(x))) take(ordinary, 'extra'+offered.length);
  return offered;
}

export function classroomClock(room, battle, serverNow = Date.now()) {
  if (!room || ['LOBBY', 'RESULTS'].includes(room.phase)) return null;
  if (room.choiceOnly||['ACTIVE', 'DRAINING'].includes(room.phase)) {
    const left = room.choiceOnly?room.remainingMs:room.ranking?.remainingMs ?? room.remainingMs;
    return Number.isFinite(left) ? Math.max(0, left - (room.paused ? 0 : Math.max(0, serverNow - room.serverTime))) : null;
  }
  if (room.phase === 'BATTLE') {
    if (battle?.waitTicks > 0) return null;
    const arena = battle?.arenas?.find(a => !a.done);
    if (!arena) return null;
    const limit = arena.limitTicks ?? battle.limitTicks;
    return Number.isFinite(limit) ? Math.max(0, (limit - arena.tick) * 1000 / 60) : null;
  }
  return room.paused ? room.remainingMs : room.deadline == null ? null : Math.max(0, room.deadline - serverNow);
}

/** Only acknowledge a continuously visible, foreground receipt. Never chooses a ball. */
export class ForegroundReceipt {
  constructor(context, acknowledge) {
    this.context = context; this.acknowledge = acknowledge; this.attempted = new Set();
    this.refresh = this.refresh.bind(this);
    document.addEventListener('visibilitychange', this.refresh);
    window.addEventListener('scroll', this.refresh, true);
    window.addEventListener('resize', this.refresh);
  }
  current() {
    const c = this.context();
    if (!c?.eligible || !c.node?.isConnected || document.visibilityState !== 'visible' || (c.allowedDialog?[...document.querySelectorAll('dialog[open]')].some(d=>d!==c.allowedDialog):document.querySelector('dialog[open]'))) return null;
    const rect = c.node.getBoundingClientRect();
    if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) return null;
    const visibleHeight=Math.min(innerHeight,rect.bottom)-Math.max(0,rect.top);
    if(visibleHeight<Math.min(160,rect.height)||visibleHeight/rect.height<.6)return null;
    // Reading the result and destination tier is the prerequisite, not seeing a
    // pixel of its border. Sticky navigation must not cover either headline.
    const summaries=[c.node.querySelector?.('h3'),c.node.querySelector?.('.sf-result-tier')].filter(Boolean);
    for(const summary of summaries){
      const r=summary.getBoundingClientRect();
      if(r.top<0||r.bottom>innerHeight||r.left<0||r.right>innerWidth)return null;
      if(document.elementFromPoint){const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(top!==summary&&!summary.contains(top))return null;}
    }
    return c;
  }
  cancel() { clearTimeout(this.timer); this.timer = null; this.key = null; }
  refresh() {
    const c = this.current();
    if (!c || this.attempted.has(c.key)) { this.cancel(); return; }
    if (this.key === c.key && this.timer) return;
    this.cancel(); this.key = c.key;
    this.timer = setTimeout(async () => {
      const latest = this.current();
      if (latest?.key !== c.key) { this.cancel(); return; }
      this.attempted.add(c.key); this.cancel();
      if (this.attempted.size > 96) this.attempted.delete(this.attempted.values().next().value);
      await this.acknowledge(latest);
    }, c.delay);
  }
  destroy() {
    this.cancel(); document.removeEventListener('visibilitychange', this.refresh);
    window.removeEventListener('scroll', this.refresh, true); window.removeEventListener('resize', this.refresh);
  }
}
