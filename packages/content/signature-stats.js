import {SIGNATURE_CLASSES} from './signature-v3.js';
import {signatureElement} from './signature-elements.js';
import {progress318} from './specialization318.js';
import {CLASSES,COMBAT,SIGNATURE_PROFILES} from './classes.js';

// Common stat slot. The class body coefficient also prices many skills, so
// the contact multiplier must never be baked into the reusable profile.
export const FINAL_BULK=Object.freeze({
  a:Object.freeze({name:'철벽',hp:1.06,body:1,mass:1.04,description:'최대HP +6% · 강인함 +4%'}),
  b:Object.freeze({name:'강타',hp:1,body:1.06,mass:1.04,description:'몸통 데미지 +6% · 강인함 +4%'}),
  c:Object.freeze({name:'균형',hp:1.03,body:1.03,mass:1.03,description:'최대HP·몸통 데미지·강인함 +3%'})
});

// All externally supplied levels in this module are zero-based.
const levelOf=value=>Math.max(0,Math.min(19,Math.trunc(value)||0));

export function signatureBaseStats(internalLevel,prestige=0){
  const level=levelOf(internalLevel);
  const extra=level===19&&[1,2,3].includes(prestige)?prestige:0;
  return {
    maxHp:Math.round(200+7*level+.4*level*level)*(1+.025*extra),
    baseAttack:Math.round((10+.65*level+.024*level*level)*10)/10*(1+.015*extra)
  };
}

// Percentage points on the spawn profile, never on another passive.
// HP, mass, body, drive, kick acceptance, external wall restitution.
export const pureBonuses={
  3: [[6,3],[0,0,0,4,0,4],[2,0,3]],
  6: [[0,4,2],[0,0,2,2],[3,0,0,0,-3]],
  9: [[4,3],[0,0,0,1,0,3],[0,0,4]],
  12:[[0,4,3],[0,0,0,2,0,3],[3,0,0,0,-3]],
  15:[[6,3],[0,0,3,4],[2,0,4]],
  16:[[8,8,0,-3],[4,0,5,2]],
  18:[[4,0,4],[0,0,0,2,0,3],[0,3,3]],
  20:[[8,8],[0,0,0,5,0,10],[5,4,5]]
};
// Same-level trials against the normal cohort. Only the six new profiles
// have a curve. Columns are HP at Lv.10/16/20, mature body coefficient,
// then technique units per D at Lv.10/16/20. No enemy or match state inputs.
const growth311={
  sig_iai:[1.34,1.46,1.87,1.47,1.30,1.42,1.70],
  sig_siege:[1.27,1.40,1.84,1.40,0.95,0.99,1.25],
  sig_angler:[1.55,1.65,1.90,1.64,1.47,1.52,1.64],
  sig_bido:[1.34,1.40,1.78,1.40,1.29,1.33,1.65],
  sig_judge:[1.33,1.51,1.98,1.50,1.04,1.19,1.50],
  sig_potential:[1.32,1.49,1.79,1.52,0.735,0.84,0.89],
  sig_meteor:[1.41,1.61,1.92,1.8,1.65,1.86,2.08],
  sig_daesong:[1.33,1.5,1.85,1.71,0.775,0.97,1.12],
  sig_slot:[1.41,1.62,2,1.9,1.68,1.98,2.25],
  sig_golden:[1.54,1.73,2.15,1.89,1.86,2.16,2.37],
  sig_fencing:[1.37,1.57,1.93,1.94,1.39,1.38,1.65],
  sig_eclosion:[1.32,1.51,1.8,1.86,1.22,1.21,1.19],
  sig_polarity:[1.52,1.79,1.95,2.07,1.44,1.53,1.36],
  sig_paint:[1.45,1.59,2.00,1.86,1.10,1.06,1.29],
  sig_twin_shadow:[1.48,1.63,2.25,2.25,1,1,1],
  sig_daldong:[1.24,1.46,1.81,1.74,1,1,1],
  sig_shooter:[1.28,1.37,1.62,1.43,1.7,2.1,2.62],
  sig_rebound:[1.22,1.41,1.83,2.11,1,1,1],
  sig_bomb_reborn: [1.46, 1.505, 1.71, 1.255, 2.27, 2.78, 3.67],
  sig_current: [1.29, 1.27, 1.4, 1.11, 1.82, 2.19, 3],
  sig_dice: [1.32, 1.35, 1.5, 1.17, 2.04, 2.52, 3.64],
  sig_mason: [1.51, 1.56, 1.9, 1.41, 3.27, 3.85, 5.99],
  sig_pendulum: [1.56, 1.68, 1.89, 1.53, 2.42, 2.59, 3.39],
  sig_sporearmor: [1.3, 1.36, 1.51, 1.09, 1.55, 1.93, 2.79]
};
function profile311(base,level,row){
  const [hp10,hp16,hp20,body,skill10,skill16,skill20]=row;
  const sample=(at2,at10,at16,at20)=>level<=10?at2+(at10-at2)*(level-2)/8:
    level<=16?at10+(at16-at10)*(level-10)/6:at16+(at20-at16)*(level-16)/4;
  return {...base,hpScale:sample(base.hpScale,hp10,hp16,hp20),
    bodyPower:base.bodyPower+(body-base.bodyPower)*(level-2)/18,
    technique:sample(1,skill10,skill16,skill20)};
}
// The four v3.23 profiles use the same Lv.2/10/16/20 knots for HP and attack.
// Their lighter collisions do not change the damage unit used by skills.
const growth323={
  sig_stormcloud:[1.11,1.14,1.20],
  sig_blackfang:[.81,.83,.88],
  sig_tagbomb:[1.22,1.25,1.32],
  sig_baseball:[1.165,1.19,1.26]
};
function profile323(base,level,build){
  const pick=(lv,key)=>level>=lv&&build.augmentPicks?.[lv]===key;
  const sample=(a,b,c,d)=>level<=10?a+(b-a)*(level-2)/8:
    level<=16?b+(c-b)*(level-10)/6:c+(d-c)*(level-16)/4;
  const result={...base,hpScale:sample(base.hpScale,...growth323[base.id]),bodyPower:sample(1,1,1.03556,1.1),technique:1};
  // v3.23.0 mirrored pilot. Preserve the entry profile and ramp against
  // opponents' level 16 domains and transcendence in the last four levels.
  result.hpScale*=sample(1,...({
    sig_stormcloud:[1.07,1.13,1.26],sig_blackfang:[1.03,1.03,1.10],
    sig_tagbomb:[1.04,1.08,1.34],sig_baseball:[1,1.12,1.18]
  })[base.id]);
  if(base.id==='sig_stormcloud'&&pick(6,'a'))result.speed*=1.08;
  if(base.id==='sig_tagbomb'&&pick(12,'b'))result.hpScale*=1.07;
  if(base.id==='sig_blackfang')result.hpScale*=1+.06*pick(6,'c')+.07*pick(15,'c');
  return result;
}
export function signatureProfile(classId,internalLevel,build={}){
  const base=Object.hasOwn(SIGNATURE_PROFILES,classId)?SIGNATURE_PROFILES[classId]:
    Object.hasOwn(CLASSES,classId)?CLASSES[classId]:CLASSES.basic;
  const element=signatureElement(classId);
  const hidden=SIGNATURE_CLASSES[classId]?.hidden??base.hidden;
  const profile=base.element===element&&base.hidden===hidden?base:{...base,element,hidden};
  if(Object.hasOwn(growth323,classId))return profile323(profile,Math.max(2,levelOf(internalLevel)+1),build);
  if(Object.hasOwn(growth311,classId)){
    const result=profile311(profile,levelOf(internalLevel)+1,growth311[classId]);
    const has=lv=>internalLevel+1>=lv&&build.augmentPicks?.[lv]==='c'?1:0;
    if(classId==='sig_iai'&&internalLevel>=2&&build.augmentPicks?.[3]==='a')result.speed*=1.06;
    if(classId==='sig_daldong'){
      result.hpScale*=1+.05*has(3);
      if(has(12))result.kickFactor=.94;
    }
    if(classId==='sig_rebound'){
      result.hpScale*=1+.05*(has(3)+has(9));
      if(progress318(build.augmentPicks,internalLevel+1).focus==='c')result.mass*=1.05;
      result.mass*=1+.03*(has(6)+has(15));
    }
    return result;
  }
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
  const {focus}=progress318(build.augmentPicks,internalLevel+1);
  if(focus==='a'){sum[0]+=4;sum[1]+=4;}
  if(focus==='b'){sum[3]+=4;sum[5]+=4;}
  if(focus==='c')sum[2]+=4;
  const [hp,mass,body,drive,kick,wall]=sum.map(x=>x/100);
  return {...profile,hpScale:value('hpScale')*hp*(internalLevel===19?1.071:1),mass:value('mass')*mass*(internalLevel===19?1.03:1),
    bodyPower:value('bodyPower')*body*(internalLevel===19?1.166:1),speed:value('speed')*drive,
    kickFactor:Math.max(.88,kick),kickBounce:Math.min(.78,wall)};
}

