import {observePlateLoss} from './moments324.js';
// Each direction owns six choices (Lv.3 through 18). Rows need no prior
// choice. A missing satellite, mark or path gets a short-lived carrier,
// never another direction's full upgrade. All damaging geometry goes back
// through signature-v3's bounded spawn and the arena damage ledger.
import {castFocus} from '../content/specialization318.js';
import {bankAngle} from './signature-primitives.js';
const PI=Math.PI, TAU=PI*2;
const clamp=(v,low,high)=>Math.min(high,Math.max(low,v));
const pos=o=>({x:o.x,y:o.y});
const inZone=(z,p)=>p.x>=z.zone.left&&(z.zone.rightClosed?p.x<=z.zone.right:p.x<z.zone.right)&&p.y>=(z.zone.top??0)&&(z.zone.bottomClosed===false?p.y<z.zone.bottom:p.y<=z.zone.bottom);
const atBoundary=(z,p,gap)=>inZone(z,p)&&Math.min(p.x-z.zone.left,z.zone.right-p.x)<gap;
const dist=(p,q)=>Math.hypot(q.x-p.x,q.y-p.y);
const angle=(p,q)=>Math.atan2(q.y-p.y,q.x-p.x);
const heading=p=>Math.atan2(p.vy,p.vx);
const offset=(p,a,d)=>({x:p.x+Math.cos(a)*d,y:p.y+Math.sin(a)*d});
const middle=(p,q)=>({x:(p.x+q.x)/2,y:(p.y+q.y)/2});
function nearest(p,w,h){
  const d=[p.x,w-p.x,p.y,h-p.y];
  return d.indexOf(Math.min(...d));
}
const on=(trigger,cd,act,check=null,at=0)=>({trigger,cd,act,check,at});
const every=(at,cd,act,check=null)=>on('tick',cd,act,check,at);
const near=(r,cd,act)=>every(1,cd,act,z=>z.range<=r);
const hit=(cd,act,check)=>on('hit',cd,act,check);
const hurt=(cd,act,check)=>on('hurt',cd,act,check);
const wall=(cd,act,check)=>on('wall',cd,act,check);
const zone=(act,end=false)=>on(end?'domain-end':'domain',240,act,z=>!!z.zone);
const skill=(name,cd,act)=>on('skill',cd,act,z=>z.event.attack===name);
const once=3000;
const parts={crimson:'ember',frost:'shard',bolt:'spark',mace:'head',seed:'seed',
  blade:'crescent',portal:'portal',summoner:'wisp',crystal:'reflector',beam:'pulse',
  cue_master:'cue_ball',scrap_mech:'armor',prism:'shard',gravity:'satellite',hourglass:'gear'};

class Cast {
  constructor(ctx,m,event,level){
    this.ctx=ctx;this.m=m;this.event=event;this.t=ctx.tick;
    this.b=ctx.self;this.e=ctx.enemy;this.zone=ctx.zone;
    this.w=ctx.width;this.h=ctx.height;this.domain=level===18;this.active=false;
  }
  cueEvent(count){
    this.mark('cushion',this.m.railPoint??this.cue,count>=3?'resolve':'link',count);
  }
  mark(kind,p,phase='link',count=1){
    this.ctx.cue?.(kind,{x:p.x,y:p.y,phase,count,...(p.id?{objectId:p.id}:{})});
  }
  get aim(){return angle(this.b,this.e);}
  get range(){return dist(this.b,this.e);}
  get center(){return this.zone||{x:this.w/2,y:this.h/2};}
  get past(){return this.m.path.at(-3)??this.clip(offset(this.b,heading(this.b),-44));}
  get last(){return this.m.path.at(-1)??this.past;}
  get edge(){return nearest(this.b,this.w,this.h);}
  get farEdge(){return nearest(this.e,this.w,this.h);}
  get target(){return this.clip({x:this.e.x+this.e.vx*.11,y:this.e.y+this.e.vy*.11});}
  get cue(){return this.own('hero-cue')||this.own('cue');}
  get armor(){return this.b.hero?.resource??3;}
  own(kind){return this.ctx.objects.find(o=>o.owner?.id===this.b.id&&!o.cancelled&&!o.retired&&o.kind===kind);}
  clip(p){return {x:clamp(p.x,2,this.w-2),y:clamp(p.y,2,this.h-2)};}
  wall(side=this.edge,p=this.b){
    const l=this.domain?this.zone.left:0,r=this.domain?this.zone.right:this.w;
    return {x:side<2?(side?r-4:l+4):clamp(p.x,l+4,r-4),y:side>1?(side===3?this.h-4:4):clamp(p.y,4,this.h-4)};
  }
  create(kind,p,r,damage,opts){
    const x=this.domain?clamp(p.x,this.zone.left+2,this.zone.right-2):p.x;
    const spec={kind,x,y:p.y,r,damage,life:8,domain:this.domain,...opts};
    // Scale the telegraphed radius too. Damage is still limited by the shared root.
    if(this.focus&&!spec.reflected&&!spec.damageCopy){
      if(this.focus.size)spec.r*=1+this.focus.size/100;
      if(this.focus.power)spec.damage*=1+this.focus.power/100;
    }
    const o=this.ctx.spawn(spec);
    if(o)this.active=true;
    return o;
  }
  burst(kind,p,r,d,delay=3,opts={}){
    return this.create(kind,this.clip(p),r,d,{delay,...opts});
  }
  line(kind,p,q,r,d,delay=6,opts={}){
    const end=this.clip(q);
    return this.create(kind,this.clip(p),r,d,{x2:end.x,y2:end.y,delay,...opts});
  }
  shot(kind,p,q,d,opts={}){
    const {speed=248,turn=0,r=6,...settings}=opts;
    const a=angle(p,q)+turn;
    return this.create(kind,this.clip(p),r,d,{vx:speed*Math.cos(a),vy:speed*Math.sin(a),
      life:60,part:parts[this.b.classId],...settings});
  }
  fan(kind,p,q,count,spread,d,opts={}){
    for(let i=0;i<count;i++)this.shot(kind,p,q,d,{turn:(i-(count-1)/2)*spread,...opts});
  }
  orbit(kind,radius,spin,d,life=60,start=this.b.angle,opts={}){
    return this.create(kind,offset(this.b,start,radius),6,d,{orbit:radius,angle:start,spin,life,
      part:parts[this.b.classId],pierce:true,...opts});
  }
  shove(who,a,force){this.ctx.impulse(who,Math.cos(a)*force,Math.sin(a)*force);this.active=true;}
  launch(who,p,speed){this.ctx.launch(who,p.x,p.y,speed);this.active=true;}
  jump(who,p){this.ctx.teleport(who,p.x,p.y);this.active=true;}
  guard(hp,time){if(this.ctx.shield(hp,time)>0)this.active=true;}
  heal(hp){if(this.ctx.heal(hp)>0)this.active=true;}
  slow(time,factor=.65){this.ctx.slow(this.e,time,factor);this.active=true;}
  hasten(ticks){
    if(this.b.next>this.t+1){
      const before=this.b.next;
      this.b.next=Math.max(this.t+1,before-ticks);this.active=true;
      this.ctx.audit?.('cooldownSaved',before-this.b.next);
    }
  }
  steer(o,q,speed){
    this.ctx.audit?.('retargets');
    const a=angle(o,q);
    o.vx=Math.cos(a)*speed;o.vy=Math.sin(a)*speed;this.active=true;
  }
}

// Observe only base contacts and actual motion. Keep at most eight trail
// positions and two counters per mechanic, even during a full 40s duel.
function observe(ctx,m,ev){
  const {self:b,enemy:e,tick:t,width:w,height:h}=ctx;
  if(ev.kind==='tick'){
    if(m.t===t)return;
    m.t=t;
    if(b.classId==='mace'||b.classId==='blade'){
      const crossed=m.angle!==undefined&&m.angle>PI*1.5&&b.angle<PI*.5;
      if(crossed){m.turns=(m.turns??0)+1;m.fullTurn=t;}
      m.angle=b.angle;
    }
    if(['frost','gravity','crystal'].includes(b.classId)){
      const i=nearest(e,w,h);
      const touching=[e.x,w-e.x,e.y,h-e.y][i]<=e.r+3;
      if(touching&&m.edge!==i){
        m.wallCount??=[0,0,0,0];m.wallCount[i]++;m.touch=t;
      }
      m.edge=touching?i:-1;
    }
    if(t%10===0){m.path.push(pos(b));if(m.path.length>8)m.path.shift();}
    if(t%8===0){m.trail.push(pos(e));if(m.trail.length>6)m.trail.shift();}
    if(b.classId==='cue_master'){
      const o=ctx.objects.find(o=>o.kind==='hero-cue'&&o.owner?.id===b.id);
      if(o){
        if(m.cueId!==o.id){m.cueHits=0;m.cueId=o.id;m.railMask=0;}
        if(o.bounces>m.cueHits){
          m.prevRail=m.rail;m.rail=nearest(o,w,h);m.cushion=t;
          m.railMask=(m.railMask??0)|(1<<m.rail);
          m.previousCushion=m.railPoint;m.railPoint=pos(o);
        }
        m.cueHits=o.bounces??0;m.lastCue=pos(o);
      }
    }
    if(b.classId==='scrap_mech'){
      const armor=b.hero?.resource??3;
      if((m.armor??3)>armor){m.detach=t;m.piece=pos(b);m.losses=(m.losses??0)+1;}
      m.armor=armor;
    }
  }else if(m.ev!==ev){
    m.ev=ev;
    if(ev.kind==='hit'){
      m.previousContact=m.hit;m.hit=t;m.hits++;m.lastHit=pos(e);
      if(ev.attack==='mace')m.mace=t;
      if(ev.attack==='blaze')m.blaze=t;
      if(ev.attack==='hero-cue')m.cueHit=t;
      if(ev.attack==='beam')m.beamHit=t;
    }else if(ev.kind==='slam'){
      const side=nearest(e,w,h);
      m.slam={side,tick:t,x:e.x,y:e.y,opposite:m.slam?.side===(side^1)&&t-m.slam.tick<=180};
    }else if(ev.kind==='hurt'){
      m.prevWound=m.wound;m.wound=pos(b);m.prevHurt=m.hurt;m.hurt=t;
    }else if(ev.kind==='wall'){
      m.lastWall=m.wall;m.wall=pos(b);m.wallAt=t;
    }else if(ev.kind==='skill'){
      if(ev.attack==='portal-warning')m.beforeGate=heading(b);
      if(ev.attack==='portal'){m.entry=m.path.at(-1)??pos(b);m.exit=pos(b);m.gate=t;}
      if(ev.attack==='dash')m.dash=t;
      if(ev.attack==='beam')m.beam=t;
      if(ev.attack==='icewave')m.ice=t;
      if(ev.attack==='bloom'){
        m.flower=Number.isFinite(ev.x)&&Number.isFinite(ev.y)?pos(ev):pos(b);
        const list=m.blooms??=[];list.push(m.flower);if(list.length>3)list.shift();
      }
    }
  }
}

