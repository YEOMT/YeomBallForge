import {selectedPick,applyPickStats,accelerateOnBounce,pickDamage,pickImpulse,triggerResistance,reserveLastHp,pickView} from './last-pick.js';
import {DUO_SIDE,allied,aliveEnemies,initDuo,selectTargets,settleDuo,decideDuo,resultFields,resolveGoals} from './duo.js';
import {partitionZones} from './signature-domains.js';
import {stageReward} from './tuning-v393.js';
import {goldenDecision,goldenScores,goldenContact} from './golden315.js';
import {middleReward} from './middle-rewards394.js';
import {cycleArmor,activeArmor,endArmor,deniesMotion,separateAtBoundary} from './unstoppable-v393.js';
import {movementSlow} from './domain-control.js';
import {fourView,defendFour} from './four313.js';
import {resistance321,place321,repeat321} from './five321.js';
import {phaseFangs} from './blackfang323.js';
import {transfer323} from './tagbomb323.js';
import {settleRisks323} from './four323.js';
import {bodyRemainder,guardRay,shieldContact} from './shadow313.js';
import {observeMoment,observePull,observeDrone} from './moments324.js';
import {recordTime,considerRewind,resolveRewind,splitSpectrum,collectColor,growSeed} from './identity3132.js';
import {bendImpact,turnPhi317} from './phi3132.js';
import {sixSnapshot} from './signature-new311.js';
import {movePendulum311,constrainPendulum311,pendulumKick311} from './pendulum-constraint311.js';
import {masonBodies311,masonShot311} from './mason-walls311.js';
import {sporeDefend311} from './sporearmor311.js';
import {configureSignature,signatureSignal,signatureStep,signatureSnapshot,finishSignatures} from './signature-v3.js';
import {signatureObjects,absorbSignature,reserveLegacy,interceptWard} from './signature-primitives.js';
import {SIGNATURE_META,SIGNATURE_RULESET} from '../content/signature-v3.js';
import {signatureStats,signatureProfile,ordinaryBodyScale} from '../content/signature-stats.js';
import {attackTags} from '../content/interactions.js';
import {configureHero,heroTimer,heroMove,heroContact,heroDefend,heroAfterHit,heroObject,heroWeapons,heroResource,heroSnapshot,heroDamageBudget,heroProjectilePart,heroCutWeapon,primeHero} from './heroes.js';
import {flushHeroSpawns,flushAtomicSwaps,isMotionFrozen,heroContractMetrics,interactionAllowed} from './hero-contracts.js';
import { CLASSES, COMBAT as rules, advantage } from '../content/classes.js';
import { getBall } from '../content/balls.js';
import { randomStream, shuffled } from './random.js';
import {configureTactic,tacticBeforeHit,tacticAfterHit,tacticWall,tacticBlock,tacticResource} from './tactics.js';
import {newTimer,newMove,newContact,newDefend,newAfterHit,newField,newProjectile,newLethal,newResource,flushHealing} from './mechanics.js';
import {configureEvolution,evolutionCharge,evolutionSignal,evolutionTick,evolutionAction,evolutionScale,evolutionEffect,evolutionHit,evolutionAfterHit,evolutionObject,evolutionSnapshot} from './evolution.js';
import {configureAwakening,awakeningSignal,awakeningTick,awakeningAction,awakeningScale,awakeningHit,awakeningObject,awakeningAfterHit,awakeningRemainingDamage,awakeningDamageBudget,awakeningSnapshot} from './awakening.js';
import {configureDomains,domainTick,domainSignal,domainPrepareHit,domainObjectBefore,advanceDomainObject,domainSnapshot,domainFinish,refreshDomains,domainSourceAllowed,domainMelee} from './domains.js';
import {domainBeamRelease} from './domain-legacy-motion.js';
import {ordinaryDomainFieldHit,domainFieldValue} from './domain-restoration.js';
import {applyDomainAwareSlow,assignDomainBodyValue} from './domain-control.js';
import {domainLegacyFinisherSignal,resolveDomainSeed} from './domain-finishers.js';
import {pactReleaseProxy} from './domain-hero-finishers.js';
import {COMBAT_VERSION,BURNING_START_TICK,HEAVY_HITS,burningMultiplier,hostileDamageMultiplier,createDecisionLedger,recordEffectiveHostile,decideDuel} from './knockout.js';

const TAU = Math.PI * 2;
// Display keeps its 128-event ring. Recorders drain a separate bounded batch
// after each simulation tick so simultaneous attacks cannot erase provenance.
export const AUTHORITATIVE_EVENTS_PER_TICK=1024;
const ENGAGEMENT_TURN=Object.freeze({mace:.020,trinity:.008,saw:.028,pendulum:.018,mason:.023,current:.023,decoy:.023,mimic:.021,captor:.018,one_punch:.018,tai_chi:.017,sand_regent:.015,infinity_adept:.012});
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const round = (v) => Math.round(v * 10) / 10;
const unit = (x, y) => {
  const length = Math.hypot(x, y);
  return length > 1e-8 ? [x / length, y / length] : [1, 0];
};

// All speeds use world units/second. Incoming normal energy discards the
// tangent, so a scrape cannot feel like a head-on collision at the same speed.
const kineticEnergy = (mass, speed) => .5 * mass * Math.max(0, speed) ** 2;
const reducedMass = (m, n) => m * n / (m + n);
const strengthOf = energy => Math.min(1, Math.sqrt(2 * energy) / 280);
const roundedStrength = energy => Math.round(strengthOf(energy) * 100) / 100;
import {contactDrive} from './signature-growth391.js';
import {BODY_RESTITUTION,configureExpansion,prepareExpansion,dispatch,held,
  prepareContactArmor,expansionContact,expansionObjects,closeExpansion,reserveContactDamage} from './signature-expansion.js';
const DRIVE_WALL_RESTITUTION = .99;
const KICK_WALL_RESTITUTION = .50;
const FLINCH_IMMUNITY = 15;
const DUEL_SIDE = 240;
// Independent v3.6 duel choices. The comparison runner overrides these
// constants in isolated worker modules, never via a room or client option.
const IMPACT_SIDE = 244;
const IMPACT_WALL = true;
// The .018 candidate repeatedly reduced mace wins on the paired schedules.
const IMPACT_MACE = .020;
const IMPACT_REBOUND = .08;
export const SKILL_MULTIPLIERS=Object.freeze({bolt:1.08,summoner:.78,beam:.85,crystal:1.40,mace:1.32,crimson:1.32,portal:1.46,scrap_mech:1.18});

// Only original, hostile class power is scaled. A status such as burn has
// its own power. A wall impact shares an attack ID but is common physics.
// The legacy "reflected" flag also prevents a guard loop on a crystal
// counter against melee. That counter creates its own direct shard.
function reflectedPower(h){
  return !!(h.reflected || h.projectile?.reflected&&!h.projectile.independentShard);
}
// Internal level 19 also represents all prestige levels. Keep these gates
// on the original, paid skill. Copies, reflections and body hits bypass them.
function skillWindow(h) {
  const b=h.source, lv=b.level+1, k=h.kind;
  if(!b.sig)return 1;
  if(lv>=16&&lv<20){
    if(b.classId==='crimson'&&k==='blaze')return 1.06;
    if(b.classId==='bolt'&&k==='dash')return 1.08;
    if(b.classId==='gravity'&&k==='collapse')return 1.12;
  }
  switch(b.classId){
    case 'crimson':
      if(lv<6&&(k==='burn'||k==='signature-heat'))return .78;
      break;
    case 'gomu_pirate':
      if(lv<9&&k==='signature-piston-burst')return .83;
      if(lv>=9&&lv<20&&k==='signature-knuckle')return .86;
      break;
    case 'prism':
      // Focus beams and returning shards stack once three lanes can be combined.
      if(lv>=9&&lv<20&&['signature-core','signature-concave','signature-refract'].includes(k))return .75;
      if(lv>=16&&lv<20&&(k==='signature-intersect'||k==='signature-bend'))return .85;
      break;
    case 'scrap_mech':
      if(lv>=16&&lv<20&&(h.heroEntity?.kind==='hero-scrap-blade'||
        ['signature-plate','signature-hunter','signature-booster','signature-reverse'].includes(k)))
        return (lv<18&&k==='scrap_mech'?1.10:1)*1.12;
      if(lv<18&&k==='scrap_mech')return 1.10;
      break;
    case 'gravity':
      if(lv<9&&k==='collapse')return 1.16;
      break;
    case 'beam':
      if(k==='beam'&&(lv<9||lv>=16)){
        const {x,y}=h.target;
        const offset=(x-b.x)*Math.sin(b.aim)-(y-b.y)*Math.cos(b.aim);
        if(Math.abs(offset)<=12)return 1.16;
      }
      break;
    case 'frost':
      if(lv<6&&k==='icewave')return 1.10;
      if(lv>=9&&lv<20&&k==='signature-shatter')return 1.15;
      break;
    case 'cue_master':
      if(lv>=16&&k==='hero-cue')return [1,1.08,1.18,1.35][Math.min(3,h.heroEntity?.bounces??0)];
      break;
    case 'summoner':
      if(lv>=9&&lv<20&&(k==='signature-flank'||k==='signature-mirror-shadow'))return 1.12;
      break;
  }
  return 1;
}
export function signatureSkillMultiplier(a,h){
  if(h.normalized||!a.sig||!h.source||h.source===h.target||h.kind==='body'||h.kind==='wallslam'||
    h.damageCopy||reflectedPower(h))return 1;
  const job=h.source.classId;
  if(job==='bolt'&&['burn','poison','residualheat'].includes(h.kind))return 1;
  const base=Object.hasOwn(SKILL_MULTIPLIERS,job)?SKILL_MULTIPLIERS[job]:1;
  const level=h.source.level+1;
  return base*skillWindow(h)*(h.source.sig?middleReward(job,level,h.kind)*stageReward(job,level,h.kind):1);
}
function maceWallFactor(b){
  if(b.classId!=='mace')return 1;
  const original=b.sig&&b.level>=8&&b.level<14?1.68:1.4;
  return b.sig?original*stageReward('mace',b.level+1,'wallslam'):original;
}
const ENGAGE_AFTER_TICKS = 150;

// Predict only at the start of a windup or an eligible wall rebound. A later
// collision, dodge or speed change can still take a player out of the line.
function projectedPoint(a, b, seconds) {
  const lo = a.inset + b.r;
  function fold(position, velocity, size) {
    const span = size - 2 * lo;
    if (span <= 0) return size / 2;
    const n = (position + velocity * seconds - lo) % (span * 2);
    const offset = n < 0 ? n + span * 2 : n;
    return lo + Math.min(offset, 2 * span - offset);
  }
  return {
    x: fold(b.x, b.vx + b.kx * .5, a.width),
    y: fold(b.y, b.vy + b.ky * .5, a.height),
  };
}

// Only adjust a natural bounce after an idle interval. Preserve speed, inward
// travel and the original impact energy. No steering while travelling freely.
function engageOnBounce(a, b, nx, ny) {
  const s = b.state;
  const soft = IMPACT_WALL && a.impact;
  const waiting = soft ? a.tick - soft.last < 300 || a.tick - soft.adjusted < 300 :
    a.tick - a.lastDuelDamage < ENGAGE_AFTER_TICKS;
  if (a.mode === 'rumble' || !a.duo && a.balls.length !== 2 || waiting ||
      b.wallHit || b.dashUntil >= a.tick || b.teleportedAt === a.tick || b.flinchUntil >= a.tick ||
      Math.hypot(b.kx, b.ky) > 1 || b.tether || s.swing || s.aiming || s.sweeping ||
      s.bladeAim || s.punchAim || s.portalExit || b.hero && b.hero.phase !== 'idle' ||
      b.charge && ['beam','bolt','ninja'].includes(b.classId)) return;
  const target = a.duo ? b.sig.enemy : a.balls[0] === b ? a.balls[1] : a.balls[0];
  if (!target.alive || target.submerged323 || target.hero?.phase === 'burrow') return;
  const point = projectedPoint(a, target, Math.min(.30, Math.sqrt(dist2(target, b)) / 360));
  const current = Math.atan2(b.vy, b.vx);
  const delta = Math.atan2(point.y - b.y, point.x - b.x) - current;
  const limit = (soft ? 5 : a.burning ? 12 : 10) * Math.PI / 180;
  const direction = current + clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -limit, limit);
  const ux = Math.cos(direction), uy = Math.sin(direction);
  if (nx * ux > 0 || ny * uy > 0) return;
  const speed = Math.hypot(b.vx, b.vy);
  if (soft) soft.adjusted = a.tick;
  b.vx = ux * speed;
  b.vy = uy * speed;
}

function kickScale(x,y) {
  const cap = rules.speedCap * .8;
  return Math.min(1, cap / (Math.hypot(x,y) || 1));
}

// Measure the impulse tail the movement integrator can actually consume.
// Additional hits along an already saturated direction contribute no energy.
function addKick(target,nx,ny,kick) {
  if (!kick) return 0;
  kick*=target.cl.kickFactor??1;
  const oldX=target.kx, oldY=target.ky, before=kickScale(oldX,oldY);
  target.kx += nx * kick; target.ky += ny * kick;
  const after=kickScale(target.kx,target.ky);
  return (target.kx*after - oldX*before)*nx + (target.ky*after - oldY*before)*ny;
}

// A wall only reverses the component pointed into it. The motor and the
// transient kick share that impulse in proportion to their outward motion.
// Opposing components therefore can't leave a ball travelling into the wall.
function bounceAxis(b, drive, kick, normal) {
  const motor = b[drive] * normal, external = b[kick] * normal;
  const closing = motor + external;
  const motorOut = Math.max(0, motor), kickOut = Math.max(0, external);
  const fraction = motorOut / (motorOut + kickOut);
  const restitution = fraction * DRIVE_WALL_RESTITUTION + (1 - fraction) * (b.cl.kickBounce??KICK_WALL_RESTITUTION);
  const retain=b.classId==='sig_rebound'&&b.sig?.public.augmentPicks[18]==='c'?1-(1-restitution)*.90:restitution;
  const impulse = (1 + retain) * closing * normal;
  b[drive] -= impulse * fraction;
  b[kick] -= impulse * (1 - fraction);
}

function movingHitEnergy(origin, h) {
  let vx, vy, mass;
  const target = h.target;
  if (h.projectile && Number.isFinite(h.projectile.vx) && Number.isFinite(h.projectile.vy)) {
    vx = h.projectile.vx;
    vy = h.projectile.vy;
    mass = clamp(((h.projectile.r ?? 5) / target.r) ** 2, .04, .60);
  } else if (origin.ownerId && Number.isFinite(origin.px) && Number.isFinite(origin.py)) {
    // A rotating head's contact velocity includes its owner's translation.
    vx = (origin.x - origin.px) * rules.hz;
    vy = (origin.y - origin.py) * rules.hz;
    mass = h.source.cl.mass * clamp((origin.r / target.r) ** 2, .15, .65);
  } else return;
  const targetVx = (target.x - target.px) * rules.hz;
  const targetVy = (target.y - target.py) * rules.hz;
  return kineticEnergy(reducedMass(mass, target.cl.mass), (vx - targetVx) * h.nx + (vy - targetVy) * h.ny);
}

