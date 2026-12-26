// Authority-only state. Builds, packets and snapshot data are never read here.
// Windows use [fromTick, untilTick). The last committed root cannot renew one.
export function activeArmor(a,b){
  const s=b?.armor;
  return s&&b.alive&&!a.done&&(s.untilTick==null||a.tick<s.untilTick)?s:null;
}
export function endArmor(a,b){
  if(!b.armor)return;
  a.traceArmor?.(b,'end',{...b.armor,endTick:a.tick});
  if(b.armor.mode==='window')a.armorEvent?.(b,'armor-end',b.armor);
  delete b.armor;
}
export function startArmor(a,b,reason,root,ticks){
  if(!b.sig||!b.alive||a.done||!root||b.armorRoot===root||activeArmor(a,b))return false;
  if(ticks!==null&&(!Number.isSafeInteger(ticks)||ticks<1))return false;
  endArmor(a,b);
  b.armorRoot=root;
  b.armor={active:true,mode:ticks==null?'permanent':'window',reason,root,fromTick:a.tick,
    untilTick:ticks==null?null:a.tick+ticks};
  if(ticks!==null)a.armorEvent?.(b,'armor-start',b.armor);
  a.traceArmor?.(b,'start',b.armor);
  return true;
}
// Win-condition rewards can overlap within one tick. Never add durations or
// let a duplicate contact refresh an earlier reward, even after expiration.
export function mergeArmor(a,b,reason,root,ticks){
  if(!b.sig||!b.alive||a.done||!root||!Number.isSafeInteger(ticks)||ticks<1)return false;
  const consumed=b.armorRewards??=new Set();
  if(consumed.has(root))return false;
  consumed.add(root);
  const previous=activeArmor(a,b);
  if(previous&&(previous.untilTick==null||previous.untilTick>=a.tick+ticks))return false;
  if(!previous)return startArmor(a,b,reason,root,ticks);
  b.armorRoot=root;
  b.armor={...previous,untilTick:a.tick+ticks,reason,root};
  a.traceArmor?.(b,'extend',b.armor);
  a.armorEvent?.(b,'armor-start',b.armor);
  return true;
}

const activeLengths={a:324,b:240,c:270};
export function cycleArmor(a,b){
  if(b.classId!=='sig_pure_basic'||b.level!==19||!b.sig?.public.ultimateId||!b.alive)return;
  const period=a.tick%360,from=a.tick-period;
  const duration=activeLengths[b.sig.public.augmentPicks[20]];
  if(period<duration&&!b.armor)
    startArmor(a,b,'pure-lv20',a.id+':passive:'+b.id+':'+from,duration-period);
}

export function deniesMotion(a,target,source,kind){
  if(target.submerged323)return true;
  const other=source?.id??source;
  if(other==null||source===target||other===target.id||!activeArmor(a,target))return false;
  a.traceArmor?.(target,kind==='kick'?'rejectedEnemyKick':'denied',{kind,sourceId:other});
  return true;
}

// With one protected drive the other body takes the separating impulse.
// With two, use the normal symmetric solver. Wall constraints take priority
// over positional preference, but never change an armored motor here.
export function separateAtBoundary(a,b,c,nx,ny,distance,left,right){
  const lo=a.inset;
  const bound=(v,r,span)=>Math.max(lo+r,Math.min(span-lo-r,v));
  for(const o of [b,c]){
    o.x=bound(o.x,o.r,a.width);
    o.y=bound(o.y,o.r,a.height);
  }
  const dx=c.x-b.x,dy=c.y-b.y;
  if(dx*dx+dy*dy>=distance*distance-1e-8)return;
  // Demand the original normal projection. Even in a corner at least
  // one body per axis has room in this court to resolve the deficit.
  function correct(k,n,span){
    const sign=Math.sign(n),required=(distance*n-(c[k]-b[k]))*sign;
    if(required<=0)return;
    const room=(o,d)=>d>0?span-lo-o.r-o[k]:o[k]-lo-o.r;
    const share=left===right?.5:left?0:1;
    const step=Math.min(room(b,-sign),Math.max(required*share,required-room(c,sign)));
    b[k]-=step*sign;
    c[k]+=(required-step)*sign;
  }
  correct('x',nx,a.width);
  correct('y',ny,a.height);
}
