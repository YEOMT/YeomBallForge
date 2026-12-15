// Applied to original landed hits only. Levels are the displayed level,
// with prestige sharing Lv.20. Never adjust a copied hit or common DoT.
export function stageReward(id,level,kind){
  const awakened=level>=16&&level<20;
  const middle=level>=9&&level<16;
  switch(id){
    case 'crimson':
      if(awakened&&kind==='blaze')return 1.10;
      if(level===20&&['signature-corona','signature-eclipse','signature-embers',
        'signature-heat','signature-ignite','signature-fire-road','signature-scorch'].includes(kind))return .90;
      break;
    case 'muhahan':
      if(awakened&&['signature-fold','signature-blue-fold','signature-ward',
        'signature-repel','signature-riposte','signature-gap-release','signature-absolute-gap'].includes(kind))return .90;
      break;
    case 'prism':
      if(awakened&&['signature-bend','signature-concave','signature-core','signature-refract',
        'signature-cross','signature-intersect','signature-flash','signature-rainbow',
        'signature-halo','signature-gather','signature-white','signature-white-night','signature-rebound'].includes(kind))return .90;
      break;
    case 'crystal':
      if(level>=3&&level<6&&kind==='shard')return 1.10;
      if(level===20&&['signature-shard-storm','signature-backflow','signature-glass-gale'].includes(kind))return .90;
      break;
    case 'portal':
      if(level>=3&&level<6&&['portalstrike','signature-entrance','signature-exit-cut'].includes(kind))return .95;
      break;
    case 'mace':
      if(level>=9&&level<=16&&(kind==='mace'||kind==='wallslam'))return 1.10;
      break;
    case 'scrap_mech':
      if(level>=3&&level<=16&&['scrap_mech','signature-plate','signature-booster',
        'signature-magnet','signature-pincer','signature-reverse','signature-magnet-dive'].includes(kind))return 1.10;
      break;
    case 'gravity':
      if(level>=3&&level<12&&['collapse','signature-collapse','signature-corequake'].includes(kind))return 1.10;
      break;
    case 'blade':
      if(middle&&['signature-split','signature-fork','signature-longmoon','signature-backswing'].includes(kind))return .95;
      if(awakened&&['signature-lunar-dance','signature-echo','signature-slash'].includes(kind))return 1.05;
      break;
    case 'beam':
      if(middle&&['signature-fan','signature-retarget','signature-sidelens','signature-through','signature-lens'].includes(kind))return .90;
      break;
  }
  return 1;
}
