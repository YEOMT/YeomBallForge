import {pickImpulse} from './last-pick.js';
import {fourAdapters} from './four313.js';
import {count321,resistance321,share321,repeat321,place321} from './five321.js';
import {sixAdapter} from './signature-new311.js';
import {contactScale} from './contact-budget393.js';
import {untouchable} from './signature-grab39.js';
import {deniesMotion,startArmor,endArmor} from './unstoppable-v393.js';
import {contactGain} from './signature-growth391.js';
import {COMBAT} from '../content/classes.js';
import {inside} from './signature-primitives.js';
import {updateZones} from './signature-domains.js';
import {ULTIMATE_RULES} from './signature-finishers.js';
import {vampire392} from './signature-fang392.js';
import {golden392,steelObjects} from './signature-steel392.js';
import {normal39, normalObjects39} from './signature-normal39.js';
import {hidden39, holdHidden39} from './signature-hidden39.js';

// All amounts here are in pre-element, pre-burning attack units. A blocked
// strike consumes its allocation too. Never transfer unused H0 to a follow-up.
export function reserveContactDamage(h,requested){
  const r=h.signatureRoot;
  const lineLimit=h.signatureBody?h.signatureLimit:h.signatureLimit-r.used;
  const available=Math.max(0,Math.min(r.limit-r.used,lineLimit));
  const ask=Math.max(0,Math.min(available,requested));
  // Fused strikes carry one body line and their explicitly assigned direct
  // portion. A later wall, fist or explosion can draw only from the skill.
  const direct=h.signatureBody?Math.min(ask,h.signatureDirect??0):ask;
  const body=Math.min(ask-direct,Math.max(0,r.bodyAllocated-r.bodySpent));
  const skill=Math.min(direct,Math.max(0,r.skillAllocated-r.skillSpent));
  r.bodySpent+=body;
  r.skillSpent+=skill;
  r.used=r.bodySpent+r.skillSpent;
  return body+skill;
}

export const BODY_RESTITUTION=.985;
const normals=new Set(['sig_brawler','sig_taichi','sig_rail','sig_bomb']);
const hidden=new Set(['sig_one_punch','sig_balloon','sig_warlord']);

// A single owner context lives as long as the match. Never serialized. New
// recipes operate in body-damage units, not legacy scaled flat damage.
function context(a,b,m,run){
  const s=b.sig,D=b.atk*b.cl.bodyPower;
  const enemy=()=>s.eventTarget??s.enemy;
  const force=(t=enemy())=> (1+BODY_RESTITUTION)*172/(1/b.cl.mass+1/t.cl.mass);
  const base='v3:'+b.classId+':base:a';
  const p=level=>s.public.augmentPicks[level];
  const zone=(point=b)=>inside(s.zone,point)?s.domain?.direction:undefined;
  function note(kind,extra={}){
    m.emit(a,'skill',kind,b,enemy(),extra.x??b.x,extra.y??b.y,{
      abilityId:s.spentAt===a.tick?s.ultimate.id:base,procDepth:1,...extra});
  }
  function use(){
    if(!s.charged||!s.ultimate||a.done||!b.alive||!enemy().alive)return;
    s.charged=false;s.spentAt=s.releasedAt=a.tick;
    m.emit(a,'signature','transcend',b,enemy(),b.x,b.y,{
      abilityId:s.ultimate.id,phase:'link',motionPhase:'release',procDepth:1});
    return s.ultimate.direction;
  }
  function root(budget,e){
    if(!Number.isFinite(budget)||budget<0)throw RangeError('잘못된 공격 예산');
    const lane=e?.committedUlt??(s.spentAt===a.tick?s.ultimate.direction:undefined);
    const scale=contactScale(b,D,budget,lane);
    budget*=scale;
    // Only H0 receives the final bulk bonus. Skill budgets still use D.
    const bodyAllocated=e?.body?D*(b.contactScale??1)*(s.state.formBody??1):0;
    const r={scale,id:e?.rootAttackId??a.id+':skill:'+b.tie+':'+(++a.sig.serial),
      bodyAllocated,bodySpent:0,skillAllocated:budget,skillSpent:0,
      limit:budget+bodyAllocated,used:0,strikes:0,abilityId:s.spentAt===a.tick?s.ultimate.id:base};
    if(e?.body)Object.assign(e.body,{signatureBody:true,signatureRoot:r,signatureLimit:bodyAllocated,attackId:r.id});
    return r;
  }
  function hit(r,kind,damage,options={}){
    const {source=b,target=enemy(),...opts}=options;
    if(!(damage>0)||!source.alive||!target.alive||r.used>=r.limit)return;
    if(s.state.v321||s.state.v323){
      if(source.hp<=0||target===source||untouchable(target,a.tick)||a.duo&&target.teamId===source.teamId)return;
      opts.duoArea=true;
      opts.reactive??=!!(opts.child321||opts.dot321);
      if(opts.dot321)opts.channel='dot';
      opts.push=Math.min(1.4*force(target),opts.push??0);
    }
    m.hit(a,source,target,kind,damage*r.scale/source.atk,source,{
      ...opts,push:s.state.v321||s.state.v323?opts.push:Math.min(1.4*force(),opts.push??0),reactive:opts.reactive??true,attackId:r.id,
      abilityId:opts.abilityId??r.abilityId,signatureRoot:r,signatureLimit:Math.min(r.limit,opts.signatureLimit??Infinity),normalized:true
    });
  }
  function kick(target,nx,ny,impulse){
    if(a.duo&&target!==b&&target.teamId===b.teamId||deniesMotion(a,target,b,'kick'))return 0;
    impulse*=pickImpulse(target,b)*(target===b&&s.state.v321?1:resistance321(target,a.tick))*(target!==b?s.state.formPush??1:1);
    const J=force(s.state.v321&&target!==b?target:enemy());
    if(target!==b&&impulse&&a.judges321)target.forcedAt321=a.tick;
    return m.addKick(target,nx,ny,Math.max(-1.4*J,Math.min(1.4*J,impulse))/target.cl.mass);
  }
  function room(field=false,n=1){
    const limit=field?COMBAT.fieldsPerOwner:COMBAT.projectilesPerOwner;
    const mine=o=>o.owner===b&&!!o.field===field;
    return a.objects.filter(mine).length+a.sig.objects.filter(mine).length+
      expansionObjects(b).filter(o=>!!o.field===field).length+(!field&&s.state.punch39?1:0)+count321(b,field)+n<=limit;
  }
  return {a,b,get t(){return enemy()},s,m,p,D,skillUnit:D*(b.cl.technique??contactGain(b.classId,b.level)),get J(){return force()},force,share:share321,zone,note,use,root,hit,kick,room,run,
    installed(id){if(a.judges321)place321(this,id);},disarmed(){return !!b.disarm321&&repeat321(this);},
    get tick(){return a.tick;},get ult(){return s.charged?s.ultimate.direction:undefined;}};
}

