import {domainContains} from '../content/domain-geometry.js';
const IDS=new Set(['flash_draw','wall_runner','balloon_brawler']);
const allowed=(a,b,p=b)=>!a.done&&b?.alive&&b.hp>0&&b.domainState?.grade>=19&&b.domainState.status==='active'&&a.tick<b.domainState.endsAt&&domainContains(a.domain,b,p);
const state=b=>(b.domainState.kinetics??={});
const note=(a,b,c,kind,extra={})=>c.emit(a,'domain-motion',kind,b,null,b.x,b.y,{domainId:b.domainState.id,rootAttackId:b.hero.root,...extra});

// Called only after the ordinary integrator has reached and reflected from a
// real arena edge (or changed walls at a real corner). A hit is not a bounce.
export function domainKineticBounce(a,b,c){
 if(!IDS.has(b.classId)||!allowed(a,b))return;
 const s=b.hero,k=state(b),lo=a.inset+b.r,edge=Math.min(Math.abs(b.x-lo),Math.abs(b.x-(a.width-lo)),Math.abs(b.y-lo),Math.abs(b.y-(a.height-lo)));
 if(edge>.1)return;
 if(b.classId==='flash_draw'&&s.phase==='draw'&&s.bounces>0&&k.flashEarnedRoot!==s.root){
  k.flashEarnedRoot=s.root;k.flashReady={turn:(Math.sin(s.aim)>=0?1:-1)*.14};
  note(a,b,c,'domain-draw-return-ready',{bounces:s.bounces});
 }
 if(b.classId==='wall_runner'&&s.phase==='wall-run'&&s.corners>0){
  k.wallReady={turn:(s.wallSign||1)*.16,root:s.root};
  note(a,b,c,'domain-corner-ready',{corners:s.corners});
 }
}

// Consume the earned change before motionPath and the warning are built. The
// path remains fixed after this point; no target tracking or extra dash is added.
export function domainKineticAim(a,b,name,c){
 if(!IDS.has(b.classId))return;const s=b.hero,k=state(b);
 if(name==='draw-warning'){
  k.flashCurrent=false;if(!allowed(a,b)){k.flashReady=null;return;}
  if(k.flashReady){s.aim+=k.flashReady.turn;k.flashCurrent=true;k.flashReady=null;note(a,b,c,'domain-draw-followup',{angle:s.aim});}
 }
 if(name==='jump-warning'){
  k.wallCurrent=false;if(!allowed(a,b)){k.wallReady=null;return;}
  if(k.wallReady&&s.corners>0){s.aim+=k.wallReady.turn;k.wallCurrent=true;k.wallReady=null;note(a,b,c,'domain-corner-followup',{angle:s.aim,corners:s.corners});}
 }
}

export function domainKineticHit(a,h,amount,c){
 const b=h.source;if(b?.classId!=='balloon_brawler'||!(amount>0)||!h.heroPrimary||h.reactive||h.target===b||h.kind!=='balloon_brawler'||b.hero.phase!=='air-dash'||!allowed(a,b)||!allowed(a,b,h.target))return;
 const k=state(b);if(k.airEarnedRoot===h.attackId)return;
 k.airEarnedRoot=h.attackId;k.airReady=true;note(a,b,c,'domain-air-return-ready',{targetId:h.target.id});
}
export function domainKineticInflateStart(a,b,c){
 if(b.classId!=='balloon_brawler')return;const k=state(b);
 k.airCurrent=allowed(a,b)&&!!k.airReady;k.airReady=false;
 if(k.airCurrent)note(a,b,c,'domain-inflate-followup',{maxRadius:b.hero.baseR*1.32});
}
export function domainKineticInflation(a,b,ordinaryScale){
 if(b.classId!=='balloon_brawler'||b.hero.phase!=='inflate'||!allowed(a,b)||!state(b).airCurrent||b.domainState.signatureRunning)return ordinaryScale;
 // Same progress, HP, mass, leak vulnerability and duration. The physical
 // circle grows from 1 to at most 1.32, then the normal phase resets its radius.
 return Math.min(1.32,1+Math.max(0,ordinaryScale-1)*1.28);
}