function respondToImpact(a, h, amount, appliedKick) {
  const {source, target} = h;
  const solidStrike = HEAVY_HITS.has(h.kind) && !h.reactive && !h.field && !h.projectile && source !== target;
  if (h.contactEnergy == null && !solidStrike && !appliedKick) return;
  // J transfers J²/(2m) of kinetic energy to a stationary target. A weapon
  // can deliver both an authored strike and a moving contact; use the greater
  // signal once. Pulls affect motion but do not generate impact recoil/stun.
  const kickEnergy = kineticEnergy(target.cl.mass, appliedKick);
  const energy = Math.max(h.contactEnergy ?? 0, kickEnergy);
  const strength = strengthOf(energy);
  let flinchTicks = 0, recoil = 0;
  if (amount > 0 && source && source !== target && strength >= .59 && !deniesMotion(a,target,source,'flinch') && !isMotionFrozen(a,target) &&
      a.tick > (target.flinchUntil ?? -FLINCH_IMMUNITY) + FLINCH_IMMUNITY) {
    flinchTicks = Math.min(4, Math.max(1, Math.round(strength * 4)));
    target.flinchUntil = a.tick + flinchTicks;
  }
  if (solidStrike && source && appliedKick > 0 && amount > 0) {
    // Melee mounts absorb most of the kick; the visible reaction is opposite
    // the contact normal. Proxies/remote attacks must not recoil their owner.
    const close = dist2(source,target) <= (source.r + target.r + 30) ** 2;
    if (close && !h.heroEntity && !deniesMotion(a,source,target,'recoil')) {
      if (source.recoilTick !== a.tick) { source.recoilTick = a.tick; source.recoilSpent = 0; }
      recoil = Math.min(22 - source.recoilSpent, appliedKick * target.cl.mass * .075 / source.cl.mass);
      source.recoilSpent += recoil;
      source.kx -= h.nx * recoil; source.ky -= h.ny * recoil;
    }
  }
  return {impactEnergy:round(energy), impactStrength:roundedStrength(energy), flinchTicks, recoil:round(recoil)};
}

// Relative swept-circle test. The target moves between its previous and current positions too.
function swept(x0, y0, x1, y1, target, radius) {
  const x = x0 - target.px, y = y0 - target.py;
  const dx = x1 - target.x - x, dy = y1 - target.y - y;
  const length2 = dx * dx + dy * dy;
  const t = length2 ? clamp(-(x * dx + y * dy) / length2, 0, 1) : 0;
  return (x + dx * t) ** 2 + (y + dy * t) ** 2 <= radius ** 2;
}

export function createArena(builds, options = {}) {
  if (!builds.length || builds.length > 30 || new Set(builds.map(b => b.id)).size !== builds.length)
    throw new RangeError('경기에는 서로 다른 참가자 1~30명이 필요합니다.');
  const { id = 'arena', mode = 'duel', seed = 1, final = false } = options;
  const rumble = mode === 'rumble';
  // Solo rooms can also play a four-seat black/white fixture.
  const duoParty = mode === 'duo' && options.duoParty !== false;
  const columns = Math.ceil(Math.sqrt(builds.length * 1.32));
  const rows = Math.ceil(builds.length / columns);
  // Pre-authored signature scenarios place actors and borders in the old
  // coordinate space. Network builds never forward combatTuning.
  const classic = options.combatTuning?.classicLayout === true;
  // Offline archive regression fixture only. Network rooms do not pass tuning,
  // and signature builds always play on the current court.
  const impact = !rumble && !classic && builds.length===2 && builds.every(b=>b.rulesetId===SIGNATURE_RULESET);
  const side=mode==='duo'?options.combatTuning?.duoSide??DUO_SIDE:impact?IMPACT_SIDE:options.combatTuning?.archived232===true&&!builds.some(b=>b.rulesetId===SIGNATURE_RULESET)?232:DUEL_SIDE;
  const width = rumble ? Math.max(304, columns * 89) : classic ? 290 : side;
  const height = rumble ? Math.max(226, rows * 85) : classic ? 218 : side;
  const random = randomStream(seed);
  const positions = shuffled(Array.from({ length: rows * columns }, (_, i) => i), random);
  const balls = builds.map((build, i) => {
    const profile = build.rulesetId===SIGNATURE_RULESET
      ? signatureProfile(build.classId,build.level,build) : CLASSES[build.classId] ?? CLASSES.basic;
    const variant = build.ballId ? getBall(build.ballId) : null;
    const modifiers = variant?.classId === profile.id ? variant.modifiers ?? {} : {};
    const cl = { ...profile, speed: profile.speed * (modifiers.speed ?? 1) };
    const level = clamp(Math.trunc(Number(build.level) || 0), 0, 19);
    const cell = positions[i];
    const x = ((cell % columns) + .35 + random() * .3) * width / columns;
    const y = (Math.floor(cell / columns) + .35 + random() * .3) * height / rows;
    const theta = random() * TAU;
    const stats = build.rulesetId===SIGNATURE_RULESET ? signatureStats(cl.id,level,modifiers,build.prestige,build,profile,duoParty) : null;
    if(stats?.contactScale)cl.mass=stats.mass;
    const maxHp=stats?.maxHp??(rules.hpBase+level*rules.hpPerLevel)*cl.hpScale*(modifiers.hp??1)*(duoParty?1.20:1);
    const atk = stats?.baseAttack ?? (rules.attackBase + level * rules.attackPerLevel) * (modifiers.attack ?? 1);
    const ball = {
      id: build.id, name: build.name, classId: cl.id, level, ...(stats&&build.prestige?{prestige:build.prestige}:{}),
      ...(stats?.contactScale?{contactScale:stats.contactScale,finalBulkPick:build.finalBulkPick}:{}), element: stats ? cl.element : build.element ?? cl.element, cl, traitId: build.traitId??null,
      ballId: build.ballId ?? null, path: build.path ?? null, ballName: variant?.name ?? cl.name,
      portraitKey: variant?.portraitKey ?? cl.id, glyph: variant?.glyph ?? cl.icon,
      x, y, px: x, py: y, r: options.combatTuning?.radius??rules.radius, vx: Math.cos(theta) * cl.speed, vy: Math.sin(theta) * cl.speed,
      heading: theta, angle: random() * TAU, hp: maxHp, maxHp,initialMaxHp:maxHp, atk,
      alive: true, rank: 0, kills: 0, damage: 0, effective: 0, blocked: 0, tie: 0,decisionLedger:createDecisionLedger(),
      charge: 0, next: 30 + Math.floor(random() * 36), blockedAt: -999, rushAt: -999, dashUntil: -1,
      immunity: new Map(), dots: new Map(), delayed: null, wallHit: null, lastHit: -999, elimTick: null,
      slowUntil: -1, slowFactor: 1, teleportedAt: -1, combo: 0, beat: 0, rage: 0, rageUntil: -1,
      tether: null, killedById: null, killedByName: null, cause: null, kx:0,ky:0, state:{}, awakeningUsed:false, awakeningUntil:-1,
    };
    if(stats&&build.lastPickId!=null){
      Object.assign(ball,selectedPick(build));
      applyPickStats(ball);
    }
    ball.baseRadius=ball.r;configureTactic(ball);ball.baseCombat={...ball.cl};configureEvolution(ball);configureAwakening(ball);configureHero(ball);return ball;
  });
  // Preserve the original physical ordering and its RNG consumption. Combat
  // targeting/killer attribution use this index, independent of display IDs.
  shuffled(balls,random).forEach((b,i)=>{b.tie=i;});
  // This separate order is consulted only after every combat criterion ties.
  shuffled([...balls].sort((b,c)=>String(b.id).localeCompare(String(c.id))),randomStream(`${seed}:decision-order`)).forEach((b,i)=>{b.decisionTie=i;});
  const a = {
    id, mode, seed, duoParty, hasHeroes:balls.some(b=>b.hero), width, height, inset: 0, tick: 0, balls, index: new Map(balls.map(b => [b.id, b])), outcomePolicy:options.outcomePolicy??'tournament',
    random, objects: [], events: [], tickEvents:[],eventOverflow:false, seq: 0, serial: 0, pending: [], done: false, reason: '', results: [],
    limitTicks: rules.hz * (rumble ? rules.rumbleSeconds : final ? rules.finalSeconds : rules.duelSeconds),
    pressureTick: rumble?rules.hz*rules.rumblePressure:Infinity,
    combatVersion:COMBAT_VERSION,burningStartTick:BURNING_START_TICK,burning:false,lastDuelDamage:0,
    // Local analysis fixtures only; network room builds never forward these.
    combatTuning:options.combatTuning?{...options.combatTuning}:undefined,
  };
  if(mode==='duo')initDuo(a,builds);
  if (impact||a.duo) a.impact = {last:0,raw:-Infinity,adjusted:-Infinity,boostAt:-Infinity,contacts:[]};
  configureDomains(a);
  configureSignature(a,builds);
  for(const b of a.balls)cycleArmor(a,b);
  if(a.sig){
    a.armorEvent=(b,kind,state)=>emit(a,'armor',kind,b,null,b.x,b.y,{
      rootAttackId:state.root,reason:state.reason,fromTick:state.fromTick,
      untilTick:kind==='armor-start'?state.untilTick:a.tick,procDepth:1});
    configureExpansion(a,mechanics);
  }
  if(options.limitTicks)a.limitTicks=Math.min(a.limitTicks,Math.max(1,Math.trunc(options.limitTicks)));
  if (balls.length === 1) finish(a, '단독 출전');
  return a;
}

function emit(a, type, kind, owner, target, x, y, extra = {}, paidHit, amount) {
  const seq=++a.seq;
  const event={ seq,matchId:a.id,eventId:`${a.id}:${seq}`,rootAttackId:extra.rootAttackId??extra.attackId??`${a.id}:event:${seq}`,tick:a.tick,type,kind,
    sourceId:owner?.id??null,targetId:target?.id??null,source:owner?.id??null,target:target?.id??null,
    x:round(x),y:round(y),damage:0,blocked:0,impulse:0,element:owner?.element??'neutral',reasonTags:[],procDepth:0,...extra };
  if(a.duo&&owner)Object.assign(event,{ownerId:owner.id,teamId:owner.teamId});
  a.events.push(event);
  // Link the release and its contacts without changing the simulation's
  // attack budgets. Projectile/field emissions already carry their own root.
  if(a.abilityRevision>=5&&owner){
    if(type==='skill'&&['beam','icewave','portal','dash'].includes(kind)){
      event.rootAttackId=a.id+':'+owner.id+':'+a.tick+':'+(kind==='portal'?'portalstrike':kind);
      if(kind==='dash')owner.state.dashCast=event.rootAttackId;
    }
    if(type==='hit'&&kind==='dash'&&owner.state.dashCast)event.rootAttackId=owner.state.dashCast;
  }
  if(a.tickEvents.length<AUTHORITATIVE_EVENTS_PER_TICK)a.tickEvents.push(event);else a.eventOverflow=true;
  if (a.events.length > rules.eventBuffer) a.events.shift();
  if(a.sig){
    observeMoment(a,event,paidHit,amount);
    signatureSignal(a,event,owner,target);
  }
  if(event.abilityId)return;
  if(owner&&['hit','wall','block','skill','heal'].includes(type))evolutionSignal(a,owner,'event',event,mechanics);
  if(owner&&(type==='evo-ready'||type==='evo-activate'||type==='heal'&&['mythic-lifesteal','domain-lifesteal'].includes(kind)))awakeningSignal(a,owner,'event',event,mechanics);
  if(type==='hit'&&target)evolutionSignal(a,target,'taken',event,mechanics);
  if(owner){domainLegacyFinisherSignal(a,owner,event,mechanics);domainSignal(a,owner,event,mechanics);}
}
function combatScale(b,key){return awakeningScale(b,key)??evolutionScale(b,key);}
function action(a,b,kind,detail={}){
  if(b.hero)return false;
  if(!b.evolution.ready&&!b.awakeningState?.ready&&!b.domainState?.signatureAvailable&&!['phoenix','rewind'].includes(b.classId))return false;
  const activated=evolutionAction(a,b,kind,mechanics,detail);
  awakeningAction(a,b,kind,mechanics,detail);
  if(activated&&b.classId==='trinity'){
    const shared=new Set();for(let i=0;i<3;i++)shoot(a,b,'triad-crescent',b.angle+i*TAU/3,{power:.35,shotSpeed:270,shotLife:35,shotR:6,maxTargets:1,rootAttackId:b.evolution.root,projectile:{hit:shared,derived:true}});
  }
  return activated;
}

export function boltPoint317(a,target,level){
  const dt=level>=14?.27:.22,lo=a.inset+target.r;
  const reflect=(p,v,size)=>{
    const q=p+v*dt,hi=size-lo;
    return clamp(q<lo?2*lo-q:q>hi?2*hi-q:q,lo,hi);
  };
  return {x:reflect(target.x,target.vx+(target.kx??0),a.width),
    y:reflect(target.y,target.vy+(target.ky??0),a.height)};
}

export function reward317(a,h){
  const {source:b,target:t,kind:k}=h;
  if(!b?.sig||!b.alive||!t.alive||b===t||allied(b,t)||h.reactive||h.damageCopy||h.projectile?.reflected)return;
  if(k==='body'&&b.armor?.reason==='pure-lv20')h.reward317='pure-lv20';
  if(k==='dash'&&b.classId==='bolt'){h.reward317='bolt';h.power*=1.16;}
  if(k==='portalstrike'&&b.classId==='portal'&&b.level<19){
    const dot=(b.x-t.x)*(t.vx+(t.kx??0))+(b.y-t.y)*(t.vy+(t.ky??0));
    if(dot<0){h.power*=1.24;h.reward317='ambush';}
  }
  if(k==='shadow'&&b.classId==='summoner'&&h.projectile?.id){
    const mark=b.state.link317?.get(t.id);
    if(mark?.id===h.projectile.id){h.power=0;return;}
    if(mark&&a.tick-mark.at<48){h.power*=1.85;h.reward317='chain';}
  }
}

function nearby(a, center, range, owner, cap, exclude) {
  const max = range * range;
  return a.balls.filter(b => b.alive && !b.submerged323 && b !== owner && !allied(b,owner) && !exclude?.has(b.id) && dist2(b, center) <= max)
    .sort((p, q) => dist2(p, center) - dist2(q, center) || p.tie - q.tie).slice(0, cap);
}

function aimTarget(a,b,range=Infinity,origin=b){
  const candidates=[...nearby(a,origin,range,b,30).filter(q=>q.hero?.phase!=='burrow').slice(0,1),...a.objects.filter(o=>o.kind==='decoy'&&o.owner!==b&&!allied(o.owner,b)&&o.hp>0&&o.expires>a.tick&&dist2(o,origin)<=range*range)];
  return candidates.sort((x,y)=>dist2(x,origin)-dist2(y,origin))[0];
}

function hit(a, source, target, kind, power, origin = source, options = {}) {
  if(target.submerged323||source?.submerged323||!target.alive||target.hp<=0||a.duo&&source&&(!source.alive||source!==target&&allied(source,target)))return;
  const [nx, ny] = unit(target.x - origin.x, target.y - origin.y);
  const h={ channel:'skill',source, target, kind, power, nx, ny, x: target.x - nx * target.r,
    y: target.y - ny * target.r, ...(origin.ownerId&&Number.isFinite(origin.angle)?{weaponAngle:origin.angle}:{}),...options,attackId:options.attackId??`${a.id}:${source?.id??'world'}:${a.tick}:${kind}` };
  h.contactEnergy ??= movingHitEnergy(origin, h);
  if(source&&!options.abilityId){action(a,source,kind,{target,rootAttackId:h.attackId,heroBudgetIds:h.heroBudgetIds??h.projectile?.budgetIds??[]});h._basePush=h.push;evolutionHit(a,h,mechanics);if(h.slowTicks&&!h.domainId&&!h.awakeningId&&!h.projectile?.awakeningId&&!kind.startsWith('mythic-'))h.domainOrdinarySlow={ticks:h.slowTicks,factor:h.slowFactor??.62};awakeningHit(a,h,mechanics);}
  if(!options.abilityId)domainPrepareHit(a,h,origin);
  if(!h.cancelled&&kind==='bloom'&&source?.sig&&source.classId==='seed'&&origin.seedStage>0){
    h.power*=origin.seedStage===2?1.55:1.22;
    h.seedStage=origin.seedStage;
    h.reward317='bloom';
  }
  if(h.cancelled&&(h.projectile?.domainBase||h.projectile?.domainOriginal))h.projectile.hit?.delete(target.id);
  if(source?.classId==='scrap_mech'&&origin.part==='drone')observeDrone(h);
  if(!h.cancelled)a.pending.push(h);
}