function row(id,lv,direction){return recipes[id]?.[direction]?.[lv/3-1];}
export const signatureCooldown=(id,lv,direction)=>row(id,lv,direction)?.cd;
export const augmentTrigger=(id,lv,direction)=>row(id,lv,direction)?.trigger;
export function runAugment(ctx,pick,event){
  const r=row(pick.classId,pick.level,pick.direction);
  if(!r||!ctx.enemy||ctx.self.classId!==pick.classId||pick.level>ctx.self.level+1)return false;
  const m=ctx.state.augments??={path:[],trail:[],ready:{},hits:0,hit:-999,hurt:-999};
  observe(ctx,m,event);
  if(event.kind!==r.trigger||pick.level===18&&!ctx.zone)return false;
  ctx.audit?.('eligibleOpportunity');
  if(ctx.tick<(m.ready[pick.id]??r.at)){ctx.audit?.('cooldown');return false;}
  const z=new Cast(ctx,m,event,pick.level);
  if(ctx.self.sig?.focus===pick.direction)z.focus=castFocus[pick.classId]?.['abc'.indexOf(pick.direction)];
  if(r.check&&!r.check(z)){ctx.audit?.('conditionMiss');return false;}
  r.act(z);
  if(!z.active){ctx.audit?.('waiting');return false;}
  const saved=r.cd<240&&z.focus?.haste?Math.round(r.cd*z.focus.haste/100):0;
  m.ready[pick.id]=ctx.tick+r.cd-saved;
  return true;
}

// Carriers keep a mixed path playable without granting the missing upgrade.
// A spawned carrier uses a real slot and a visible sprite, but does not
// count as a proc. Only a subsequent collision commits the cooldown.
function owned(z,kinds){
  return z.ctx.objects.filter(o=>o.owner===z.b&&kinds.includes(o.kind)&&!o.retired&&!o.cancelled&&
    !(o.from>z.t||o.expires<=z.t||o.warning));
}
function pickup(z,kind,part){
  const piece=owned(z,[kind])[0];
  if(piece){
    if(dist(z.b,piece)<=z.b.r+piece.r){piece.retired=true;return piece;}
    const a=angle(piece,z.b);piece.vx=315*Math.cos(a);piece.vy=315*Math.sin(a);
    z.active=false;
  }else if((z.m[kind]??0)<=z.t){
    const p=z.clip(offset(z.b,heading(z.b),-38));
    if(z.ctx.spawn({...p,kind,part,r:7,life:47,field:false,damage:0}))z.m[kind]=z.t+38;
  }
  return false;
}
function gatherSeed(z){
  const m=z.m;
  if(m.gatherAt===z.t)return true;
  if((m.gatherAfter??0)>z.t||m.gatherCheck===z.t)return false;
  m.gatherCheck=z.t;
  const seed=owned(z,['seed','seedling','sprout','husk']).find(o=>!o.gathered&&
    (o.kind!=='seed'||o.leftOwner)&&dist(z.b,o)<=z.b.r+7);
  const collected=seed||pickup(z,'pip','seed');
  if(!collected)return false;
  collected.gathered=true;
  m.gatherAt=z.t;m.gatherAfter=z.t+40;
  m.harvested=Math.min(3,(m.harvested??0)+1);
  z.ctx.audit?.('returnedParts');
  z.mark('harvest',collected,'link',m.harvested);
  return true;
}
function collectFruit(z){
  const m=z.m;
  if(!(m.harvested>=3))gatherSeed(z);
  if(!(m.harvested>=3))return;
  z.burst('fruit',z.target,49,14,18,{knockback:113,part:'basket'});
  if(z.active)m.harvested=0;
}
function recoverPlate(z){
  const m=z.m;
  if(m.recovered===z.t)return true; // 3B and 9B can share one catch.
  if(z.armor===3||m.detach==null||m.collected===m.detach)return false;
  const part=owned(z,['hero-scrap-blade','magnet']).find(o=>dist(z.b,o)<=z.b.r+o.r);
  const piece=part??pickup(z,'plate','armor');
  if(!piece)return false;
  z.ctx.audit?.('returnedParts');
  z.mark('reassemble',piece,'resolve',z.armor+1);
  m.recovered=z.t;m.collected=m.detach;m.piece=null;
  return true;
}
function acceleratePair(z){
  const balls=owned(z,['hero-cue','cue']);
  for(const [i,p] of balls.entries())for(const q of balls.slice(i+1)){
    if(dist(p,q)>p.r+q.r)continue;
    const axis=dist(p,q)>.01?angle(p,q):heading(p);
    z.mark('double-cue',middle(p,q),'link',2);
    for(const [ball,dir] of [[p,axis+PI],[q,axis]]){
      const speed=Math.hypot(ball.vx,ball.vy);
      z.steer(ball,offset(ball,dir,20),Math.min(438,speed*1.23+48));
    }
    return;
  }
  const p=balls[0];
  if(!p||balls.length>1||(z.m.partnerAfter??0)>z.t)return;
  const start=z.clip(offset(p,heading(p),32));
  const dir=angle(start,p);
  if(z.ctx.spawn({...start,kind:'cue',part:'cue_ball',r:7,damage:6,life:65,bounces:2,
    vx:170*Math.cos(dir),vy:170*Math.sin(dir)}))z.m.partnerAfter=z.t+80;
}

function twinStrike(z){
  const secondary=owned(z,['submace','twin'])[0];
  // After the primary connects let the partner swing out along a bounded
  // arc. The collider still has to catch the rival. A retreat can evade it.
  if(secondary?.orbit&&z.t-z.m.mace<14){
    const delta=z.aim-secondary.angle;
    secondary.angle+=clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-.37,.37)-secondary.spin;
    secondary.orbit+=clamp(Math.min(59,z.range)-secondary.orbit,-4,4);
  }else if(secondary?.orbit)secondary.orbit+=clamp(31-secondary.orbit,-4,4);
  if(secondary&&(secondary.signature?secondary.contactTick===z.t-1:
    dist(secondary,z.e)<=secondary.r+z.e.r))z.m.secondHead=z.t;
  if(z.t-z.m.secondHead<=55&&z.t-z.m.mace<=55){
    const p=middle(z.b,z.e);
    z.mark('twin-strike',p,'resolve',2);
    z.burst('maelstrom',p,36,6,6,{life:24,pull:9});
    z.orbit('maelstrom-head',32,-.16,5,29,z.aim+PI,{delay:8});
    z.m.secondHead=undefined;
  }else if(!secondary&&(z.m.twinDue??0)<=z.t){
    // Temporary second head has no independent damage in a mixed build.
    const o=z.ctx.spawn({kind:'twin',part:'head',...offset(z.b,z.b.angle+PI,31),orbit:31,
      angle:z.b.angle+PI,r:9,life:84,spin:z.b.cl.spin,damage:0});
    if(o)z.m.twinDue=z.t+98;
  }
}

function twoCueHits(z){
  const active=owned(z,['cue']);
  // Interval-limited contacts from two distinct white balls. A second pass
  // by one white ball or an unrelated body impact must never count.
  for(const q of z.ctx.objects)if(q.kind==='cue'&&q.owner===z.b&&q.contactTick===z.t-1&&q.id!==z.m.auxId){
    z.m.auxHit=q.contactTick;
    z.m.auxId=q.id;
  }
  if(z.t-z.m.auxHit<=14&&z.t-z.m.cueHit<=14){
    z.mark('double-cue',z.e,'resolve',2);
    z.burst('break',z.e,35,11,6,{knockback:104});
    z.m.auxHit=z.m.cueHit=undefined;
  }else if(!active.length&&(z.m.breakDue??0)<=z.t&&z.cue){
    const p=z.clip(offset(z.cue,heading(z.cue)+PI/2,13));
    const a=angle(p,z.e);
    const o=z.ctx.spawn({...p,kind:'cue',part:'cue_ball',r:7,damage:1,life:62,bounces:1,
      vx:305*Math.cos(a),vy:305*Math.sin(a)});
    if(o)z.m.breakDue=z.t+78;
  }
}

function seedPair(z){
  const locations=owned(z,['seed','sprout','seedling','husk']).filter(o=>!o.gathered);
  const p=locations[0]??z.m.flower??z.past;
  const q=locations.find(o=>dist(p,o)>29)??z.wall(nearest(p,z.w,z.h)^1,z.last);
  // Missing sprouts are short-lived, non-damaging endpoints.
  for(const point of [p,q])if(!point.id)
    z.ctx.spawn({...point,kind:'vine-bud',part:'bud',r:6,damage:0,field:false,life:69});
  return [p,q];
}
function brambleCross(z){
  const lines=owned(z,['vine','nettle','bramble']);
  const m=z.m;
  for(const line of z.ctx.objects){
    if(line.owner!==z.b||line.contactTick!==z.t-1||line.id===m.crossLine||
      !['vine','nettle','bramble'].includes(line.kind))continue;
    const chained=z.t-m.crossAt<=59;
    m.crossLine=line.id;m.crossAt=z.t;
    z.mark('vine-cross',line,'link',chained?2:1);
    if(chained){
      z.burst('thorn-rise',{x:line.contactX,y:line.contactY},31,9,7,{knockback:84,part:'hook'});
      if(z.active){m.crossLine=m.crossAt=undefined;return;}
    }
  }
  // Two live lines already define both endpoints. Recreating them each tick
  // would exhaust the owner's slots and could block the actual thorn.
  if(lines.length>=2||(m.weaveDue??0)>z.t)return;
  const [p,q]=seedPair(z);
  const edge=nearest(q,z.w,z.h);
  // Keep one combat root per weave. Each line may strike only once.
  z.line('bramble',p,q,9,0,7,{life:78});
  if(!lines.length)z.line('bramble',p,z.wall(edge^2,z.e),11,0,17,{life:68});
  // A real weave is the setup, not the thorn proc. No free trigger on timeout.
  if(z.active)m.weaveDue=z.t+90;
  z.active=false;
}

