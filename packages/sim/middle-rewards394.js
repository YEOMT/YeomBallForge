// Only the original attack can qualify here. signatureSkillMultiplier
// rejects copied, reflected, normalized and common collision damage first.
const parts=new Set(['scrap_mech','signature-plate','signature-booster','signature-magnet','signature-pincer','signature-reverse',
    'signature-magnet-dive','signature-hunter','signature-assemble','signature-punch','signature-recall-armor','signature-magnet-rail']);
const core=new Set(['collapse','signature-collapse','signature-corequake']);

export function middleReward(job,level,kind){
  if(job==='scrap_mech'&&level>=16&&level<20&&parts.has(kind))return 1.15;
  if(job==='gravity'&&level>=9&&level<12&&core.has(kind))return 1.15;
  return 1;
}
