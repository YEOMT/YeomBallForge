import {isMotionFrozen} from './hero-contracts.js';
import {untouchable} from './signature-grab39.js';

// Skill-only correction before the shared root limit. Risk and contacts
// are independent. Two opponents can interrupt a charge or pass a bomb back.
export const power323={stormcloud:2.05,blackfang:1.62,tagbomb:1.84,baseball:1.32};
const early={stormcloud:1.70,blackfang:1.42,tagbomb:1.4,baseball:1};
const doubles={stormcloud:1,blackfang:1.32,tagbomb:1.4,baseball:1.25};
export const ally=(b,t)=>b===t||!!b.teamId&&b.teamId===t.teamId;
export const valid=(c,t)=>!!t&&!ally(c.b,t)&&!untouchable(t,c.tick);
export const held323=(a,b)=>a.sig.grip39||b.grip||b.kickPair||b.teleportedAt===a.tick||isMotionFrozen(a,b)||
  a.kickers?.some(k=>k.sig.state.v315.shot?.targetId===b.id);
export const stopped=c=>held323(c.a,c.b)||c.b.flinchUntil>=c.tick||c.b.stun323>=c.tick;
export function nearest(c){
  let first,range=Infinity;
  for(const t of c.a.balls)if(valid(c,t)){
    const d=(t.x-c.b.x)**2+(t.y-c.b.y)**2;
    if(d<range){first=t;range=d;}
  }
  return first;
}
export function turn(from,to,max){
  const delta=Math.atan2(Math.sin(to-from),Math.cos(to-from));
  return from+Math.max(-max,Math.min(max,delta));
}
export function init(c,name,stats,fields){
  const f=c.s.state.v323={name,stats:{focus:0,zone:0,ult:0,...stats},mass:c.b.cl.mass,charge:0,...fields};
  (c.a.four323??=[]).push(c.b);
  c.b.cl={...c.b.cl};
  return f;
}
export function spend(c){
  const lane=c.use();
  if(lane)c.s.state.v323.stats.ult++;
  return lane;
}
export function attack(c,r,t,kind,units,push=0,extra={}){
  const f=c.s.state.v323;
  const gain=early[f.name]+(power323[f.name]-early[f.name])*Math.max(0,c.b.level-9)/10;
  c.hit(r,kind,units*c.D*gain*(c.a.duo?doubles[f.name]:1),{target:t,push:push*c.force(t),...extra});
}
export const risk323={scale:1};
