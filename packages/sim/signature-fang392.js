// Eligibility is locked at warning, geometry and HP conditions are checked
// again on contact. No target displacement or homing during the telegraph.
const cosLimit=Math.cos(35*Math.PI/180);
export function fangStats({b,p},zone,ult){
  const kit=b.cl.fang,ratio=b.hp/b.maxHp,low=ratio<.4;
  const fury=zone==='b',blood=zone==='a';
  const rate=(blood?.39:kit.rate)+(p(3)==='b'?.03:0)+(p(12)==='b'?.04:0)+(p(15)==='b'?.04:0)+
    (zone&&p(18)==='b'?.10:0)+(ult==='a'?.20:ult==='c'?.08:0);
  const cd=kit.cooldown-(low&&b.sig?.focus==='c'?18:0)-(p(15)==='a'?10:0)-(ratio<.45&&p(6)==='c'?8:0)-(ult==='b'?15:0);
  const base=b.sig?.state.fangBase??b.cl;
  return {
    speed:base.speed*(1+(ratio<.5&&p(3)==='c'?.03:0)+(low&&p(12)==='c'?.04:0)),
    bodyPower:base.bodyPower*(1+(low&&p(15)==='c'?.06:0)),
    cooldown:Math.max(Math.ceil(.7*kit.cooldown),cd),
    range:Math.min(128,kit.range+(b.sig?.focus==='a'?5:0)+(p(6)==='a'?6:0)),
    warning:Math.max(9,kit.warning-(p(12)==='a'?2:0)),
    cadence:zone&&low&&p(18)==='c'?10:0,
    multiplier:1+(p(3)==='a'?.05:0)+(p(9)==='a'?.07:0)+(low&&p(9)==='c'?.08:0)+
      (zone&&p(18)==='a'?.12:0)+(fury?low?.35:.25:0)+(ult==='a'?.10:ult==='b'?.35:ult==='c'?.15:0),
    rate:(fury||ult==='b'?Math.min(rate,.12):rate)*(low&&b.sig?.focus==='b'?1.20:1),
    rootCap:blood?.06:.045+(p(6)==='b'?.005:0),
    matchCap:blood?.26:Math.min(.26,kit.cap+(p(9)==='b'?.02:0))
  };
}
function refresh(c){
  const {speed,bodyPower}=fangStats(c);
  Object.assign(c.b.cl,{speed,bodyPower});
}
function warn(c,q){
  const {b,t,s,tick}=c,dx=t.x-b.x,dy=t.y-b.y;
  const {range,warning}=fangStats(c);
  if(Math.hypot(dx,dy)>range){q.readyAt=tick+12;return;}
  if(!c.ult&&c.disarmed?.()){q.readyAt=tick+21;return;}
  const angle=Math.atan2(dy,dx),until=tick+warning,ult=c.use();
  const rootAttackId=c.a.id+':fang:'+b.tie+':'+tick;
  const abilityId=ult?s.ultimate.id:'v3:sig_vampire:base:a';
  q.fangAim={angle,range,until,rootAttackId,abilityId,ult};
  c.note('fang-warning',{...q.fangAim,phase:'prepare',halfAngle:35});
}
function bite(c,q){
  const {b,t,tick}=c,{angle,range,abilityId,rootAttackId,ult}=q.fangAim;
  q.fangAim=null;
  const dx=t.x-b.x,dy=t.y-b.y,dist=Math.hypot(dx,dy);
  const zone=c.zone(t),stats=fangStats(c,zone,ult);
  q.readyAt=tick+stats.cooldown;
  if(!t.alive||t.submerged323||dist>range||dx*Math.cos(angle)+dy*Math.sin(angle)<dist*cosLimit){
    c.note('fang-miss',{abilityId,rootAttackId,angle,range,phase:'resolve'});
    return;
  }
  const band=[9,16,20].filter(n=>b.level+1>=n).length;
  const damage=b.atk*b.cl.fang.power[band]*stats.multiplier;
  const root=c.root(damage,{rootAttackId});
  root.abilityId=abilityId;
  q.bite={root,stats};
  c.hit(root,'fang-impact',damage,{fromX:b.x,fromY:b.y,signatureDomain:zone?c.s.zone.id:undefined});
}
function record(c,q,{h,amount}){
  const bite=q.bite;
  if(!bite||bite.actual||h.kind!=='fang-impact'||h.source!==c.b||h.target!==c.t||
    h.signatureRoot!==bite.root||h.attackId!==bite.root.id||h.damageCopy||h.reflected||h.projectile||
    !(amount>0&&Number.isFinite(amount)))return;
  bite.actual=amount;
  q.readyAt-=Math.min(bite.stats.cadence,bite.stats.cooldown-Math.ceil(c.b.cl.fang.cooldown*.7));
}
// Called after both damage batches, including overkill apportionment and KO.
// A single-use slot per cast precludes repeat payments or unbounded root sets.
function settle(c,q){
  const bite=q.bite;q.bite=null;
  const {b,t}=c;
  if(!bite?.actual||b.hp<=0||!b.alive)return;
  const {root,actual,stats}=bite;
  const healAmount=Math.min(actual*stats.rate,stats.rootCap*b.maxHp,stats.matchCap*b.maxHp-q.leech,b.maxHp-b.hp);
  if(!(healAmount>1e-8))return;
  q.leech+=healAmount;
  b.hp=Math.min(b.maxHp,b.hp+healAmount);
  c.m.emit(c.a,'heal','vampire-heal',b,t,t.x,t.y,{
    abilityId:root.abilityId,rootAttackId:root.id,phase:'resolve',procDepth:1,
    actualDamage:actual,healAmount,healing:healAmount,fromX:t.x,fromY:t.y,endX:b.x,endY:b.y
  });
}
export function vampire392(c,phase,e){
  const {s,b,tick}=c,q=s.state;
  if(phase==='init')Object.assign(q,{readyAt:18,leech:0,fangBase:{speed:b.cl.speed,bodyPower:b.cl.bodyPower}});
  if(phase==='before'){
    refresh(c);
    if(!c.t.submerged323&&!q.fangAim&&tick>=q.readyAt)warn(c,q);
  }
  if(phase==='step'&&q.fangAim?.until===tick)bite(c,q);
  if(phase==='hit')record(c,q,e);
  if(phase==='post'){settle(c,q);refresh(c);}
  if(phase==='end')Object.assign(q,{fangAim:null,bite:null,readyAt:undefined});
}
