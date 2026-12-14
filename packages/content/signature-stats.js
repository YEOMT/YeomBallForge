import {CLASSES,COMBAT,SIGNATURE_PROFILES} from './classes.js';

// All externally supplied levels in this module are zero-based.
const levelOf=value=>Math.max(0,Math.min(19,Math.trunc(value)||0));

export function signatureBaseStats(internalLevel,prestige=0){
  const level=levelOf(internalLevel);
  const extra=level===19&&[1,2].includes(prestige)?prestige:0;
  return {
    maxHp:Math.round(200+7*level+.4*level*level)*(1+.025*extra),
    baseAttack:Math.round((10+.65*level+.024*level*level)*10)/10*(1+.015*extra)
  };
}

// Keep the unrounded class coefficient for collision resolution. UI code
// may round the preview, before elemental, contact and burning modifiers.
export function signatureStats(classId,internalLevel,modifiers={},prestige=0){
  const profile=Object.hasOwn(SIGNATURE_PROFILES,classId)?SIGNATURE_PROFILES[classId]:
    Object.hasOwn(CLASSES,classId)?CLASSES[classId]:CLASSES.basic;
  const base=signatureBaseStats(internalLevel,prestige);
  const baseAttack=base.baseAttack*(modifiers.attack??1);
  return {
    maxHp:base.maxHp*profile.hpScale*(modifiers.hp??1),
    baseAttack,
    bodyDamage:baseAttack*profile.bodyPower
  };
}

// Card numbers were authored as flat damage. Scale them and their shared
// root limits together. Base kit power multipliers already use the new atk.
export function signatureDamageScale(internalLevel,prestige=0){
  const level=levelOf(internalLevel);
  return signatureBaseStats(level,prestige).baseAttack/(COMBAT.attackBase+level*COMBAT.attackPerLevel);
}
