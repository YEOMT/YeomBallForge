// Only committed high-level attacks earn this part of the root. The
// existing lane-specific bonus and direct / follow-up shares still apply.
const reward={
  sig_brawler:  {a:1.06,b:1.23,c:1.15},
  sig_taichi:   {a:1.13,b:1.08,c:1.24},
  sig_one_punch:{a:1.06,b:1.24,c:1.15},
  sig_rail:     {a:1.13,b:1.06,c:1.15}
};

export function contactScale(b,D,budget,lane){
  const eligible=b.level===19&&reward[b.classId];
  const extra=eligible&&lane?eligible[lane]:1;
  const units=budget*extra/D;
  if(!eligible){
    const excess=units-8;
    return excess>0?(8+.35*excess/(.35+excess))*D/budget:extra;
  }
  // Smooth knee leaves headroom for the strongest legal growth paths.
  const limit=lane?14:10;
  const knee=.85*limit;
  if(units<=knee)return extra;
  const tail=limit-knee;
  return (knee+tail*(units-knee)/(tail+units-knee))*D/budget;
}