export function configureExpansion(a,m){
  for(const b of a.balls){
    const run=b.classId==='sig_golden_spin'?golden392:b.classId==='sig_vampire'?vampire392:normals.has(b.classId)?normal39:hidden.has(b.classId)?hidden39:sixAdapter(b.classId)??fourAdapters[b.classId];
    if(!run||!b.sig.enemy)continue;
    a.expansion??={serial:0,touching:false};
    b.sig.adapter=context(a,b,m,run);
    if(fourAdapters[b.classId])b.sig.fourView=true;
    if(sixAdapter(b.classId))b.sig.sixView=true;
    dispatch(b,'init');
    if(b.sig.state.v321)(a.five321??=[]).push(b);
    if(b.classId==='sig_judge')(a.judges321??=[]).push(b);
  }
}
export function expansionObjects(b){
  if(b.classId==='sig_golden_spin'&&b.sig?.state.steel)return steelObjects(b);
  return normals.has(b.classId)?normalObjects39(b):[];
}
export function dispatch(b,phase,e,target){
  const c=b?.sig?.adapter;
  if(!c)return;
  if(phase==='hit'&&c.s.state.v323&&e.h.abilityId){
    const f=c.s.state.v323;
    f.impact={x:e.h.x,y:e.h.y,tick:c.tick,kind:e.h.kind,ult:f.ult??f.cast?.ult};
  }
  if(c.a.duo){
    const s=b.sig,q=s.state;
    const opponent=target??(phase==='hit'?e.h.target:phase==='hurt'?e.h.source:
      b.grip?.target===b?b.grip.owner:b.grip?.target??q.offer?.target??q.punch39?.target);
    if(opponent?.teamId===b.teamId)return;
    const previous=s.eventTarget;
    if(opponent&&opponent.teamId!==b.teamId)s.eventTarget=opponent;
    try { c.run(c,phase,e); } finally { s.eventTarget=previous; }
  }else c.run(c,phase,e);
  if(phase==='post'&&b.armor){
    const state=c.s.state;
    if((b.armor.reason==='rail'&&!state.rail39)||(b.armor.reason==='brawler'&&!state.punch39))
      endArmor(c.a,b);
  }
}
export function held(a,b){return a.expansion&&holdHidden39(a,b);}
export function prepareExpansion(a,m){
  // Prepare zones before contacts, including the exact first and last ticks.
  updateZones(a,m);
  const [b,t]=a.balls;
  if(Math.hypot(b.x-t.x,b.y-t.y)>b.r+t.r+.01)a.expansion.touching=false;
  const {first,windup,interval}=ULTIMATE_RULES;
  for(const owner of a.balls){
    const s=owner.sig;
    if(!owner.alive||!s.adapter)continue;
    if(s.ultimate&&!s.charged){
      // Hold one charge until a legal class action commits it. Subsequent
      // cycles are anchored to consumption, never to a missed global wave.
      const readyAt=s.spentAt==null?first+windup:s.spentAt+interval;
      if(a.tick===readyAt-windup){
        s.ultimateAt=a.tick;s.castUntil=readyAt;
        m.emit(a,'signature-warning','transcend',owner,s.enemy,owner.x,owner.y,
          {abilityId:s.ultimate.id,from:s.castUntil,duration:windup,procDepth:1});
      }else if(a.tick===readyAt)s.charged=true;
    }
    dispatch(owner,'before');
  }
}

