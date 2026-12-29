import {pickImpulse} from './last-pick.js';
import {applyDomainAwareSlow} from './domain-control.js';
import {deniesMotion} from './unstoppable-v393.js';
import {COMBAT as rules} from '../content/classes.js';

// V3 objects are resolved separately so a legacy projectile cannot be
// interpreted as a signature (or reflected into an unbounded proc chain).
export const LIMITS=Object.freeze({maxProcDepth:1,maxActiveObjectsPerOwner:9,maxChainTargets:1,
  durationTicks:240,maxDamagePerRoot:32,domainDamage:28,finisherDamage:86,maxHealed:42,maxShielded:58});
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const round=n=>Math.round(n*10)/10;
const dist=(x,y)=>Math.hypot(x,y);
export const inside=(zone,p)=>!!zone&&p.x>=zone.left&&(zone.rightClosed?p.x<=zone.right:p.x<zone.right)&&p.y>=(zone.top??0)&&(zone.bottomClosed===false?p.y<zone.bottom:p.y<=zone.bottom);
export function pointDistance(o,t,x0=o.x,y0=o.y){
  const x1=o.x2??o.x,y1=o.y2??o.y,dx=x1-x0,dy=y1-y0;
  const u=clamp(((t.x-x0)*dx+(t.y-y0)*dy)/(dx*dx+dy*dy||1),0,1);
  return dist(t.x-x0-u*dx,t.y-y0-u*dy);
}
function familyLimit(field){return field?rules.fieldsPerOwner:rules.projectilesPerOwner;}