// Retain one flight only until its observed wall contact or expiry.
function wallDelivery(z,kind,part,power){
  const m=z.m,flight=m.flight;
  if(flight?.lastWallTick===z.t-1&&flight){
    m.flight=null;
    const p={x:flight.wallX,y:flight.wallY};
    z.mark(kind,p,'link');
    if(kind==='wallfire'){
      m.detonation=p;
      z.burst(kind,p,38,power,5,{part,knockback:73,life:23});
    }else z.fan(kind,p,z.e,2,.62,power,{part,bounces:1,delay:4});
    return;
  }
  if(flight&&flight.expires>z.t&&!flight.cancelled)return;
  const from=kind==='wallfire'?(m.lastHit??z.b):z.b;
  const q=z.wall(nearest(from,z.w,z.h),from),dir=angle(from,q);
  m.flight=z.ctx.spawn({...pos(from),kind:'wall-runner',part,damage:0,r:6,life:54,field:false,
    vx:261*Math.cos(dir),vy:261*Math.sin(dir)});
}
function crackIce(z){
  const guard=z.b.sig.lastGuardBreak;
  if(guard&&z.t-guard.tick===1){
    z.burst('thaw',z.b,54,7,5,{slow:33,part:'shard'});
    z.mark('ice-break',z.b,'resolve');
  }else if(!z.ctx.shieldHP&&(z.m.guardAt??0)<=z.t){
    // One brittle shard for a build without either lower guard.
    if(z.ctx.shield(3,84))z.m.guardAt=z.t+102;
  }
}
function familiarPickup(z){
  const m=z.m;
  if(m.returnAt===z.t)return true;
  if(z.t-m.returnAt<48||m.returnCheck===z.t)return false;
  m.returnCheck=z.t;
  const spirit=owned(z,['familiar']).find(o=>o.expires-z.t<=20&&!o.collected&&dist(z.b,o)<27)
    ||pickup(z,'soul','wisp');
  if(!spirit)return false;
  m.returnAt=z.t;spirit.collected=true;m.souls=Math.min(2,(m.souls??0)+1);
  z.ctx.audit?.('returnedParts');z.mark('soul',spirit,'link',m.souls);
  return true;
}

// The flash is only awarded when all three independent beams have hit.
function triad(z){
  const m=z.m;
  if(m.spectrum?.length===3&&m.spectrum.every(o=>o.contactTick>=z.t-36)){
    z.burst('flash',z.e,37,10,6,{slow:15});
    if(z.active){z.mark('spectrum',z.e,'resolve',3);m.spectrum=null;}
    return;
  }
  if((m.spectrumAt??0)>z.t)return;
  m.spectrumAt=z.t+65;
  m.spectrum=[-1,0,1].map(i=>z.line('spectrum',offset(z.b,z.aim+PI/2,i*28),z.target,
    7,0,4+2*i,{life:13})).filter(Boolean);
  z.active=false;
}
const satellites=['star','planet','ellipse','satellite'];
function satelliteContact(z){
  return z.ctx.objects.find(p=>p.owner===z.b&&!p.retired&&!p.cancelled&&
    p.contactTick===z.t-1&&satellites.includes(p.kind));
}
function deploySatellite(z){
  if(!owned(z,satellites).length&&(z.m.orbitDue??0)<=z.t){
    if(z.orbit('satellite',34,.15,0,83,z.aim-.8))z.m.orbitDue=z.t+95;
    z.active=false;
  }
}
function eject(z){
  const o=satelliteContact(z);
  if(!o)return deploySatellite(z);
  const p={x:o.contactX,y:o.contactY};
  const launched=z.shot('eject',p,offset(p,angle(z.b,p),50),7,{r:8,speed:331,bounces:1,pierce:true});
  if(launched){z.m.ejected=launched;o.retired=true;z.mark('eject',p,'link');}
}
function recallSatellite(z){
  // A mixed build without Lv.9 C still needs an actual satellite contact.
  // An empty return path must never materialise behind the target.
  const star=z.m.ejected;
  const flying=star&&!star.cancelled&&!star.retired&&star.expires>z.t;
  if(flying&&z.t-star.from<12)return;
  const p=flying?star:satelliteContact(z);
  if(!p)return deploySatellite(z);
  z.line('meteor',p,z.b,11,9,9,{knockback:95});
  z.shot('recall',p,z.b,3,{speed:318,pierce:true,delay:4});
  if(z.active){p.retired=true;z.m.ejected=null;z.ctx.audit?.('returnedParts');}
}
// These helpers carry the actual telegraphed segment or disk, including
// which end of a line is the hand. Domain lines are also clipped by the
// contact test in advanceSignatures when both players awaken.
function fist(z,from,to,r,d,delay,force){
  if(z.ctx.pick?.direction==='c'&&z.t-z.m.wallAt<=18){
    to=z.clip(offset(from,angle(from,to),dist(from,to)*1.2));
    d*=1.15;
  }
  const p=z.domain?{x:clamp(to.x,z.zone.left+2,z.zone.right-2),y:to.y}:to;
  return z.line('knuckle',from,p,r,d,delay,{part:'fist',knockback:force,life:6});
}
const inflate=(z,p,r,d,delay,force,opts={})=>z.burst('inflate',p,r,d,delay,
  {part:'burst',knockback:force,angle:z.aim,...opts});
const fold=(z,p,r,d,delay,opts={})=>z.burst('fold',p,r,d,delay,
  {part:'pull',pull:11,life:15,knockback:-56,...opts});
const repel=(z,p,r,d,delay,opts={})=>z.burst('repel',p,r,d,delay,
  {part:'push',knockback:142,...opts});
const ward=(z,p,r,d,life,follow=false)=>z.burst('ward',p,r,d,6,
  {part:'barrier',barrier:true,life,knockback:55,pierce:true,follow});
