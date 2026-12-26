// Catalog IDs retain legacy tier numbers; every public label is ascending Lv.1..20.
export const ECONOMY_VERSION = 'forge-economy-2.4.0';
export const SUCCESS_PERCENT = Object.freeze([0,90,87,84,81,78,75,72,69,66,63,60,56,50,44,38,30,24,18,3]);
export const BASE_TICKETS = 10;
export const TICKETS_PER_CORRECT = 2;
export const HIDDEN_CHANCE = 0.01;
export const MAX_LEVEL = 19;
export const PATH_UNLOCK_LEVEL = 10;
export const DOMAIN_UNLOCK_LEVEL = 17;
// Read compatibility for archived tooling: this was path unlock, never a domain.
export const AWAKENING_LEVEL = PATH_UNLOCK_LEVEL;
export const CHOICE_LEVEL = 2;
export const DEFAULT_CLASS = 'crimson';
export const DEFAULT_PATH = 'fire';
export const NORMAL_ELEMENTS = Object.freeze({
  crimson: 'fire', ring: 'fire', tide: 'water', cannon: 'water', bolt: 'lightning',
  magnet: 'lightning', mace: 'earth', crystal: 'earth', thorn: 'nature', seed: 'nature',
  blade: 'neutral', trinity: 'neutral', ninja: 'neutral', elastic: 'neutral', beam: 'neutral',
  frost: 'water', portal: 'neutral', summoner: 'neutral', chain: 'neutral', idol: 'neutral',
  star: 'neutral', berserk: 'neutral',
  sig_iai:'wind', sig_siege:'machine', sig_angler:'water', sig_bido:'wind', sig_judge:'light',
  sig_potential:'lightning', sig_meteor:'fire', sig_daesong:'nature', sig_eclosion:'nature',
  sig_bomb_reborn: 'neutral', sig_current: 'water', sig_dice: 'neutral', sig_mason: 'earth', sig_pendulum: 'neutral', sig_sporearmor: 'nature',
});
export const signatureElement=id=>NORMAL_ELEMENTS[id]??(id==='scrap_mech'?'earth':'neutral');

export const HIDDEN_CLASSES = Object.freeze(['prism', 'gravity', 'hourglass']);
export const nextChance = level => SUCCESS_PERCENT[level + 1] ?? 0;
export const tierOf = level => 20 - Math.max(0, Math.min(MAX_LEVEL, Math.trunc(Number(level) || 0)));
export const levelOf = tier => 20 - Math.max(1, Math.min(20, Math.trunc(Number(tier) || 20)));
export const publicLevel = level => Math.max(0,Math.min(MAX_LEVEL,Math.trunc(Number(level)||0))) + 1;
export const displayLevel = publicLevel;
// Prestige never enters legacy tier arithmetic or unlocks more picks.
export function displayLevelText(build){
  const level=effectiveDisplayLevel(build);
  return level===23?'23 MAX':String(level);
}
export function effectiveDisplayLevel(build){
  const level=publicLevel(build?.level);
  return level+(level===20&&[1,2,3].includes(build?.prestige)?build.prestige:0);
}
export const internalLevelFromPublic = level => Math.max(1,Math.min(20,Math.trunc(Number(level)||1))) - 1;
export const ENHANCEMENT_RULES = Object.freeze(SUCCESS_PERCENT.slice(1).map((chance,index)=>Object.freeze({
  sourceLevel:index,targetLevel:index+1,targetDisplayLevel:index+2,chance,
  normalCost:index<5?1:index===18?3:2,
  protectedCost:index===0?null:(index<5?1:index===18?3:2)*2,
})));
export const normalCost = level => ENHANCEMENT_RULES[level]?.normalCost ?? 0;
export const protectedCost = level => ENHANCEMENT_RULES[level]?.protectedCost ?? null;
export const failedLevel = level => level >= PATH_UNLOCK_LEVEL ? 0 : Math.max(0, level - 1);
export const ECONOMY_RULES = Object.freeze({
  version: ECONOMY_VERSION,
  enhancement:ENHANCEMENT_RULES,
  successByTargetTier: Object.freeze(Object.fromEntries(SUCCESS_PERCENT.slice(1).map((chance, i) => [19 - i, chance]))),
  failurePolicy: 'Lv.1 floor; Lv.2–10 drop one; Lv.11–19 reset Lv.1',
});