// Called only for new, physically closing contacts. Use the incoming
// two-body impulse so a protected motor cannot qualify its own strike.
export function prepareContactArmor(a,b,nx,ny,j,t){
  const c=b.sig?.adapter;
  if(!c||b.level!==19||!c.s.ultimate)return;
  const s=c.s.state;
  const root=a.id+':contact:'+(a.expansion.serial+1)+':'+b.tie;
  if(b.classId==='sig_taichi'&&s.stored?.q>0&&a.tick>=s.ready)
    startArmor(a,b,'taichi',root,8);
  if(b.classId==='sig_one_punch'&&a.tick>=(s.readyAt??0)&&!untouchable(t??c.t,a.tick)&&
      j>=.85*(a.duo?(1+BODY_RESTITUTION)*172/(1/b.cl.mass+1/t.cl.mass):c.J)&&Math.abs((b.vy+b.ky)*nx-(b.vx+b.kx)*ny)<=110)
    startArmor(a,b,'one-punch',root,8);
}

export function expansionContact(a,b,t,nx,ny,impulse,start,measuredClosing){
  if(!a.duo){if(a.expansion.touching)return;a.expansion.touching=true;}
  const id=a.id+':contact:'+(++a.expansion.serial);
  const x=b.x+nx*b.r,y=b.y+ny*b.r;
  const hits=a.pending.slice(start);
  const body=owner=>hits.find(h=>h.source===owner&&!h.reactive&&!h.projectile&&!h.field);
  const left=body(b),right=body(t);
  function episode(owner,sign,own,incoming){
    const c=owner.sig.adapter;
    if(!c)return;
    const rootAttackId=id+':'+owner.tie;
    if(own)Object.assign(own,{contactEpisodeId:id,attackId:rootAttackId,J_actual:impulse});
    if(incoming&&owner.classId==='sig_judge')incoming.contactForce321=impulse;
    const e={x,y,nx:nx*sign,ny:ny*sign,J_actual:impulse,J_ref:a.duo?(1+BODY_RESTITUTION)*172/(1/b.cl.mass+1/t.cl.mass):c.J,measuredClosing,
      tangent:sign*((owner.vy+owner.ky)*nx-(owner.vx+owner.kx)*ny),
      body:own,incoming,contactEpisodeId:id,rootAttackId};
    dispatch(owner,'contact',e,owner===b?t:b);
    if(own&&own.kind!=='body'&&own.signatureRoot){
      own.abilityId=own.signatureRoot.abilityId;own.normalized=true;
    }
  }
  episode(b,1,left,right);episode(t,-1,right,left);
  // Settle footwork after both contact candidates, even on body cooldown.
  if(b.sig.state.v314?.slipApply===a.tick)b.sig.adapter.kick(b,nx,ny,.15*impulse);
  if(t.sig.state.v314?.slipApply===a.tick)t.sig.adapter.kick(t,-nx,-ny,.15*impulse);
}

export function closeExpansion(a){
  for(const b of a.balls)if(b.sig.adapter){
    dispatch(b,'end');
    const s=b.sig;
    s.charged=false;s.queue.length=0;
    // A terminal frame still shows the winner's expression and permanent wings.
    if(s.state.v314&&!s.state.v314.guard&&!s.state.v314.phase)dispatch(b,'init');
    // Cancel a pending warning in the terminal snapshot. Keep releasedAt
    // so a consuming KO retains its actual release animation in replays.
    s.ultimateAt=s.castUntil=s.spentAt=undefined;
  }
}
