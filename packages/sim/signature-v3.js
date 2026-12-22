import {progress318} from '../content/specialization318.js';
import {phiView} from './phi3132.js';
import {signatureReady} from '../content/signature-build.js';
import {activeSignature,signatureName,SIGNATURE_RULESET,SIGNATURE_META,SIGNATURE_CLASSES} from '../content/signature-v3.js';
import {runAugment} from './signature-augments.js';
import {makeContext,advanceSignatures,rememberLink} from './signature-primitives.js';
import {updateZones,runDomain,closeDomain} from './signature-domains.js';
import {runFinisher} from './signature-finishers.js';
import {hiddenBase,runHiddenBase} from './signature-hidden.js';
import {signatureDamageScale} from '../content/signature-stats.js';

export function configureSignature(a,builds){
  if(!builds.some(b=>b.rulesetId===SIGNATURE_RULESET))return;
  if(builds.length>2&&!a.duo||!builds.every(b=>b.rulesetId===SIGNATURE_RULESET))throw Error('혼합 규칙 대전 불가');
  Object.assign(a,SIGNATURE_META);
  a.sig={objects:[],serial:0};
  for(const [i,b] of a.balls.entries()){
    const build=builds[i];
    const {picks,domain}=activeSignature(build);
    if((build.prestige===3?!signatureReady(build):build.finalBulkPick!=null)||
      ![0,1,2,3].includes(build.prestige??0)||(build.prestige&&b.level!==19)||
      (b.level>0&&!Object.hasOwn(SIGNATURE_CLASSES,build.classId))||
      (b.level===0&&b.classId!=='basic')||build.pendingChoice||
      (build.abilityRevision!=null&&build.abilityRevision!==SIGNATURE_META.abilityRevision))
      throw Error('미완성 시그니처 빌드');
    b.ballName=signatureName(b.classId,b.level);
    const nearest=a.duo?b.foes.reduce((left,right)=>Math.hypot(left.x-b.x,left.y-b.y)<=Math.hypot(right.x-b.x,right.y-b.y)?left:right):a.balls[1-i];
    const {focus}=progress318(build.augmentPicks,b.level+1);
    b.sig={focus,enemy:nearest,base:hiddenBase(b.classId),picks:picks.filter(p=>p.level<20),domain,ultimate:picks.find(p=>p.level===20),
      public:{...(build.prestige===3?{finalBulkPick:build.finalBulkPick}:{}),picks:picks.map(p=>p.id),domainId:domain?.id,ultimateId:picks.find(p=>p.level===20)?.id,
        awakeningPick:domain?.direction,augmentPicks:Object.fromEntries(picks.map(p=>[p.level,p.direction]))},
      damageScale:signatureDamageScale(b.level,b.prestige),
      state:{},queue:[],history:[],wounds:[],links:[],field:{},status:domain?'charging':'locked',zone:null,
      guard:0,guardUntil:0,absorbed:0,healed:0,left:b.domainState.side==='left'};
    // Keep the public selection IDs for skins/replays, never arm a passive.
    if(b.classId==='sig_pure_basic'||b.classId==='sig_rebound')Object.assign(b.sig,{picks:[],domain:null,ultimate:null,status:'passive'});
  }
}

