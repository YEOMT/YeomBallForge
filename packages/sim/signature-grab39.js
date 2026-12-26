import {deniesMotion} from './unstoppable-v393.js';
import { applyHardControl, HERO_LIMITS, isMotionFrozen } from './hero-contracts.js';

const clamp = (value,lo,hi) => Math.max(lo, Math.min(hi,value));
const degrees = Math.PI / 180;
const alive = b => b.alive && b.hp>0;

export function holdHidden39(a,b) {
  if (!a.sig?.grip39&&!b.grip) return false;
  b.px = b.x;
  b.py = b.y;
  b.previousAngle = b.angle;
  return true;
}

export function untouchable(b,tick) {
  return !alive(b) || b.submerged323 || b.invulnerable || b.invulnerableUntil>=tick || b.hero?.phase==='burrow';
}

function invalid(c, active) {
  const {b,t,a,tick} = c;
  if (a.done || !alive(b) || !alive(t)) return 'ended';
  if (!active && deniesMotion(a,t,b,'grab')) return 'super-armor';
  if (b.teleportedAt===tick || t.teleportedAt===tick) return 'teleport';
  if (untouchable(t,tick) || untouchable(b,tick)) return 'invulnerable';
  if (b.controlImmuneUntil>tick || t.controlImmuneUntil>tick || b.controlImmune || t.controlImmune ||
      t.relocatedUntil>tick || b.relocatedUntil>tick) return 'immune';
  if (isMotionFrozen(a,b) || (isMotionFrozen(a,t) && (!active ||
      t.heroControl.family!=='grab' || t.heroControl.ownerId!==b.id))) return 'frozen';
  if (!active && (a.sig.grip39 || b.grip || t.grip || b.grabImmuneUntil>tick || t.grabImmuneUntil>tick ||
      t.heroControl?.immune?.grab>tick)) return 'immune';
}

// The holder never drags an enemy to its centre. Project the pair's midpoint
// into the intersection of the two legal centre rectangles for a fixed normal.
// In a corner only the initial correction may translate this midpoint.
function constrain({a,b,t}, angle, initial) {
  const gap = (b.r+t.r+.01)/2;
  const x = gap * Math.cos(angle), y = gap * Math.sin(angle);
  const cx = (b.x+t.x)/2, cy = (b.y+t.y)/2;
  const left = Math.max(b.r+x,t.r-x) + a.inset, right = a.width - Math.max(b.r-x,t.r+x) - a.inset;
  const top = Math.max(b.r+y,t.r-y) + a.inset, bottom = a.height - Math.max(b.r-y,t.r+y) - a.inset;
  if (left>right || top>bottom) return false;
  if (!initial && (cx<left || cx>right || cy<top || cy>bottom)) return false;
  const mx = clamp(cx,left,right), my = clamp(cy,top,bottom);
  b.x = mx-x; b.y = my-y;
  t.x = mx+x; t.y = my+y;
  return true;
}

// Over a sector of directions the shortest ray to any one wall occurs at
// that wall's normal clamped to the sector. Test the four exact candidates.
function direction({a,t,b}, angle, rotation) {
  const sweep = (rotation ? 60 : 30) * degrees;
  const edge = a.inset+t.r;
  const walls = [a.width-edge-t.x, a.height-edge-t.y, t.x-edge, t.y-edge];
  let best = Infinity, turn = 0;
  for (let i=0; i<4; i++) {
    const offset = i*Math.PI/2-angle;
    const delta = clamp(Math.atan2(Math.sin(offset),Math.cos(offset)), -sweep, sweep);
    const projection = Math.cos(delta-offset);
    if (projection<1e-7) continue;
    const distance = walls[i]/projection;
    if (distance<best-1e-7 || Math.abs(distance-best)<=1e-7 && (b.tie+a.tick)%2) {
      best = distance;
      turn = delta;
    }
  }
  return turn;
}

