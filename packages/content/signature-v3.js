import {expansionData} from './signature-expansion.js';
import {signatureData} from './signature-data.js';

export const SIGNATURE_VERSION='3.9.1';
export const SIGNATURE_RULESET='signature-v3';
export const ABILITY_REVISION=10;
// The order defines the eight equiprobable intervals for signature offers.
// Legacy forge rooms still use the three classes from economy.js.
export const SIGNATURE_HIDDEN_CLASSES=Object.freeze(['prism','gravity','hourglass','gomu_pirate','muhahan','sig_one_punch','sig_balloon','sig_warlord']);
export const AUGMENT_LEVELS=Object.freeze([3,6,9,12,15,18,20]);
export const SIGNATURE_META=Object.freeze({rulesetId:SIGNATURE_RULESET,buildVersion:SIGNATURE_VERSION,
  contentVersion:SIGNATURE_VERSION,combatVersion:SIGNATURE_VERSION,economyVersion:'signature-economy-v3.9.0',abilityRevision:ABILITY_REVISION});
const artwork={crimson:'fire',frost:'ice',bolt:'lightning',mace:'mace',seed:'seed',blade:'moon',portal:'dimension',
  summoner:'summon',crystal:'crystal',beam:'wave',cue_master:'billiard',scrap_mech:'robot',prism:'prism',gravity:'gravity',hourglass:'hourglass',
  gomu_pirate:'gomu_pirate',muhahan:'muhahan'};
function freeze(data){
  if(data&&typeof data==='object'){for(const child of Object.values(data))freeze(child);Object.freeze(data);}
  return data;
}
export const SIGNATURE_CLASSES=freeze(Object.fromEntries([...signatureData,...expansionData].map(c=>[c.id,{
  ...c,visualId:artwork[c.id]??c.id.slice(4),hidden:SIGNATURE_HIDDEN_CLASSES.includes(c.id)
}])));
export function signatureName(classId,internalLevel){
  const cl=SIGNATURE_CLASSES[classId];
  return cl?.n&&internalLevel>0?cl.n[internalLevel>=19?4:internalLevel>=15?3:internalLevel>=9?2:internalLevel>=4?1:0]:'기본 공';
}

// A normal class change retains directions. Accepting a hidden class starts over. The concrete ID belongs
// to the resolved build for this match, never to a mutable inventory slot.
export const SIGNATURE_AUGMENTS=freeze(Object.values(SIGNATURE_CLASSES).flatMap(cl=>
  AUGMENT_LEVELS.flatMap((level,i)=>cl.u.map(([name,...rows],j)=>{
    const direction='abc'[j],classId=cl.id;
    return {id:'v3:'+classId+':'+level+':'+direction,classId,level,direction,name:cl.ult?(level===20?cl.ult[j]:name+' Lv.'+level):name,summary:rows[i],
      effectType:level===20?'transcend':'augment'};
  }))));
export const SIGNATURE_DOMAINS=freeze(Object.values(SIGNATURE_CLASSES).flatMap(cl=>
  cl.a.map(([name,summary],i)=>({id:'v3:'+cl.id+':domain:'+'ab'[i],classId:cl.id,level:16,
    direction:'ab'[i],name,summary,effectType:'domain'}))));
const abilities=new Map([...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS].map(row=>[row.id,row]));
export const signaturePick=(classId,level,direction)=>abilities.get('v3:'+classId+':'+level+':'+direction);
export function activeSignature(build){
  const lv=build.level+1;
  const picks=AUGMENT_LEVELS.filter(n=>n<=lv).map(n=>signaturePick(build.classId,n,build.augmentPicks?.[n])).filter(Boolean);
  return {picks,domain:lv>=16?signaturePick(build.classId,'domain',build.awakeningPick):null};
}
