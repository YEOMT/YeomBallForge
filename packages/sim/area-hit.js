// A single cast may cover two enemy discs. The budget for the second
// disc is independent of the first, while the cast ID and cadence remain
// shared. No second activation, cooldown, resource use or reroll.
export function areaHit(c,r,kind,damage,target,options={}){
  if(!c.a.duo)return c.hit(r,kind,damage,options);
  if(!target.alive||target.teamId===c.b.teamId)return;
  r.primary??=target.id;
  const secondary=target.id!==r.primary;
  const budget=secondary?(r.extra??={...r,bodyAllocated:0,bodySpent:0,skillSpent:0,
    skillAllocated:r.skillAllocated*.7,limit:r.skillAllocated*.7,used:0}):r;
  c.hit(budget,kind,damage*(secondary?.7:1),{...options,target,secondary,duoArea:true});
}