const recipes={
  gomu_pirate:{
    a:[
      near(83,91,z=>fist(z,z.b,offset(z.b,z.aim,90),8,3,3,32)),
      every(31,107,z=>{
        for(const side of [-1,1])fist(z,offset(z.b,z.aim+PI/2,side*18),z.target,8,2,side>0?12:5,38);
      }),
      every(1,85,z=>{
        const p=z.ctx.state.knuckle;
        for(const side of [-1,1])fist(z,offset(p,z.aim+PI/2,side*40),offset(p,z.aim+PI/2,-side*40),
          10,3.8,side>0?10:4,55);
      },z=>z.ctx.state.knuckle?.tick===z.t),
      wall(112,z=>fist(z,offset(z.target,z.aim+PI/2,54),z.target,12,6,11,116)),
      every(1,137,z=>{
        const {prevKnuckle,knuckle}=z.ctx.state;
        fist(z,prevKnuckle,knuckle,13,5,6,62);
        fist(z,z.b,offset(knuckle,z.aim,46),18,8,12,199);
      },z=>z.ctx.state.knuckle?.tick===z.t&&z.t-z.ctx.state.prevKnuckle?.tick<=200),
      zone(z=>{
        for(const x of [z.zone.left+3,z.zone.right-3])fist(z,{x,y:z.e.y},z.e,15,7,9,107);
      })
    ],
    b:[
      hurt(121,z=>{z.guard(3,55);inflate(z,z.b,36,3,6,75,{follow:true});}),
      every(18,128,z=>z.shot('air-shot',z.b,z.target,8,
        {part:'burst',speed:265,r:15,bounces:1,delay:6,knockback:94})),
      near(87,112,z=>{
        inflate(z,z.b,34,3,4,25,{follow:true});
        inflate(z,z.b,62,5,14,136,{follow:true});
      }),
      hit(103,z=>inflate(z,z.m.lastHit,45,8,8,143,{slow:16})),
      every(72,152,z=>{
        const p=z.target;
        fist(z,{x:p.x,y:0},p,18,6,15,104);
        inflate(z,p,51,7,21,184);
      }),
      zone(z=>inflate(z,z.center,87,14,12,210,{life:19}))
    ],
    c:[
      wall(81,z=>{z.shove(z.b,z.aim,95);inflate(z,z.wall(),32,5,2,97);}),
      hurt(87,z=>{z.shove(z.b,z.aim+PI,139);fist(z,z.b,z.target,11,6,5,112);}),
      wall(118,z=>{
        z.launch(z.b,z.target,361);
        inflate(z,z.b,24,8,3,108,{follow:true,life:16});
      }),
      every(1,101,z=>fist(z,offset(z.e,z.aim,52),z.b,11,8,7,87),z=>z.t-z.ctx.state.knuckle?.tick===9),
      every(1,124,z=>{
        const p=z.m.wall;
        fist(z,z.b,p,13,5,6,111);
        fist(z,p,z.target,16,9,12,162);
        z.shove(z.b,angle(z.b,p),108);
      },z=>z.t-z.m.wallAt===10),
      zone(z=>{
        const p=z.wall(z.farEdge,z.e);
        fist(z,p,z.center,21,12,6,194);
        inflate(z,z.center,55,5,13,103);
      },true)
    ]
  },
  muhahan:{
    a:[
      every(17,110,z=>fold(z,z.target,29,3,9)),
      every(45,108,z=>z.line('tension',z.b,z.target,9,5,7,{part:'pull',knockback:-101,slow:17})),
      every(1,99,z=>{
        const p=z.ctx.state.fold,a=angle(p,z.e)+PI/2;
        z.line('shear',offset(p,a,-59),offset(p,a,59),14,6,6,{part:'pull',slow:22});
      },z=>z.t-z.ctx.state.fold?.tick===14),
      wall(113,z=>fold(z,z.past,48,7,6,{life:44,pull:8})),
      every(1,118,z=>{
        const p=z.ctx.state.fold;
        fold(z,p,42,3,5,{pull:15});
        fold(z,z.target,33,3,8,{pull:18});
        z.line('crease',p,z.target,13,5,16,{part:'pull',knockback:-99,slow:18});
      },z=>z.t-z.ctx.state.fold?.tick===28),
      zone(z=>{
        const {left,right,x,y}=z.zone;
        z.line('lattice',{x:left,y},{x:right-2,y},14,7,6,{part:'pull',knockback:-95,life:45});
        z.line('lattice',{x,y:0},{x,y:z.h},14,7,12,{part:'pull',knockback:-95,life:39});
      })
    ],
    b:[
      near(78,104,z=>repel(z,z.b,63,4.5,5)),
      hurt(105,z=>{
        const incoming=z.event;
        const a=incoming.nx||incoming.ny?Math.atan2(-incoming.ny,-incoming.nx):z.aim;
        z.line('repel',z.m.wound,offset(z.m.wound,a,94),13,6,5,{part:'push',life:13,knockback:142});
      },z=>z.event.damage>0),
      every(49,113,z=>{
        const p=z.target;
        for(const side of [-1,1])repel(z,offset(p,z.aim+PI/2,side*26),38,3.5,side>0?14:6);
      }),
      wall(118,z=>{
        const a=z.aim+PI/2;
        z.line('side-eject',offset(z.target,a,-66),offset(z.target,a,66),10,6,10,{part:'push',knockback:167});
      }),
      every(71,144,z=>{
        const p=z.target;
        z.line('launch-lane',z.b,p,16,5,6,{part:'push',knockback:201});
        repel(z,offset(p,z.aim,45),42,5,18,{knockback:159});
      }),
      zone(z=>{for(const x of [z.zone.left+4,z.zone.right-4])repel(z,{x,y:z.e.y},54,8,8);})
    ],
    c:[
      near(92,106,z=>ward(z,z.b,35,6,23,true)),
      wall(124,z=>ward(z,z.b,41,8,72)),
      every(1,110,z=>{
        const p=z.ctx.state.intercept;
        repel(z,p,37,9,5,{knockback:168});
        z.guard(4,54);
      },z=>z.ctx.state.intercept?.tick===z.t),
      every(1,127,z=>{
        z.line('riposte',z.b,z.target,12,9,7,{part:'push',slow:21,knockback:123});
      },z=>z.t-z.ctx.state.intercept?.tick===10),
      every(57,136,z=>{
        const p=middle(z.e,z.b);
        ward(z,p,45,8,44);
        fold(z,p,68,5,13,{pull:13,life:17});
      }),
      zone(z=>ward(z,z.center,61,14,143))
    ]
  },
  crimson:{
    a:[
      hit(once,z=>z.burst('kindle',z.e,24,6,15,{life:34})),
      wall(84,z=>z.burst('powder',z.wall(),30,8.4,8,{life:66})),
      every(12,86,z=>wallDelivery(z,'wallfire','ember',9.6)),
      hit(82,z=>z.fan('embers',z.b,z.e,2,.35,4,{speed:145,delay:3}),z=>z.m.lastWall&&z.m.wallAt>z.m.previousContact),
      hit(100,z=>{
        const p=z.m.detonation??z.e;
        z.burst('flashfire',p,24,4,4,{part:'ember'});
        z.burst('aftershock',p,42,7,16,{knockback:83});
        z.m.detonation=null;
      }),
      zone(z=>{z.burst('sunflower',z.center,43,9,18);z.fan('petals',z.center,z.e,3,TAU/3,4);})
    ],
    b:[
      near(53,48,z=>z.burst('heat',middle(z.b,z.e),17,4,0,{life:32})),
      every(12,42,z=>z.line('tail',z.past,z.b,9,4,1,{life:35})),
      every(30,72,z=>z.line('scorch',z.past,z.b,17,2,1,{interval:13,life:52,pierce:true})),
      hit(75,z=>z.burst('ignite',z.e,30,6,2,{knockback:48}),
        z=>z.event.attack==='blaze'||z.e.dots?.size||z.m.hits>=2),
      every(90,120,z=>{
        const recent=owned(z,['scorch','tail','heat']).map(pos);
        const marks=[...recent,z.last,z.past,z.m.path[0]??z.b].slice(0,3);
        marks.forEach((p,i)=>z.burst('rekindle',p,25,4,6+i*7,{part:'ember'}));
      }),
      zone(z=>{z.line('wildfire',z.m.path[0]??z.b,z.b,16,7,5,{life:65});z.burst('returnfire',z.past,40,8,16);})
    ],
    c:[
      wall(65,z=>z.launch(z.b,z.e,274)),
      every(33,75,z=>{
        const nozzle=offset(z.b,heading(z.b),-21);
        z.shove(z.b,heading(z.b),83);
        z.burst('jet',nozzle,17,4,0,{part:'ember',life:24});
      }),
      wall(80,z=>{
        z.launch(z.b,z.target,335);
        z.burst('kick-fire',z.wall(),27,5,5,{part:'ember'});
      },z=>z.t-z.m.hit<95),
      every(1,once,z=>z.launch(z.b,z.target,405),z=>z.b.hp<=z.b.maxHp*.5),
      on('enemy-wall',60,z=>z.shot('firebird',z.b,z.e,11,{homing:.16,r:10,speed:330}),
        z=>z.t-z.m.blaze<=33),
      every(1,75,z=>{z.shove(z.b,z.aim,145);z.burst('takeoff',z.b,22,5,1);},
        z=>atBoundary(z,z.b,z.b.r+6))
    ]
  },
  mace:{
    a:[
      hit(35,z=>z.shove(z.e,z.aim,116),z=>z.event.attack==='mace'),
      hit(60,z=>{z.shove(z.e,z.aim,81);z.shove(z.b,z.aim,-61);}),
      on('slam',61,z=>{
        const side=z.m.slam.side,p=z.wall(side,z.m.slam);
        z.mark('mace-rebound',p,'link');
        z.fan('grit',p,offset(p,[0,PI,PI/2,-PI/2][side],43),3,.76,3,{r:5,bounces:1,delay:5,life:45});
      }),
      on('slam',70,z=>{
        if(z.m.slamSide!==z.farEdge)z.burst('ricochet',z.e,29,7,6,{knockback:118});
        z.m.slamSide=z.farEdge;
      }),
      every(25,90,z=>{
        const rebound=z.m.slam;
        if(!rebound||z.t-rebound.tick>56||z.t===rebound.tick||dist(rebound,z.e)<12||z.range>72)return;
        const p=offset(z.b,z.aim,Math.min(46,z.range));
        z.burst('uppercut',p,24,rebound.opposite?12:7,4,{knockback:rebound.opposite?176:84});
        if(rebound.opposite)z.fan('rubble',p,z.e,3,.55,3,{part:'weight',delay:8,life:24});
        z.mark('mace-rebound',p,'resolve',rebound.opposite?2:1);
      }),
      zone(z=>{const p=z.wall(z.farEdge,z.e);z.burst('anvil',p,43,13,20,{life:96,knockback:150});})
    ],
    b:[
      every(1,once,z=>{z.b.angle=(z.b.angle+.46)%TAU;
        z.orbit('spin',32,.098,6,122,z.b.angle,{r:8,interval:55});}),
      every(7,130,z=>z.orbit('submace',31,z.b.cl.spin,6,130,z.b.angle+PI,{r:8,interval:49})),
      every(30,66,z=>{
        const q=z.own('submace')??offset(z.b,z.b.angle+PI,31);
        z.burst('whirl',q,32,6,4,{pull:8,life:24,part:'weight'});
      },z=>z.t===z.m.fullTurn),
      every(122,116,z=>z.orbit('longarm',48,.065,8,94),z=>z.t-(z.m.mace??0)>97),
      every(9,96,twinStrike),
      every(1,75,z=>{const p=offset(z.b,z.aim,22);
        z.line('foreswing',p,offset(p,z.aim,37),15,8,5,{knockback:110});},z=>inZone(z,z.b))
    ],
    c:[
      hit(78,z=>{z.shove(z.b,heading(z.b),-38);z.burst('plummet',z.e,22,7,4,{knockback:123});},
        z=>z.event.attack==='mace'),
      hit(66,z=>{z.shove(z.e,-PI/2,115);z.orbit('joint',34,.083,4,28,z.b.angle,{part:'joint'});}),
      every(1,115,z=>{
        const lift=z.clip(offset(z.b,-PI/2,33)),floor=z.clip(offset(z.b,PI/2,42));
        z.shot('drop',lift,floor,5,{part:'head',speed:346,r:13,pierce:true,delay:12,life:14});
        z.burst('crater',floor,39,9,24,{knockback:140,part:'weight'});
        z.m.fault={a:floor,b:z.wall(z.edge,z.e)};
      },z=>Math.sin(z.b.angle)<-.94),
      every(28,105,z=>{
        const fault=z.m.fault={a:z.wall(),b:z.wall(z.edge,z.e)};
        z.line('rift',fault.a,fault.b,19,8,15,{life:55});
      },z=>z.range>104),
      every(64,113,z=>{
        const {a,b}=z.m.fault??{a:z.wall(),b:z.wall(z.edge^1,z.e)};
        const end=dist(a,b)<39?z.wall(nearest(a,z.w,z.h)^1,z.e):b;
        z.line('crack',a,end,5,2,6,{life:52});
        z.shot('quake',a,end,10,{r:15,speed:248,delay:12,life:Math.ceil(dist(a,end)*60/248),knockback:107});
      }),
      on('landfall-warning',once,z=>z.burst('landfall',z.target,54,17,13,{knockback:160,onClose:true}))
    ]
  },
  cue_master:{
    a:[
      every(1,115,z=>{
        z.steer(z.cue,offset(z.cue,heading(z.cue),53),370);
        z.cueEvent(1);
      },z=>z.cue&&z.m.cushion===z.t&&z.m.cueHits===1),
      every(1,60,z=>z.line('chalk',z.m.previousCushion??z.b,z.m.railPoint,6,5,1,{life:43}),
        z=>z.m.cushion===z.t&&!!z.cue),
      every(1,104,z=>{
        z.cueEvent(2);z.steer(z.cue,offset(z.cue,heading(z.cue),34),377);
        z.burst('doublebank',z.cue,33,7,3,{life:26});
      },z=>z.cue&&z.m.cueHits===2&&z.m.cushion===z.t),
      every(1,85,z=>z.steer(z.cue,offset(z.cue,heading(z.cue),50),316),
        z=>z.cue&&z.m.prevRail!==undefined&&z.m.prevRail!==z.m.rail&&z.m.cushion===z.t),
      hit(105,z=>{z.cueEvent(3);z.burst('threebank',z.e,39,11,3,{knockback:107});},
        z=>z.m.cueHits>=3&&z.event.attack==='hero-cue'),
      every(1,80,z=>{z.steer(z.cue,z.target,349);z.mark('rail',z.cue,'link');
        z.burst('rail',z.cue,29,5,3,{life:21});},
        z=>z.cue&&atBoundary(z,z.cue,11))
    ],
    b:[
      hit(once,z=>z.shot('cue',z.b,z.e,7,{bounces:3,life:158,r:7})),
      every(35,120,z=>z.fan('cue',z.b,z.e,2,.46,4,{bounces:2,speed:202,life:100})),
      every(48,115,acceleratePair),
      every(99,130,z=>z.shot('cue',z.wall((z.m.rail??z.edge)^1,z.cue||z.b),z.e,8,{bounces:2,life:112})),
      every(18,125,twoCueHits),
      zone(z=>z.shot('cue',z.center,z.e,10,{bounces:5,pierce:true,life:171,interval:44,r:8}))
    ],
    c:[
      hit(once,z=>z.line('sight',z.cue||z.b,z.e,5,7,10)),
      every(16,112,z=>z.steer(z.cue,z.target,349),z=>!!z.cue),
      every(1,90,z=>{
        z.line('cue-tip',z.b,z.cue,4,2,2);
        z.steer(z.cue,z.e,366);
      },z=>z.cue&&dist(z.cue,z.b)<=89),
      every(100,100,z=>z.line('aim',z.cue||z.b,z.target,8,9,18,{life:18}),z=>z.t-z.m.hit>70),
      hit(87,z=>{if(z.cue)z.steer(z.cue,z.b,303);z.hasten(18);
        z.shot('return',z.e,z.b,4,{bounces:1,delay:4});},
        z=>z.event.attack==='hero-cue'),
      every(1,79,z=>z.steer(z.cue,z.e,380),z=>z.cue&&inZone(z,z.cue)&&dist(z.cue,z.center)<45)
    ]
  },
  scrap_mech:{
    a:[
      hurt(once,z=>{
        if(z.armor===3&&z.b.hero){observePlateLoss(z.b,1);z.b.hero.resource--;}
        const o=z.shot('plate',z.b,z.e,6,{part:'armor',r:9,life:101,speed:131,bounces:1});
        if(o)z.mark('detach',o,'setup',3-z.armor);
      }),
      every(20,113,z=>z.shot('booster',offset(z.b,z.aim+PI/2,16),z.e,6,{speed:315,r:9,bounces:1})),
      every(1,92,z=>{
        const origin=z.own('plate')??z.own('hero-scrap-blade')??z.m.piece??z.b;
        z.shot('hunter',origin,z.e,6,{speed:167,homing:.13,life:93,part:'drone',delay:8});
      },z=>z.armor<3),
      wall(75,z=>{const o=z.own('hunter')||z.own('booster');if(o)z.steer(o,z.target,327);
        else z.shot('reverse',z.wall(),z.target,6,{bounces:2});},z=>z.armor<3),
      every(24,131,z=>{
        const carriers=owned(z,['hero-scrap-blade','plate','hunter','booster']);
        for(let i=0;i<2;i++){
          const p=carriers[i]??offset(z.b,z.aim+(i?1:-1)*PI/2,39);
          z.shot('pincer',p,z.target,6,{homing:.04,r:9,delay:5+i*5,part:i?'drone':'armor'});
        }
      },z=>z.armor<=1),
      zone(z=>{z.shot('relight',z.m.piece||z.center,z.target,9,{bounces:2,r:10});z.orbit('relay',35,.09,6,91);})
    ],
    b:[
      every(15,95,z=>{
        z.b.hero.resource=Math.min(3,z.armor+1);z.m.armor=z.armor;
        z.heal(6);z.shove(z.b,z.aim,48);
      },recoverPlate),
      every(36,113,z=>{
        const piece=z.own('plate');
        if(piece)z.steer(piece,z.b,322);
        z.shot('magnet',piece??z.m.piece??z.wall(),z.b,5,{pull:4,pierce:true,speed:291,part:'armor'});
      }),
      every(1,86,z=>z.guard(10,110),recoverPlate),
      every(20,124,z=>z.burst('assemble',z.b,63,6,2,{knockback:141}),z=>z.armor===3||z.ctx.shieldHP>0),
      every(1,95,z=>{
        const block=z.b.sig?.lastAbsorb?.tick;
        const counter=z.m.recovered!=null&&block>=z.m.recovered&&block<z.m.recovered+110&&block!==z.m.spentPlate;
        const shot=z.shot('punch',z.m.piece??z.b,z.target,counter?12.5:10,{r:12,delay:7,knockback:148,speed:348});
        if(shot&&counter)z.m.spentPlate=block;
        z.shove(z.b,z.aim+PI,52);
      },z=>z.m.detach===z.t&&z.m.losses>=2),
      zone(z=>{
        const origin=z.own('plate')??z.m.piece??z.wall();
        z.shot('magnet',origin,z.b,3,{r:7,part:'armor',speed:307,pierce:true});
        z.line('weld',origin,z.b,16,8,5,{pull:9,life:36});
        const p=z.own('plate');if(p)z.steer(p,z.b,327);
      })
    ],
    c:[
      every(1,38,z=>z.shove(z.b,heading(z.b),30*(3-z.armor)),z=>z.armor<3),
      hurt(92,z=>{z.shove(z.b,z.aim+PI,57);z.burst('vent',z.b,36,5,3,{slow:18});}),
      every(1,once,z=>{
        z.launch(z.b,z.target,387);z.shove(z.b,z.aim,95);
        z.line('afterburn',z.past,z.b,9,6,4,{life:48});
      },z=>z.armor===0),
      every(1,85,z=>z.launch(z.b,z.e,353),z=>z.b.hp<z.b.maxHp*.43&&z.t-z.m.wallAt<12),
      every(18,54,z=>z.line('exhaust',z.past,z.b,10+(3-z.armor)*2,5,0,{life:43,interval:26}),
        z=>z.armor<3||z.t-z.m.hurt<29),
      every(1,104,z=>{z.launch(z.b,z.target,340);z.burst('overdrive',z.b,43,8,4,{knockback:100});},z=>inZone(z,z.b))
    ]
  },
  frost:{
    a:[
      near(84,87,z=>{z.slow(31,.74);z.burst('rime',z.b,70,3,1);}),
      every(11,106,z=>z.orbit('icicle',23,.079,6,88,z.aim,{r:8})),
      near(93,107,z=>{
        const threshold=z.m.thresholdUntil>=z.t?2:3;
        if(z.t-(z.m.layerAt??-1)>=24){z.m.layerAt=z.t;z.m.layers=(z.m.layers??0)+1;}
        if(z.m.layers>=threshold){
          z.m.shatter=pos(z.e);z.burst('shatter',z.e,35,12,5,{knockback:90});
          if(z.active){z.mark('shatter',z.e,'resolve',threshold);z.m.layers=0;}
        }
      }),
      hit(83,z=>z.burst('chill',z.e,24,4,14,{slow:31,life:54}),z=>z.event.attack==='icewave'||z.e.slowUntil>=z.t),
      hit(110,z=>{
        const p=z.m.shatter??z.e;
        for(const side of [-1,1]){
          const start=z.clip(offset(p,z.aim+side*PI/2,42));
          z.shot('splinter',start,p,3,{speed:184,delay:4,life:16});
        }
        z.burst('refreeze',p,43,8,20,{pull:7});
        z.m.shatter=null;
      }),
      every(1,75,z=>{
        z.m.thresholdUntil=z.t+85;z.m.layers=Math.min(2,(z.m.layers??0)+1);
        z.line('fracture',z.wall(0),z.wall(1),9,6,9,{slow:22});
      },z=>atBoundary(z,z.e,32))
    ],
    b:[
      wall(86,z=>z.burst('frostprint',z.wall(),26,5,0,{slow:25,life:69})),
      every(22,75,z=>z.line('skate',z.m.path[0]??z.past,z.b,8,4,1,{life:50,slow:19})),
      every(35,93,z=>{
        const mark=z.own('frostprint')??z.past;
        z.m.frostEnd=pos(z.b);z.line('icepath',mark,z.b,13,5,1,{life:55,slow:44});
      }),
      every(1,100,z=>z.burst('hail',z.wall(z.farEdge,z.e),32,10,8,{slow:35}),z=>z.m.touch===z.t&&z.m.wallCount[z.farEdge]>=2),
      every(49,111,z=>{
        const p=z.m.frostEnd??z.past;
        z.line('icewall',offset(p,z.aim+PI/2,22),offset(p,z.aim-PI/2,22),13,9,8,{life:54,knockback:121});
      }),
      zone(z=>{for(const i of [0,1])z.line('glacier',z.wall(i,{y:7}),z.wall(i,{y:z.h-7}),21,8,6,{slow:53,life:123});})
    ],
    c:[
      hurt(once,z=>z.guard(10,171)),
      every(4,145,z=>{z.guard(5,100);z.orbit('crown',25,-.052,4,100,-PI/2);}),
      every(1,95,crackIce),
      hit(70,z=>z.guard(6,101),z=>z.event.attack==='icewave'||z.range<80),
      hurt(110,z=>{
        const p=z.own('crown')??z.b;
        z.burst('iceflower',p,64,10,8,{knockback:81,slow:33,part:'shard'});
        z.guard(4,64);
      },z=>z.ctx.shieldHP<4),
      zone(z=>{z.guard(13,161);z.orbit('coronet',34,.074,6,214,z.aim,{r:9,interval:65});})
    ]
  },
  bolt:{
    a:[
      every(1,once,z=>z.hasten(23)),
      every(53,129,z=>{z.hasten(16);z.shot('coil',z.b,z.target,4,{speed:321});}),
      every(1,129,z=>{
        z.launch(z.b,z.e,372);
        z.line('streak',z.m.path.at(-1)??z.past,z.b,7,4,2,{life:16});
      },z=>z.t-z.m.dash>=29&&z.t-z.m.dash<=40),
      every(1,105,z=>z.hasten(42),z=>z.t-z.m.dash>=34&&z.m.hit<z.m.dash),
      wall(110,z=>{
        const dir=z.aim+(z.edge%2?.47:-.47),knee=z.clip(offset(z.b,dir,68));
        z.launch(z.b,knee,366);
        z.line('zigzag',z.b,knee,8,4,5,{part:'spark'});
        z.line('zag',knee,z.target,10,7,15,{part:'spark'});
      }),
      every(1,once,z=>{z.hasten(94);z.burst('charge',z.b,49,6,2,{life:33,part:'spark'});},z=>inZone(z,z.b))
    ],
    b:[
      hit(75,z=>z.burst('spark',z.e,24,6,9,{life:21})),
      wall(81,z=>z.burst('pin',z.wall(),23,5,2,{life:79})),
      every(63,105,z=>{
        const p=z.own('pin')??z.m.wall??z.wall();
        const q=z.own('spark')??z.m.lastHit??z.e;
        z.line('arc',p,q,9,7,6,{life:22,slow:11});
      }),
      wall(97,z=>{z.burst('pin',z.m.lastWall,24,5,4,{life:73});z.burst('pin',z.wall(),21,5,3,{life:66});},
        z=>z.m.lastWall&&nearest(z.m.lastWall,z.w,z.h)!==z.edge),
      every(55,98,z=>{
        const pins=owned(z,['pin']),p=pins[0]??z.m.wall??z.wall(),q=pins[1]??z.wall(nearest(p,z.w,z.h)^1,z.e);
        const life=Math.max(4,Math.ceil(dist(p,q)*60/367));
        z.shot('current',p,q,6,{speed:367,pierce:true,life,delay:4,r:9});
        z.shot('current',q,p,6,{speed:367,delay:4+life,life,r:9});
      }),
      zone(z=>{for(const x of [z.zone.left+9,z.zone.right-9])for(const y of [9,z.h-9])z.shot('pin', {x,y},z.target,4,{speed:181,r:5,delay:9});})
    ],
    c:[
      skill('dash',80,z=>z.line('stored',z.b,offset(z.b,heading(z.b),159),8,clamp(z.t/20,3,7),5)),
      every(59,97,z=>z.burst('thunder',z.target,42,6,17,{knockback:59})),
      every(1,133,z=>{
        z.m.capacitor=z.t;z.burst('strike',z.b,54,9,6,{slow:14,part:'spark'});
      },z=>z.t-z.m.dash>=28&&z.t-z.m.dash<45),
      hurt(86,z=>{z.hasten(26);z.guard(3,60);}),
      every(112,131,z=>{
        const p=z.m.capacitor??z.m.dash;
        if(p===undefined||z.t-p<13)return;
        z.burst('capacitor',z.b,75,9,10,{knockback:108,part:'spark'});
        z.mark('discharge',z.b,'resolve');
      }),
      zone(z=>z.burst('discharge',z.center,76,15,8,{knockback:144}))
    ]
  },
  seed:{
    a:[
      wall(82,z=>z.burst('sprout',z.wall(),23,6,17,{life:90,part:'bud'})),
      every(44,98,z=>z.shot('root',z.own('seed')??z.b,z.e,5,{speed:171,homing:.07,part:'hook',slow:25})),
      every(47,104,z=>{
        const [a,b]=seedPair(z);
        const line=z.line('vine',a,b,7,7,7,{life:66,slow:18});
        if(line)z.mark('seed-link',line,'link',2);
      }),
      every(24,102,z=>z.line('nettle',z.wall(),z.own('seed')??z.b,9,6,5,{life:76,slow:36})),
      every(55,123,brambleCross),
      zone(z=>z.line('hedge',z.wall(0,z.e),z.wall(1,z.b),12,9,7,{life:144,interval:66,slow:20,pierce:true}))
    ],
    b:[
      every(44,94,z=>z.burst('blossom',z.own('seed')??z.past,42,6,7,{part:'bloom'}),z=>dist(z.own('seed')??z.past,z.e)<76),
      every(11,122,z=>z.orbit('pollen',27,.058,6,103,z.b.angle,{part:'pollen'})),
      skill('bloom',73,z=>z.fan('petal',z.m.flower,z.e,3,.71,4,{r:6,delay:5,part:'pollen',life:53})),
      hit(79,z=>z.burst('seedling',z.e,25,7,13,{life:58,part:'bud'}),z=>z.m.hits%2===0),
      skill('bloom',118,z=>{
        const points=z.m.blooms.slice(-3);
        if(points.length<2)return;
        points.forEach((p,i)=>z.burst('firework',p,35+i*4,4+i,6+i*9,{part:'bloom'}));
        z.mark('blossom',points[0],'setup',points.length);
      }),
      zone(z=>{const p=z.own('seed')??z.center;
        z.shot('flower',p,z.e,7);z.shot('flower',p,z.target,8,{delay:14,homing:.05});})
    ],
    c:[
      every(28,91,z=>{z.heal(4);z.burst('gather',z.b,29,3,3,{part:'seed'});},gatherSeed),
      every(19,115,z=>{z.guard(4,96);z.orbit('basket',24,-.071,4,95,z.aim,{part:'basket'});}),
      every(28,108,z=>{z.guard(5,83);z.burst('thorns',z.b,28,5,3,{life:24,follow:true,part:'hook'});},gatherSeed),
      hurt(100,z=>z.burst('husk',z.b,31,8,14,{part:'bud',life:81}),z=>z.ctx.shieldHP<3),
      every(1,164,collectFruit),
      zone(z=>{z.heal(4+2*(z.m.harvested??0));z.m.harvested=0;
        z.shot('harvest',z.center,z.b,8,{r:14,pierce:true,part:'basket'});},true)
    ]
  },
  blade:{
    a:[
      near(74,83,z=>{z.hasten(12);z.orbit('swing',33,.16,5,21,z.aim-1.2);}),
      every(5,112,z=>z.orbit('moonlet',32,.057,5,96,z.b.angle+PI)),
      every(46,104,z=>{
        z.orbit('sabre',34,.16,3,16,z.aim-1.4,{r:7});
        z.orbit('backswing',39,-.17,7,35,z.aim+1.7,{delay:14,r:9});
      }),
      near(62,74,z=>{z.hasten(20);z.shove(z.b,z.aim,78);}),
      every(95,127,z=>{
        z.orbit('whirlblade',47,.22,9,29,z.aim,{r:17});
        z.burst('third-moon',z.b,45,4,9,{follow:true,life:10});
      },z=>z.m.turns>=3&&z.m.turns%3===0&&z.m.fullTurn===z.t),
      every(1,94,z=>z.orbit('luna',44,.11,8,61,z.aim+PI/2))
    ],
    b:[
      every(44,115,z=>z.shot('longmoon',z.b,z.target,7,{r:8,speed:319,life:81,pierce:true})),
      every(53,97,z=>z.fan('fork',z.b,z.target,2,.22,4,{r:7,speed:315})),
      every(64,106,z=>{
        const tip=z.clip(offset(z.b,z.aim,Math.min(81,z.range*.64)));
        z.shot('moon-edge',z.b,tip,3,{speed:318,life:Math.ceil(dist(z.b,tip)*60/318),pierce:true});
        z.fan('split',tip,z.e,2,.68,6,{bounces:1,delay:Math.ceil(dist(z.b,tip)*60/318)});
      }),
      hit(88,z=>z.shot('renew',z.e,z.b,8,{bounces:1,pierce:true}),z=>z.range>91||z.event.attack==='crescent'),
      every(54,112,z=>{
        const target=z.target;
        for(const i of [0,1]){
          const p=z.wall(i,z.b);
          z.shot('twinmoon',p,target,7,{r:8,speed:268,delay:6+Math.round((322-dist(p,target))*60/268)});
        }
      }),
      zone(z=>z.fan('halfmoon',z.wall(z.e.x<z.zone.x?0:1,z.e),z.target,2,.32,8,{bounces:2,life:106}))
    ],
    c:[
      every(40,105,z=>z.shot('sheath',z.b,z.target,6,{delay:12,speed:348}),z=>z.t-z.m.hurt>35),
      every(13,122,z=>{z.guard(4,100);z.hasten(13);}),
      near(69,102,z=>{
        z.m.draw={a:pos(z.b),b:offset(z.b,z.aim,74)};
        z.line('draw',z.m.draw.a,z.m.draw.b,11,9,3,{knockback:77});
      }),
      near(55,133,z=>{z.jump(z.b,offset(z.b,z.aim+PI/2,28));z.guard(5,24);}),
      every(40,127,z=>{
        const {a,b}=z.m.draw??{a:z.past,b:z.target};
        z.line('slash',a,b,8,4,5);z.line('echo',b,a,12,7,20);z.m.draw=null;
      }),
      every(1,once,z=>{z.hasten(88);z.fan('fullmoon',z.b,z.e,3,.31,6);},z=>inZone(z,z.b))
    ]
  },
  portal:{
    a:[
      skill('portal',96,z=>z.jump(z.b,offset(z.e,heading(z.e),-44))),
      skill('portal',82,z=>{z.shove(z.b,z.aim,99);z.burst('exit',z.b,27,4,1,{part:'portal'});}),
      skill('portal',90,z=>{
        const p=z.m.entry??z.past;
        z.burst('breach',z.b,47,7,5,{knockback:94,part:'portal'});
        z.line('warp-wake',p,z.b,5,3,10);
      }),
      skill('portal-warning',103,z=>{
        const exit=z.b.state?.portalExit;
        if(exit){const q=offset(z.e,heading(z.e),clamp(z.range*.19,4,32));
          const x=clamp(q.x,z.b.r,z.w-z.b.r),y=clamp(q.y,z.b.r,z.h-z.b.r);
          if(x!==exit.x||y!==exit.y)z.ctx.audit?.('retargets');
          exit.x=x;exit.y=y;z.active=true;}
        else z.shot('fold',z.b,z.target,7,{homing:.055});
      }),
      every(1,133,z=>{
        const start=z.m.entry??z.past;
        z.burst('aftergate',z.b,22,4,7,{part:'portal'});
        z.jump(z.b,start);z.shot('reentry',start,z.e,7,{part:'portal',delay:4});
      },z=>z.t-z.m.gate===25),
      zone(z=>{
        for(const i of [0,1])z.shot('gate',z.wall(i,z.e),z.e,8,{delay:7,r:13,life:100,bounces:2,homing:.055});
      })
    ],
    b:[
      skill('portal',105,z=>z.burst('entrance',z.m.entry??z.past,31,6,3,{life:101,part:'portal'})),
      every(28,108,z=>z.burst('sensor',z.m.entry??z.b,42,5,12,{life:73,slow:34})),
      every(42,130,z=>{
        const gate=z.own('entrance')??z.own('sensor')??z.own('trapdoor');
        if(!gate){
          const entry=z.m.entry??z.past;
          z.ctx.spawn({...pos(entry),kind:'trapdoor',part:'portal',life:72,damage:0,r:21,delay:6});
          return;
        }
        if(gate.from>z.t||dist(z.e,gate)>gate.r+z.e.r)return;
        z.jump(z.e,z.wall(z.farEdge^1,z.e));z.slow(11);z.m.tripped=pos(gate);
        z.mark('trapdoor',gate,'resolve');
      }),
      every(1,103,z=>z.burst('rupture',z.e,30,8,7,{knockback:114}),
        z=>z.m.hits>=1&&dist(z.e,z.m.entry??z.past)<63),
      skill('portal',131,z=>{
        const p=z.m.tripped??z.m.entry??z.past;
        z.burst('collapse',p,49,10,33,{part:'portal',pull:9});
        z.m.tripped=null;
      }),
      zone(z=>z.line('partition',z.wall(0,z.e),z.wall(1,z.e),19,8,13,{life:103,slow:31}))
    ],
    c:[
      skill('portal',100,z=>z.launch(z.b,offset(z.b,z.m.beforeGate??heading(z.b),74),253)),
      skill('portal',116,z=>z.burst('widegate',z.m.entry??z.past,53,6,1,{part:'portal',pull:7,life:18})),
      every(1,96,z=>{
        const incoming=z.ctx.objects.find(o=>(o.owner===z.e||z.b.teamId&&o.owner?.teamId!==z.b.teamId)&&!o.signature&&!o.field&&!o.summon&&
          !o.reflected&&!o.cancelled&&o.hit?.size===0&&o.tags?.includes('reflectable')&&dist(z.b,o)<47);
        if(!incoming&&z.t-z.m.hurt!==1)return;
        const origin=z.m.exit??z.b;
        const speed=incoming?clamp(Math.hypot(incoming.vx,incoming.vy),168,348):221;
        if(incoming){
          incoming.cancelled=true;z.active=true;z.ctx.audit?.('captured');
          z.mark('capture',incoming);
        }else z.guard(4,65);
        z.m.stored={speed,from:pos(origin),tick:z.t};
        z.shot('stored',origin,z.e,6,{speed,delay:27,part:'portal'});
      }),
      every(63,131,z=>z.shot('voidball',z.m.entry??z.past,z.e,8,{r:9,homing:.047,bounces:1}),z=>z.t-z.m.hurt>37),
      hurt(104,z=>{
        const store=z.m.stored;
        const p=store?.from??z.m.exit??z.b;
        z.fan('copied',p,z.e,2,.28,6,{delay:11,bounces:1,speed:store?.speed??219});
        z.m.stored=null;
      }),
      zone(z=>{for(const p of [z.m.entry??z.wall(0),z.m.exit??z.wall(1),z.center])z.shot('salvo',p,z.e,6,{delay:13});})
    ]
  },
  summoner:{
    a:[
      hit(once,z=>z.burst('imprint',z.b,22,7,11,{life:86,part:'wisp'})),
      every(26,88,z=>z.line('ribbon',z.past,z.b,11,5,1,{life:39})),
      every(41,91,z=>{
        const p=z.m.path.at(-3)??z.past;
        z.shot('double',p,z.b,7,{speed:322,pierce:true,delay:5,r:9});
        z.line('phantom-trace',p,z.b,6,3,12);
      }),
      every(74,139,z=>z.shot('correct',z.past,z.target,7,{speed:204,homing:.062}),z=>z.t-z.m.hit>55),
      every(63,136,z=>{
        const origin=z.m.path[0]??z.past;
        z.line('cross',origin,z.target,7,6,8);
        z.line('cross',z.b,z.m.trail[0]??z.e,7,6,15);
        z.shot('echo-fork',origin,z.b,4,{r:8,delay:10});
      }),
      zone(z=>z.shot('oldest',z.m.path[0]??z.past,z.b,13,{r:14,bounces:3,pierce:true,life:132,homing:.036}))
    ],
    b:[
      near(69,92,z=>z.burst('scent',z.e,23,5,11,{life:38,slow:24})),
      every(47,125,z=>z.shot('claw',z.own('familiar')??z.past,z.e,5,{homing:.044,speed:209})),
      near(97,127,z=>{
        const p=z.own('familiar')??z.last,q=z.own('scent')??z.target;
        z.burst('claw-mark',q,18,3,9,{part:'wisp'});z.shot('pounce',p,q,7,{speed:331,r:10,delay:5});
      }),
      near(116,152,z=>z.fan('twins',z.m.trail.at(-1)??z.e,z.target,2,1,4,{delay:16,homing:.038})),
      every(74,166,z=>{
        const q=z.own('scent')??z.target;
        for(const i of [0,1])z.shot('flank',z.clip(offset(q,z.aim+(i?1:-1)*PI/2,72)),q,7,{delay:9,homing:.04,r:8});
      }),
      every(1,118,z=>z.burst('transfer',z.e,26,8,13,{part:'wisp',slow:25}),z=>inZone(z,z.e))
    ],
    c:[
      every(75,104,z=>{z.heal(2);z.burst('collect',z.b,24,4,4,{part:'wisp'});},familiarPickup),
      every(17,124,z=>{z.guard(5,101);z.orbit('cloak',22,-.049,4,100);}),
      every(35,142,z=>{
        familiarPickup(z);
        if((z.m.souls??0)<2)return;
        z.burst('giant',z.b,42,8,8,{life:50,follow:true,knockback:79,part:'wisp'});
        if(z.active)z.m.souls=0;
      }),
      hurt(112,z=>{z.guard(3,30);z.shot('shed',z.b,z.e,7,{bounces:1,r:8});}),
      every(65,111,z=>{
        const p=z.own('shed')??z.wall(z.farEdge,z.e);
        z.shot('rejoin',p,z.b,10,{r:13,pierce:true,speed:331,delay:6});
        z.line('tether',p,z.b,6,3,14,{pull:6});
      }),
      zone(z=>{z.guard(8,100);z.burst('fusion',z.b,62,9,6,{pull:16});},true)
    ]
  },
  crystal:{
    a:[
      hurt(82,z=>{z.guard(5,69);z.shove(z.b,z.aim+PI,41);}),
      every(7,137,z=>{z.guard(5,107);z.orbit('mirror',22,.044,4,88,z.aim);}),
      hurt(86,z=>{
        const shard=z.own('shard');
        if(shard)z.steer(shard,z.e,322);
        else z.shot('reflect',z.b,z.e,7,{speed:322,bounces:1,delay:3});
        z.mark('deflect',shard??z.b,'resolve');
      },z=>z.event.attack==='block'),
      hurt(65,z=>z.shot('chip',z.b,z.target,6,{speed:339,r:5}),z=>z.range<71||z.event.attack==='block'),
      hurt(117,z=>{
        const shard=z.own('shard');
        if(!shard)z.shot('mirror',z.b,z.e,5);
        z.shot('image',shard??z.b,z.target,6,{delay:11,turn:.19,
          reflected:shard?.reflected&&!shard.independentShard,creatorId:shard?.creatorId});
      },z=>z.event.attack==='block'),
      on('hurt',once,z=>z.fan('splitglass',z.b,z.e,2,.47,9,{bounces:1}))
    ],
    b:[
      hurt(77,z=>z.burst('residue',z.b,16,5,5,{life:74,part:'reflector'})),
      every(12,122,z=>z.orbit('lens',34,.089,6,115,z.b.angle,{pull:6})),
      hurt(104,z=>{
        const p=z.own('lens')??z.own('residue')??offset(z.b,z.aim+1,19);
        z.shot('release',p,z.e,8,{r:8,homing:.07,delay:5});
        z.mark('release',p,'link');
      }),
      every(81,120,z=>z.burst('embed',z.wall(z.farEdge,z.e),28,7,12,{part:'reflector',life:84}),z=>z.t-z.m.hit>41),
      every(89,142,z=>{
        const p=z.own('embed')??z.wall(z.farEdge,z.e);
        z.shot('retrieve',p,z.b,11,{r:10,pierce:true,delay:5});
        z.line('reflected-ray',p,z.b,5,3,15);
      }),
      zone(z=>z.orbit('lastshard',44,.335,12,19,z.aim,{r:16}),true)
    ],
    c:[
      hit(once,z=>z.guard(12,169)),
      every(21,144,z=>{z.guard(5,97);for(const side of [-1,1])z.orbit('wing',27,.037,3,86,z.aim+side*PI/2);}),
      hurt(72,z=>{z.shove(z.e,z.aim,146);z.shove(z.b,z.aim,-43);},z=>z.event.attack==='block'),
      every(1,95,z=>z.guard(9,79),z=>z.m.touch===z.t&&z.t-z.m.hurt<92),
      every(57,132,z=>{
        z.guard(5,49);
        if(z.ctx.shieldHP>0){
          z.launch(z.b,z.target,324);z.burst('ram',z.b,27,6,4,{follow:true,life:17,part:'reflector'});
        }
      }),
      zone(z=>{for(const i of [0,1])z.burst('outpost',z.wall(i,z.b),31,7,5,{part:'reflector',life:125,knockback:100});})
    ]
  },
  beam:{
    a:[
      skill('beamcharge',once,z=>{z.b.next+=9;z.line('focus',z.b,offset(z.b,z.b.aim??z.aim,298),5,10,18);}),
      every(38,116,z=>z.line('lens',z.b,z.target,4,7,11,{life:14})),
      hit(105,z=>{
        z.line('through',z.b,offset(z.b,z.b.aim??z.aim,310),6,8,3,{pierce:true,knockback:68});
        z.mark('through',z.e,'link');
      },z=>z.event.attack==='beam'&&Math.abs(Math.sin(z.aim-(z.b.aim??z.aim))*z.range)<16),
      hurt(105,z=>{z.hasten(19);z.guard(4,36);}),
      skill('beam',87,z=>{
        const axis=z.b.aim??z.aim;
        z.line('pushray',z.b,offset(z.b,axis,310),10,8,1,{knockback:182,life:13});
        z.mark('beam',z.b,'resolve');
      }),
      zone(z=>{z.line('axis',z.b,z.center,12,7,6);z.line('repeat',z.center,z.target,16,8,17);})
    ],
    b:[
      every(14,112,z=>z.line('wide',z.b,offset(z.b,z.aim,71),20,6,7)),
      every(33,125,z=>{for(const i of [-1,1])z.shot('sidelens',offset(z.b,z.aim+i*PI/2,19),z.target,5,{r:6});}),
      skill('beam',103,z=>{
        const end=offset(z.b,z.b.aim??z.aim,Math.min(z.range*.67,81));
        z.fan('fan',end,z.target,3,.47,4,{speed:302,delay:5});
        z.mark('fan',end,'link',3);
      }),
      hit(90,z=>z.fan('outward',z.e,z.b,2,PI,5,{bounces:2,r:8}),z=>z.range>87),
      every(89,148,z=>{
        const behind=z.clip(offset(z.e,z.aim,33));
        for(const i of [-1,1])z.line('converge',offset(z.b,z.aim+i*PI/2,39),behind,8,4,7);
        z.shot('pincer',behind,z.e,5,{speed:316,delay:17});
      }),
      zone(z=>z.fan('refraction',z.wall(z.farEdge,z.e),z.e,3,.6,6,{bounces:2,life:86}))
    ],
    c:[
      every(10,once,z=>z.shot('quick',z.b,z.e,7,{speed:389,delay:3})),
      every(41,117,z=>{z.hasten(13);z.shot('battery',z.b,z.target,5,{speed:291,delay:8});}),
      every(1,106,z=>{
        z.ctx.audit?.('retargets');
        z.shot('retarget',z.b,z.target,8,{homing:.07,speed:326});
        z.mark('retarget',z.target,'link');
      },z=>z.t-z.m.beam===13),
      every(1,110,z=>z.shot('reserve',z.b,z.target,10,{homing:.052,speed:344,delay:10}),z=>z.t-z.m.beam===18&&z.m.hit<z.m.beam-2),
      hit(113,z=>{
        z.shot('finale',z.b,z.target,11,{r:13,speed:278,knockback:90,delay:5});
        z.mark('finale',z.e,'resolve',2);
      },z=>z.t-z.m.previousContact<165),
      every(1,111,z=>z.shot('spare',z.center,z.e,9,{r:8,bounces:1,homing:.06}))
    ]
  },
  prism:{
    a:[
      every(25,once,z=>z.fan('spectrum',z.b,z.e,3,.44,5,{r:5})),
      every(24,112,z=>z.orbit('satellite',29,.09,6,97,z.aim)),
      every(43,108,z=>wallDelivery(z,'split','shard',5)),
      every(59,121,z=>z.fan('bend',z.b,z.e,2,1.82,5,{homing:.09}),z=>z.t-z.m.hit>38),
      every(35,111,triad),
      zone(z=>z.fan('rainbow',z.center,z.e,4,.54,5,{bounces:1,life:84}))
    ],
    b:[
      every(44,101,z=>z.line('core',z.b,z.target,4,7,11)),
      every(50,119,z=>z.shot('concave',z.wall(z.farEdge,z.e),z.e,7,{r:8,homing:.047})),
      every(43,130,z=>{
        const focus=z.target;
        for(const i of [-1,1])z.shot('gather',offset(z.b,z.aim+i*PI/2,45),focus,6,{delay:5});
        z.m.focus={...focus,tick:z.t};
      }),
      every(66,123,z=>z.burst('intersect',middle(z.target,z.e),32,9,11,{knockback:71})),
      every(98,136,z=>{
        const focus=z.t-z.m.focus?.tick<78?z.m.focus:middle(z.b,z.e);
        z.burst('concentrate',focus,23,0,1,{pull:9,life:10});
        z.shot('white',focus,z.target,10,{r:10,speed:351,pierce:true,delay:11});
      }),
      zone(z=>{for(const i of [0,1])z.line('rewind',z.wall(i,z.e),z.center,11,7,4);
        z.burst('focus',z.center,48,8,14);},true)
    ],
    c:[
      wall(93,z=>z.burst('facet',z.wall(),19,6,2,{part:'shard',life:82})),
      every(18,94,z=>z.orbit('glass',41,-.117,5,77,z.b.angle,{r:7})),
      every(54,111,z=>{
        const p=z.own('facet')??z.m.wall??z.wall();
        z.line('incident',z.b,p,5,2,2);
        z.line('refract',p,z.target,9,7,9);
      }),
      every(84,128,z=>z.shot('rebound',z.m.wall??z.wall(),z.e,8,{homing:.04,bounces:2}),z=>z.t-z.m.hit>51),
      every(86,119,z=>{
        const cross=middle(z.m.wall??z.wall(),z.e);
        for(const i of [-1,1])z.line('cross',z.wall(i<0?2:3,z.b),cross,6,2,4);
        z.burst('halo',cross,48,7,14,{pull:8,life:27});
      }),
      zone(z=>{for(const i of [0,1])z.line('glasswall',z.wall(i,{y:8}),z.wall(i,{y:z.h-8}),16,8,4,{life:125,knockback:105});})
    ]
  },
  gravity:{
    a:[
      near(88,67,z=>z.shove(z.e,z.aim+PI,117)),
      every(12,126,z=>z.orbit('inward',38,.092,5,97,z.aim,{pull:9})),
      near(56,91,z=>{
        const p=middle(z.b,z.e);
        z.burst('corepull',p,45,0,1,{pull:10,life:9});
        z.burst('corequake',p,35,7,9,{knockback:62});
      }),
      every(69,117,z=>z.burst('well',z.past,42,6,6,{life:64,pull:11}),z=>z.t-z.m.hit>51),
      every(55,133,z=>{
        for(const i of [-1,1])z.burst('binary',offset(z.target,z.aim+PI/2,i*19),33,2,4,{pull:12,life:19});
        z.burst('collapse',z.target,41,7,17,{knockback:83});
      }),
      zone(z=>z.burst('singularity',z.center,67,12,6,{pull:15,life:74}))
    ],
    b:[
      hurt(73,z=>z.burst('dispel',z.b,58,4,1,{bank:true,knockback:127})),
      every(18,114,z=>z.orbit('outward',43,-.083,6,96,z.aim,{knockback:104})),
      wall(86,z=>{
        z.burst('repulsion',z.wall(),42,2,1,{knockback:92});
        z.shot('antigravity',z.wall(),z.e,6,{r:13,knockback:129,delay:4});
      }),
      near(75,95,z=>z.shove(z.e,bankAngle(z.e,z.aim,z.w,z.h),253-z.range*2)),
      every(1,96,z=>{
        z.shot('reverse',z.b,z.target,10,{knockback:-100,r:14,delay:5});
        z.mark('reverse',z.e,'resolve');
      },z=>z.t-z.m.touch===7&&z.m.edge===-1),
      zone(z=>z.burst('outburst',z.center,82,14,13,{bank:true,knockback:216}))
    ],
    c:[
      every(1,121,z=>z.orbit('star',33,.079,6,105)),
      every(9,138,z=>z.orbit('planet',47,-.067,8,125,z.b.angle+PI,{r:8})),
      every(4,86,eject),
      every(54,117,z=>z.orbit('ellipse',clamp(z.range*.52,44,84),.121,8,87,z.aim-1.35),z=>z.range>85),
      every(53,123,recallSatellite),
      every(1,118,z=>{for(const i of [-1,1])z.shot('eclipse',offset(z.e,z.aim+i*PI/2,46),z.e,7,{homing:.16,speed:158});},
        z=>inZone(z,z.e))
    ]
  },
  hourglass:{
    a:[
      hurt(106,z=>{z.burst('trace',z.m.wound,35,6,17,{life:40,part:'gear'});
        z.shot('reprise',z.m.wound,z.e,6,{delay:13,homing:.12});}),
      hurt(100,z=>{z.guard(5,80);z.orbit('memory',34,.087,6,94);}),
      hurt(74,z=>{
        z.burst('hourmark',z.m.wound,16,0,1,{part:'gear',life:17});
        z.shot('sand',z.m.wound,z.e,9,{delay:18,homing:.116,speed:273});
      }),
      hurt(103,z=>z.line('lastrecord',z.m.wound,z.target,9,8,14),z=>z.t-z.m.prevHurt<125),
      hurt(115,z=>{
        z.line('chronicle',z.m.prevWound,z.m.wound,13,8,9,{life:16});
        z.shot('rebuttal',z.m.wound,z.target,4,{delay:16,homing:.06});
      },z=>!!z.m.prevWound),
      on('hurt',once,z=>{for(const delay of [10,23])z.shot('duplicate',z.m.wound,z.e,7,{delay,homing:.1});})
    ],
    b:[
      every(24,79,z=>z.line('trace',z.past,z.b,11,7,8,{life:53,slow:16})),
      every(7,124,z=>z.orbit('hand',38,.064,7,119,-PI/2,{interval:47})),
      every(46,95,z=>{
        const p=z.past;
        z.line('aftertrack',p,z.b,8,3,4,{life:11,slow:8});
        z.shot('playback',p,z.b,6,{speed:332,pierce:true,bounces:1,delay:4});
      }),
      every(76,111,z=>z.shot('amend',z.past,z.target,8,{homing:.11,delay:9}),z=>z.t-z.m.hit>63),
      every(99,145,z=>{
        const future=offset(z.b,heading(z.b),54);
        z.shot('future',future,z.e,6,{delay:8});
        z.shot('past',z.past,z.e,6,{delay:8});
        z.mark('pincer',z.target,'resolve',2);
      }),
      zone(z=>z.line('reverse',z.b,z.m.path[0]??z.past,16,12,5,{life:44,slow:29}))
    ],
    c:[
      wall(95,z=>{z.m.returnTo??=pos(z.b);z.burst('bookmark',z.m.returnTo,29,7,5,{part:'gear',life:86});
        z.line('recall',z.b,z.m.returnTo,11,5,13,{life:16});}),
      wall(99,z=>z.burst('sandring',z.m.returnTo??z.wall(),45,9,9,{life:91,slow:27,pull:6})),
      hurt(123,z=>{
        const p=z.m.returnTo??z.past;
        z.jump(z.b,p);z.guard(6,58);z.mark('rewind',p,'link');
      },z=>z.event.damage>=9),
      hurt(128,z=>{z.jump(z.b,z.m.returnTo??z.past);z.burst('sandburst',z.m.wound,41,8,7);}),
      hurt(139,z=>{
        const p=z.m.returnTo??z.m.wall??z.past;
        z.line('path',z.m.wound,p,12,10,1,{pierce:true,life:14,slow:19});z.jump(z.b,p);
        z.mark('recall',p,'resolve');
      }),
      zone(z=>{const p=z.m.returnTo??z.m.wall??z.past;z.line('return',z.b,p,19,13,6);z.jump(z.b,p);},true)
    ]
  }
};