// This multiplier is applied to ordinary collisions only. The skill budget
// and base body damage remain independently accessible to the hit adapters.
export function ordinaryBodyScale(classId,level,duo=false){
  switch(classId){
    case 'sig_stormcloud':return .75;
    case 'sig_blackfang':return .85;
    case 'sig_tagbomb':return duo?.92:.70;
    case 'sig_baseball':return .85;
    case 'sig_paint':return .88;
    case 'sig_daesong':return level<15?.92:.85;
    case 'sig_potential':return duo?1:level<15?.95:.86;
    case 'sig_shooter':return .88*.975;
    case 'sig_golden':return .95;
    default:return 1;
  }
}

// Keep the unrounded class coefficient for collision resolution. UI code
// may round the preview, before elemental, contact and burning modifiers.
export function signatureStats(classId,internalLevel,modifiers={},prestige=0,build={},profile=signatureProfile(classId,internalLevel,build),party=false){
  const base=signatureBaseStats(internalLevel,prestige);
  const bulk=internalLevel===19&&prestige===3&&Object.hasOwn(FINAL_BULK,build.finalBulkPick)?FINAL_BULK[build.finalBulkPick]:null;
  const baseAttack=base.baseAttack*(modifiers.attack??1);
  const hp=base.maxHp*profile.hpScale*(modifiers.hp??1)*(bulk?.hp??1);
  return {
    maxHp:(party?hp*1.20:hp)*(classId==='sig_shooter'?.95:1),
    baseAttack,
    bodyDamage:baseAttack*profile.bodyPower*(bulk?.body??1),
    ...(bulk?{mass:profile.mass*bulk.mass,contactScale:bulk.body}:{})
  };
}

// Card numbers were authored as flat damage. Scale them and their shared
// root limits together. Base kit power multipliers already use the new atk.
export function signatureDamageScale(internalLevel,prestige=0){
  const level=levelOf(internalLevel);
  return signatureBaseStats(level,prestige).baseAttack/(COMBAT.attackBase+level*COMBAT.attackPerLevel);
}
