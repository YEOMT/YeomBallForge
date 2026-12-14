// Rules for newly simulated v2.6 duels. Recorded v2.4 frames are never migrated.
export const COMBAT_VERSION='2.6.0';
export const DECISION_EPSILON=1e-10;
export const BURNING_START_TICK=1800;
export const HEAVY_HITS=new Set(['mace','punch','greatslash','combo-finish','swingdash','hero-fist','hero-anvil','hero-horn','hero-ice']);
const DOMINANT_DIRECT=new Set(['blade','summoner','chain','portal','symbiote']);

export function burningMultiplier(a){
  if(a.mode==='rumble'||a.combatTuning?.burning===false||a.tick<BURNING_START_TICK)return 1;
  return 1.35+.25*Math.min(1,Math.max(0,(a.tick-BURNING_START_TICK)/600));
}

// Only a primary, hostile ability receives the direct-hit increase. Status,
// reflection and wall reactions retain their original coefficient. Burning is
// evaluated on application, before every original cap, never stored on a shot.
export function hostileDamageMultiplier(a,h){
  if(!h.source||h.source===h.target)return 1;
  const direct=!h.normalized&&h.kind!=='body'&&!h.reactive&&!h.derived&&!h.projectile?.reflected&&
    !['poison','burn','residualheat','wallslam'].includes(h.kind);
  const scale=direct&&!DOMINANT_DIRECT.has(h.source.classId)?(a.combatTuning?.directScale??1.25):1;
  return scale*burningMultiplier(a);
}

export function createDecisionLedger(){return {effective:0,maxRoot:0,roots:new Map(),firstHitTick:Infinity};}
export function recordEffectiveHostile(a,h,amount){
  if(!(amount>0)||!h.source||h.source===h.target)return;
  const ledger=h.source.decisionLedger??=createDecisionLedger();
  const ratio=amount/h.target.maxHp;
  ledger.effective+=ratio;
  const root=h.attackId;
  const cumulative=(ledger.roots.get(root)??0)+ratio;
  ledger.roots.set(root,cumulative);ledger.maxRoot=Math.max(ledger.maxRoot,cumulative);
  ledger.firstHitTick=Math.min(ledger.firstHitTick,a.tick);
}

const values=b=>{const l=b.decisionLedger??createDecisionLedger();return {
  hp_ratio:b.hp/b.maxHp,effective_damage:l.effective,
  pre_lethal_hp:b.lethalTickHpRatio??b.hp/b.maxHp,
  max_root_damage:l.maxRoot,effective_roots:l.roots.size,
  first_hit_tick:Number.isFinite(l.firstHitTick)?-l.firstHitTick:-Infinity,
  seeded_order:-(b.decisionTie??b.tie),
};};
export function decideDuel(balls){
  const doubleKO=balls.length>1&&balls.every(b=>b.hp<=0);
  const ko=balls.length===1||balls.filter(b=>b.hp>0).length===1;
  const rules=ko?['hp_ratio','seeded_order']:doubleKO?
    ['effective_damage','pre_lethal_hp','max_root_damage','effective_roots','first_hit_tick','seeded_order']:
    ['hp_ratio','effective_damage','max_root_damage','effective_roots','first_hit_tick','seeded_order'];
  let tieRule=rules.at(-1);
  const compare=(b,c)=>{const x=values(b),y=values(c);for(const rule of rules){if(x[rule]===y[rule])continue;const d=y[rule]-x[rule];if(Math.abs(d)>DECISION_EPSILON)return d;}return 0;};
  const sorted=[...balls].sort(compare);
  if(sorted.length>1){const x=values(sorted[0]),y=values(sorted[1]);tieRule=rules.find(rule=>x[rule]!==y[rule]&&Math.abs(x[rule]-y[rule])>DECISION_EPSILON)??'seeded_order';}
  const reason=ko?'ko':doubleKO?'decision_double_ko':'decision_time';
  return {sorted,outcome:{draw:false,winnerId:sorted[0]?.id??null,reason,tieRule,tolerance:DECISION_EPSILON}};
}
