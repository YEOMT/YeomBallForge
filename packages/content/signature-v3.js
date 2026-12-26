import {four323} from './signature-four323.js';
import {five321} from './signature-five321.js';
import {five315} from './signature-five315.js';
import {four314} from './signature-four314.js';
import {four313} from './signature-four313.js';
import {six311} from './signature-new311.js';
import {expansionData} from './signature-expansion.js';
import {roster392} from './signature-roster392.js';
import {signatureData} from './signature-data.js';

export const SIGNATURE_VERSION='3.23.0';
export const SIGNATURE_RULESET='signature-v3';
export const ABILITY_REVISION=28;
// The order defines the sixteen equiprobable intervals for signature offers.
// Legacy forge rooms still use the three classes from economy.js.
export const SIGNATURE_HIDDEN_CLASSES=Object.freeze(["sig_angler","gomu_pirate","muhahan","sig_siege","sig_warlord","sig_golden_spin","sig_daldong","sig_eclosion","sig_slot","sig_golden","sig_bido","sig_judge","sig_stormcloud","sig_blackfang","sig_tagbomb","sig_baseball"]);
export const AUGMENT_LEVELS=Object.freeze([3,6,9,12,15,18,20]);
export const SIGNATURE_META=Object.freeze({rulesetId:SIGNATURE_RULESET,buildVersion:SIGNATURE_VERSION,
  contentVersion:SIGNATURE_VERSION,combatVersion:SIGNATURE_VERSION,economyVersion:'signature-economy-v3.23.0',abilityRevision:ABILITY_REVISION});
const artwork={crimson:'fire',frost:'ice',bolt:'lightning',mace:'mace',seed:'seed',blade:'moon',portal:'dimension',
  summoner:'summon',crystal:'crystal',beam:'wave',cue_master:'billiard',scrap_mech:'robot',prism:'prism',gravity:'gravity',hourglass:'hourglass',
  gomu_pirate:'gomu_pirate',muhahan:'muhahan'};
function freeze(data){
  if(data&&typeof data==='object'){for(const child of Object.values(data))freeze(child);Object.freeze(data);}
  return data;
}
const record=c=>({...c,visualId:artwork[c.id]??c.id.slice(4),hidden:SIGNATURE_HIDDEN_CLASSES.includes(c.id)});
// Keep retired display names and card IDs readable without admitting these
// builds into the queue, class change, hidden draw or fresh local presets.
const archived=expansionData.find(c=>c.id==='sig_bomb');
export const SIGNATURE_ARCHIVE=freeze({sig_bomb:record(archived)});
const active=[...signatureData,...expansionData.map(c=>c===archived?roster392[0]:c),...roster392.slice(1),...six311,...four313,...four314,...five315,...five321,...four323];
export const SIGNATURE_CLASSES=freeze(Object.fromEntries(active.map(c=>[c.id,record(c)])));
// The inventory and upgrade receipts preserve the five distinct form
// titles. Class labels in the forge, broadcast and new results can be fixed.
export function signatureName(classId,internalLevel){
  const cl=SIGNATURE_CLASSES[classId];
  return cl?.fixedName&&internalLevel>0?cl.n[0]:signatureFormName(classId,internalLevel);
}
export function signatureFormName(classId,internalLevel){
  const cl=SIGNATURE_CLASSES[classId]??SIGNATURE_ARCHIVE[classId];
  return cl?.n&&internalLevel>0?cl.n[internalLevel>=19?4:internalLevel>=15?3:internalLevel>=9?2:internalLevel>=4?1:0]:'기본 공';
}

const augmentRows=cl=>AUGMENT_LEVELS.flatMap((level,i)=>cl.u.map(([lane,...rows],j)=>{
  const direction='abc'[j],classId=cl.id;
  const name=cl.pickNames?.[level]?.[j]??(cl.ult?(level===20?cl.ult[j]:lane+' Lv.'+level):lane);
  return {id:'v3:'+classId+':'+level+':'+direction,classId,level,direction,name,summary:rows[i],
    ...(cl.base?{trigger:(level===18&&cl.id!=='sig_rebound'?'영역 안 · ':'')+cl.base+' · '+lane}:{}),effectType:level===20?'transcend':'augment'};
}));
const domainRows=cl=>cl.a.map(([name,summary],i)=>({id:'v3:'+cl.id+':domain:'+'ab'[i],classId:cl.id,level:16,
  direction:'ab'[i],name,summary,...(cl.base?{trigger:cl.id==='sig_rebound'?'상시 체질':'영역 전개'}:{}),effectType:'domain'}));
export const SIGNATURE_AUGMENTS=freeze(active.flatMap(augmentRows));
export const SIGNATURE_DOMAINS=freeze(active.flatMap(domainRows));
const abilities=new Map([...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS,
  ...freeze(augmentRows(archived)),...freeze(domainRows(archived))].map(row=>[row.id,row]));
export const signaturePick=(classId,level,direction)=>abilities.get('v3:'+classId+':'+level+':'+direction);
export function activeSignature(build){
  const lv=build.level+1;
  const picks=AUGMENT_LEVELS.filter(n=>n<=lv).map(n=>signaturePick(build.classId,n,build.augmentPicks?.[n])).filter(Boolean);
  return {picks,domain:lv>=16?signaturePick(build.classId,'domain',build.awakeningPick):null};
}
