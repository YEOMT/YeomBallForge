// First intersection of a motion segment and a disk in relative coordinates.
export function entry(x,y,dx,dy,r){
  const c=x*x+y*y-r*r;
  if(c<=0)return 0;
  const a=dx*dx+dy*dy,b=x*dx+y*dy,d=b*b-a*c;
  if(!a||b>=0||d<0)return Infinity;
  const t=(-b-Math.sqrt(d))/a;
  return t<=1?t:Infinity;
}
export function crossing(a,b,o,r,instant=false){
  if(b.submerged323)return Infinity;
  const x=instant||b.teleportedAt===a.tick?b.x:b.px;
  const y=instant||b.teleportedAt===a.tick?b.y:b.py;
  const u=o.px??o.x,v=o.py??o.y;
  return entry(x-u,y-v,b.x-x-(o.x-u),b.y-y-(o.y-v),r);
}
export const round=n=>Math.round(n*100)/100;
export const clamp=(n,l,h)=>Math.min(h,Math.max(l,n));
export function bodyBudget(c,e,amount){
  if(!e.body)return;
  const r=c.root(0,e);
  r.bodyAllocated=r.limit=e.body.signatureLimit=amount;
  e.body.power=amount/c.b.atk;
}