function ready(owner, key, tick, interval) {
  if ((owner.immunity.get(key) ?? 0) > tick) return false;
  owner.immunity.set(key, tick + interval);
  return true;
}

function spawn(a, owner, kind, props, field = false) {
  // Predictive attacks treat a mirror as a target. Unlike a moving orb it
  // has no motor or recoil, so all four components must explicitly be zero.
  if (kind === 'decoy') props = {...props, vx:0, vy:0, kx:0, ky:0};
  props={...props,field,_baseAwakening:{...props}};evolutionObject(a,owner,kind,props,mechanics);awakeningObject(a,owner,kind,props,mechanics);if(props.skipSpawn)return;
  if (a.objects.filter(o => o.field === field).length >= (field ? rules.fieldLimit : rules.projectileLimit)) return;
  const mine = a.objects.filter(o => o.field === field && o.owner === owner);
  if (mine.length >= (field ? rules.fieldsPerOwner : rules.projectilesPerOwner)) {
    a.objects.splice(a.objects.indexOf(mine[0]), 1);
  }
  if(a.sig)reserveLegacy(a,owner,field);
  const tags=attackTags(kind);
  const object={ tags,creatorId:owner.id,damageOwnerId:owner.id,id: 'o' + (++a.serial), owner, kind, field, x: owner.x, y: owner.y, born: a.tick, ...props };if(a.duo)Object.assign(object,{teamId:owner.teamId,ownerId:owner.id,rootAttackId:object.rootAttackId??object.id});
  a.objects.push(object);
  if(a.judges321&&field&&['seed','gravity','wallsegment','mycelium','hero-turret'].includes(kind))
    place321({a,b:owner,tick:a.tick},object.id);
  emit(a,field?'field':'shot',kind,owner,null,object.x,object.y,{objectId:object.id,
    ...(a.sig&&reflectedPower({projectile:object})?{reflected:true,creatorId:object.creatorId}:{}),
    rootAttackId:object.rootAttackId??object.id,r:object.r,angle:Math.atan2(object.vy??0,object.vx??1),expires:object.expires,summon:!!object.summon,evolutionId:object.evolutionId,awakeningId:object.awakeningId,reasonTags:[object.summon||kind==='familiar'||kind==='decoy'?'summon':field?'field':'projectile']});
}

function shoot(a, b, kind, angle, spec = b.cl) {
  const vx = Math.cos(angle), vy = Math.sin(angle);
  const origin = spec.origin ?? b;
  spawn(a, b, kind, {
    x: origin.x + vx * (origin.r ?? b.r), y: origin.y + vy * (origin.r ?? b.r),
    vx: vx * (spec.shotSpeed ?? 270), vy: vy * (spec.shotSpeed ?? 270),
    r: spec.shotR ?? 6, expires: a.tick + (spec.shotLife ?? 65), power: spec.power ?? 1, hit: new Set(),
    maxTargets: (spec.maxTargets ?? 1)+(b.trait?.id==='pulse_focus'?b.trait.params.pierce:0), push: spec.push || 0,rootAttackId:spec.rootAttackId??`${a.id}:${b.id}:${a.tick}:${kind}`,
    reflected: spec.reflected ?? (kind === 'shard' ? 1 : 0), homing: spec.homing ?? 0,
    summon:spec.summon??false,...spec.projectile,
  });
}

function pulse(a, b, kind, origin, range, power, maxTargets, push = 0, reactive = false) {
  emit(a, 'skill', kind, b, null, origin.x, origin.y, { r: range });
  for (const target of nearby(a, origin, range, b, maxTargets)) hit(a, b, target, kind, power, origin, { push, reactive,field:Boolean(origin.field),...ordinaryDomainFieldHit(origin,range,power,push),awakeningId:origin.awakeningId,awakeningRoot:origin.awakeningRoot,evolutionId:origin.evolutionId,attackId:origin.rootAttackId??origin.awakeningRoot??(origin.field?origin.id:null)??`${a.id}:${b.id}:${a.tick}:${kind}` });
}

function onTimer(a, b) {
  const { cl } = b, t = a.tick;
  evolutionTick(a,b,mechanics);awakeningTick(a,b,mechanics);
  if(['ring','trinity','saw'].includes(b.classId))action(a,b,'orbit');
  if (t > b.slowUntil) b.slowFactor = 1;
  if (b.tether) {
    const { target, until } = b.tether;
    if (!target.alive || t > until) b.tether = null;
    else if(!deniesMotion(a,target,b,'tether')) {
      const [nx, ny] = unit(b.x - target.x, b.y - target.y);
      target.vx += nx * (cl.pull ?? 140) / 12;
      target.vy += ny * (cl.pull ?? 140) / 12;
    }
  }
  for (const [key, dot] of b.dots) {
    if (t > dot.end) { b.dots.delete(key); continue; }
    if (t >= dot.next) {
      hit(a, dot.owner, b, dot.kind, dot.power * dot.stacks, dot.owner, { reactive: true, channel:'dot', attackId: dot.attackId });
      dot.next += 30;
    }
  }
  const state=b.sig?.state,clock=state?.clock;
  if(state?.focus?.at===t){
    const f=state.focus;delete state.focus;
    shoot(a,b,'prism',f.angle,{...cl,...f,power:cl.power*.6,projectile:{white:true,focus:true}});
    emit(a,'skill','spectrum-focus',b,b.sig.enemy,f.origin.x,f.origin.y,{angle:f.angle,rootAttackId:f.rootAttackId});
  }
  if(clock?.rift?.at===t){
    const r=clock.rift;delete clock.rift;
    const target=a.duo?a.index.get(r.targetId):b.sig.enemy;
    emit(a,'skill','time-rift',b,target,r.x,r.y,{r:38,rootAttackId:r.root});
    if(target?.alive&&Math.hypot(target.x-r.x,target.y-r.y)<=38+target.r)
      hit(a,b,target,'echo',cl.power*r.share,r,{reactive:true,attackId:r.root,timeRift:true});
  }
  if (b.delayed && b.delayed.at <= t&&clock?.request?.echo!==b.delayed) {
    const { target } = b.delayed;
    if (target.alive) hit(a, b, target, 'echo', cl.power*(b.delayed.share??1), b, { reactive: true,attackId:b.delayed.rootAttackId });
    b.delayed = null;
  }
  if (b.classId === 'tide' && b.charge >= 2 && !(b.awakeningState?.ready&&t-b.awakeningState.readyAt<18)) {
    action(a,b,'surge');pulse(a, b, 'surge', b, cl.range*combatScale(b,'range'), cl.power, cl.maxTargets, cl.push, true);
    b.charge = 0;
  }
  if(b.disarm321){
    // Only uncommitted recurring actions can move. Never delay a release,
    // a charged counter, a running form or a hero's recovery transition.
    const h=b.hero,s=b.state;
    const timer=h?.phase==='idle'&&!h.pending&&!b.awakeningState?.ready?h:
      !h&&!b.sig.adapter&&!b.charge&&!s.portalExit&&!s.bladeAim&&!s.punchAim&&!s.aiming&&!s.sweeping&&!s.away&&
        ['bolt','ninja','magnet','seed','gravity','prism','blade','elastic','beam','frost','portal','summoner',
          'chain','idol','star','returner','mason','thermal','cards','sniper','greatsword','storm','current','mycelium'].includes(b.classId)?b:null;
    if(timer&&t>=timer.next&&repeat321({a,b,tick:t}))timer.next=t+21;
  }
  if(heroTimer(a,b,mechanics))return;
  if(newTimer(a,b,mechanics))return;
  if (t < b.next) return;
  switch (b.classId) {
    case 'bolt':
    case 'ninja': {
      if (!b.charge) {
        const target = a.duo&&!b.sig.enemy.submerged323?b.sig.enemy:nearby(a, b, Infinity, b, 1)[0];
        if (!target) break;
        // Lock the cue once. A later wall bounce or change of target cannot steer it.
        const point=a.sig&&b.classId==='bolt'?boltPoint317(a,target,b.level):target;
        b.aim = Math.atan2(point.y-b.y,point.x-b.x);
        b.charge = 1; b.next = t + cl.windup;
        emit(a, 'skill', 'charge', b, null, b.x, b.y, { angle: b.aim });
      } else {
        action(a,b,b.classId==='ninja'?'shadowdash':'dash');
        b.vx = Math.cos(b.aim) * cl.dashSpeed*combatScale(b,'dashSpeed'); b.vy = Math.sin(b.aim) * cl.dashSpeed*combatScale(b,'dashSpeed');
        assignDomainBodyValue(a,b,'ball','dashUntil',t+Math.round(cl.dashTicks*combatScale(b,'dashTicks')),t+Math.round(cl.dashTicks*evolutionScale(b,'dashTicks'))); b.charge = 0; b.next = t + cl.cooldown;
        if (b.classId === 'ninja') {
          spawn(a, b, 'afterimage', { r: 34, expires: t + 35, power: (cl.power ?? 1.7) * .35 }, true);
        }
        emit(a, 'skill', b.classId === 'ninja' ? 'shadowdash' : 'dash', b, null, b.x, b.y, { angle: b.aim });
      }
      break;
    }
    case 'magnet': {
      action(a,b,'arc');
      let source = b;
      const seen = new Set();
      for (let jump = 0; jump < cl.maxTargets; jump++) {
        const target = nearby(a, source, jump ? cl.chainRange*combatScale(b,'chainRange') : cl.range*combatScale(b,'range'), b, 1, seen)[0];
        if (!target) break;
        hit(a, b, target, 'arc', cl.power * cl.falloff ** jump, source, { fromX: round(source.x), fromY: round(source.y) });
        seen.add(target.id); source = target;
      }
      b.next = t + (seen.size ? cl.cooldown : 6);
      break;
    }
    case 'seed':
      action(a,b,'seed');
      if(b.awakeningState.seedFinalArmedAt!==t)spawn(a, b, 'seed', { r: cl.triggerRange, expires: t + cl.life }, true);
      b.next = t + cl.cooldown;
      break;
    case 'gravity':
      action(a,b,'gravity');
      spawn(a, b, 'gravity', { r: cl.range, expires: t + cl.life }, true);
      b.next = t + cl.cooldown;
      break;
    case 'prism': {
      const target = aimTarget(a,b);
      if (target) {
        action(a,b,'prism');
        const angle = Math.atan2(target.y - b.y, target.x - b.x);
        if(b.sig)splitSpectrum(a,b,angle,combatScale(b,'spread'),shoot,emit);
        else for (const delta of [-.17, 0, .17]) shoot(a, b, 'prism', angle + delta*combatScale(b,'spread'));
      }
      b.next = t + cl.cooldown;
      break;
    }
    case 'blade': {
      // Keep the original full cycle and damage budget, but commit the firing
      // direction before release so moving across the warning can avoid it.
      if(!b.state.bladeAim){
        const target=aimTarget(a,b);if(!target){b.next=t+6;break;}
        b.state.bladeAim={angle:Math.atan2(target.y-b.y,target.x-b.x)};
        b.aim=b.state.bladeAim.angle;b.next=t+24;
        emit(a,'skill','bladecharge',b,target,b.x,b.y,{angle:b.aim,duration:24,r:cl.shotR??8});break;
      }
      const aim=b.state.bladeAim.angle;b.state.bladeAim=null;
      action(a,b,'crescent');shoot(a,b,'crescent',aim,{...cl,maxTargets:2});
      b.next=t+Math.max(1,(cl.cooldown??90)-24);
      break;
    }
    case 'elastic': {
      if(!b.state.punchAim){const target=nearby(a,b,cl.range??90,b,1)[0];if(!target){b.next=t+8;break;}b.state.punchAim={angle:Math.atan2(target.y-b.y,target.x-b.x)};b.next=t+12;emit(a,'skill','punchcharge',b,target,b.x,b.y,{angle:b.state.punchAim.angle,r:cl.range??90,duration:12});break;}
      const aim=b.state.punchAim.angle,baseRange=(cl.range??90)*combatScale(b,'range'),longPunch=b.state.punchAim.domainLong&&domainSourceAllowed(a,b);b.state.punchAim=null;action(a,b,'punch');
      const target=nearby(a,b,baseRange*(longPunch?1.12:1),b,4).find(q=>(Math.hypot(q.x-b.x,q.y-b.y)<=baseRange+q.r||longPunch&&domainSourceAllowed(a,b,q))&&Math.abs(Math.atan2(Math.sin(Math.atan2(q.y-b.y,q.x-b.x)-aim),Math.cos(Math.atan2(q.y-b.y,q.x-b.x)-aim)))<=(longPunch?.32:.42));
      if (target) {
        hit(a, b, target, 'punch', cl.power ?? 1.1, b,
          { push: cl.push ?? 145, fromX: round(b.x), fromY: round(b.y),...(longPunch&&Math.hypot(target.x-b.x,target.y-b.y)>baseRange+target.r?{domainId:b.domainState.id,awakeningId:b.awakeningState.id,heroBudgetIds:[b.awakeningState.root]}:{}) });
        emit(a, 'skill', 'stretch', b, target, target.x, target.y, { fromX: round(b.x), fromY: round(b.y) });
        const recoil=evolutionEffect(b,'recoil');b.kx-=Math.cos(aim)*recoil;b.ky-=Math.sin(aim)*recoil;
      }
      emit(a,'skill','punch-release',b,target,b.x,b.y,{angle:aim,r:baseRange*(longPunch?1.12:1),halfAngle:longPunch?.32:.42,miss:!target});b.next=t+(cl.cooldown??75);
      break;
    }
    case 'beam': {
      if (!b.charge) {
        const target = nearby(a, b, Infinity, b, 1)[0];
        if (!target) break;
        const lead = (cl.windup ?? 36) * .75 / rules.hz;
        const start = projectedPoint(a, b, lead), end = projectedPoint(a, target, lead);
        b.aim = Math.atan2(end.y - start.y, end.x - start.x);
        b.charge = 1; b.next = t + (cl.windup ?? 36);
        emit(a, 'skill', 'beamcharge', b, null, b.x, b.y, { angle: b.aim, r: cl.range ?? 310,beamR:(cl.beamR??9)*combatScale(b,'beamR')*(b.trait?.id==='pulse_focus'?b.trait.params.width:1) });
      } else {
        action(a,b,'beam');
        const range = cl.range ?? 310, dx = Math.cos(b.aim), dy = Math.sin(b.aim);
        const candidates = a.balls.filter(target => {
          if (!target.alive || target.submerged323 || target === b || allied(target,b)) return false;
          const x = target.x - b.x, y = target.y - b.y, along = x * dx + y * dy;
          return along >= 0 && along <= range && Math.abs(x * dy - y * dx) <= target.r + (cl.beamR ?? 9)*combatScale(b,'beamR')*(b.trait?.id==='pulse_focus'?b.trait.params.width:1);
        }).sort((p, q) => dist2(p, b) - dist2(q, b) || p.tie - q.tie).slice(0, cl.maxTargets ?? 4);
        const foe=b.sig?.enemy;
        const guarded=!a.duo&&foe?.sig.state.shadow?guardRay(foe,b.x,b.y,b.x+dx*range,b.y+dy*range,cl.beamR??9,
          (cl.power??1.45)*b.atk,a.id+':'+b.id+':'+a.tick+':beam'):0;
        candidates.forEach((target,i)=>{
          const absorbed=a.duo&&target.sig.state.shadow?guardRay(target,b.x,b.y,b.x+dx*range,b.y+dy*range,cl.beamR??9,
            (cl.power??1.45)*b.atk,a.id+':'+b.id+':'+a.tick+':beam'):guarded;
          const power=(cl.power??1.45)*.88**i-absorbed/b.atk;
          if(power>1e-8)hit(a,b,target,'beam',power,b,{fromX:round(b.x),fromY:round(b.y),push:75});
        });
        domainBeamRelease(a,b,candidates,mechanics);
        emit(a, 'skill', 'beam', b, null, b.x, b.y,
          { endX: round(b.x + dx * range), endY: round(b.y + dy * range), angle: b.aim,r:(cl.beamR??9)*combatScale(b,'beamR')*(b.trait?.id==='pulse_focus'?b.trait.params.width:1) });
        const recoil=evolutionEffect(b,'recoil',25);b.kx-=dx*recoil;b.ky-=dy*recoil;
        b.charge = 0; b.next = t + (cl.cooldown ?? 150);
      }
      break;
    }
    case 'frost': {
      // A missed opportunity is a short wait, not a cast. Keep the ordinary
      // cooldown and all earned evolutions until a target is actually near.
      if (!nearby(a, b, (cl.range ?? 80) * combatScale(b, 'range'), b, 1).length) {
        b.next = t + 38;
        break;
      }
      action(a,b,'icewave');const range = (cl.range ?? 80)*combatScale(b,'range');
      emit(a, 'skill', 'icewave', b, null, b.x, b.y, { r: range });
      for (const target of nearby(a, b, range, b, cl.maxTargets ?? 4)) {
        hit(a, b, target, 'icewave', cl.power ?? .65, b,
          { slowTicks: cl.slowTicks ?? 90, slowFactor: cl.slowFactor ?? .62 });
      }
      b.next = t + (cl.cooldown ?? 135);
      break;
    }
    case 'portal': {
      if(!b.state.portalExit){const target=nearby(a,b,Infinity,b,1)[0];if(!target){b.next=t+8;break;}const [nx,ny]=unit(target.vx,target.vy),gap=b.r+target.r+7;b.state.portalExit={x:clamp(target.x+target.vx*.12-nx*gap,a.inset+b.r,a.width-a.inset-b.r),y:clamp(target.y+target.vy*.12-ny*gap,a.inset+b.r,a.height-a.inset-b.r),targetId:target.id};b.next=t+12;emit(a,'skill','portal-warning',b,target,b.state.portalExit.x,b.state.portalExit.y,{fromX:b.x,fromY:b.y,r:38,duration:12});break;}
      const exit=b.state.portalExit;b.state.portalExit=null;const target=a.index.get(exit.targetId);
      if (target?.alive) {
        action(a,b,'portalstrike');
        const fromX = b.x, fromY = b.y;
        const edge = a.inset + b.r;
        b.x = clamp(exit.x, edge, a.width - edge);
        b.y = clamp(exit.y, edge, a.height - edge);
        // Reset the sweep origin: teleportation must not damage every crossed ball.
        b.px = b.x; b.py = b.y; b.teleportedAt = t;
        const [vx, vy] = unit(target.x - b.x, target.y - b.y);
        b.vx = vx * cl.speed; b.vy = vy * cl.speed;
        if(dist2(b,target)<=(38+target.r)**2)hit(a, b, target, 'portalstrike', cl.power ?? 1.05, b, { push: 65 });
        emit(a, 'skill', 'portal', b, target, b.x, b.y, { fromX: round(fromX), fromY: round(fromY) });
      }
      b.next = t + (cl.cooldown ?? 145) + 30;
      break;
    }
    case 'summoner': {
      action(a,b,'familiar');
      const companions = a.objects.filter(o => o.owner === b && o.kind === 'familiar');
      const firstUpgrade=evolutionEffect(b,'familiarRadius')&&!b.evolution.familiarApplied;
      if (!firstUpgrade&&companions.length >= (b.trait?.id==='squad_focus'?b.trait.params.count:2)) a.objects.splice(a.objects.indexOf(companions.find(o=>!o.upgraded)??companions[0]), 1);
      spawn(a, b, 'familiar', { r: 7, angle: b.angle, expires: t + 225, next: t + 8 }, true);
      emit(a, 'skill', 'summon', b, null, b.x, b.y, { r: 35 });
      b.next = t + (cl.cooldown ?? 90);
      break;
    }
    case 'chain': {
      action(a,b,'chain');
      const target = nearby(a, b, cl.range ?? 110, b, 1)[0];
      if (target) {
        hit(a, b, target, 'chain', cl.power ?? .6, b,
          { push: -(cl.pull ?? 140)*combatScale(b,'pull'), fromX: round(b.x), fromY: round(b.y) });
        b.tether = { target, until: t + Math.round(27*combatScale(b,'tetherTicks')) };
      }
      b.next = t + (target ? cl.cooldown ?? 110 : 8);
      break;
    }
    case 'idol': {
      action(a,b,'sonic');
      b.beat = (b.beat + 1) % 3;
      const crescendo = b.beat === 0;
      pulse(a, b, 'sonic', b, (cl.range ?? 95) * (crescendo ? 1.22 : 1)*combatScale(b,'range'),
        (cl.power ?? .65) * (crescendo ? 1.8 : 1), cl.maxTargets ?? 4, crescendo ? 145 : 38);
      emit(a, 'skill', 'beat', b, null, b.x, b.y, { beat: crescendo ? 3 : b.beat });
      b.next = t + (cl.cooldown ?? 105);
      break;
    }
    case 'star': {
      const target = aimTarget(a,b);
      if (target) {
        action(a,b,'starcounter');
        const charged = b.charge > 0, angle = Math.atan2(target.y - b.y, target.x - b.x);
        shoot(a, b, 'starcounter', angle, { ...cl, power: (cl.power ?? .9) * (charged ? 1.65 : .60),
          shotSpeed: 310, shotR: charged ? 8 : 5, shotLife: 70, maxTargets: 1, reflected: charged ? 1 : 0,rootAttackId:charged?b.state.absorbedRoot:undefined });
        if (charged) emit(a, 'skill', 'starburst', b, target, b.x, b.y, { r: 30 });
      }
      b.charge = 0; b.next = t + (cl.cooldown ?? 115);
      break;
    }
    case 'berserk': {
      if (b.rage < 30) { b.next = t + 6; break; }
      pulse(a, b, 'ragewave', b, cl.range ?? 65, (cl.power ?? 1.3) * (1 + b.rage / 100), 3, 155);
      b.rage = Math.max(0, b.rage - 30); b.rageUntil = t + 80;
      b.next = t + (cl.cooldown ?? 120);
      break;
    }
  }
}

