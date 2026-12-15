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

// Percentage points on the spawn profile, never on another passive.
// HP, mass, body, drive, kick acceptance, external wall restitution.
export const pureBonuses={
  3: [[4,3],[0,0,0,2,0,2],[2,0,3]],
  6: [[0,4,2],[0,0,2,2],[3,0,0,0,-3]],
  9: [[4,3],[0,0,0,1,0,3],[0,0,4]],
  12:[[0,4,3],[0,0,0,2,0,3],[3,0,0,0,-3]],
  15:[[4,3],[0,0,3,2],[2,0,4]],
  16:[[8,8,0,-3],[4,0,5,2]],
  18:[[4,0,4],[0,0,0,2,0,3],[0,3,3]],
  20:[[8,8],[0,0,0,5,0,10],[5,4,5]]
};
export function signatureProfile(classId,internalLevel,build={}){
  const profile=Object.hasOwn(SIGNATURE_PROFILES,classId)?SIGNATURE_PROFILES[classId]:
    Object.hasOwn(CLASSES,classId)?CLASSES[classId]:CLASSES.basic;
  if(classId==='sig_golden_spin'&&internalLevel>=14&&build.augmentPicks?.[15]==='c')
    return {...profile,bodyPower:profile.bodyPower*1.04};
  if(classId!=='sig_pure_basic')return profile;
  // Grow the starting profile with normal levels. Prestige only changes
  // the shared base stats. Apply every earned bonus before physical speed limits.
  const growth=Math.max(0,Math.min(1,(levelOf(internalLevel)-2)/13));
  const spawn=profile.spawn;
  const value=k=>spawn?spawn[k]+growth*(profile[k]-spawn[k]):profile[k];
  const sum=[100,100,100,100,100,50];
  for(const [lv,choices] of Object.entries(pureBonuses)){
    if(+lv>levelOf(internalLevel)+1)continue;
    const pick=lv==='16'?build.awakeningPick:build.augmentPicks?.[lv];
    choices['abc'.indexOf(pick)]?.forEach((delta,i)=>sum[i]+=delta);
  }
  const [hp,mass,body,drive,kick,wall]=sum.map(x=>x/100);
  return {...profile,hpScale:value('hpScale')*hp*(internalLevel===19?1.05:1),mass:value('mass')*mass,
    bodyPower:value('bodyPower')*body*(internalLevel===19?1.10:1),speed:value('speed')*drive,
    kickFactor:Math.max(.88,kick),kickBounce:Math.min(.78,wall)};
}

// Keep the unrounded class coefficient for collision resolution. UI code
// may round the preview, before elemental, contact and burning modifiers.
export function signatureStats(classId,internalLevel,modifiers={},prestige=0,build={},profile=signatureProfile(classId,internalLevel,build)){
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