// Two different lower milestones must actually have fired. Ingredients
// expire, and one cast cannot feed back into itself. No extra attack or RNG.
function links(s,pick,tick){
  if((pick.level!==9&&pick.level!==15)||!s.links)return null;
  const recent=s.links.filter(x=>x.level<pick.level&&tick-x.tick<=240).slice(-2);
  if(recent.length<2)return null;
  const dirs=recent.map(x=>x.direction);
  return {push:dirs.includes('a'),sustain:dirs.includes('b'),returning:dirs.includes('c'),
    aligned:dirs.every(d=>d===pick.direction),sources:recent.map(x=>x.level)};
}
export function rememberLink(ctx,pick){
  const s=ctx.self.sig;
  const pair=ctx.rootFor().links;
  if(pick.level<=12){
    s.links=s.links.filter(x=>x.level!==pick.level);
    s.links.push({level:pick.level,direction:pick.direction,tick:ctx.tick});
  }
  if(!pair)return undefined;
  // Repeated directions refresh their own rhythm. In a mixed link one
  // ingredient gets the next opportunity earlier, never a free activation.
  const ready=s.state.augments?.ready;
  const refresh=pair.aligned?pick:s.picks.find(p=>p.level===pair.sources[0]);
  if(ready&&refresh&&ready[refresh.id]>ctx.tick+1&&ready[refresh.id]-ctx.tick<240){
    const saved=Math.min(pair.aligned?10:18,ready[refresh.id]-ctx.tick-1);
    ready[refresh.id]-=saved;ctx.audit('cooldownSaved',saved);
  }
  ctx.audit('linked');
  return pair.sources.length+1;
}
function reserve(a,b,field,priority){
  const pool=a.sig.objects;
  const used=a.objects.filter(o=>o.owner===b&&!!o.field===field).length;
  const mine=pool.filter(o=>o.owner===b&&o.field===field);
  if(used+mine.length<familyLimit(field))return true;
  // A major telegraph can replace an incidental trail. Never evict a
  // legacy object or a pending telegraph of equal or greater priority.
  const old=mine.find(o=>o.priority<priority&&(priority===Infinity||o.from<=a.tick));
  if(!old||used+mine.length>familyLimit(field))return false;
  pool.splice(pool.indexOf(old),1);
  return true;
}
export function makeContext(a,self,enemy,m){
  const sig=self.sig;
  const ctx={self,enemy,width:a.width,height:a.height,tick:a.tick,state:sig.state,zone:sig.zone,
    get shieldHP(){return sig.guard;},
    audit(metric,n=1){
      a.sig.monitor?.(self.id,ctx.pick.id,metric,n,a.tick);
    },
    get objects(){return [...a.objects,...a.sig.objects,...(a.heroProxies||[]).filter(o=>o.active)];},
    // An activation group shares its budget even when its children arrive
    // on different frames. Only the authoritative server constructs roots.
    select(pick,root=null){
      ctx.pick=pick;ctx.root=root;ctx.effects=0;return ctx;
    },
    rootFor(){
      if(!ctx.root)ctx.root={id:a.id+':sig:'+self.tie+':'+(++a.sig.serial),used:0,strikes:0,
        links:links(sig,ctx.pick,a.tick)};
      return ctx.root;
    },
    cue(kind,extra={}){
      ctx.note('signature-cue',kind,{phase:'link',...extra});
    },
    note(type,kind,extra={}){
      const root=ctx.rootFor();
      m.emit(a,type,kind,self,null,extra.x??self.x,extra.y??self.y,
        {abilityId:ctx.pick.id,rootAttackId:root.id,procDepth:1,
          phase:type==='signature-warning'?'setup':type==='heal'?'impact':type==='signature'?'link':undefined,...extra});
    },
    spawn(spec){
      const {x=self.x,y=self.y,x2,y2,kind='flare',part,damage=0,life=15,delay=0,r=7,vx=0,vy=0}=spec;
      if(![x,y,r,damage,life,delay,vx,vy].every(Number.isFinite)||r<=0||
        ((x2!=null||y2!=null)&&![x2,y2].every(Number.isFinite)))throw Error('invalid signature shape '+ctx.pick.id);
      const zone=spec.domain||ctx.pick.effectType==='domain'||ctx.pick.level===18?sig.zone:null;
      if((spec.domain||ctx.pick.effectType==='domain'||ctx.pick.level===18)&&!zone)return null;
      const px=clamp(x,zone?.left??0,(zone?.right??a.width)-(zone&&!zone.rightClosed ? .001 : 0));
      const py=clamp(y,zone?.top??0,(zone?.bottom??a.height)-(zone?.bottomClosed===false?.001:0));
      const from=a.tick+clamp(Math.trunc(delay),0,120);
      const chain=ctx.rootFor().links;
      // A prior sweep keeps the same shape in play longer. A returning
      // shot gets one extra bank only when that shot can already bounce.
      const extension=chain?.sustain?Math.min(12,Math.ceil(life*.25)):0;
      const until=spec.onClose&&from===zone?.until?from+1:Math.min(from+clamp(Math.trunc(life)+extension,1,LIMITS.durationTicks),zone?.until??Infinity);
      if(from>=until)return null;
      const priority=ctx.pick.level===20?3:zone?2:1;
      let field=!!(spec.field??(!vx&&!vy&&!spec.orbit&&life>24));
      if(!reserve(a,self,field,priority)){
        if(!field||!reserve(a,self,false,priority)){ctx.audit('capacityMiss');return null;}
        field=false;
      }
      const root=ctx.rootFor();
      const o={id:'s'+(++a.sig.serial),kind,signature:true,abilityId:ctx.pick.id,owner:self,ownerId:self.id,root,
        domainId:zone?.id,field,priority,part,x:px,y:py,x2,y2,r:clamp(r,1,150),vx,vy,born:a.tick,from,expires:until,
        angle:spec.angle??(self.sig.base&&x2!=null?Math.atan2(y2-py,x2-px):Math.atan2(vy,vx)),spin:spec.spin??.08,orbit:spec.orbit,follow:spec.follow,mirror:spec.mirror,
        barrier:!!spec.barrier,bank:!!spec.bank,reflected:!!spec.reflected,creatorId:spec.creatorId,damageCopy:!!spec.damageCopy,
        wave:spec.wave,burstWindow:spec.burstWindow,bounces:clamp((spec.bounces??0)+(chain?.returning&&spec.bounces>0?1:0),0,10),
        pierce:!!spec.pierce,homing:clamp(spec.homing??0,0,1),
        pull:clamp(spec.pull??0,-25,25),interval:Math.max(8,spec.interval??Infinity),
        knockback:clamp((spec.knockback??0)*(chain?.push?1.18:1),-240,300),slow:clamp(spec.slow??0,0,90),
        damage:clamp(damage,0,priority===3?74:28),next:from};
      if(o.damageCopy)o.freshShare=spec.freshShare??0;
      if(a.duo)Object.assign(o,{teamId:self.teamId,rootAttackId:root.id,targetId:enemy.id});
      if(spec.onClose)sig.closingStrike=o;
      a.sig.objects.push(o);ctx.effects++;
      ctx.audit('spawns');if(field)ctx.audit('activeFields');
      ctx.note('signature-spawn',kind,{objectId:o.id,x:round(px),y:round(py),r:o.r,from,expires:until,domainId:o.domainId});
      return o;
    },
    impulse(b,vx,vy){
      if(![vx,vy].every(Number.isFinite))throw Error('invalid impulse');
      if(deniesMotion(a,b,self,'impulse'))return;
      const scale=pickImpulse(b,self);
      vx*=scale;vy*=scale;
      const oldX=b.kx,oldY=b.ky;
      b.kx=clamp(b.kx+vx,-320,320);b.ky=clamp(b.ky+vy,-320,320);ctx.effects++;
      if(a.sig.monitor)ctx.audit(b===self?'velocityChange':'knockback',dist(b.kx-oldX,b.ky-oldY));
    },
    launch(b,x,y,speed){
      if(deniesMotion(a,b,self,'launch'))return;
      const angle=Math.atan2(y-b.y,x-b.x),v=clamp(speed,30,rules.speedCap);
      if(a.sig.monitor)ctx.audit('velocityChange',dist(Math.cos(angle)*v-b.vx,Math.sin(angle)*v-b.vy));
      b.vx=Math.cos(angle)*v;b.vy=Math.sin(angle)*v;b.heading=angle;ctx.effects++;
    },
    teleport(b,x,y){
      if(deniesMotion(a,b,self,'teleport'))return;
      if(a.sig.monitor)ctx.audit('effectiveDistance',dist(clamp(x,b.r,a.width-b.r)-b.x,clamp(y,b.r,a.height-b.r)-b.y));
      b.x=b.px=clamp(x,b.r,a.width-b.r);b.y=b.py=clamp(y,b.r,a.height-b.r);b.teleportedAt=a.tick;ctx.effects++;
    },
    slow(b,duration,factor=.65){
      const previous=Math.max(a.tick,b.slowUntil||0);
      if(applyDomainAwareSlow(a,b,{ticks:clamp(duration,1,80),factor:clamp(factor,.4,1),source:self})===false)return;
      ctx.audit('slowTicks',Math.max(0,b.slowUntil-previous));
      ctx.effects++;
    },
    shield(amount,duration=70){
      const gain=clamp(amount,0,Math.min(27-sig.guard,LIMITS.maxShielded-sig.absorbed-sig.guard));
      if(gain<=0)return 0;
      sig.guard+=gain;sig.guardUntil=Math.max(sig.guardUntil,a.tick+clamp(duration,1,180));ctx.effects++;
      (sig.guards??=[]).push({id:ctx.pick.id,root:ctx.rootFor().id,hp:gain});
      ctx.audit('shielded',gain);
      return gain;
    },
    heal(amount){
      const gain=clamp(amount,0,Math.min(self.maxHp-self.hp,LIMITS.maxHealed-sig.healed));
      if(!gain)return 0;
      self.hp+=gain;sig.healed+=gain;ctx.effects++;
      ctx.audit('healed',gain);
      ctx.note('heal','signature-heal',{healing:round(gain)});return gain;
    }
  };
  return ctx;
}