function move(a, b) {
  const { cl } = b;
  if(b.phiSpin)turnPhi317(a,b);
  if(!b.submerged323&&(held(a,b)||isMotionFrozen(a,b)||b.stun323>=a.tick)){b.px=b.x;b.py=b.y;return;}
  const pendulum=b.sig?.state.pendulum;
  if(pendulum&&movePendulum311(a,b,movementSlow(a,b)))return;
  // Close-range identities need a reachable contact window against autonomous
  // ranged fire. This is bounded turning, never a positional snap or a hit.
  const flinching = a.tick <= (b.flinchUntil ?? -1)&&!activeArmor(a,b);
  const approach=a.impact && b.classId==='mace' ? IMPACT_MACE : ENGAGEMENT_TURN[b.classId],burn=burningMultiplier(a),mayTurn=!flinching&&(!b.hero||['idle','charging','cooldown','folded'].includes(b.hero.phase));
  if(approach&&mayTurn&&b.dashUntil<a.tick&&!b.state.swing){const target=nearby(a,b,burn>1?200:165,b,1)[0];if(target){const distance=Math.hypot(target.x-b.x,target.y-b.y),stop=cl.orbit?cl.orbit+Math.max(0,b.r-15)+target.r*.45:b.hero?(b.classId==='one_punch'?72:55)+target.r:b.r+target.r+4;if(distance>stop){const facing=Math.atan2(b.vy,b.vx),wanted=Math.atan2(target.y-b.y,target.x-b.x),delta=Math.atan2(Math.sin(wanted-facing),Math.cos(wanted-facing)),turn=approach*burn,angle=facing+clamp(delta,-turn,turn),speed=Math.hypot(b.vx,b.vy);b.vx=Math.cos(angle)*speed;b.vy=Math.sin(angle)*speed;}}}
  const speed = Math.hypot(b.vx, b.vy);
  const sentence=b.sentence321;
  const restricted=sentence&&sentence.until>=a.tick&&!deniesMotion(a,b,sentence.judge,'sentence');
  const slow=movementSlow(a,b);
  const factor = (restricted?Math.min(slow,sentence.factor):slow) * (b.sig?.state.phi?.left?1.12:1) * (b.rageUntil >= a.tick ? 1.18 : 1);
  const desired = (b.dashUntil >= a.tick ? cl.dashSpeed*combatScale(b,'dashSpeed') : cl.speed * (b.sig?.fourView?(b.sig.state.drive??1):a.expansion?contactDrive(b,a.tick):1)) * factor;
  // During the brief local flinch the motor coasts. Earned momentum still
  // integrates and active ability clocks advance at their normal tick rate.
  const deployed=b.sig?.state.v321?.form==='deployed';
  const nextSpeed = deployed?desired:pendulum?.motion==='return'?speed:flinching && b.dashUntil < a.tick ? Math.min(speed * .975, rules.speedCap) :
    clamp(speed + (desired - speed) * .075*(b.sig?.state.recovery??1), cl.speed * .75 * factor, rules.speedCap * Math.min(1, factor));
  const [nx, ny] = unit(b.vx, b.vy);
  const f323=b.sig?.state.v323;
  const motor=f323?.motor?f323.motor*(b.submerged323?b.lastPickSpeed??1:factor):restricted?Math.min(desired,nextSpeed):nextSpeed;
  const heading=deployed&&!speed?b.sig.state.v321.direction:undefined;
  b.vx = (heading==null?nx:Math.cos(heading))*motor; b.vy = (heading==null?ny:Math.sin(heading))*motor;
  if(b.classId==='sig_rail')dispatch(b,'motor');
  b.heading = Math.atan2(b.vy, b.vx); b.px = b.x; b.py = b.y;
  const capScale=kickScale(b.kx,b.ky);
  b.kx*=capScale;b.ky*=capScale;
  const side=b.sig?.state.v321?.sidestep;
  const dx=b.vx+b.kx+(side?.vx??0),dy=b.vy+b.ky+(side?.vy??0);
  const totalSpeed=Math.hypot(dx,dy),motionScale=Math.min(1,rules.speedCap/Math.max(1,totalSpeed));
  if(!heroMove(a,b,mechanics)&&!newMove(a,b,mechanics)){b.x+=dx*motionScale/rules.hz;b.y+=dy*motionScale/rules.hz;}
  b.kx*=b.trait?.id==='stability'?b.trait.params.decay:.955;b.ky*=b.trait?.id==='stability'?b.trait.params.decay:.955;
  const lo = a.inset + b.r, right = a.width - lo, bottom = a.height - lo;
  let wall = false, wallNx=0, wallNy=0;
  const impactKx=b.kx,impactKy=b.ky;
  const incomingX=(b.x-b.px)*rules.hz, incomingY=(b.y-b.py)*rules.hz;
  if ((b.x < lo && b.vx+b.kx < 0) || (b.x > right && b.vx+b.kx > 0)) { wallNx=b.x<lo?-1:1;bounceAxis(b,'vx','kx',wallNx);wall=true; }
  if ((b.y < lo && b.vy+b.ky < 0) || (b.y > bottom && b.vy+b.ky > 0)) { wallNy=b.y<lo?-1:1;bounceAxis(b,'vy','ky',wallNy);wall=true; }
  b.x = clamp(b.x, lo, right); b.y = clamp(b.y, lo, bottom);
  // Credit only the actual tangent displacement, before a corner changes the tangent.
  const ride=b.sig?.state.rail39;
  if(ride?.sliding&&b.teleportedAt!==a.tick){
    ride.covered=Math.min(ride.goal,ride.covered+Math.max(0,(b.x-b.px)*ride.tx+(b.y-b.py)*ride.ty));
    ride.remaining=ride.goal-ride.covered;
  }
  b.previousAngle=b.angle;
  if(!(b.classId==='saw'&&(b.state.overheatUntil??-1)>=a.tick))b.angle = (b.angle + (cl.spin || .032)*combatScale(b,'spin')) % TAU;
  if (!wall||b.submerged323) return;
  if(b.phiSpin)delete b.phiSpin;
  if(b.armor)a.traceArmor?.(b,'wall');
  if(b.lastPickId==='accelerate'&&b.teleportedAt!==a.tick)accelerateOnBounce(b);
  if(!deployed&&b.classId!=='sig_pure_basic')engageOnBounce(a, b, wallNx, wallNy);
  const wallEnergy = kineticEnergy(cl.mass, Math.max(0,incomingX*wallNx)) + kineticEnergy(cl.mass, Math.max(0,incomingY*wallNy));
  b.heading = Math.atan2(b.vy, b.vx);
  const impact = b.wallHit;
  // An actual outward impact, rather than ordinary movement or corner correction,
  // can spend this attack root's one wall reaction against this target.
  if (impact && impact.until >= a.tick && !b.wallRoots?.has(impact.attackId) &&
      impact.nx*wallNx+impact.ny*wallNy>.25 && impactKx*wallNx+impactKy*wallNy>35) {
    (b.wallRoots??=new Set()).add(impact.attackId);
    const crush=impact.wallFullyCharged&&impact.source.sig&&impact.source.classId==='mace';
    hit(a, impact.source, b, 'wallslam', (impact.power??impact.source.cl.wallPower)*(crush?1.2:1), impact.source, { reactive: true, attackId: impact.attackId,awakeningId:impact.awakeningId,evolutionId:impact.evolutionId,
      nx:wallNx,ny:wallNy,x:b.x+wallNx*b.r,y:b.y+wallNy*b.r,impactOriginTick:impact.at,wallContact:true,contactEnergy:wallEnergy,wallFullyCharged:impact.wallFullyCharged,domainId:impact.domainId,heroBudgetIds:impact.heroBudgetIds,heroAttackCap:impact.heroAttackCap });
  }
  b.wallHit = null;
  emit(a, 'wall', 'bounce', b, null, b.x, b.y, { vx: round(b.vx), vy: round(b.vy),wallX:round(b.x+wallNx*b.r),wallY:round(b.y+wallNy*b.r),nx:wallNx,ny:wallNy,
    impactEnergy:round(wallEnergy), impactStrength:roundedStrength(wallEnergy) });
  if(a.expansion){
    // Keep the existing clamped bounce and recover its exact first contact
    // along this tick's motion. A corner has one timestamp, never two goals.
    const tx=wallNx&&incomingX?(b.x-b.px)*rules.hz/incomingX:Infinity;
    const ty=wallNy&&incomingY?(b.y-b.py)*rules.hz/incomingY:Infinity;
    const time=clamp(Math.min(tx,ty),0,1);
    const side=tx<=ty?(wallNx<0?'left':'right'):(wallNy<0?'top':'bottom');
    const e={nx:wallNx,ny:wallNy,incomingX,incomingY,speed:Math.hypot(incomingX,incomingY),x:b.x+wallNx*b.r,y:b.y+wallNy*b.r,
      time,side,cx:b.px+time*incomingX/rules.hz,cy:b.py+time*incomingY/rules.hz,outgoingX:b.vx+b.kx,outgoingY:b.vy+b.ky};
    dispatch(b,'wall',e);
    if(a.duo)a.duo.walls.push({b,e});else dispatch(b.sig.enemy,'enemy-wall',e);
  }
  tacticWall(a,b,emit);
  if(b.classId==='mace')b.state.wallCharge=Math.min(3,(b.state.wallCharge??0)+1);
  if (b.classId === 'crimson') b.charge = 1;
  if (b.classId === 'cannon') {
    b.charge = Math.min(2, b.charge + 1);
    if (b.charge === 2 && b.next <= a.tick) {
      action(a,b,'wave');
      shoot(a, b, 'wave', b.heading);
      const recoil=evolutionEffect(b,'recoil');b.kx-=Math.cos(b.heading)*recoil;b.ky-=Math.sin(b.heading)*recoil;
      b.charge = 0; b.next = a.tick + cl.cooldown;
    }
  }
}