// Consume settled contacts at the next step, outside applyDamage. A spawned
// child can deal damage, but never trigger another augment or reflection.
export function signatureSignal(a,e,owner,target){
  if(e.abilityId||e.kind?.startsWith('signature-'))return;
  if(e.procDepth>0&&e.kind!=='wallslam')return;
  function send(b,kind,other){
    if(!b?.sig||b.sig.queue.length>=24)return;
    b.sig.queue.push({kind,...(a.duo&&other?{otherId:other.id}:{}),tick:e.tick,attack:e.type==='block'?'block':e.kind,
      x:e.x,y:e.y,nx:e.nx??0,ny:e.ny??0,damage:e.damage,rootAttackId:e.rootAttackId,
      endX:e.endX??e.x2,endY:e.endY??e.y2,fromX:e.fromX,fromY:e.fromY,wallX:e.wallX,wallY:e.wallY});
  }
  if(e.type==='hit'&&e.damage>0){
    send(owner,'hit',target);send(target,'hurt',owner);
    if(e.kind==='wallslam')send(owner,'slam',target);
  }else if(e.type==='wall'){send(owner,'wall');if(a.duo){for(const b of owner.foes)if(b.alive&&b.sig.enemy===owner)send(b,'enemy-wall',owner);}else send(owner?.sig?.enemy,'enemy-wall');}
  else if(e.type==='block')send(owner,'hurt',target);
  else if(e.type==='skill')send(owner,'skill');
}
export function signatureStep(a,m){
  if(!a.expansion)updateZones(a,m);
  for(const b of a.balls){
    const s=b.sig;
    if(!b.alive||s.adapter||s.status==='passive'){s.queue.length=0;continue;}
    if(!s.enemy?.alive)continue;
    if(s.guardUntil<=a.tick&&s.guard){s.guard=0;s.guards=[];}
    if(a.tick%10===1){
      if(s.history.length===16)s.history.shift();
      s.history.push({x:b.x,y:b.y,vx:b.vx,vy:b.vy});
    }
    const ctx=makeContext(a,b,s.enemy,m);
    const events=s.queue;s.queue=[];
    events.push({kind:'tick',tick:a.tick});
    for(const e of events){
      if(e.kind==='hurt'&&e.damage){
        s.wounds.push(e);if(s.wounds.length>6)s.wounds.shift();
      }
      if(e.kind==='hit'||e.kind==='skill')s.lastAttack=e;
    }
    if(s.ultimate)runFinisher(ctx.select(s.ultimate),s.ultimate,s,events);
    if(s.zone)runDomain(ctx.select(s.domain),s.domain,s,events);
    if(s.base)runHiddenBase(ctx.select(s.base),events);
    for(const event of events){
      const actor=event.otherId!=null?a.index.get(event.otherId):null;
      if(actor&&(!actor.alive||actor.teamId===b.teamId))continue;
      const ctxForEvent=actor&&actor!==s.enemy?makeContext(a,b,actor,m):ctx;
      for(const pick of s.picks){
        if(pick.level===18&&!s.zone)continue;
        if(runAugment(ctxForEvent.select(pick),pick,event)){
          if(event.kind==='landfall-warning')continue;
          const chain=rememberLink(ctxForEvent,pick);
          ctxForEvent.note('signature','augment',{trigger:event.kind,parentAttackId:event.rootAttackId,chain,
            domainId:pick.level===18?s.zone.id:undefined});
        }
      }
    }
  }
  advanceSignatures(a,m);
}
export function signatureSnapshot(b){
  const s=b.sig,r=s.state.rail39;
  return {...s.public,status:s.status,
    ...(b.classId==='mace'&&b.state.wallCharge?{walls:b.state.wallCharge}:{}),
    ...(s.state.compression?{compression:s.state.compression}:{}),
    ...(s.state.spectrumMask!=null?{spectrumMask:s.state.spectrumMask,white:s.state.white}:{}),
    ...(s.state.clock?.view?{rewind:{...s.state.clock.view}}:{}),
    ...(s.adapter&&s.ultimate?{charged:!!s.charged}:{}),
    ...(r?.sliding?{railNormal:[r.nx,r.ny],railTangent:[r.tx,r.ty],railUntil:r.until,railProgress:r.covered/r.goal,railRoot:r.root.id,
      ...(r.direction?{railWarning:{...r.direction}}:{})}:{}),
    ...(s.state.stored?.q!=null?{storedQi:s.state.stored.q,storedUntil:s.state.stored.until,spin:s.state.stored.spin}:{}),
    ...(s.state.fangBase?{frenzy:b.hp<b.maxHp*.4,fangAim:s.state.fangAim??undefined}:{}),
    ...(s.state.steel?{phi:phiView(s.state.phi),spinCharge:s.state.spinCharge,spinAim:s.state.spinAim??undefined}:{}),
    ...(s.state.readyAt!=null?{readyAt:s.state.readyAt}:{}),
    ...(s.state.grabUntil!=null?{grabUntil:s.state.grabUntil}:{}),zone:s.zone?{...s.zone}:null,
    shield:Math.round(s.guard*10)/10,ultimateAt:s.ultimateAt,castUntil:s.castUntil,releasedAt:s.releasedAt};
}
export function finishSignatures(a,m){
  for(const b of a.balls)closeDomain(a,b,m,'match-ended');
  a.sig.objects=[];
}