export function absorbSignature(a,h,damage,m){
  const b=h.target,s=b.sig;
  if(!s||!s.guard||damage<=0||s.guardUntil<=a.tick)return damage;
  const blocked=Math.min(damage*.78,s.guard);
  s.guard-=blocked;s.absorbed+=blocked;b.blocked+=blocked;
  const first=s.guards?.[0];
  for(let left=blocked;left>1e-8&&s.guards?.length;){
    const layer=s.guards[0],n=Math.min(left,layer.hp);
    a.sig.monitor?.(b.id,layer.id,'blocked',n,a.tick);
    layer.hp-=n;left-=n;
    if(layer.hp<1e-8)s.guards.shift();
  }
  s.lastAbsorb={tick:a.tick,x:h.x,y:h.y,amount:blocked,sourceId:h.source?.id};
  if(s.guard<1e-8)s.lastGuardBreak=s.lastAbsorb;
  m.emit(a,'block','signature-guard',b,h.source,h.x,h.y,{blocked:round(blocked),
    rootAttackId:first?.root??h.attackId,abilityId:first?.id,phase:'impact',procDepth:1});
  return damage-blocked;
}

// A block can release a legacy shard during applyDamage, after movement.
// Reserve that slot before insertion, including on the last tick of a replay.
export function reserveLegacy(a,owner,field){
  if(a.sig.objects.length)reserve(a,owner,field,Infinity);
}
// Keep the original force. Choose the nearer wall along the two
// 4:3 radial/tangent exit vectors, without changing speed or damage.
export function bankAngle(point,angle,w,h){
  const offset=Math.atan2(3,4);
  const reach=a=>{
    const x=Math.cos(a),y=Math.sin(a);
    return Math.min((x<0?-point.x:w-point.x)/x,(y<0?-point.y:h-point.y)/y);
  };
  return reach(angle+offset)<=reach(angle-offset)?angle+offset:angle-offset;
}
function crack(a,m,o,p,nx,ny){
  const b=o.owner;
  o.retired=true;o.expires=a.tick;
  o.contactTick=a.tick;o.contactX=p.x;o.contactY=p.y;
  m.emit(a,'signature-cue','gap-crack',b,null,o.x+nx*o.r,o.y+ny*o.r,{
    abilityId:o.abilityId,rootAttackId:o.root.id,objectId:o.id,phase:'resolve',
    domainId:o.domainId,procDepth:1,nx,ny
  });
}

