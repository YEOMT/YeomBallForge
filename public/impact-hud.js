import {impactCategory} from './combat-feedback.js';
import {effectTier, sanitizeTier} from './effect-tiers.js';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const TRAIL_FLASH_MS = 270;

export function strongestHealthCue(events, target, now) {
  let strongest = null;
  if (!target) return strongest;
  for (const event of events) {
    const age = now - event.at;
    if (event.type !== 'hit' || event.targetId !== target.id || !(event.damage > 0) ||
        !(age >= 0 && age < TRAIL_FLASH_MS) || impactCategory(event) === 'dot') continue;
    const ratio = event.damage / Math.max(1, event.initialMaxHp || target.maxHp);
    const tier = sanitizeTier(event.presentationTier);
    // A stronger impulse brightens a real wound, but a low-damage shove must
    // never read as an enormous loss of HP.
    const magnitude = clamp(ratio * 5.3 * (1 + .16 * clamp(event.impactStrength || 0, 0, 1)), 0, 1);
    const strength = magnitude * (1 - age / TRAIL_FLASH_MS) ** (1.65 - .10 * tier);
    if (!strongest || strength > strongest.strength) strongest = {strength, ratio, tier};
  }
  return strongest;
}

export function healthImpact(events, target, now) {
  return strongestHealthCue(events, target, now)?.strength || 0;
}

// Keep the blue edge at actual HP. The delayed red segment and contact highlight
// sit on the lost side of that edge, including on a right-to-left opponent bar.
export function drawHealthImpact(c, {x, y, width, height, hp, maxHp, geometry, right, impact, tier = 0, reduced, low}) {
  const critical = hp > 0 && hp / maxHp <= .20;
  c.save();
  if (width > 96) {
    c.fillStyle = '#0a263842';
    for (let n = 1; n < 4; n++) c.fillRect(x + width * n / 4, y + height - 5, 1, 5);
  }
  if (critical) {
    c.strokeStyle = '#ffd87a';
    c.lineWidth = 1.5;
    c.strokeRect(x + .75, y + .75, width - 1.5, height - 1.5);
    c.font = 'bold 12px sans-serif';
    c.textAlign = right ? 'right' : 'left';
    c.fillStyle = '#ffdf8d';
    c.fillText('!', right ? x + width - 3 : x + 3, y + 1);
  }
  if (impact > .018 && !reduced) {
    const edge = geometry.blueX + (right ? 0 : geometry.blueWidth);
    const lost = Math.max(0, geometry.redWidth - geometry.blueWidth);
    const burst = Math.min(lost, 2 + width * (.16 + .012 * tier) * impact);
    const start = right ? edge - burst : edge;
    c.globalAlpha = Math.min(.8, impact + .07);
    c.fillStyle = tier >= 3 ? '#ffeaa5' : '#ffe1be';
    c.fillRect(start, y + 2, burst, height - 3);
    if (!low && burst > 5) {
      c.fillStyle = '#fff6e8';
      c.fillRect(right ? edge - 2 : edge, y + 1, 2, height - 2);
      for (let i = 1; i <= tier; i++) {
        const distance = 3 + i * 4;
        if (distance + 2 > burst) break;
        const marker = right ? edge - distance - 2 : edge + distance;
        c.fillRect(marker, y + 2, 2, Math.max(2, (height - 4) * (1 - i / 6)));
      }
    }
  }
  c.restore();
}

export function battleVerdict(frame) {
  if (!frame?.done || frame.mode === 'rumble') return null;
  const result = frame.outcome;
  const winner = result && frame.balls.find(b => b.id === result.winnerId);
  if (!winner || !['ko','decision_double_ko','decision_time','golden_goal'].includes(result.reason)) return null;
  const title = frame.balls.length === 1 ? '부전승' :
    result.reason === 'golden_goal' ? '3골 승리' :
    result.reason === 'ko' ? 'K.O.' : result.reason === 'decision_double_ko' ? '동시 KO 판정승' : '판정승';
  const showBall = (frame.rulesetId === 'signature-v3' || winner.signature) && winner.ballName;
  return {title, name: String(showBall || winner.name || winner.ballName || '출전 공'),
    player: showBall && winner.name ? String(winner.name) : '', knockout: title === 'K.O.',
    tier: effectTier(winner.level)};
}

