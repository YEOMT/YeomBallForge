import { COMBAT } from '../content/classes.js';
import { holdHidden39, processGrip, untouchable } from './signature-grab39.js';

export { holdHidden39 };

// Units here are world impulse (not velocity), flat pre-defense damage and
// integer server ticks. A wall rider never creates a second attack root.
const cappedImpulse = (j, scale) => Math.max(0, Math.min(1.4, scale)) * j;
const cooldown = (base, saving) => Math.max(Math.ceil(.7 * base), base - saving);
const ready = c => c.tick >= (c.s.state.readyAt ?? 0);

function easeRecoil(b, {nx, ny}, fraction) {
  const out = Math.max(0, -(b.vx * nx + b.vy * ny));
  b.vx += nx * out * fraction;
  b.vy += ny * out * fraction;
}

// Bind H0 to this root once. Modify the pending body hit, never queue a
// duplicate damage event for a fist sprite. A valid contact can outpace the
// shared body interval. In that case H0 is zero.
function strike(c, e, kind, budget, direct, push, delay, z, u) {
  const root = c.root(budget, e);
  const {nx, ny, x, y, contactEpisodeId} = e;
  if (e.body) {
    direct*=root.scale;
    Object.assign(e.body, {kind, nx, ny, x, y, push, signatureDirect:direct, signatureLimit:root.bodyAllocated+direct, power: e.body.power + direct / c.b.atk});
  } else {
    c.hit(root, kind, direct, {nx, ny, x, y, push, signatureLimit:direct*root.scale});
  }
  const readyAt = c.s.state.readyAt = c.tick + delay;
  c.note(kind, {x, y, nx, ny, contactEpisodeId, readyAt, rootAttackId: root.id,
    motionPhase: 'contact', domain: z, ultimate: u});
  return root;
}

function punch(c, e) {
  const {p, J, skillUnit:D, b, s, tick} = c;
  const z = c.zone(e), u = c.use();
  const headOn = e.J_actual >= .85 * J && Math.abs(e.tangent) <= 110;
  // Reward a consumed transcendence on actual contact. Keep the same
  // direct / wall split, one root, impulse and charge recovery.
  const base = 1.10 * D * (!c.a.duo&&b.level<19?.90:1) * (b.level===19?1.22:b.level>=15?1.05:1) * (u ? 1.08 : 1);
  const ordinary = 1 + (s.focus==='a' && headOn ? .10 : 0) + (p(3)==='a' ? .05 : 0) + (p(9)==='a' ? .06 : 0) +
    (p(12)==='a' && headOn ? .06 : 0) + (u==='a' ? .20 : u==='c' ? .08 : 0);
  const split = region => {
    if (u==='c') return 1;
    if (u==='b') return .55;
    if (region) return region==='a' ? .65 : .90;
    return Math.min(.90, .75 + (p(6)==='a' ? .08 : 0) - (p(9)==='b' ? .08 : 0) + (p(15)==='a' ? .08 : 0));
  };
  const total = base * (ordinary + (z==='b' ? .12 : 0));
  const wallGain = s.focus==='b' ? 1.18 : 1;
  const wall = total * (1 - split(z)) * wallGain;
  const direct = total * split(z) + (z && p(18)==='a' ? .10 * base : 0);
  const bonus = (p(3)==='b' ? .13 : 0) + (p(12)==='b' ? .15 : 0) +
    (z==='a' ? .25 : z==='b' ? .08 : 0) + (z && p(18)==='b' ? .10 : 0) + (u==='b' ? .25 : 0);
  const push = cappedImpulse(J, Math.max(0, 2 - e.J_actual / J) + bonus + .16);
  const saved = (p(3)==='c' ? 15 : 0) + (p(9)==='c' ? 15 : 0) + (p(15)==='c' ? 18 : 0) +
    (z && p(18)==='c' ? 27 : 0) + (u==='c' ? 21 : 0);
  easeRecoil(b, e, (p(6)==='c' ? .08 : 0) + (p(12)==='c' ? .06 : 0));
  const root = strike(c, e, 'punch-contact', direct + wall, direct, push, cooldown(390, saved + (s.focus==='c'?24:0)), z, u);
  if (!wall) return;
  const window = Math.min(66, 51 + (p(6)==='b' ? 6 : 0) + (p(15)==='b' ? 6 : 0));
  s.state.rider = {root,target:c.t, born:tick, until:tick + window, z, wall,
    ordinary:Math.min(wall, base * ordinary * (1 - split()) * wallGain), nx:e.nx, ny:e.ny};
}

function balloonBuild({b,p}) {
  const radius = 1.12 + [3,9,15].filter(lv=>p(lv)==='a').length * .02;
  b.baseRadius = b.r = 17 * Math.min(1.24, radius);
  if (p(12)==='c') {
    const scale = .99 / .96;
    b.vx *= scale;
    b.vy *= scale;
    b.baseCombat.speed = b.cl.speed *= scale;
  }
}