// Only a real, approaching damaging projectile can spend this charge.
// Cancel that object instead of reflecting or synthesizing a second attack.
import {guardRay} from './shadow313.js';
import {masonShot311} from './mason-walls311.js';
export function interceptWard(a,m,shot,x,y,qx,qy){
  if(a.duo){
    for(const t of shot.owner.foes)if(t.alive&&checkWard(a,m,shot,x,y,qx,qy,t))return true;
    return false;
  }
  return checkWard(a,m,shot,x,y,qx,qy,shot.owner.sig?.enemy);
}
function checkWard(a,m,shot,x,y,qx,qy,b){
  if(b?.classId!=='muhahan'||shot.cancelled||shot.hit?.has(b.id)||
    !(shot.damage>0||shot.power>0))return false;
  for(const ward of a.sig.objects){
    if(!ward.barrier||ward.owner!==b||ward.retired||ward.cancelled||
      ward.from>a.tick||ward.expires<=a.tick)continue;
    const pos=ward.follow?b:ward;
    const dx=x-pos.x,dy=y-pos.y,r=dist(dx,dy);
    if(!r||dx*(qx-x)+dy*(qy-y)>=0||dist(qx-pos.x,qy-pos.y)>ward.r+shot.r)continue;
    if(ward.domainId&&!inside(b.sig.zone,{x:qx,y:qy}))continue;
    if(ward.follow){ward.x=b.x;ward.y=b.y;}
    shot.cancelled=true;
    if(shot.scope)shot.intercept={x:pos.x,y:pos.y,r:ward.r};
    crack(a,m,ward,{x:qx,y:qy},dx/r,dy/r);
    a.sig.monitor?.(b.id,ward.abilityId,'contacts',1,a.tick);
    return true;
  }
  return false;
}