// Scale only the ordinary contact component. Skill units, attack power
// and a shot's reserved base are independent of this adjustment.
export function ordinaryContact317(a,b,t){
  if(b.sig?.state.v323?.phase==='lunge')return 0;
  if(!b.sig)return 1;
  if(b.classId==='sig_golden'&&b.kickPair?.ownerId===b.id&&b.kickPair.targetId===t.id)return 1;
  return ordinaryBodyScale(b.classId,b.level,!!a.duo);
}

function contact(a, b, other) {
  const { cl } = b;
  const from = { x: b.px, y: b.py };
  if(other.sig?.state.shadow){
    const rest=bodyRemainder(a,b,other);
    if(rest){
      if(rest.remaining>1e-8)hit(a,b,other,'body',rest.remaining/b.atk,from,{attackId:rest.root,reactive:true});
      return;
    }
  }
  if(heroContact(a,b,other,mechanics))return;
  if(newContact(a,b,other,mechanics))return;
  if (b.classId === 'crimson' && b.charge) {
    hit(a, b, other, 'blaze', cl.power, from, { push: cl.push, status: 'burn' });
    b.charge = 0;
  } else if (['bolt', 'ninja'].includes(b.classId) && b.dashUntil >= a.tick) {
    hit(a, b, other, b.classId === 'ninja' ? 'shadowdash' : 'dash', cl.power, from);
  } else hit(a, b, other, b.rageUntil >= a.tick ? 'ragebody' : 'body', cl.bodyPower * (b.contactScale??1) * ordinaryContact317(a,b,other) * (b.rageUntil >= a.tick ? 1.19 : 1), from,{channel:'body'});
}

// Presentation has a six-tick stream per consumer. Keep one small ring so a
// terminal snapshot, a second viewer and the recorder can all see the same tick.
function motion(b) {
  const k = kickScale(b.kx, b.ky);
  const x = b.vx + b.kx*k, y = b.vy + b.ky*k;
  const speed = Math.hypot(x, y);
  const scale = Math.min(1, rules.speedCap / Math.max(1, speed));
  return { x:x*scale, y:y*scale, speed:speed*scale };
}

function constrained(a, b) {
  return b.hp <= 0 || b.wallHit || b.dashUntil >= a.tick || b.teleportedAt === a.tick ||
    b.tether || isMotionFrozen(a,b) || b.hero && b.hero.phase !== 'idle' ||
    Math.hypot(b.kx,b.ky) > 1 || b.blockedAt === a.tick;
}

// The collision solver uses the end-of-step normal. Presentation instead
// locates the first two touching surfaces on the swept segment, before
// overlap resolution changes either center. No new physics or event roots.
function noteContact(a, b, c, speed, nx, ny, state=a.impact) {
  const repeat = a.tick - state.raw <= 5;
  state.raw = a.tick;
  if (repeat) return;
  state.last = a.tick;
  const x = c.px-b.px, y = c.py-b.py;
  const dx = c.x-b.x-x, dy = c.y-b.y-y;
  const dot = x*dx+y*dy, len = dx*dx+dy*dy;
  const gap = x*x+y*y-(b.r+c.r)**2;
  const t = gap > 0 && len > 0 ? clamp((-dot-Math.sqrt(Math.max(0,dot*dot-len*gap)))/len,0,1) : 0;
  const dist = Math.hypot(x+t*dx,y+t*dy);
  const ux = dist ? (x+t*dx)/dist : nx, uy = dist ? (y+t*dy)/dist : ny;
  const edge = (dist+b.r-c.r)/2;
  state.pair = {
    x:state.impactX??round(b.px+t*(b.x-b.px)+ux*edge), y:state.impactY??round(b.py+t*(b.y-b.py)+uy*edge),
    ux:state.nx??ux, uy:state.ny??uy, speed, nx, ny, before:[motion(b),motion(c)],
    free:!constrained(a,b) && !constrained(a,c) && !(b.flinchUntil >= a.tick || c.flinchUntil >= a.tick),
    paid:0, hits:[]
  };
}

// Remaining room along the outward normal. Scaling both axes afterwards
// would also reduce tangential motion and change the angle of a glancing hit.
function headroom(x,y,nx,ny,cap) {
  const normal=x*nx+y*ny, tangent=x*ny-y*nx;
  return Math.sqrt(Math.max(0,cap*cap-tangent*tangent))-normal;
}

function resolveContact(a,state=a.impact) {
  const pair = state.pair;
  const orbs=a.duo?[state.b,state.t]:a.balls;
  if (!pair) return;
  state.pair = null;
  const {nx,ny,before,hits,paid} = pair;
  const after = orbs.map(motion);
  const delta = after.map((p,i)=>Math.abs((p.x-before[i].x)*nx+(p.y-before[i].y)*ny));
  const strength = roundedStrength(pair.energy);
  const j = delta[1] > delta[0] ? 1 : 0;
  const victim = orbs[j];
  if (IMPACT_REBOUND && strength >= .60 && pair.free && (paid & (1<<j)) &&
      delta[j] > 0 && delta[j] >= delta[1-j]*1.15 && a.tick-state.boostAt >= rules.bodyCooldown &&
      hits.every(h=>h.kind==='body' && !h.blocked && !h.push) &&
      !orbs.some(b=>constrained(a,b))) {
    const ux = j ? nx : -nx, uy = j ? ny : -ny;
    const v = after[j];
    const outward = ux*v.x+uy*v.y;
    const resistance = victim.trait?.id==='stability' ? victim.trait.params.impulse : 1;
    const extra = Math.min(Math.min(24,outward*IMPACT_REBOUND)*Math.min(1,resistance),
      headroom(victim.vx+victim.kx,victim.vy+victim.ky,ux,uy,rules.speedCap),
      headroom(victim.kx,victim.ky,ux,uy,rules.speedCap*.8));
    if (extra > 0&&!deniesMotion(a,victim,orbs[1-j],'kick')) {
      victim.kx += extra*ux;
      victim.ky += extra*uy;
      state.boostAt = a.tick;
      after[j] = motion(victim);
      delta[j] += extra;
    }
  }
  state.contacts = state.contacts.filter(c=>c.tick>a.tick-12);
  state.contacts.push({
    tick:a.tick,order:state.order??0,i:state.i??0,j:state.j??1,x:pair.x,y:pair.y,
    nx:Math.round(pair.ux*10000)/10000, ny:Math.round(pair.uy*10000)/10000,
    speed:Math.max(.1,round(pair.speed)), strength, di:round(delta[0]), dj:round(delta[1]),
    ai:after[0].speed>before[0].speed+.01, aj:after[1].speed>before[1].speed+.01, paid
  });
}

// Four fixed positional passes do not change velocities, trigger another
// contact, bounce on the boundary or increment attack/charge state.
function separateDuo(a){
  for(let i=0;i<4;i++){
    let separated=false;
    for(const {b,t} of a.duo.pairs){
      if(!b.alive||!t.alive||b.submerged323||t.submerged323||b.grip||t.grip)continue;
      const dx=t.x-b.x,dy=t.y-b.y,min=b.r+t.r;
      if(dx*dx+dy*dy>=min*min)continue;
      const d=Math.hypot(dx,dy),nx=d?dx/d:1,ny=d?dy/d:0;
      const p=(min-d)/(b.cl.mass+t.cl.mass);
      b.x=clamp(b.x-p*nx*t.cl.mass,b.r,a.width-b.r);
      b.y=clamp(b.y-p*ny*t.cl.mass,b.r,a.height-b.r);
      t.x=clamp(t.x+p*nx*b.cl.mass,t.r,a.width-t.r);
      t.y=clamp(t.y+p*ny*b.cl.mass,t.r,a.height-t.r);
      separated=true;
    }
    if(!separated)return;
  }
}
// Freeze the six swept segments before resolving any pair. Positional
// correction or rebound from an earlier pair cannot manufacture damage.
function collideDuo(a){
  const contacts=[];
  for(const r of a.duo.pairs){
    const {b,t}=r;
    if(!b.alive||!t.alive||b.submerged323||t.submerged323||b.grip||t.grip||b.teleportedAt===a.tick||t.teleportedAt===a.tick)continue;
    const x=t.px-b.px,y=t.py-b.py,dx=t.x-b.x-x,dy=t.y-b.y-y;
    const min=b.r+t.r, gap=x*x+y*y-min*min;
    let time=0;
    if(gap>0){
      const dot=x*dx+y*dy,len=dx*dx+dy*dy,disc=dot*dot-len*gap;
      if(dot>=0||disc<0||len<=0)continue;
      time=(-dot-Math.sqrt(disc))/len;
      if(time>1)continue;
    }
    const cx=x+time*dx,cy=y+time*dy,d=Math.hypot(cx,cy);
    r.time=time;
    r.nx=d?cx/d:1;r.ny=d?cy/d:0;
    r.closing=-(dx*r.nx+dy*r.ny)*rules.hz;
    const edge=(d+b.r-t.r)/2;
    r.impactX=round(b.px+time*(b.x-b.px)+r.nx*edge);
    r.impactY=round(b.py+time*(b.y-b.py)+r.ny*edge);
    contacts.push(r);
  }
  for(const r of contacts.sort((l,r)=>l.time-r.time||l.order-r.order))collide(a,r.b,r.t,r);
  separateDuo(a);
}
function collide(a, b, c, relation) {
  const friendly=allied(b,c);
  const touching=relation?relation.touching:a.expansion?.touching;
  if(b.submerged323||c.submerged323||held(a,b)||held(a,c))return;
  if(b.hero?.phase==='burrow'||c.hero?.phase==='burrow'||b.teleportedAt===a.tick||c.teleportedAt===a.tick)return;
  const min = b.r + c.r;
  const dx = c.x - b.x, dy = c.y - b.y;
  // Broad phase follows the actual swept movement, including special dashes.
  if(!relation){
    const travel=Math.hypot(b.x-b.px,b.y-b.py)+Math.hypot(c.x-c.px,c.y-c.py);
    if (Math.abs(dx) > min + travel || Math.abs(dy) > min + travel) return;
    if (!swept(b.px, b.py, b.x, b.y, c, min)) return;
  }
  const length = Math.hypot(dx, dy);
  const [nx, ny] = relation?[relation.nx,relation.ny]:length ? [dx / length, dy / length] : unit(c.px - b.px, c.py - b.py);
  // Measure before overlap correction; stored velocity alone would credit a
  // frozen or scripted body for travel it never made this tick.
  const measuredClosing = relation?.closing??((b.x-b.px-c.x+c.px)*nx + (b.y-b.py-c.y+c.py)*ny) * rules.hz;
  const approach = (b.vx+b.kx-c.vx-c.kx)*nx+(b.vy+b.ky-c.vy-c.ky)*ny;
  if (a.impact && approach>0 && measuredClosing>0) noteContact(a,b,c,measuredClosing,nx,ny,relation);
  if(relation&&relation.raw===a.tick)a.impact.last=a.tick;
  const overlap = Math.max(0, min - length);
  const totalInverse = 1 / b.cl.mass + 1 / c.cl.mass;
  if(a.expansion&&!friendly&&!touching&&approach>0&&measuredClosing>0){
    const j=(1+BODY_RESTITUTION)*approach/totalInverse;
    prepareContactArmor(a,b,nx,ny,j,c);
    prepareContactArmor(a,c,-nx,-ny,j,b);
  }
  const claimed=a.kickers&&goldenContact(a,b,c,approach>0&&measuredClosing>0,!touching,friendly);
  const left=!!activeArmor(a,b),right=!!activeArmor(a,c);
  const unequal=left!==right;
  const inv=unequal?1/(left?c:b).cl.mass:totalInverse;
  const shareB=unequal?(left?0:1):1/(b.cl.mass*inv);
  const shareC=unequal?(right?0:1):1/(c.cl.mass*inv);
  if(!left&&!right){
    // Preserve the historical operation order for ordinary contacts.
    b.x -= nx * overlap / (b.cl.mass * totalInverse); b.y -= ny * overlap / (b.cl.mass * totalInverse);
    c.x += nx * overlap / (c.cl.mass * totalInverse); c.y += ny * overlap / (c.cl.mass * totalInverse);
  }else{
    b.x-=nx*overlap*shareB;b.y-=ny*overlap*shareB;
    c.x+=nx*overlap*shareC;c.y+=ny*overlap*shareC;
    separateAtBoundary(a,b,c,nx,ny,min,left,right);
  }
  let actual=0;
  if (approach > 0) {
    const inflated=b.hero?.phase==='inflate'||c.hero?.phase==='inflate';
    const impulse = (1 + (claimed ? 0 : inflated ? 1.08 : BODY_RESTITUTION)) * approach / inv;
    actual=impulse;
    const protectedOrb=unequal?(left?b:c):null;
    const heading=protectedOrb&&Math.atan2(protectedOrb.vy,protectedOrb.vx);
    if(a.pendulum311&&!touching&&measuredClosing>0){
      // Only a fast incoming body can dislodge the pendulum. Exclude its
      // own downswing, glancing taps and repeated overlap correction.
      const rush=.7*rules.speedCap;
      if(protectedOrb!==b&&-(c.vx+c.kx)*nx-(c.vy+c.ky)*ny>=rush)pendulumKick311(a,b,impulse/b.cl.mass);
      if(protectedOrb!==c&&(b.vx+b.kx)*nx+(b.vy+b.ky)*ny>=rush)pendulumKick311(a,c,impulse/c.cl.mass);
    }
    if(protectedOrb!==b){
      if(b.sig?.state.v321?.form==='deployed')addKick(b,-nx,-ny,impulse*resistance321(b,a.tick)/b.cl.mass);
      else {b.vx-=impulse*nx/b.cl.mass;b.vy-=impulse*ny/b.cl.mass;}
    }
    if(protectedOrb!==c){
      if(c.sig?.state.v321?.form==='deployed')addKick(c,nx,ny,impulse*resistance321(c,a.tick)/c.cl.mass);
      else {c.vx+=impulse*nx/c.cl.mass;c.vy+=impulse*ny/c.cl.mass;}
    }
    if(a.judges321&&measuredClosing>0)b.forcedAt321=c.forcedAt321=a.tick;
    if(inflated||left||right)for(const orb of [b,c]){
      if(orb===protectedOrb)continue;
      const ratio=Math.min(1,rules.speedCap/Math.max(1,Math.hypot(orb.vx+orb.kx,orb.vy+orb.ky)));orb.vx*=ratio;orb.vy*=ratio;orb.kx*=ratio;orb.ky*=ratio;
    }
    if(a.traceArmor&&(left||right)){
      const detail={impulse,energy:kineticEnergy(1/totalInverse,measuredClosing),dual:left&&right};
      for(const o of [b,c])if(o.armor)a.traceArmor(o,'collision',detail);
      if(protectedOrb)a.traceArmor(protectedOrb,'motorHeadingDeltaByEnemy',
        {delta:Math.abs(Math.atan2(protectedOrb.vy,protectedOrb.vx)-heading)});
    }
  }
  if(relation&&actual>0&&measuredClosing>0){
    relation.touching=true;
    const pair=relation.pair;
    if(pair)pair.energy=kineticEnergy(1 / totalInverse, measuredClosing);
  }
  if(a.four323&&!touching&&actual>0&&measuredClosing>0){
    b.blocked323=c.blocked323=a.tick;
    if(a.tags323)transfer323(a,b,c,relation?.impactX??b.x+nx*b.r,relation?.impactY??b.y+ny*b.r);
  }
  if(friendly||relation&&(touching||actual<=0||measuredClosing<=0))return;
  // A new dash is one attack root; an earlier ordinary body contact cannot consume its entire short window.
  const pendingStart = a.pending.length;
  const heroB=b.hero&&heroContact(a,b,c,mechanics),heroC=c.hero&&heroContact(a,c,b,mechanics);
  if (ready(b, 'body/' + c.id, a.tick, rules.bodyCooldown)) {
    if(!heroB)contact(a, b, c);if(!heroC)contact(a, c, b);
  }
  if(a.expansion&&actual>0&&measuredClosing>0)expansionContact(a,b,c,nx,ny,actual,pendingStart,measuredClosing);
  const energy = kineticEnergy(1 / totalInverse, measuredClosing);
  const pair = relation?relation.pair:a.impact?.pair;
  if (pair) pair.energy = energy;
  for (let i = pendingStart; i < a.pending.length; i++) {
    const h = a.pending[i];
    if (!h.reactive && !h.field && !h.projectile &&
        ((h.source === b && h.target === c) || (h.source === c && h.target === b))) {
      h.contactEnergy = energy;
      if (pair) {pair.hits.push(h);if(relation)h.duoPair=relation;}
    }
  }
}