function balloon(c, e) {
  const {p, J, skillUnit:D, b, t, s, tick} = c;
  const z = c.zone(e), u = c.use();
  const bonus = (c.s.focus==='a' && t.r<b.r ? .10 : 0) + (p(3)==='a' ? .04 : 0) + (p(6)==='a' && t.r<b.r ? .05 : 0) +
    (p(12)==='a' ? .08 : 0) + (z==='a' ? .10 : 0) + (z && p(18)==='a' ? .10 : 0) +
    (u==='a' ? .20 : u==='b' ? .17 : u==='c' ? .18 : 0);
  const damage = (b.level===19?.575:.50) * D * (1 + bonus) * (b.level>=15&&b.level<19?.91:.95);
  const both = p(15)==='b' ? .06 : 0;
  const out = .45 + both + (p(3)==='b' ? .06 : 0) + (p(12)==='b' ? .08 : 0) +
    (z==='a' ? .15 : 0) + (z && p(18)==='b' ? .10 : 0) +
    (u==='a' ? .10 : u==='b' ? .20 : u==='c' ? .12 : 0);
  const back = .25 + (c.s.focus==='b' ? .08 : 0) + both + (p(6)==='b' ? .06 : 0) + (z==='a' ? -.10 : z==='b' ? .15 : 0) +
    (u==='b' ? .10 : u==='c' ? -.15 : 0);
  const saved = (p(3)==='c' ? 9 : 0) + (p(9)==='c' ? 12 : 0) + (p(15)==='c' ? 12 : 0) +
    (z && p(18)==='c' ? 18 : 0) + (u==='c' ? 18 : 0);
  const root = strike(c, e, 'balloon-contact', damage, damage, cappedImpulse(J, out), cooldown(198, saved + (c.s.focus==='c'?12:0)), z, u);
  c.kick(b, -e.nx, -e.ny, cappedImpulse(J, back));
  s.state.bounce = {root, born:tick, z, u};
}

// Only return a fraction of the actual loss in normal speed. Tangential
// velocity, direction of travel along the wall, HP and hitbox are untouched.
function balloonWall(c, e) {
  const {s, p, b, tick} = c;
  const bounce = s.state.bounce;
  if (!bounce) return;
  s.state.bounce = null;
  const {root, born, z, u} = bounce;
  // A real first rebound earns recovery, bounded by the same 30% floor.
  if(b.level>=2&&tick-born<=54){
    s.state.readyAt=Math.max(born+Math.ceil(198*.7),s.state.readyAt-(z==='b'&&c.zone(e)===z?24:15)-(u==='b'?24:0));
  }
  const saving = (p(9)==='b' && tick-born<=48 ? .05 : 0) +
    (z==='b' && c.zone(e)===z ? .20 : 0);
  for (const [v, k, n, input] of [['vx','kx',e.nx,e.incomingX], ['vy','ky',e.ny,e.incomingY]]) {
    if (n) b[v] -= n * saving * Math.max(0, (input + b[v] + b[k])*n);
  }
  const ratio = Math.min(1, COMBAT.speedCap / (Math.hypot(b.vx+b.kx,b.vy+b.ky) || 1));
  b.vx *= ratio;
  b.vy *= ratio;
  b.kx *= ratio;
  b.ky *= ratio;
  c.note('balloon-bounce', {x:e.x, y:e.y, nx:e.nx, ny:e.ny, rootAttackId:root.id,
    motionPhase:'wall', ultimate:u});
}

function wallRider(c, phase, e) {
  const state = c.s.state, rider = state.rider;
  if (!rider||c.a.duo&&c.t!==rider.target) return;
  if (c.tick > rider.until || c.t.teleportedAt===c.tick || untouchable(c.t,c.tick)) {
    state.rider = null;
    return;
  }
  if (phase==='hit' && e.h.attackId===rider.root.id && e.h.kind!=='body') rider.landed = true;
  if (phase==='step' && rider.z && c.tick>rider.born && c.zone(c.t)!==rider.z) rider.z = null;
  if (phase!=='enemy-wall') return;
  state.rider = null;
  const normalSpeed = Math.hypot(e.nx*e.incomingX,e.ny*e.incomingY);
  if (!rider.landed || normalSpeed < 35 || e.nx*rider.nx+e.ny*rider.ny<=0) return;
  const amount = rider.z && c.zone(e)===rider.z ? rider.wall : rider.ordinary;
  if (amount>0 && c.b.level>=15 && c.b.classId==='sig_one_punch'){
    // Only the earned first wall follow-up can return recovery.
    state.readyAt=Math.max(rider.born+Math.ceil(390*.70),state.readyAt-30);
  }
  if (amount>0) c.hit(rider.root, 'wallslam', amount, {reactive:true, wallContact:true,
    impactOriginTick:rider.born, signatureLimit:rider.root.used+amount*rider.root.scale, x:e.x, y:e.y, nx:e.nx, ny:e.ny});
}

export function hidden39(c, phase, e) {
  const {b, s, tick} = c;
  const state = s.state;
  if (state.rider) wallRider(c, phase, e);
  if (b.classId==='sig_warlord') processGrip(c, phase, e);
  if (phase==='end') {
    state.rider = state.bounce = null;
    delete state.readyAt;
    return;
  }
  if (b.classId==='sig_balloon') {
    if (phase==='init') balloonBuild(c);
    if (phase==='wall') balloonWall(c, e);
    if (phase==='step' && state.bounce?.z && c.zone()!==state.bounce.z) state.bounce.z = null;
    if (phase==='contact' && e.J_actual>0 && c.p(6)==='c') easeRecoil(b,e,.06);
  }
  if (phase==='before' && b.classId==='sig_one_punch' && tick===(state.readyAt ?? 1)) {
    c.note('punch-ready', {motionPhase:'prepare'});
  }
  if (phase!=='contact' || !ready(c) || e.J_actual<=0 || untouchable(c.t,tick)) return;
  if (b.classId==='sig_one_punch') punch(c,e);
  if (b.classId==='sig_balloon') balloon(c,e);
}