export function advanceSignatures(a,m){
  const slots=new Map();
  a.sig.objects=a.sig.objects.filter(o=>{
    const b=o.owner,t=b.sig.enemy,zone=o.domainId&&(b.sig.zone??o.finalZone);
    if(!b.alive||!t.alive||a.tick>=o.expires||o.retired||o.cancelled||(o.domainId&&!zone))return false;
    // Legacy summons have first claim on per-owner quotas.
    const slot=b.tie*2+Number(o.field);
    const left=slots.get(slot)??(familyLimit(o.field)-a.objects.filter(p=>p.owner===b&&!!p.field===o.field).length);
    if(left<=0)return false;
    slots.set(slot,left-1);
    if(o.from>a.tick){
      if(o.follow&&b.sig.base){o.x=b.x;o.y=b.y;}
      return true;
    }
    let x=o.x,y=o.y;
    if(o.orbit){
      o.angle+=o.spin;o.x=b.x+o.orbit*Math.cos(o.angle);o.y=b.y+o.orbit*Math.sin(o.angle);
    }else if(o.mirror){
      o.x=clamp(a.width-b.x,zone?.left??0,zone?.right??a.width);o.y=b.y;
    }else if(o.follow){o.x=b.x;o.y=b.y;}
    else if(o.vx||o.vy){
      if(o.homing&&!t.submerged323){
        const v=dist(o.vx,o.vy),target=Math.atan2(t.y-y,t.x-x),heading=Math.atan2(o.vy,o.vx);
        const a1=heading+Math.atan2(Math.sin(target-heading),Math.cos(target-heading))*o.homing;
        o.vx=Math.cos(a1)*v;o.vy=Math.sin(a1)*v;
      }
      o.x+=o.vx/60;o.y+=o.vy/60;o.angle=Math.atan2(o.vy,o.vx);
      if(o.x<0||o.y<0||o.x>a.width||o.y>a.height){
        o.lastWallTick=a.tick;
        o.wallX=clamp(o.x,0,a.width);o.wallY=clamp(o.y,0,a.height);
        if(o.bounces--<=0)return false;
        if(o.x<0||o.x>a.width)o.vx*=-1;
        if(o.y<0||o.y>a.height)o.vy*=-1;
        o.x=clamp(o.x,0,a.width);o.y=clamp(o.y,0,a.height);
      }
    }
    if(a.mason311&&(o.vx||o.vy)&&masonShot311(a,o,x,y,o.x,o.y))return !o.cancelled;
    if((o.vx||o.vy)&&(!zone||inside(zone,o))&&interceptWard(a,m,o,x,y,o.x,o.y))return false;
    if(a.duo){
      if(zone&&!inside(zone,o)&&o.x2==null)return true;
      const victims=b.foes.filter(t=>t.alive&&(!zone||inside(zone,t)));
      if(victims.length===2){
        const distance=t=>pointDistance(o,t,x,y);
        if(distance(victims[1])<distance(victims[0]))victims.reverse();
      }
      for(const victim of victims){
        if(!resolveShape(a,m,b,victim,zone,o,x,y))return false;
        if(o.retired||o.spent)break;
      }
      return true;
    }
    return resolveShape(a,m,b,t,zone,o,x,y);
  });
}

