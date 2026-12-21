// A single cast may cover two enemy discs. The budget for the second
// disc is independent of the first, while the cast ID and cadence remain
// shared. No second activation, cooldown, resource use or reroll.
export function areaHit(c,r,kind,damage,target,options={}){
  if(!c.a.duo&&!options.bonus317)return c.hit(r,kind,damage,options);
  if(!target.alive||c.a.duo&&target.teamId===c.b.teamId)return;
  r.primary??=target.id;
  const secondary=target.id!==r.primary;
  const budget=secondary?(r.extra??={...r,bodyAllocated:0,bodySpent:0,skillSpent:0,
    skillAllocated:(r.base317??r.skillAllocated)*.7,limit:(r.base317??r.skillAllocated)*.7,used:0}):r;
  let amount=damage*(secondary?.7:1);
  if(options.bonus317){
    r.base317??=r.skillAllocated;
    const increase=amount*options.bonus317;
    budget.skillAllocated+=increase*budget.scale;
    budget.limit+=increase*budget.scale;
    amount+=increase;
  }
  c.hit(budget,kind,amount,{...options,target,secondary,duoArea:!!c.a.duo});
}