function drawEdge(c, x, top, totalWidth, height, right, strength, critical, compact) {
  if ((!critical && strength <= .035) || totalWidth < 100 || height < 54) return;
  const reach = Math.min(105, totalWidth * (.075 + .055 * strength));
  const from = right ? x + totalWidth : x;
  c.save();
  c.globalAlpha = Math.min(.21, (critical ? .10 : 0) + strength * .22);
  if (compact) {
    c.fillStyle = '#c94834';
    c.fillRect(right ? from - 3 : from, top, 3, height);
  } else {
    const gradient = c.createLinearGradient(from, 0, from + (right ? -reach : reach), 0);
    gradient.addColorStop(0,'#c33828');
    gradient.addColorStop(1,'rgba(195,56,40,0)');
    c.fillStyle = gradient;
    c.fillRect(right ? from - reach : from, top, reach, height);
  }
  c.restore();
}

function drawVerdict(c, result, width, height, top, now, frame, options) {
  const usable = height - top;
  if (width < 100 || usable < 48) return;
  const age = clamp(now - frame.tick * (1000 / 60), 0, 1500);
  const font = result.knockout ? clamp(width * .095, 20, 65) : clamp(width * .055, 16, 38);
  const size = Math.min(font, usable * .20);
  const subSize = clamp(size * .43, 10, 17);
  const rank = result.knockout ? result.tier : 0;
  const movement = !options.reduced && !options.low;
  const pop = movement ? 1 + (.10 + .02 * rank) * (1 - Math.min(age / 175, 1)) ** 2 : 1;
  const y = top + clamp(usable * .10, 6, 28);
  c.save();
  c.translate(width / 2, y);
  c.scale(pop, pop);
  c.textAlign = 'center';
  c.textBaseline = 'top';
  c.font = '900 ' + size + 'px system-ui, "Malgun Gothic", sans-serif';
  const titleWidth = c.measureText(result.title).width;
  const cardWidth = Math.min((width - 12)/pop, Math.max(titleWidth + 40, width * .26, result.player?subSize*18:132));
  const cardHeight = size * 1.18 + subSize * (result.player?2.35:1) + 13;
  const x = -cardWidth / 2;
  c.fillStyle = '#152334ed';
  c.fillRect(x, 0, cardWidth, cardHeight);
  c.fillStyle = result.knockout ? '#ffb75f' : '#86c6fa';
  c.fillRect(x, 0, 3, cardHeight);
  c.fillRect(-x - 3, 0, 3, cardHeight);
  // Small rank cuts frame the real winner. They stay still in low/reduced modes.
  if (rank) {
    const opening = movement ? clamp(age / 185, 0, 1) : 1;
    const spacing = Math.min(9, cardWidth * .045);
    for (let n = 0; n < rank; n++) {
      const offset = (n + 1) * spacing;
      const length = Math.max(2, (spacing - 2) * opening);
      c.fillRect(x + offset, 0, length, 3);
      c.fillRect(-x - offset - length, cardHeight - 3, length, 3);
    }
  }
  c.fillStyle = result.knockout ? '#ffda9c' : '#d6efff';
  c.fillText(result.title, 0, 2, cardWidth - 14);
  c.fillStyle = '#fff';
  c.font = '700 ' + subSize + 'px system-ui, "Malgun Gothic", sans-serif';
  c.fillText(result.name + ' 승리', 0, size * 1.14 + 4, cardWidth - 16);
  if(result.player){
    c.fillStyle='#b3cfdf';
    c.fillText('플레이어 · '+result.player,0,size*1.14+subSize*1.35+4,cardWidth-16);
  }
  c.restore();
}

// Called in screen space after the world and its labels. This deliberately uses
// the committed display clock so pause, replay, and seeking cannot invent a hit.
export function drawBattleOverlay(c, frame, {width, height, hudHeight}, now, events = [], options = {}) {
  const result = battleVerdict(frame);
  if (result) {
    drawVerdict(c, result, width, height, hudHeight, now, frame, options);
    return;
  }
  if (frame.mode === 'rumble' || frame.balls.length !== 2) return;
  for (const [i, target] of frame.balls.entries()) {
    const impact = options.reduced || options.shake === false ? 0 : healthImpact(events, target, now);
    const critical = target.hp > 0 && target.maxHp > 0 && target.hp / target.maxHp <= .20;
    drawEdge(c, 0, hudHeight, width, height - hudHeight, i === 1, impact, critical, options.low || options.reduced);
  }
}