function resolveShape(a,m,b,t,zone,o,x,y){
    if(t.submerged323)return true;
    if(t.sig.state.shadow&&o.damage>0&&(o.vx||o.vy||o.x2!=null)&&(!zone||inside(zone,t.sig.state.shadow))){
      const scale=b.sig.damageScale;
      const ceiling=(o.priority===3?LIMITS.finisherDamage:o.domainId?LIMITS.domainDamage:LIMITS.maxDamagePerRoot)*scale;
      const available=Math.min(o.damage*scale,ceiling-o.root.used);
      const absorbed=guardRay(t,x,y,o.x2??o.x,o.y2??o.y,o.r,available,o.root.id);
      if(absorbed){
        o.root.used+=absorbed;
        o.damage-=absorbed/scale;
        if(o.damage<=1e-8)return false;
      }
    }
    if(zone&&!inside(zone,t))return true;
    if((o.barrier?dist(t.x-o.x,t.y-o.y):pointDistance(o,t,x,y))>o.r+t.r)return true;
    // A gap ward clips only the incoming component of the defender's
    // motion. Leaving or skimming costs no charge. No clipping before
    // the warning ends or outside the active half.
    if(o.barrier){
      const radius=dist(t.x-o.x,t.y-o.y);
      if(!radius)return true;
      const nx=(t.x-o.x)/radius,ny=(t.y-o.y)/radius;
      const closing=-(nx*(t.vx+t.kx)+ny*(t.vy+t.ky));
      if(closing<=0)return true;
      const motor=Math.max(0,-nx*t.vx-ny*t.vy),kick=Math.max(0,-nx*t.kx-ny*t.ky);
      // Partial restitution keeps the motor nonzero on head-on contact.
      const factor=1.12*closing/(motor+kick);
      if(!deniesMotion(a,t,b,'barrier')){
        t.vx+=nx*factor*motor;t.vy+=ny*factor*motor;
        t.kx+=nx*factor*kick;t.ky+=ny*factor*kick;
        a.sig.monitor?.(b.id,o.abilityId,'control',closing,a.tick);
      }
      crack(a,m,o,t,nx,ny);
    }
    let radial=Math.atan2(t.y-o.y,t.x-o.x);
    if(o.kind==='blue-fold'){
      const dx=o.x2-o.x,dy=o.y2-o.y;
      const u=clamp(((t.x-o.x)*dx+(t.y-o.y)*dy)/(dx*dx+dy*dy||1),0,1);
      const rx=t.x-o.x-u*dx,ry=t.y-o.y-u*dy;
      radial=Math.atan2(ry,rx);
      const force=Math.min(o.pull,dist(rx,ry)*2);
      if(!deniesMotion(a,t,b,'blue-fold')){
        t.kx-=Math.cos(radial)*force;t.ky-=Math.sin(radial)*force;
      }
    }else if(o.pull&&!deniesMotion(a,t,b,'gravity')){
      const angle=Math.atan2(o.y-t.y,o.x-t.x);
      t.kx+=Math.cos(angle)*o.pull;t.ky+=Math.sin(angle)*o.pull;
    }
    if(a.duo){
      o.nextByTarget??=new Map();
      if((o.nextByTarget.get(t.id)??o.from)>a.tick)return true;
      o.nextByTarget.set(t.id,a.tick+o.interval);
    }else if(o.next>a.tick)return true;
    o.contactTick=a.tick;o.contactX=t.x;o.contactY=t.y;
    a.sig.monitor?.(b.id,o.abilityId,'contacts',1,a.tick);
    o.next=a.tick+o.interval;
    if(o.burstWindow){
      if(a.duo){
        const times=o.root.nextImpactByTarget??=new Map();
        if(times.get(t.id)>a.tick)return true;
        times.set(t.id,a.tick+o.burstWindow);
      }else{
        if(o.root.nextImpact>a.tick)return true;
        o.root.nextImpact=a.tick+o.burstWindow;
      }
    }
    // Apply the attack curve exactly once. The queue enforces this budget
    // again after matchup and burning, including siblings in the same tick.
    const scale=b.sig.damageScale;
    const limit=(o.priority===3?LIMITS.finisherDamage:o.domainId?LIMITS.domainDamage:LIMITS.maxDamagePerRoot)*scale;
    const amount=Math.min(o.damage*scale,limit-o.root.used);
    if(amount<=0)return true;
    const angle=o.bank?bankAngle(t,radial,a.width,a.height):o.kind==='blue-fold'?radial:
      o.vx||o.vy||(b.sig.base&&o.x2!=null)?o.angle:radial;
    const factor=o.knockback<0?-1:1;
    // Damage goes through the same authoritative queue, elemental multipliers,
    // burning, simultaneous KO and decision ledger as the rest of the arena.
    m.hit(a,b,t,'signature-'+o.kind,amount/b.atk,o,{attackId:o.root.id,abilityId:o.abilityId,
      signatureRoot:o.root,signatureDomain:o.domainId,signatureLimit:limit,
      reflected:o.reflected,creatorId:o.creatorId,damageCopy:o.damageCopy,freshShare:o.freshShare,
      nx:factor*Math.cos(angle),ny:factor*Math.sin(angle),push:Math.abs(o.knockback),slowTicks:o.slow,
      derived:true,procDepth:1,reasonTags:['signature',o.kind]});
    if(!o.pierce&&o.interval===Infinity&&!o.pull){
      o.expires=Math.min(o.expires,a.tick+1);
      if(a.duo&&!o.field&&!o.x2&&(o.vx||o.vy||o.orbit))o.spent=true;
    }
    return true;
}
export function signatureObjects(a){
  return a.sig.objects.filter(o=>!o.retired).map(o=>({
    signature:true,id:o.id,kind:o.kind,ownerId:o.ownerId,
    ...(o.reflected&&o.damageOwnerId!=null?{damageOwnerId:o.damageOwnerId}:{}),
    abilityId:o.abilityId,rootAttackId:o.root.id,domainId:o.domainId,
    part:o.part,x:round(o.x),y:round(o.y),r:round(o.r),x2:o.x2,y2:o.y2,angle:round(o.angle),wave:o.wave,
    ...(o.owner.sig.base||o.from>a.tick&&(o.vx||o.vy)?{vx:round(o.vx),vy:round(o.vy)}:{}),
    warning:o.from>a.tick,readyAt:o.from,expires:o.expires,priority:o.priority
  }));
}
