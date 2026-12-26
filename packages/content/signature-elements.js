// Display order is deliberately separate from the offer RNG's class order.
export const SIGNATURE_CYCLES=Object.freeze([
  Object.freeze(['fire','nature','earth','lightning','water']),
  Object.freeze(['light','dark','space','machine','wind']),
]);
export const SIGNATURE_ELEMENT_NAMES=Object.freeze({
  fire:'불',nature:'자연',earth:'대지',lightning:'번개',water:'물',
  light:'빛',dark:'어둠',space:'시공',machine:'기계',wind:'바람',neutral:'무속성'
});
const groups={
  neutral:['sig_pure_basic','sig_brawler','sig_one_punch','cue_master','sig_dice','sig_rebound','sig_taichi','sig_shooter','sig_golden','sig_slot','gomu_pirate','sig_judge','sig_tagbomb','sig_baseball'],
  fire:['crimson','sig_meteor','sig_bomb_reborn','sig_daldong'],
  nature:['seed','sig_sporearmor','sig_daesong','sig_eclosion'],
  earth:['mace','crystal','sig_mason','sig_warlord'],
  lightning:['bolt','sig_potential','sig_polarity','sig_stormcloud'],
  water:['frost','sig_current','sig_paint','sig_angler'],
  light:['prism','beam','blade','sig_golden_spin'],
  dark:['summoner','sig_twin_shadow','sig_vampire','sig_blackfang'],
  space:['portal','hourglass','gravity','muhahan'],
  machine:['scrap_mech','sig_pendulum','sig_rail','sig_siege'],
  wind:['sig_balloon','sig_fencing','sig_iai','sig_bido'],
};
export const SIGNATURE_CATALOG_ORDER=Object.freeze(Object.values(groups).flat());
const elements=new Map();
for(const [element,ids] of Object.entries(groups)){
  for(const id of ids){
    if(elements.has(id))throw new Error('Duplicate signature class '+id);
    elements.set(id,element);
  }
}
export function signatureElement(id){
  if(id==='basic'||id==='sig_bomb')return 'neutral';
  const element=elements.get(id);
  if(!element)throw new RangeError('Unknown signature class '+id);
  return element;
}

const neutral=Object.freeze({strong:null,weak:null});
const relations=new Map();
for(const cycle of SIGNATURE_CYCLES){
  cycle.forEach((key,i)=>relations.set(key,Object.freeze({
    strong:cycle[(i+1)%cycle.length],weak:cycle[(i+cycle.length-1)%cycle.length]
  })));
}
export const signatureMatchup=key=>relations.get(key)??neutral;
export function signatureBonus(attack,defense){
  const rule=relations.get(attack);
  return rule&&rule.strong===defense?1.06:1;
}
