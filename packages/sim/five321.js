import {randomStream} from './random.js';
import {masonShot311} from './mason-walls311.js';
import {interceptWard} from './signature-primitives.js';
import {entry} from './geometry313.js';
import {absorbShadow} from './shadow313.js';
import {iai321,iaiView321} from './iai321.js';
import {siege321,siegeView321} from './siege321.js';
import {angler321,anglerView321} from './angler321.js';
import {bido321,bidoView321} from './bido321.js';
import {judge321,judgeView321} from './judge321.js';

export const adapters321=Object.freeze({
  sig_iai:iai321,sig_siege:siege321,sig_angler:angler321,sig_bido:bido321,sig_judge:judge321
});
const views={sig_iai:iaiView321,sig_siege:siegeView321,sig_angler:anglerView321,sig_bido:bidoView321,sig_judge:judgeView321};
export function view321(c){return views[c.b.classId](c);}

export function foes321(c){
  return (c.a.duo?c.b.foes:[c.t]).filter(t=>t.alive&&!t.submerged323&&t.hp>0);
}
export function roll321(c,key,ordinal){
  return randomStream([c.a.seed,'v321',c.b.seat??c.a.balls.indexOf(c.b),c.b.classId,key,ordinal].join(':'))();
}
export function count321(b,field){
  const f=b.sig?.state.v321;
  if(!f||field)return 0;
  return (f.bullets?.length??0)+(f.shots?.length??0)+(f.knives?.length??0)+(f.hooks?.length??0);
}
// The per-target purse and its child strikes retain one public attack ID.
// Each purse lives on its parent, never in a packet or a cross-match table.
export function share321(root,target){
  if(!root.shares321)Object.defineProperty(root,'shares321',{value:new Map()});
  if(!root.shares321.has(target.id))root.shares321.set(target.id,{...root});
  return root.shares321.get(target.id);
}
export function resistance321(b,tick){
  const f=b.sig?.state.v321;
  if(f?.toughUntil>tick)return .75;
  if(f?.trial&&b.sig.public.augmentPicks[9]==='c')return .75;
  return b.sig?.state.formResistance??1;
}
export function guard321(c,value){
  const f=c.s.state.v321;
  if(!(value>0))return value;
  if(f.trial&&c.p(6)==='c')value*=.9;
  if(f.form==='deployed'&&c.p(15)==='c')value*=.88;
  if(f.shield>0){
    const used=Math.min(value,f.shield);
    f.shield-=used;
    value-=used;
  }
  return value;
}

// Track real installation transitions. A repeated observation of an existing
// object cannot count as another installation in a judge's ledger.
export function place321(c,id){
  if(!c.a.judges321||!c.b.alive||c.b.hp<=0)return;
  for(const j of c.a.judges321){
    if(!j.alive||j.hp<=0)continue;
    const ledger=j.sig.state.v321.cases.get(c.b.id);
    if(!ledger||ledger.objects.has(id))continue;
    ledger.objects.add(id);
    if(c.tick-ledger.lastPlacement<=150)ledger.events.push(4);
    ledger.lastPlacement=c.tick;
  }
}
export function repeat321(c){
  const d=c.b.disarm321;
  if(!d||c.tick>d.until||!d.judge.alive||d.judge.hp<=0)return false;
  delete c.b.disarm321;
  d.judge.sig.adapter.note('judge-delay',{targetId:c.b.id,target:c.b.id,duration:21,rootAttackId:d.root.id,abilityId:d.root.abilityId});
  return true;
}

// A deflected blade becomes a regular reflected projectile, losing the
// owner's reload/recall behavior even if it never finds another target.
export function ray321(c,shot,x,y,x2,y2){
  shot.owner??=c.b;
  shot.hit??=new Set();
  shot.tags??=['physical','reflectable','absorbable','small'];
  if(c.a.mason311&&masonShot311(c.a,shot,x,y,x2,y2)){
    if(shot.reflected&&shot.owner!==c.b){
      c.m.spawn(c.a,shot.owner,'shard',{x:shot.x,y:shot.y,r:shot.r,vx:shot.vx,vy:shot.vy,
        creatorId:c.b.id,reflected:1,lineageDepth:1,rootAttackId:shot.root?.id??shot.id,
        power:shot.power??shot.damage/c.b.atk,hit:new Set(),maxTargets:1,expires:c.tick+60});
    }
    return false;
  }
  return !shot.cancelled&&!interceptWard(c.a,c.m,shot,x,y,x2,y2);
}
// Physical blades and hooks stop at a proxy even when the last fraction
// of its shield breaks. Compare both moving circles along the same segment.
export function shadow321(t,x,y,x2,y2,r,amount,rootId){
  const d=t.sig?.state.shadow;
  if(d?.state!=='guard')return false;
  const toi=q=>{
    const reset=q.teleportedAt===t.sig.adapter.tick;
    const u=reset?q.x:q.px??q.x,v=reset?q.y:q.py??q.y;
    return entry(x-u,y-v,x2-x-(q.x-u),y2-y-(q.y-v),r+q.r);
  };
  const at=toi(d);
  if(at>1||at>=toi(t)||at>d.mergeAt)return false;
  return absorbShadow(t.sig.adapter,amount,rootId)>0;
}
