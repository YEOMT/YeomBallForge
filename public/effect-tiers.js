// The simulator and archived balls store Lv.1 as level 0.
export function effectTier(level){
  return Number.isInteger(level)&&level>=0&&level<20?Math.floor((level+1)/5):0;
}

export function sanitizeTier(tier){
  return Number.isInteger(tier)&&tier>=0&&tier<=4?tier:0;
}

export function eventEffectTier(event,levels){
  // The server credits the current owner of a reflected attack. Defender,
  // bounce and KO ownership likewise come from the event's source.
  return event.sourceId==null?0:effectTier(levels.get(event.sourceId));
}