function weapons(b) {
  const { cl } = b;
  if (!cl.orbit||b.hero) return [];
  const kind = { ring: 'blade', mace: 'mace', thorn: 'thorn', magnet: 'electrode', trinity: 'trinity',saw:'saw' }[b.classId];
  const count = kind === 'trinity' ? 3 : (kind === 'blade' || kind === 'electrode') ? 2 : 1;
  return Array.from({ length: count }, (_, i) => {
    const angle = b.angle + TAU * i / count;
    const orbit=(cl.orbit+Math.max(0,b.r-15))*combatScale(b,'orbit'),previous=(b.previousAngle??b.angle-cl.spin)+TAU*i/count;
    return { id: b.id + '/w' + i, kind, ownerId: b.id, angle, r: cl.weaponR*combatScale(b,'weaponR'),
      x: b.x + Math.cos(angle) * orbit, y: b.y + Math.sin(angle) * orbit,
      px: b.px + Math.cos(previous) * orbit, py: b.py + Math.sin(previous) * orbit };
  });
}

function orbitHits(a, b, live) {
  if (!b.cl.orbit || b.hero || isMotionFrozen(a,b) || b.classId === 'magnet') return;
  if(b.classId==='mace'&&b.awakeningState?.ready&&a.tick-b.awakeningState.readyAt<18)return;
  if(['mace','saw'].includes(b.classId)&&a.tick<(b.awakeningState?.recoveryUntil??-1))return;
  if(b.classId==='mace'&&b.evolution.recoveryFrom<=a.tick&&a.tick<b.evolution.recoveryUntil)return;
  if(b.classId==='saw'&&(b.state.overheatUntil??-1)>=a.tick)return;
  for (const w of weapons(b)) {
    heroCutWeapon(a,b,w,mechanics);
    for (const target of live) {
      if (target === b || target.submerged323 || allied(target,b) || !swept(w.px, w.py, w.x, w.y, target, w.r + target.r)) continue;
      const trinity = b.classId === 'trinity';
      if (!ready(b, (trinity ? 'triad' : w.id) + '/' + target.id, a.tick, b.cl.cooldown)) continue;
      action(a,b,'orbit',{target});
      if (trinity) b.combo = (b.combo + 1) % 3;
      const finisher = trinity && b.combo === 0;
      const charged=b.classId==='mace'&&(b.state.wallCharge??0)>=3;
      const sawPower=b.classId==='saw'?1+(b.state.heat??0)*.12:1;
      const mace=b.sig&&b.classId==='mace';
      hit(a, b, target, w.kind, b.cl.power * (mace?1.10:1) * (finisher ? 1.8 : charged?(mace?1.45:1.25):sawPower), w,
        { push: finisher ? 150 : (b.cl.push || 0)*(charged?(mace?1.40:1.25):1), wall: w.kind === 'mace', wallCharged:(b.state.wallCharge??0)>0,wallFullyCharged:charged,status: w.kind === 'thorn' ? 'poison' : null });
      if(charged){b.state.wallCharge=0;emit(a,'skill','mace-charge',b,target,w.x,w.y);}
      if (finisher) emit(a, 'skill', 'triad', b, target, target.x, target.y, { r: 28 });
    }
  }
}

function advanceObjects(a, live) {
  const expired = new Set();
  for (const o of a.objects) {
    if (o.born === a.tick||o.cancelled||expired.has(o)) continue;
    domainObjectBefore(a,o,mechanics);
    const b = o.owner, cl = b.cl;
    if(advanceDomainObject(a,o,live,expired,mechanics))continue;
    if(heroObject(a,o,a.duo&&o.kind!=='hero-cue'?live.filter(t=>t===b||!allied(b,t)):live,expired,mechanics))continue;
    if(isMotionFrozen(a,o)){if(a.tick>=o.expires)expired.add(o);continue;}
    if(newField(a,o,a.duo?aliveEnemies(b):live,expired,mechanics))continue;
    if (o.field) {
      if (o.kind === 'familiar') {
        if (!b.alive || a.tick >= o.expires) { expired.add(o); continue; }
        o.angle += .055;
        const edge = a.inset + o.r;
        o.x = clamp(b.x + Math.cos(o.angle) * 35, edge, a.width - edge);
        o.y = clamp(b.y + Math.sin(o.angle) * 35, edge, a.height - edge);
        if(o.upgradeUntil&&a.tick>o.upgradeUntil){o.upgraded=false;o.r=7;o.fireIntervalScale=1;o.upgradeUntil=null;}
        if (a.tick >= o.next) {
          const target = aimTarget(a,b,185,o);
          if (target) {
            shoot(a, b, 'shadow', Math.atan2(target.y - o.y, target.x - o.x),
              { ...cl, origin: o, maxTargets: 1, homing: .035,summon:true,...(o.greaterUntil>=a.tick?{shotR:(cl.shotR??5)*1.2,push:55,projectile:{awakeningId:o.awakeningId}}:{}) });
            o.next = a.tick + Math.ceil(72*(o.fireIntervalScale??1)*(b.trait?.id==='squad_focus'?b.trait.params.interval:1));
          } else o.next = a.tick + 6;
        }
      } else if (o.kind === 'afterimage') {
        if (a.tick >= o.expires || (a.tick > o.born + 5 && nearby(a, o, o.r, b, 1).length)) {
          pulse(a, b, 'afterimage', o, o.r, o.power, 2, 55);
          expired.add(o);
        }
      } else if (o.kind === 'seed') {
        if(b.sig&&o.gathered){expired.add(o);continue;}
        const bloom=b.sig&&growSeed(o,a.tick)===2&&b.level>=15&&b.level<19;
        if(resolveDomainSeed(a,o,mechanics,expired))continue;
        const armed = a.tick >= o.born + cl.armTicks;
        if (a.tick >= o.expires || (armed && nearby(a, o, cl.triggerRange, b, 1).length)) {
          pulse(a, b, 'bloom', o, o.mythicRange??cl.range*(o.evoRange??1), cl.power*(bloom?1.15:1), cl.maxTargets);
          expired.add(o);
        }
      } else if (o.kind === 'gravity' && a.tick >= o.expires) {
        pulse(a, b, 'collapse', o, o.mythicRange??cl.coreRange*(o.coreScale??1), cl.power, cl.maxTargets);
        expired.add(o);
      } else if (o.kind === 'gravity') {
        for (const target of nearby(a, o, o.r, b, cl.maxTargets)) {
          if(dist2(o,target)>domainFieldValue(a,o,target,'r',o.r)**2)continue;
          const [nx, ny] = unit(o.x - target.x, o.y - target.y);
          const pull=domainFieldValue(a,o,target,'mythicPull',o.pullScale??1);
          if(deniesMotion(a,target,b,'gravity'))continue;
          observePull(a,b,target,o);
          if(a.judges321)target.forcedAt321=a.tick;
          if(target.sig?.state.v321?.form==='deployed'){
            addKick(target,nx,ny,cl.pull*pull*resistance321(target,a.tick));
          }else if(target.sig?.state.v321){
            const force=cl.pull*pull*resistance321(target,a.tick);
            target.vx+=nx*force;target.vy+=ny*force;
          }else{
            target.vx += nx * cl.pull*pull; target.vy += ny * cl.pull*pull;
          }
        }
      }
      continue;
    }
    if(newProjectile(a,o,a.duo?aliveEnemies(b):live,expired,mechanics))continue;
    if(o.refractAt&&a.tick>=o.refractAt){const angle=Math.atan2(o.vy,o.vx)+o.refractAngle,speed=Math.hypot(o.vx,o.vy);o.vx=Math.cos(angle)*speed;o.vy=Math.sin(angle)*speed;o.refractAt=null;}
    if (o.homing) {
      const target = nearby(a, o, 220, b, 1)[0];
      if (target) {
        const speed = Math.hypot(o.vx, o.vy), [nx, ny] = unit(target.x - o.x, target.y - o.y);
        const [vx, vy] = unit(o.vx * (1 - o.homing) + nx * speed * o.homing,
          o.vy * (1 - o.homing) + ny * speed * o.homing);
        o.vx = vx * speed; o.vy = vy * speed;
      }
    }
    const x = o.x + o.vx / rules.hz, y = o.y + o.vy / rules.hz;
    for(const enemy of a.duo?aliveEnemies(b):[b.sig?.enemy])if(enemy?.sig.state.shadow&&o.power>0&&!o.hit.has(enemy.id)){
      o.power-=guardRay(enemy,o.x,o.y,x,y,o.r,o.power*b.atk,o.rootAttackId??o.id)/b.atk;
      if(o.power<=1e-8){expired.add(o);break;}
    }
    if(expired.has(o))continue;
    if(a.mason311&&masonShot311(a,o,o.x,o.y,x,y)){
      if(o.cancelled||a.tick>=o.expires)expired.add(o);
      continue;
    }
    if((a.sig&&interceptWard(a,mechanics,o,o.x,o.y,x,y))||
       heroProjectilePart(a,o,x,y,mechanics)){expired.add(o);continue;}
    for (const target of live) {
      if (target === b || allied(target,b) || target.hero?.phase==='burrow' || o.hit.has(target.id) || !swept(o.x, o.y, x, y, target, o.r + target.r)) continue;
      o.hit.add(target.id);
      hit(a, b, target, o.kind, o.power, o, { projectile: o, push: o.push, reactive: o.reflected > 0, attackId: o.rootAttackId??o.id });
      // Reflection is resolved with this hit; a reflected hit cancels later pierces.
      if (o.hit.size >= o.maxTargets) { expired.add(o); break; }
    }
    o.x = x; o.y = y;
    if (a.tick >= o.expires || x < a.inset || x > a.width - a.inset || y < a.inset || y > a.height - a.inset) expired.add(o);
  }
  if (expired.size) a.objects = a.objects.filter(o => !expired.has(o));
}

function dot(target, owner, kind, tick, attackId) {
  const poison = kind === 'poison', key = owner.id + '/' + kind, old = target.dots.get(key);
  target.dots.set(key, { owner, kind, attackId, next: old?.next ?? tick + 30,
    end: tick + Math.round(poison ? owner.cl.poisonTicks : owner.cl.burnTicks*combatScale(owner,'burnTicks')),
    stacks: poison ? Math.min(owner.cl.stacks, (old?.stacks ?? 0) + 1) : 1,
    power: poison ? owner.cl.poisonPower : owner.cl.burnPower });
}

function defend(a, h, damage) {
  if(damage<=0)return 0;
  const b = h.target, cl = b.cl;
  const hero=heroDefend(a,h,damage,mechanics);if(hero!==null)return hero;
  const custom=newDefend(a,h,damage,mechanics);if(custom!==null)return custom;
  if (b.classId === 'star' && h.projectile && interactionAllowed('absorb',h.projectile) && !h.reactive && a.tick - b.blockedAt >= (cl.cooldown ?? 115)) {
    h.projectile.cancelled = true;
    a.objects = a.objects.filter(o => o !== h.projectile);
    b.blockedAt = a.tick; b.blocked += damage; b.charge = 1;
    b.state.absorbedRoot=h.attackId;
    b.next = a.tick + 12;
    emit(a, 'block', 'absorb', b, h.source, h.x, h.y,{blocked:damage,rootAttackId:h.attackId});
    tacticBlock(a,b,h,damage,emit);
    return 0;
  }
  if (b.classId === 'ninja' && b.dashUntil >= a.tick && h.kind === 'body' && !h.reactive) {
    b.blocked += damage * .5;
    emit(a, 'block', 'evade', b, h.source, h.x, h.y,{blocked:damage*.5,rootAttackId:h.attackId});
    return damage * .5;
  }
  if (!cl.block || h.reactive || a.tick - b.blockedAt < cl.blockCooldown) return damage;
  const front = -(Math.cos(b.heading) * h.nx + Math.sin(b.heading) * h.ny);
  if (b.classId !== 'hourglass' && front < .18) return damage;
  b.blockedAt = a.tick;
  const reduction = damage * Math.min(.55,cl.block*combatScale(b,'guard'));
  b.blocked += reduction;
  emit(a, 'block', b.classId, b, h.source, h.x, h.y,{blocked:reduction,rootAttackId:h.attackId});
  tacticBlock(a,b,h,reduction,emit);
  if (b.classId === 'tide') b.charge++;
  if (b.classId === 'hourglass') b.delayed = { at: a.tick + cl.delay, target: h.source,rootAttackId:h.attackId };
  if (b.classId === 'crystal') {
    action(a,b,'shard');
    const shot = h.projectile;
    if (shot && interactionAllowed('reflect',shot)) {
      shot.cancelled = true;
      a.objects = a.objects.filter(o => o !== shot);
      const angle = Math.atan2(-shot.vy, -shot.vx);
      shoot(a, b, 'shard', angle, { ...cl, power: shot.power, shotSpeed: Math.hypot(shot.vx, shot.vy),rootAttackId:h.attackId,projectile:{creatorId:shot.creatorId??shot.owner.id,damageOwnerId:b.id,budgetIds:shot.budgetIds??[],awakeningId:shot.awakeningId,lineageDepth:1,reflected:1} });
    } else if(!shot)shoot(a, b, 'shard', Math.atan2(-h.ny, -h.nx),{...cl,rootAttackId:h.attackId,projectile:{independentShard:true}});
  }
  return damage - reduction;
}

