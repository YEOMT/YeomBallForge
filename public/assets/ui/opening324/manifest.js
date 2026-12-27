// Only public participants and scene titles belong in the opening catalog.
export const widths=[640,960,1440];
export const scenes=[
  {"id":"P01","title":"개막전","weight":15,"cast":["sig_iai","sig_meteor","sig_pure_basic","sig_daesong","sig_balloon","bolt","gravity","sig_one_punch"]},
  {"id":"P02","title":"얼음과 불꽃","weight":15,"cast":["frost","crimson","seed","sig_current","sig_bomb_reborn","sig_sporearmor"]},
  {"id":"P03","title":"한밤의 결투","weight":15,"cast":["sig_vampire","blade","sig_twin_shadow","summoner","beam","prism"]},
  {"id":"P04","title":"강철의 충돌","weight":15,"cast":["scrap_mech","sig_polarity","mace","sig_mason","sig_potential","sig_rail"]},
  {"id":"P05","title":"시공의 틈","weight":15,"cast":["portal","hourglass","sig_taichi","sig_pendulum","crystal","sig_dice"]},
  {"id":"P06","title":"근접전","weight":15,"cast":["sig_brawler","sig_fencing","sig_shooter","sig_paint","sig_rebound","cue_master"]},
  {"id":"S01","title":"어둠 속의 사냥꾼","weight":3,"cast":[]},
  {"id":"S02","title":"승부사의 밤","weight":3,"cast":[]},
  {"id":"S03","title":"마지막 재료","weight":2,"cast":[]},
  {"id":"S04","title":"초월자들의 전쟁","weight":2,"cast":[]}
];

export function choosePoster(percent){
  if(!Number.isFinite(percent)||percent<0||percent>=100)return scenes[0];
  for(const scene of scenes){
    if(percent<scene.weight)return scene;
    percent-=scene.weight;
  }
  return scenes[0];
}
const regular=scenes.filter(s=>s.cast.length);
export function stepPoster(scene,direction){
  const i=regular.indexOf(scene);
  if(i===-1)return direction>0?regular[0]:regular.at(-1);
  return regular[(i+direction+regular.length)%regular.length];
}

export function backdrop(scene,displayWidth,pixelRatio=1){
  const target=Math.round(displayWidth*Math.min(pixelRatio,1.6));
  const width=widths.find(w=>w>=target)??widths.at(-1);
  return new URL(scene.id+'-'+width+'.webp',import.meta.url).href;
}
