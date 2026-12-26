import {stormcloud,stormView} from './stormcloud323.js';
import {blackfang,fangView} from './blackfang323.js';
import {tagbomb,tagView,clearDeadBombs} from './tagbomb323.js';
import {baseball,baseballView} from './baseball323.js';

export const adapters323=Object.freeze({
  sig_stormcloud:stormcloud,sig_blackfang:blackfang,sig_tagbomb:tagbomb,sig_baseball:baseball
});
const views={stormcloud:stormView,blackfang:fangView,tagbomb:tagView,baseball:baseballView};
export function view323(c){
  const f=c.s.state.v323,out=views[f.name](c,f);
  if(f.impact)out.impact=f.impact;
  return {[f.name]:out};
}
export function guard323(c,value){
  const f=c.s.state.v323;
  if(f.name!=='blackfang'||value<=0)return value;
  if(c.b.submerged323)return 0;
  if(c.zone()&&c.p(18)==='c')value*=.85;
  const shield=Math.min(value,f.shield);
  f.shield-=shield;
  return value-shield;
}

function absorbRisk(a,b,raw){
  const s=b.sig,q=s.state;
  if(s.guard>0&&s.guardUntil>a.tick){
    const absorbed=Math.min(raw,s.guard);
    s.guard-=absorbed;raw-=absorbed;
    for(let left=absorbed;left>0&&s.guards?.length;){
      const layer=s.guards[0],n=Math.min(left,layer.hp);
      layer.hp-=n;left-=n;
      if(layer.hp<1e-8)s.guards.shift();
    }
  }
  for(const f of [q.pantry,q.v315,q.v321,q.v323]){
    if(!(f?.shield>0)||f.shieldUntil<=a.tick)continue;
    const used=Math.min(f.shield,raw);
    f.shield-=used;raw-=used;
  }
  return raw;
}
function out(a,b,cause,emit){
  b.lethalTickHpRatio=b.stepStartHpRatio;
  b.hp=0;b.elimTick=a.tick;b.killedById=null;b.killedByName=null;b.cause=cause;
  emit(a,'ko','ko',null,b,b.x,b.y,{killedById:null,killedByName:null,cause,lethalKind:cause});
}
// Settled after hostile damage and ordinary last-chance effects. These
// losses have no attacker and never enter the hostile hit / award ledger.
export function settleRisks323(a,emit){
  for(const {b,raw,cause,id} of a.losses323??[]){
    if(!b.alive||b.hp<=0)continue;
    const amount=Math.min(b.hp,absorbRisk(a,b,raw));
    b.hp-=amount;b.riskDamage=(b.riskDamage??0)+amount;
    emit(a,'risk',cause,null,b,b.x,b.y,{riskDamage:amount,bombId:id});
    if(b.hp<=0&&!b.threeOuts323)out(a,b,cause,emit);
  }
  if(a.losses323)a.losses323.length=0;
  for(const b of a.four323){
    if(b.alive&&b.threeOuts323&&b.elimTick!==a.tick)out(a,b,'three-outs',emit);
  }
  if(a.tags323)clearDeadBombs(a);
}