function prepare(c, e) {
  const {p,b,t,tick,s,ult:u} = c;
  if (s.state.offer||tick<(s.state.readyAt??0) || e.J_actual<=0) return;
  const reason=invalid(c,false);
  if(reason==='super-armor')c.note('grab-cancel',{motionPhase:'end',cancelReason:reason,rootAttackId:e.rootAttackId});
  if(reason)return;
  const z = c.zone(e);
  const base = (c.b.level===19?1.062:.90) * c.skillUnit;
  const budget = base * (1 + (c.s.focus==='a' ? .09 : 0) + (p(3)==='a' ? .05 : 0) + (p(12)==='a' ? .08 : 0) +
    (p(15)==='a' && t.r>b.r ? .06 : 0) + (u==='a' ? .20 : u==='b' ? .12 : u==='c' ? .18 : 0));
  const extra = z && ['a','c'].includes(p(18)) ? base*.10 : 0;
  const wallGain = c.s.focus==='c' ? 1.08 : 1;
  const root = c.root(budget * wallGain + extra,e);
  const window = 51 + (c.s.focus==='c' ? 12 : 0) + (p(3)==='c' ? 6 : 0) + (p(12)==='c' ? 6 : 0);
  const quick = (p(3)==='b' ? 1 : 0) + (p(15)==='b' ? 1 : 0) + (z && p(18)==='b' ? 1 : 0);
  const duration = clamp(Math.min(u==='a' ? 9 : 13, z==='a' ? 9 : z==='b' ? 13 : 11) - quick, 7, 18);
  const angle = Math.atan2(e.ny,e.nx);
  const turn = direction(c,angle,z==='b'||u==='b');
  const impulse = .80 + (c.s.focus==='b' ? .08 : 0) + (p(6)==='c' ? .08 : 0) + (p(9)==='a' ? .08 : 0) +
    (p(9)==='b' ? Math.min(.08, Math.abs(e.tangent)*b.cl.mass*.16/c.J) : 0) +
    (p(15)==='c' ? .10 : 0) + (u==='b' ? .15 : u==='c' ? .20 : 0);
  s.state.offer = {angle,turn,owner:b,target:t,root,z,u,budget,extra,wallGain,window,impulse,duration,
    energy:e.J_actual,contactEpisodeId:e.contactEpisodeId,x:e.x,y:e.y};
}

function start(c, g) {
  const {a,s,b,t,tick,p} = c;
  delete s.state.offer;
  if (invalid(c,false) || tick>=a.limitTicks) return;
  const other = t.sig.state.offer?.target===b?t.sig.state.offer:null;
  // Solver energy then the arena's seed-shuffled physical tie index.
  if (other && (other.energy>g.energy || (other.energy===g.energy && b.tie>t.tie))) {
    s.state.readyAt = tick + 12;
    return;
  }
  if (other) {
    delete t.sig.state.offer;
    t.sig.state.readyAt = tick + 12;
  }
  // Do not borrow a partial control grant that would shorten the throw
  // below its promised motion. The existing rolling 18/180 cap still wins.
  const start = tick - HERO_LIMITS.controlWindow;
  const used = (t.heroControl?.intervals ?? []).reduce((n,w)=>n+Math.max(0,
    Math.min(tick,w.end)-Math.max(start,w.start)),0);
  if (used+g.duration>HERO_LIMITS.controlTicks) return;
  if (Math.hypot(t.x-b.x,t.y-b.y) > t.r+b.r+1 || !constrain(c,g.angle,true)) return;
  if (!applyHardControl(a,t,{duration:g.duration,ownerId:b.id,family:'grab'})) return;
  if (c.use()) g.root.abilityId = s.ultimate.id;
  g.start = tick;
  if(a.duo){
    b.grip=t.grip=g;
    for(const player of a.balls)if(player.classId==='sig_golden'){
      const f=player.sig.state.v315;
      if(f.shot&&[player.id,f.shot.targetId].some(id=>id===b.id||id===t.id))f.shot=null;
    }
  }else a.sig.grip39 = g;
  s.state.grabUntil = tick + g.duration;
  s.state.readyAt = tick + (b.level>=19?252:b.level>=15?276:312) - (p(12)==='b' ? 18 : 0);
  c.note('grab-start',{rootAttackId:g.root.id,contactEpisodeId:g.contactEpisodeId,
    motionPhase:'contact',duration:g.duration,readyAt:s.state.readyAt,x:g.x,y:g.y,
    nx:Math.cos(g.angle),ny:Math.sin(g.angle),turn:g.turn,domain:g.z,ultimate:g.u});
}