function applyDamage(a) {
  const batches = new Map();
  for (const h of a.pending) {
    if (h.projectile?.cancelled) continue;
    if(h.cancelled)continue;
    const { target, source } = h;
    if(target.submerged323||source?.submerged323)continue;
    if(a.duo&&(!target.alive||source&&(!source.alive||source!==target&&allied(source,target))))continue;
    if(a.duo&&source&&source!==target&&!h.duoArea&&!h.signatureBody&&h.channel!=='body'&&h.channel!=='dot'&&!h.wallContact&&h.kind!=='wallslam'){
      // An attack retains one damage budget. Secondary victims of a real
      // area/line get 70% of the first strike, never duplicate the cast.
      const key=source.seat+':'+h.attackId+':'+h.kind;
      const first=a.duo.areas.get(key);
      if(!first)a.duo.areas.set(key,target);
      else if(first!==target){h.power*=.70;h.secondary=true;}
    }
    if(a.sig)reward317(a,h);
    tacticBeforeHit(a,h,emit);
    h.burningMultiplier=source&&source!==target?burningMultiplier(a):1;
    if(source?.classId==='sig_bido')h.beforeDamage321?.(h);
    const requested=source?source.atk*h.power:h.power;
    const split=h.signatureRoot?.bodyAllocated!=null;
    const basis=split?reserveContactDamage(h,requested):requested;
    const matchup=source?advantage(h.frozenElement??source.element,target.element,!!a.sig):1;
    // A copied amount has already passed through damage settlement. A mixed
    // strike (hourglass) carries its independent share through the root cap.
    const multiplier=a.sig&&h.damageCopy?1+(matchup-1)*(h.freshShare??0):matchup;
    const modified=source?basis*multiplier*signatureSkillMultiplier(a,h):basis;
    let raw = heroDamageBudget(a,h,awakeningRemainingDamage(a,h,modified*hostileDamageMultiplier(a,h)*pickDamage(a,h)));
    // The original 17 jobs use post-modifier flat caps, including reflected hits.
    if(h.signatureRoot&&!split){
      raw=Math.max(0,Math.min(raw,h.signatureLimit-h.signatureRoot.used));
      h.signatureRoot.used+=raw;
    }
    // Optional local instrument, never included in a snapshot or a packet.
    if(split&&a.traceContactDamage)h.audit={
      ...h.signatureRoot,rawBeforeModifiers:basis,rawAfterModifiers:raw,rootCapped:basis+1e-8<requested
    };
    if(target.sig?.state.v314||target.classId==='sig_potential'){
      // Preserve the actual split after the shared root budget, before elemental/guard scaling.
      const hostile=source&&source!==target&&!h.wallContact&&!h.damageCopy&&!h.reflected&&!h.projectile?.reflected;
      h.share314=hostile&&basis>0?(h.signatureBody?1-Math.min(1,(h.signatureDirect??0)/basis):
        h.channel==='body'?1:h.channel==='skill'?0:null):null;
    }
    const guarded=a.sig?absorbSignature(a,h,raw,mechanics):raw;
    h.value = source ? defend(a, h, guarded*(target.sig?.state.clock?.guardUntil>=a.tick?.90:1)) : guarded;h.blocked=Math.max(0,raw-h.value);
    h.value=heroDamageBudget(a,h,awakeningDamageBudget(a,h,h.value),true);
    if(a.duo&&source&&source!==target)target.sig.eventTarget=source;
    if(target.sig?.fourView){
      h.value=defendFour(target,h,h.value);
      h.blocked=Math.max(0,raw-h.value);
    }
    if(target.classId==='sig_sporearmor'&&target.sig?.adapter){
      h.value=sporeDefend311(a,h,h.value);
      h.blocked=Math.max(0,raw-h.value);
    }
    if(a.duo)target.sig.eventTarget=null;
    if(h.value>0&&source?.sig&&source.classId==='summoner'&&h.kind==='shadow'&&
       h.projectile?.id&&!h.reactive&&!h.projectile.reflected&&!h.damageCopy){
      (source.state.link317??=new Map()).set(target.id,{at:a.tick,id:h.projectile.id});
    }
    if(source?.classId==='sig_bido'&&h.value>0)h.confirmed321?.(h);
    if (h.status && h.value > 0) dot(target, source, h.status, a.tick, h.attackId);
    if (h.slowTicks && h.value > 0) {
      applyDomainAwareSlow(a,target,{ticks:h.slowTicks,factor:h.slowFactor??.62,domainId:h.domainId,source,point:h.domainSource??source,ordinary:h.domainOrdinarySlow??(h.domainNormal?.slowTicks?{ticks:h.domainNormal.slowTicks,factor:h.domainNormal.slowFactor??.62}:undefined)});
    }
    if (!batches.has(target)) batches.set(target, []);
    batches.get(target).push(h);
  }
  for (const [target, hits] of batches) {
    target.lethalTickHpRatio=target.stepStartHpRatio??target.hp/target.maxHp;
    const requested = hits.reduce((sum, h) => sum + h.value, 0);
    const total=target.lastPickId==='survive'?reserveLastHp(a,target,hits,requested,emit):requested;
    const fraction = requested > 0 ? Math.min(1, Math.min(target.hp,total)/requested) : 0;
    const bySource = new Map();
    for (const h of hits) {
      const amount = h.value * fraction;
      a.traceHit317?.(h,amount);
      if(h.audit)a.traceContactDamage({...h.audit,kind:h.kind,tick:a.tick,source:h.source.id,
        actualHpLost:amount,burning:h.burningMultiplier,blocked:h.blocked});
      if(amount>0&&target.sig?.state.clock)considerRewind(a,h,amount);
      if(amount>0&&h.source?.sig&&h.kind==='prism')collectColor(h.source.sig.state,h.projectile);
      const heavy=HEAVY_HITS.has(h.kind);
      const railBrace=target.sig?.state.rail39?.sliding&&target.sig.public.augmentPicks[15]==='c';
      const actualPush=amount>0?pickImpulse(target,h.source)*(railBrace?.9:1)*(h.push??0)*(h.source?.sig?.state.formPush??1)*
        (h.king323?.3+.7*resistance321(target,a.tick):resistance321(target,a.tick))*(heavy?1.22*(a.combatTuning?.heavyScale??1.18):1):0;
      const resistance=target.trait?.id==='stability'?target.trait.params.impulse:1;
      const pair = h.duoPair?.pair??a.impact?.pair;
      const bodyContact = pair?.hits.includes(h);
      if (bodyContact && amount>0) pair.paid |= target===(h.duoPair?.b??a.balls[0]) ? 1 : 2;
      const prior = a.impact && actualPush>0 ? motion(target) : null;
      const denied=actualPush!==0&&deniesMotion(a,target,h.source,'kick');
      const kick=denied?0:addKick(target,h.nx,h.ny,actualPush / target.cl.mass * resistance);
      if(a.four323&&kick>0){
        target.blocked323=a.tick;
        if(h.bat323)h.launched323=true;
      }
      if(a.judges321&&kick>0){
        h.kick321=kick;
        target.forcedAt321=a.tick;
      }
      if(h.phi&&kick>0)target.phiSpin={...h.phi,from:a.tick,until:a.tick+(h.phi.first?18:12)};
      if(h.spin&&kick>0&&!(target.grip||a.sig.grip39)&&!isMotionFrozen(a,target))bendImpact(target,prior,motion(target),h.spin,kick);
      if(a.pendulum311&&h.source&&h.source!==target&&actualPush>0)pendulumKick311(a,target,kick);
      if(target.armor&&amount>0&&h.source&&h.source!==target){
        a.traceArmor?.(target,'incoming',{kind:h.kind,damage:amount});
        if(kick)a.traceArmor?.(target,'acceptedEnemyKick',{kick});
      }
      const reaction = respondToImpact(a,h,amount,kick);
      const wallEligible=h.wall||!h.reactive&&['hero-fist','greatslash','hero-anvil'].includes(h.kind);
      if(!denied&&wallEligible&&amount>0&&actualPush>=100&&!target.wallRoots?.has(h.attackId))target.wallHit={source:h.source,at:a.tick,until:a.tick+(h.source.cl.wallTicks??29),nx:h.nx,ny:h.ny,impulse:actualPush,attackId:h.attackId,power:(h.wallPower??h.source.cl.wallPower??.22)*maceWallFactor(h.source),wallFullyCharged:!!h.wallFullyCharged,awakeningId:h.awakeningId,evolutionId:h.evolutionId,domainId:h.domainId,heroAttackCap:h.heroAttackCap,heroBudgetIds:[...(h.heroBudgetIds??h.projectile?.budgetIds??[])]};
      if (h.source && h.source!==target && amount > 0) {
        a.lastDuelDamage = a.tick;
        h.source.damage += amount;
        target.receivedDamage=(target.receivedDamage||0)+amount;
        h.source.largestHit=Math.max(h.source.largestHit||0,amount);
        h.source.effective += amount / target.maxHp;
        recordEffectiveHostile(a,h,amount);
      }
      if (amount > 0) bySource.set(h.source ?? null, (bySource.get(h.source ?? null) ?? 0) + amount);
      heroAfterHit(a,h,amount,mechanics);tacticAfterHit(a,h,amount,emit);newAfterHit(a,h,amount,mechanics);evolutionAfterHit(a,h,amount);awakeningAfterHit(a,h,amount,mechanics);
      // Several projectiles can be queued before the first one spends the
      // shared limit. Keep their resolution order, but a spent sibling didn't
      // hit anything. A real guard or a blocked hit still has its own feedback.
      const spent=h.abilityId&&h.signatureRoot&&h.signatureRoot.used>=h.signatureLimit&&amount===0&&!h.blocked;
      emit(a, spent?'resolve':'hit', h.kind, h.source, target, h.x, h.y, {
        ...(amount>0&&h.reward317?{reward317:h.reward317}:{}),
        ...(h.seedStage?{seedStage:h.seedStage}:{}),
        ...(h.secondary?{secondary:true}:{}), nx: round(h.nx), ny: round(h.ny), damage: a.five321||a.four323||h.kind==='fang-impact'?amount:round(amount),blocked:round(h.blocked??0), attackId: h.attackId,rootAttackId:h.attackId,weaponAngle:h.weaponAngle,
        ...(h.block314?{guard314:h.block314}:{}),
        impulse:denied?0:actualPush,...(denied?{motionRejected:true}:{}),burningMultiplier:h.burningMultiplier,initialMaxHp:target.initialMaxHp??target.maxHp,wallContact:!!h.wallContact,impactOriginTick:h.impactOriginTick,wallCharged:!!h.wallCharged,wallFullyCharged:!!h.wallFullyCharged,domainId:h.domainId,reflected:a.sig?reflectedPower(h):Boolean(h.projectile?.reflected),creatorId:h.creatorId??h.projectile?.creatorId,reasonTags:h.reasonTags,procDepth:h.procDepth,evolutionId:h.evolutionId??h.projectile?.evolutionId,awakeningId:h.domainFallback?undefined:h.awakeningId??h.projectile?.awakeningId,
        ...(h.abilityId?{abilityId:h.abilityId,domainId:h.signatureDomain,procDepth:1,
          phase:amount>0?'impact':'resolve',
          strike:amount>0&&h.signatureRoot?++h.signatureRoot.strikes:undefined,
          decisive:amount>0&&(total>=target.hp||h.signatureRoot?.used>=(h.signatureRoot?.limit??h.signatureLimit))}:{}),
        ...impactOf(h,amount,target), ...reaction,
        ...(bodyContact?{bodyContact:true}:{}),
        ...(h.contactEpisodeId?{contactEpisodeId:h.contactEpisodeId,J_actual:h.J_actual}:{}),
        ...(h.comboIndex!=null?{comboIndex:h.comboIndex,paidIndex:h.paidIndex,final:h.final}:{}),
        ...(h.frozenElement?{element:h.frozenElement,creatorId:h.creatorId}:{}),
        ...(h.spin&&kick>0?{spinSign:h.spin.dir,outAngle:Math.atan2(target.vy+target.ky,target.vx+target.kx)}:{}),
        ...(h.apexAngle!=null?{apexAngle:h.apexAngle}:{}),
        ...(h.fullRide?{fullRide:true}:{}),
        ...(h.kind==='hero-cue'?{cushions:h.heroEntity?.bounces,
          ...(h.heroEntity?.bounces>=3?{cushionPoints:h.heroEntity.bankPoints}:{})}:{}),
        ...(h.diceFace?{face:h.diceFace}:{}),
        ...(h.projectile?.colorIndex!=null?{colorIndex:h.projectile.colorIndex}:{}),
        ...(prior?{accelerated:motion(target).speed>prior.speed+.01}:{}),
        ...(h.fromX != null ? { fromX: h.fromX, fromY: h.fromY } : {}),
      },h,amount);
      if(a.expansion&&amount>0){
        dispatch(h.source,'hit',{h,amount});dispatch(target,'hurt',{h,amount});
      }
    }
    if (total > 0) {
      target.hp = Math.max(0, target.hp - total); target.lastHit = a.tick;
      if (target.classId === 'berserk') target.rage = Math.min(100, target.rage + total * fraction / target.maxHp * 220);
    }
    if (target.hp === 0) {
      if(newLethal(a,target,mechanics))continue;
      // Both sides' queued damage is applied, even if its source also dies.
      const killer = [...bySource].sort((x, y) => y[1] - x[1] || (x[0]?.tie ?? Infinity) - (y[0]?.tie ?? Infinity))[0]?.[0] ?? null;
      const lethal = hits.filter(h => (h.source ?? null) === killer).sort((x, y) => y.value - x.value)[0];
      if (killer&&killer!==target) killer.kills++;
      target.elimTick = a.tick;awakeningSignal(a,target,'death',{},mechanics);
      target.killedById = killer===target?null:killer?.id ?? null;
      target.killedByName = killer===target?null:killer?.name ?? null;
      target.cause = killer===target?'self':(a.sig?lethal&&reflectedPower(lethal):lethal?.projectile?.reflected) ? 'reflected' :
        ['poison', 'burn'].includes(lethal?.kind) ? 'status' : lethal?.kind ?? 'unknown';
      emit(a, 'ko', 'ko', killer, target, target.x, target.y,
        { killedById: target.killedById, killedByName: target.killedByName, cause: target.cause,
          ...(a.abilityRevision>=5?{lethalAttackId:lethal?.attackId,lethalKind:lethal?.kind}:{}) });
    }
  }
  a.pending.length = 0;
  flushHealing(a,mechanics);
}

function compare(b, c) {
  const ratio = c.hp / c.maxHp - b.hp / b.maxHp;
  if (Math.abs(ratio) > 1e-10) return ratio;
  const damage = c.effective - b.effective;
  return Math.abs(damage) > 1e-10 ? damage : 0;
}

function finish(a, reason) {
  a.done = true;
  for(const b of a.balls){if(b.armor)endArmor(a,b);if(b.phiSpin)delete b.phiSpin;}
  if(a.expansion)closeExpansion(a);
  if(a.sig)finishSignatures(a,mechanics);
  domainFinish(a,mechanics);
  flushHeroSpawns(a);
  a.reason = reason;
  if(a.duo)decideDuo(a);
  else if (a.mode !== 'rumble') {
    const {sorted,outcome}=a.goldenDecided?goldenDecision(a):decideDuel(a.balls);
    if(a.balls.some(b=>b.classId==='sig_golden'&&b.sig?.state.v315)){
      outcome.goals=goldenScores(a);
      outcome.decisionTick=a.tick;
    }
    sorted.forEach((b, i) => { b.rank = i + 1; });
    a.outcome=outcome;
    const labels={hp_ratio:'잔여 체력 비율',effective_damage:'유효 피해 비율',pre_lethal_hp:'치명타 직전 체력',max_root_damage:'최대 단일 공격',effective_roots:'유효 타격 수',first_hit_tick:'첫 유효 타격',seeded_order:'경기 전 시드 순서'};
    if(outcome.reason!=='ko'&&!a.goldenDecided)a.reason+=' · '+labels[outcome.tieRule];
  } else {
    const sorted = a.balls.filter(b => b.alive).sort(compare);
    sorted.forEach((b, i) => { b.rank = i && !compare(sorted[i - 1], b) ? sorted[i - 1].rank : i + 1; });
  }
  a.results = a.balls.map(b => ({ id: b.id, name: b.name, rank: b.rank, level: b.level, ...(b.prestige?{prestige:b.prestige}:{}), ...(b.finalBulkPick?{finalBulkPick:b.finalBulkPick}:{}), tier: 20 - b.level, classId: b.classId,
    ballId: b.ballId, path: b.path, ballName: b.ballName, portraitKey: b.portraitKey,traitId:b.traitId,
    ...(a.duo?resultFields(b):{}),
    ...(a.outcome?.goals?{goals:a.outcome.goals[b.id]}:{}),
    killedById: b.killedById, killedByName: b.killedByName, cause: b.cause,
    ...(b.riskDamage?{riskDamage:round(b.riskDamage)}:{}),
    element: b.element, damage: round(b.damage), kills: b.kills, blocked: round(b.blocked),
    hp: round(b.hp), maxHp: b.maxHp, survived: round((b.elimTick ?? a.tick) / rules.hz), reason: a.reason,
  })).sort((b, c) => b.rank - c.rank);
}

