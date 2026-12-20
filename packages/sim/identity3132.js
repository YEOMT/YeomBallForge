import {isMotionFrozen} from './hero-contracts.js';
import {insideWall} from './mason-walls311.js';

const dots=new Set(['burn','poison','residualheat','spore311-dot','echo','time-rift']);
// Start-of-tick poses only. Neither combat state nor queued events can be restored.
export function recordTime(b,tick){
  const s=b.sig.state;
  const clock=s.clock??={history:new Array(72),size:0,ready:0};
  const i=(tick-1)%72;
  clock.history[i]={x:b.x,y:b.y,angle:Math.atan2(b.vy,b.vx)};
  clock.size=Math.min(72,clock.size+1);
}
export function considerRewind(a,h,amount){
  const b=h.target,clock=b.sig?.state.clock;
  if(!clock||clock.size<72||clock.request||clock.ready>a.tick||amount<b.maxHp*.08||
    !h.source||h.source===b||h.damageCopy||h.reflected||h.projectile?.reflected||dots.has(h.kind)||
    /duplicate|rebuttal|reprise|lastrecord|chronicle|counter|echo/.test(h.kind))return;
  // Freeze the original search order even while a grab is being resolved.
  const start=a.tick%72;
  clock.request={at:a.tick,poses:clock.history.slice(start).concat(clock.history.slice(0,start)),
    root:h.attackId,echo:b.delayed?.rootAttackId===h.attackId?b.delayed:null};
}
function legal(a,b,p){
  const lo=a.inset+b.r;
  if(p.x<lo||p.x>a.width-lo||p.y<lo||p.y>a.height-lo||insideWall(a,p,b.r))return false;
  return !a.balls.some(t=>t!==b&&t.hp>0&&Math.hypot(p.x-t.x,p.y-t.y)<b.r+t.r+.01);
}
export function resolveRewind(a,b,emit){
  const clock=b.sig.state.clock,r=clock.request;
  if(!r)return;
  const held=b.grip||a.sig.grip39||isMotionFrozen(a,b)||b.tether||b.forcedUntil>=a.tick;
  if(held&&b.hp>0&&a.tick-r.at<30)return;
  delete clock.request;
  if(held||!b.hp||!b.sig.enemy?.hp)return;
  const dest=r.poses.find(p=>legal(a,b,p));
  if(!dest)return;
  const lane=b.sig.public.awakeningPick;
  const speed=Math.hypot(b.vx,b.vy);
  const fromX=b.x,fromY=b.y;
  b.x=b.px=dest.x;b.y=b.py=dest.y;
  b.vx=Math.cos(dest.angle)*speed;b.vy=Math.sin(dest.angle)*speed;
  b.heading=dest.angle;b.teleportedAt=a.tick;
  if(a.expansion)a.expansion.touching=false;
  clock.ready=a.tick+420;
  if(lane==='a')clock.guardUntil=a.tick+24;
  if(r.echo&&r.echo===b.delayed){
    const share=lane==='b'?.35:.20;
    r.echo.share=1-share;
    clock.rift={targetId:r.echo.target.id,x:fromX,y:fromY,at:a.tick+24,share,root:r.root};
  }
  clock.view={fromX,fromY,x:b.x,y:b.y,at:a.tick,rift:!!clock.rift};
  emit(a,'skill','time-rewind',b,b.sig.enemy,b.x,b.y,{fromX,fromY,rootAttackId:r.root,rift:!!clock.rift});
}

export function splitSpectrum(a,b,angle,spread,shoot,emit){
  const s=b.sig.state,white=!!s.white;
  const rootAttackId=a.id+':'+b.id+':'+a.tick+':prism';
  const index=s.spectrumIndex??0;
  s.spectrumIndex=(index+3)%7;
  if(white){
    s.white=false;s.spectrumMask=0;
    s.focus={at:a.tick+9,origin:{x:b.x,y:b.y,r:b.r},angle,rootAttackId};
    emit(a,'skill','white-light',b,b.sig.enemy,b.x,b.y,{angle,rootAttackId});
  }
  for(let i=0;i<3;i++)shoot(a,b,'prism',angle+(i-1)*.17*spread,{
    ...b.cl,power:b.cl.power*(white?.8:1),rootAttackId,projectile:{colorIndex:(index+i)%7,white}
  });
}
export function collectColor(s,o){
  if(o?.colorIndex==null||o.white||o.reflected||s.white)return;
  const mask=s.spectrumMask=(s.spectrumMask??0)|(1<<o.colorIndex);
  const two=mask&(mask-1);
  if(two&(two-1))s.white=true;
}
export function growSeed(o,tick){
  const life=o.expires-o.born;
  if(Math.hypot(o.owner.x-o.x,o.owner.y-o.y)>o.owner.r+7)o.leftOwner=true;
  else if(o.leftOwner&&!o.gathered)o.tended=true;
  o.seedStage=Math.min(2,Math.floor((tick-o.born)*3/life+(o.tended?.5:0)));
  return o.seedStage;
}