function detach(c, g, cancelReason) {
  const {a,s,b,t,tick} = c;
  if(a.duo){delete b.grip;delete t.grip;}else delete a.sig.grip39;
  delete s.state.grabUntil;
  if (t.heroControl?.family==='grab' && t.heroControl.ownerId===b.id) {
    t.heroControl.until = tick;
    t.heroControl.intervals.at(-1).end = tick;
  }
  // Also disallow an immediate role reversal. The victim retains the
  // stricter family immunity granted by the existing control system.
  b.grabImmuneUntil = t.grabImmuneUntil = tick + 66;
  if (cancelReason) c.note('grab-cancel',{motionPhase:'end',cancelReason,rootAttackId:g.root.id});
}

function release(c, g) {
  const {b,t,s,p,tick,J} = c;
  const {root,u,budget,extra} = g;
  const nx = Math.cos(g.angle+g.turn), ny = Math.sin(g.angle+g.turn);
  const z = g.z && c.zone(t)===g.z ? g.z : undefined;
  const split = region => u==='a' ? .60 : u==='c' ? .32 : region ? (region==='a' ? .35 : .55) :
    .35 + (p(6)==='a' ? .08 : 0) - (p(9)==='c' ? .08 : 0);
  const direct = budget*split(z) + (z && p(18)==='a' ? extra : 0);
  const wall = budget*g.wallGain*(1-split(z)) + (z && p(18)==='c' ? extra : 0);
  const push = Math.min(1.4,g.impulse+(z==='a' ? .15 : 0))*J;
  detach(c,g);
  // Discard stale pre-grab momentum. The throw is an initial condition,
  // never a per-frame velocity override or a steer towards a target.
  t.kx=t.ky=0;
  t.vx=nx*t.cl.speed;
  t.vy=ny*t.cl.speed;
  t.heading = g.angle+g.turn;
  c.kick(b,-nx,-ny,(u==='b' ? .30 : .18)*J*(p(6)==='b' ? .92 : 1));
  c.note('grab-release',{rootAttackId:root.id,motionPhase:'release',abilityId:root.abilityId,
    x:t.x,y:t.y,nx,ny,ultimate:u,domain:z});
  c.hit(root,'grab-release',direct,{x:t.x,y:t.y,nx,ny,push,signatureLimit:root.used+direct});
  s.state.rider = {root,target:t,born:tick,until:tick+g.window,wall,nx,ny,z,
    ordinary:Math.min(wall,budget*g.wallGain*(1-split()))};
}

export function processGrip(c,phase,e) {
  const {a,b,t,s,tick} = c;
  const g = b.grip??a.sig.grip39;
  if (phase==='contact') prepare(c,e);
  if (phase==='post' && s.state.offer) start(c,s.state.offer);
  if (phase==='end') delete s.state.offer;
  if (!g || g.owner!==b) return;
  if (phase==='end' || phase==='post' || phase==='step' || phase==='before') {
    const reason = phase==='end' ? 'match-ended' : invalid(c,true);
    if (reason) return detach(c,g,reason);
  }
  if (phase!=='step') return;
  if (g.z && c.zone(t)!==g.z) g.z = null;
  const progress = (tick-g.start)/g.duration;
  if (g.turn && !g.corner && !constrain(c,g.angle+g.turn*progress,false)) g.corner = true;
  if (progress>=1) release(c,g);
}
