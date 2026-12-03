import {prepareDomainDemo,domainTick,refreshDomains} from '../packages/sim/domains.js';
// A disclosed late-domain state for testing the existing once-only signature.
// This is never imported by runtime code and is not a natural activation claim.
export function prepareSignatureFixture(a,b=a.balls[0],{whole=true,remaining=90}={}){
  const context={emit:()=>{}};
  if(whole)for(const q of a.balls)if(q!==b){q.domainState.status='locked';q.awakeningState.status='locked';}
  b.domainState.status='charging';b.domainState.bonus=960;
  domainTick(a,context);a.tick+=18;domainTick(a,context);
  const d=b.domainState,s=b.awakeningState;
  d.startTick=a.tick-390;d.endsAt=a.tick+remaining;d.signatureAvailable=true;d.signatureUsed=false;d.signatureRunning=false;s.startTick=d.startTick;s.activeUntil=d.endsAt;s.actionCount=0;b.awakeningUntil=d.endsAt;
  if(b.classId==='mycelium'){const q=a.balls.find(q=>q!==b);Object.assign(q,{x:215,px:215,y:112,py:112,vx:0,vy:0});q.cl.speed=0;}
  refreshDomains(a,context);return b;
}