export function stepArena(a) {
  if (a.done) return;
  a.tickEvents=[];
  a.tick++;
  for(const b of a.balls){
    if(b.armor&&!activeArmor(a,b))endArmor(a,b);
    cycleArmor(a,b);
  }
  if(a.mode!=='rumble'&&!a.burning&&a.tick===BURNING_START_TICK&&a.combatTuning?.burning!==false){a.burning=true;emit(a,'burning-start','burning',null,null,a.width/2,a.height/2,{multiplier:burningMultiplier(a),endsAt:a.limitTicks});}
  if (a.mode === 'rumble' && a.tick >= rules.shrinkFrom * rules.hz) {
    const progress = (a.tick / rules.hz - rules.shrinkFrom) / (rules.rumbleSeconds - rules.shrinkFrom);
    a.inset = Math.min(a.width, a.height) * .30 * progress;
  }
  if(a.fangs323)phaseFangs(a);
  let live = a.balls.filter(b => b.alive);
  if(a.duo){
    a.duo.areas??=new Map();
    a.duo.areas.clear();
    selectTargets(a);
    for(const r of a.duo.pairs)if(r.touching&&dist2(r.b,r.t)>(r.b.r+r.t.r+.01)**2)r.touching=false;
  }
  for(const b of live){
    b.stepStartHpRatio=b.hp/b.maxHp;
    if(b.classId==='hourglass'&&b.sig&&b.level>=15)recordTime(b,a.tick);
  }
  if(a.expansion)prepareExpansion(a,mechanics);
  domainTick(a,mechanics);
  for (const b of live) onTimer(a, b);
  flushHeroSpawns(a);
  for (const b of live) move(a, b);
  if(a.duo&&a.duo.walls.length){
    for(const {b,e} of a.duo.walls.sort((l,r)=>l.e.time-r.e.time||l.b.tie-r.b.tie))
      for(const owner of b.foes)if(owner.alive)dispatch(owner,'enemy-wall',e,b);
    a.duo.walls.length=0;
    if(a.duo.goals.length){
      resolveGoals(a,mechanics);
      if(settleDuo(a,mechanics)){a.pending.length=0;return finish(a,'득점 탈락');}
      live=live.filter(b=>b.alive);
      partitionZones(a);
      selectTargets(a);
    }
  }
  if(a.goldenDecided){
    // Both trajectories are resolved. No queued damage, fake KO or later
    // contact is allowed to override a valid third goal in this tick.
    a.pending.length=0;
    return finish(a,'3골 승리');
  }
  if(a.mason311)masonBodies311(a);
  if(a.expansion)for(const b of live)if(b.sig.state.shadow){
    if(!a.duo)shieldContact(b.sig.adapter);
    else {
      for(const t of aliveEnemies(b)){
        b.sig.eventTarget=t;
        shieldContact(b.sig.adapter);
      }
      b.sig.eventTarget=null;
    }
  }
  if(a.duo){
    collideDuo(a);
  }else for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) collide(a, live[i], live[j]);
  }
  if(a.mason311)masonBodies311(a);
  if(a.pendulum311)constrainPendulum311(a);
  for (const b of live) {
    const edge = a.inset + b.r;
    b.x = clamp(b.x, edge, a.width - edge); b.y = clamp(b.y, edge, a.height - edge);
    domainMelee(a,b,live,mechanics);
    orbitHits(a, b, live);
  }
  if(a.hasHeroes)for(const b of live)heroWeapons(a,b,mechanics);
  advanceObjects(a, a.fangs323?live.filter(b=>!b.submerged323):live);
  flushAtomicSwaps(a);
  flushHeroSpawns(a);
  for(const b of live){const edge=a.inset+b.r;b.x=clamp(b.x,edge,a.width-edge);b.y=clamp(b.y,edge,a.height-edge);}
  if (a.mode==='rumble'&&a.tick === a.pressureTick) emit(a, 'pressure', 'pressure', null, null, a.width / 2, a.height / 2);
  if (a.mode==='rumble'&&a.tick >= a.pressureTick && a.tick % 60 === 0) {
    const amount = 1+(a.tick-a.pressureTick)/70;
    for (const b of live) hit(a, null, b, 'pressure', amount, b, { reactive: true });
  }
  if(a.sig)signatureStep(a,mechanics);
  if(a.expansion)for(const b of live)if(!b.sig.state.v321)dispatch(b,'step');
  applyDamage(a);
  if(a.five321){
    // Resolve simultaneous hits within a pass. Subsequent passes see the
    // actual survivors, blocked projectiles and damage in the HP ledger.
    const settle=(actors,phase)=>{
      for(const b of actors)if(b.alive&&b.hp>0)dispatch(b,phase);
      if(a.pending.length)applyDamage(a);
    };
    settle(a.five321,'step');
    settle(a.five321,'after321');
    if(a.judges321){
      settle(a.judges321,'settle321');
      settle(a.judges321,'sentence321');
    }
  }
  for(const b of live)if(b.sig?.state.clock?.request)resolveRewind(a,b,emit);
  if(a.four323)settleRisks323(a,emit);
  for(const b of live)if(b.lastPickId==='last-stand')triggerResistance(a,b);
  if(a.expansion)for(const b of live)dispatch(b,'post');
  if(a.mason311)masonBodies311(a);
  if(a.pendulum311)constrainPendulum311(a);
  if(a.duo){
    for(const pair of a.duo.pairs)if(pair.pair)resolveContact(a,pair);
    const over=settleDuo(a,mechanics);
    if(over||a.tick>=a.limitTicks)finish(a,'');
    return;
  }
  if (a.impact) resolveContact(a);
  const left = live.filter(b => b.hp > 0).length;
  for (const b of live) if (b.hp === 0) { b.alive = false; b.rank = left + 1; }
  refreshDomains(a,mechanics);
  if (left <= 1) finish(a, left ? '마지막 생존' : a.mode==='rumble'?'동시 탈락':'동시 타격 판정');
  else if (a.tick >= a.limitTicks) finish(a, '제한 시간 판정');
}

export function arenaSnapshot(a, {sinceTick = a.tick - 12} = {}) {
  const contacts = a.duo?a.duo.pairs.flatMap(r=>r.contacts.filter(c=>c.tick>sinceTick&&c.tick>a.tick-12)).sort((x,y)=>x.tick-y.tick||x.order-y.order):a.impact?.contacts.filter(c=>c.tick>sinceTick && c.tick>a.tick-12);
  const objects = [...a.objects,...(a.heroProxies??[]).filter(p=>p.active)].map(o => ({ id: o.id, kind: o.kind, ownerId: o.owner.id, x: round(o.x), y: round(o.y), r: o.r,dangerR:o.kind==='gravity'?(o.mythicRange??o.owner.cl.coreRange*(o.coreScale??1)):o.kind==='seed'?(o.mythicRange??o.owner.cl.range*(o.evoRange??1)):undefined,
    ...(o.seedStage!=null?{seedStage:o.seedStage}:{}),
    ...(o.colorIndex!=null||o.focus?{colorIndex:o.colorIndex,white:o.white,focus:o.focus}:{}),
    angle: round(o.angle ?? Math.atan2(o.vy ?? 0, o.vx ?? 1)),x2:o.x2,y2:o.y2,ready:o.ready,hp:o.hp,maxHp:o.maxHp,returning:o.returning,warning:o.warning??false,upgraded:o.upgraded??false,greaterUntil:o.greaterUntil,currentPower:o.currentPower,mythicFinal:o.mythicFinal,evolutionId:o.evolutionId,awakeningId:o.awakeningId,hero:o.hero,phase:o.phase,expires:o.expires,halfAngle:o.halfAngle,innerR:o.innerR,lineR:o.lineR??(o.kind==='mycelium'||o.kind==='lighttrail'?2:undefined),domainId:o.domainId??o.domainPop?.domainId??o.domainCross?.domainId,domainSeedFinisher:o.domainSeedFinisher&&domainSourceAllowed(a,o.owner,o)?{...o.domainSeedFinisher}:undefined,shape:o.shape,segments:o.segments,readyAt:o.readyAt,creatorId:o.creatorId,damageOwnerId:o.damageOwnerId,teleportedAt:o.teleportedAt,energy:o.energy,bounces:o.bounces,polarity:o.polarity,growth:o.growth,chargeAt:o.chargeAt,fireAt:o.fireAt,waypoints:o.waypoints,waypoint:o.waypoint,tipReach:o.tipReach }));
  if(a.sig)objects.push(...signatureObjects(a));
  if(a.expansion)for(const b of a.balls)if(!a.duo||b.alive)objects.push(...expansionObjects(b));
  if(a.duo)for(const o of objects){
    o.teamId=a.index.get(o.ownerId)?.teamId;
    o.rootAttackId??=o.id;
  }
  const balls = a.balls.map(b => {
    if (b.alive) {
      // Presentation-only projection of the current firing origin and locked
      // direction. This is never inserted into collision or entity budgets.
      if(b.classId==='blade'&&b.state.bladeAim){
        const angle=b.state.bladeAim.angle,dx=Math.cos(angle),dy=Math.sin(angle),range=(b.cl.shotSpeed??270)*(b.cl.shotLife??65)/60,x=b.x+dx*b.r,y=b.y+dy*b.r,r=b.cl.shotR??6;
        objects.push({id:b.id+'/blade-warning',kind:'blade-warning',ownerId:b.id,x,y,x2:x+dx*range,y2:y+dy*range,r,lineR:r,angle,warning:true,expires:b.next,readyAt:b.next});
      }
      const pact=pactReleaseProxy(a,b);if(pact)objects.push({id:b.id+'/pact-release',ownerId:b.id,hero:true,...pact});
      if(b.state.swing)objects.push({id:b.id+'/swing',kind:'swing-rope',ownerId:b.id,x:b.x,y:b.y,x2:b.state.swing.x,y2:b.state.swing.y,r:2});
      for(let i=0;i<(b.state.held?.length??0);i++){const angle=a.tick*.06+i*Math.PI;objects.push({id:b.id+'/held'+i,kind:'captured-orbit',ownerId:b.id,x:round(b.x+Math.cos(angle)*26),y:round(b.y+Math.sin(angle)*26),r:5});}
      for (const w of weapons(b)) objects.push({ id: w.id, kind: w.kind, ownerId: b.id, x: round(w.x), y: round(w.y), r: w.r,angle:w.angle });
      if (b.classId === 'tide' || b.classId === 'crystal') {
        objects.push({ id: b.id + '/shield', kind: b.classId === 'tide' ? 'shield' : 'crystal',
          ownerId: b.id, x: round(b.x), y: round(b.y), r: b.r + 4, angle: b.heading,
          ready: a.tick - b.blockedAt >= b.cl.blockCooldown });
      }
      if (b.tether?.target.alive) objects.push({ id: b.id + '/chain', kind: 'tether', ownerId: b.id,
        x: round(b.tether.target.x), y: round(b.tether.target.y), r: 2 });
    }
    return { id: b.id, name: b.name, level: b.level, ...(b.prestige?{prestige:b.prestige}:{}), ...(b.finalBulkPick?{finalBulkPick:b.finalBulkPick}:{}), tier: 20 - b.level, element: b.element, classId: b.classId,
      ballId: b.ballId, path: b.path, ballName: b.ballName, portraitKey: b.portraitKey, glyph: b.glyph,traitId:b.traitId,
      ...(a.duo?{...resultFields(b),targetId:b.alive&&!b.submerged323&&b.sig.enemy?.alive&&!b.sig.enemy.submerged323?b.sig.enemy.id:null}:{}),
      ...(b.sig?{signature:signatureSnapshot(b)}:{}),
      ...(b.lastPickId?pickView(a,b):{}),
      ...(b.riskDamage?{riskDamage:round(b.riskDamage)}:{}),
      ...(b.sig?.fourView?{four:fourView(b)}:{}),
      ...(b.sig?.sixView?{six:sixSnapshot(b)}:{}),
      ...(b.phiSpin?{phiSpin:{...b.phiSpin}}:{}),
      ...(b.alive&&b.state.link317?{link317:Array.from(b.state.link317,([targetId,m])=>({targetId,until:m.at+48}))
        .filter(m=>m.until>a.tick&&a.index.get(m.targetId)?.alive)}:{}),
      ...(activeArmor(a,b)?{superArmor:{...b.armor}}:{}),
      resource:heroResource(a,b)??newResource(a,b),hero:heroSnapshot(b),tacticResource:tacticResource(a,b),evolution:evolutionSnapshot(a,b),awakeningState:awakeningSnapshot(a,b),renderMode:b.cl.renderMode??'hybrid',awakening:b.awakeningUntil>=a.tick,
      x: round(b.x), y: round(b.y), vx: round(b.vx), vy: round(b.vy),kx:round(b.kx),ky:round(b.ky),r: b.r, hp: round(b.hp), maxHp: b.maxHp,
      alive: b.alive, angle: round(b.angle), charge: b.charge, lastHit: b.lastHit,
      ...(b.flinchUntil>=a.tick&&!b.armor?{flinchUntil:b.flinchUntil}:{}),
      rank: b.rank, kills: b.kills, killedById: b.killedById, killedByName: b.killedByName, cause: b.cause,
      teleportedAt: b.teleportedAt, aim: b.aim, rage: round(b.rage),
      status: [...new Set([...b.dots.values()].map(d => d.kind)), ...(movementSlow(a,b)<1 ? ['frost'] : []),
        ...(b.rageUntil >= a.tick ? ['rage'] : [])], dash: b.dashUntil >= a.tick,
    };
  });
  return { ...(a.sig?SIGNATURE_META:{}), ...(contacts?.length ? {contacts} : {}),id: a.id, mode: a.mode, width: a.width, height: a.height, inset: round(a.inset), tick: a.tick,domain:a.duo?{mode:'duo',bounds:{left:0,top:0,right:a.width,bottom:a.height},regions:balls.flatMap(b=>b.signature.zone?[{...b.signature.zone,domainId:b.signature.zone.id}]:[])}:domainSnapshot(a),
    limitTicks: a.limitTicks,combatVersion:a.combatVersion,burningStartTick:a.burningStartTick,burning:burningMultiplier(a)>1,burningMultiplier:burningMultiplier(a),
    ...(a.mode==='rumble'?{pressureTick:a.pressureTick,pressure:a.tick>=a.pressureTick}:{}), balls, objects, events: a.events.filter(e => e.tick >= a.tick - 12),
    done: a.done, reason: a.reason,outcome:a.outcome??null };
}

function impactOf(h,damage,target){
  const impactKind=!h.source||['burn','poison','residualheat','spore311-dot'].includes(h.kind)?'dot':h.kind==='wallslam'?'wall':HEAVY_HITS.has(h.kind)?'heavy':['blade','trinity','saw','thorn','crescent','jab'].includes(h.kind)?'cut':['beam','thermal','arc','dash','snipe'].includes(h.kind)?'energy':h.projectile?.summon?'summon':'body';
  const impactGrade=damage<=0||impactKind==='dot'?0:Math.min(3,Math.max(1,Math.ceil(Math.max(damage/Math.max(1,target.maxHp)*12,Math.abs(h.push??0)/100))));
  return {impactKind,impactGrade};
}
const mechanics={addKick,hit,emit,spawn,shoot,pulse,nearby,clamp,unit,swept,tacticBlock,tacticWall,aimTarget,action,combatScale,evolutionEffect};

// Guide fixtures prime a disclosed prerequisite; actual actions use normal combat.
export function primeEvolutionDemo(a,b){b.demoPrerequisite=true;if(b.hero)return primeHero(a,b,mechanics);return evolutionCharge(a,b,b.evolution.max,`${a.id}:${b.id}:demo-prerequisite`,mechanics);}
