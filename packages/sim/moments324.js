import {MOMENTS324} from '../content/moments324.js';
import {attackName} from './attack-names.js';

// An arena is constructed once for a (run, match, attempt), with fresh ball
// objects for each player. No mutable state on the build, packet or replay.
const records=new WeakMap(), receipts=new WeakMap();
export const actualHit=event=>receipts.get(event);
export const actualDamage=event=>actualHit(event)?.amount??event.damage;

function ledger(b){
  let r=records.get(b);
  if(!r){
    r={first:b.classId==='sig_eclosion'?null:0,second:0,seen:new Set(),links:new Map()};
    records.set(b,r);
  }
  return r;
}

// Only retain primitive observations. Keeping a pending hit would also
// retain the arena through its source, target, projectile and adapter.
function once(r,key){
  if(key==null||r.seen.has(key))return false;
  r.seen.add(key);
  return true;
}
const hostile=(b,t)=>b&&t&&t!==b&&(!b.teamId||b.teamId!==t.teamId);
const pair=(root,target)=>JSON.stringify([root,target]);
const shatters=new Set(['ice-fracture','signature-shatter','signature-glacial-shatter','signature-winter-shatter']);
const shells=new Set(['siege-shell','siege-blast','siege-heavy','siege-barrage','siege-carpet']);
const lightning=new Set(['storm-lightning','storm-center','storm-surge']);

// These transitions have no public event. Observe the actual mutation site
// instead of inferring entries from sampled or interpolated replay frames.
export function observeFreeze(b,t){
  if(b?.sig&&b.classId==='frost'&&hostile(b,t))ledger(b).first++;
}
export function observePull(a,b,t,field){
  if(!b.sig||!hostile(b,t))return;
  const r=ledger(b),key=pair(field.id,t.id);
  if(!(r.links.get(key)>=a.tick-1))r.first++;
  r.links.set(key,a.tick);
}
const struckWalls=new WeakMap(), drones=new WeakSet();
export function observeDrone(h){drones.add(h);}
export function observeWallCollision(b,t,wall){
  if(!hostile(b,t))return;
  if(!struckWalls.has(wall))struckWalls.set(wall,new Set());
  const targets=struckWalls.get(wall);
  if(!targets.has(t.id)){targets.add(t.id);ledger(b).second++;}
}
export function observeCharge(b){ledger(b).first++;}
export function observeRecall(b,knifeId){
  const r=ledger(b);
  if(once(r,knifeId))r.first++;
}
export function observePlateLoss(b,count){
  if(b.sig&&count>0)ledger(b).first+=count;
}

// Every adapter receives the original event and, for hits, the paid amount
// after guard, caps and simultaneous overkill allocation. Skill cues never
// count as hits. A fresh attack root may contain several paid contacts.
function consume(b,r,e,h,damage){
  const {type,kind:k,rootAttackId:root,targetId:target,tick}=e;
  const skill=type==='skill',hit=type==='hit'&&damage>0;
  const link=()=>pair(root,target);
  switch(b.classId){
    case 'sig_pure_basic':
      if(hit&&k==='body'&&!h?.projectile){r.first++;r.second+=damage;}
      break;
    case 'sig_brawler':
      if(hit&&k==='brawler-fist'){r.first++;if(e.final&&once(r,root))r.second++;}
      break;
    case 'sig_one_punch':case 'mace':case 'sig_warlord':{
      const grab=b.classId==='sig_warlord';
      if(grab&&skill&&k==='grab-start')r.first++;
      if(hit&&k===(grab?'grab-release':b.classId==='mace'?'mace':'punch-contact')){
        if(!grab)r.first++;
        r.links.set(link(),tick);
      }
      if(hit&&k==='wallslam'&&e.wallContact&&e.impactOriginTick!=null&&
          r.links.get(link())===e.impactOriginTick&&r.links.delete(link()))r.second+=damage;
      break;
    }
    case 'cue_master':
      if(hit&&k==='hero-cue'&&h?.heroEntity?.id!=null&&h.heroEntity.owner===b){
        r.first++;if(e.cushions>0)r.second++;
      }
      break;
    case 'sig_dice':
      if(skill&&k==='dice311-roll'){r.first++;if(e.face===6&&!e.held&&!e.forced)r.second++;}
      break;
    case 'sig_rebound':
      // Count real bounces. Heat may be capped or earn two points at once.
      if(skill&&k==='heat-bounce'){r.streak=(r.streak??0)+1;r.first=Math.max(r.first,r.streak);}
      if(skill&&k==='heat-release'){r.second++;r.streak=0;}
      break;
    case 'sig_taichi':
      if(skill&&k==='taichi-store')r.first++;
      if(skill&&k==='taichi-release')r.release=root;
      if(hit&&k==='taichi-counter'&&r.release===root)r.second++;
      break;
    case 'sig_shooter':
      if(k==='scope-shot'){if(skill)r.first++;if(hit)r.second++;}
      break;
    case 'crimson':
      if(type==='wall'&&k==='bounce'&&!b.charge)r.first++;
      if(hit&&k==='blaze')r.second++;
      break;
    case 'sig_meteor':
      if(hit&&k==='meteor-front')r.first++;
      if(hit&&k==='meteor-tail')r.second+=damage;
      break;
    case 'sig_bomb_reborn':
      if(skill&&k==='bomb311-attach'&&once(r,root))r.first++;
      if(hit&&k==='bomb311-blast')r.second++;
      break;
    case 'seed':
      if(type==='field'&&k==='seed'&&once(r,e.objectId))r.first++;
      if(hit&&k==='bloom')r.second+=damage;
      break;
    case 'sig_sporearmor':
      if(skill&&k==='spore311-cloud'&&once(r,root))r.first++;
      if(hit&&k==='spore311-dot')r.second+=damage;
      break;
    case 'sig_daesong':
      if(hit&&k==='daesong-jab')r.first++;
      if(hit&&k==='daesong-heavy')r.second++;
      break;
    case 'crystal':
      if(type==='block'&&k==='crystal'&&e.blocked>0)r.first++;
      if(hit&&k==='shard')r.second++;
      break;
    case 'sig_mason':
      if(skill&&k==='mason311-installed')r.first++;
      break;
    case 'bolt':
      if(skill&&k==='dash')r.first++;
      if(hit&&k==='dash')r.second++;
      break;
    case 'sig_potential':
      if(hit&&k==='potential-discharge')r.second+=damage;
      break;
    case 'sig_polarity':
      if(skill&&k==='polarity-switch'&&e.absorbed>0)r.first++;
      if(hit&&k==='polarity-cross'&&b.sig.state.v314.form==='attack')r.second+=damage;
      break;
    case 'frost':
      if(hit&&shatters.has(k))r.second++;
      break;
    case 'sig_current':
      if(hit&&(k==='current311-out'||k==='current311-back')){
        r.first++;
        const key=pair(h?.wave?.streamId??root,target);
        if(k==='current311-out')r.links.set(key,root);
        else if(r.links.get(key)===root&&r.links.delete(key))r.second++;
      }
      break;
    case 'sig_paint':
      if(skill&&k==='paint-stamp')r.first++;
      if(hit&&k==='paint-print'&&e.reward317==='print')r.second++;
      break;
    case 'prism':
      if(type==='shot'&&k==='prism'&&once(r,root))r.first++;
      if(hit&&k==='prism')r.second++;
      break;
    case 'beam':
      if(skill&&k==='beam')r.first++;
      if(hit&&k==='beam')r.second+=damage;
      break;
    case 'blade':
      if(type==='shot'&&k==='crescent')r.first++;
      if(hit&&k==='crescent')r.second++;
      break;
    case 'summoner':
      if(hit&&k==='shadow'){r.first++;if(e.reward317==='chain')r.second++;}
      break;
    case 'sig_twin_shadow':
      if(skill&&k==='shadow-guard'&&e.blocked>0)r.first++;
      if(skill&&k==='shadow-fuse')r.second++;
      break;
    case 'sig_vampire':
      if(hit&&k==='fang-impact')r.first++;
      if(type==='heal'&&k==='vampire-heal'&&e.healing>0)r.second+=e.healing;
      break;
    case 'portal':
      if(skill&&k==='portal')r.first++;
      if(hit&&k==='portalstrike'&&e.reward317==='ambush')r.second++;
      break;
    case 'hourglass':
      if(type==='block'&&k==='hourglass'&&e.blocked>0)r.first++;
      if(hit&&k==='echo')r.second+=damage;
      break;
    case 'gravity':
      if(hit&&k==='collapse')r.second++;
      break;
    case 'scrap_mech':
      if(hit&&(k==='scrap_mech'||drones.has(h)))r.second+=damage;
      break;
    case 'sig_pendulum':
      if(skill&&k==='pendulum-max')r.first++;
      if(skill&&k==='pendulum-smash')r.links.set(link(),tick);
      if(hit&&(k==='body'||k==='pendulum311-apex')&&r.links.get(link())===tick&&r.links.delete(link()))r.second++;
      break;
    case 'sig_rail':
      if(skill&&k==='rail-slide'){r.first++;r.ride=root;}
      if(skill&&k==='rail-launch'&&r.ride===root)r.launch=root;
      if(hit&&k==='rail-ram'&&r.launch===root)r.second++;
      break;
    case 'sig_balloon':
      if(skill&&k==='balloon-contact'&&once(r,root))r.first++;
      if(hit&&k==='balloon-contact'&&r.seen.has(root)&&once(r,link()))r.second++;
      break;
    case 'sig_fencing':
      if(skill&&k==='fencing-touch'&&e.precise)r.links.set(link(),tick);
      if(hit&&k==='fencing-thrust'){r.first++;if(r.links.get(link())===tick)r.second++;}
      break;
    case 'sig_iai':
      if(hit&&k==='iai-cut')r.first++;
      if(hit&&k==='iai-flash')r.second++;
      break;
    case 'sig_angler':
      if(hit&&k==='angler-reel')r.second++;
      break;
    case 'gomu_pirate':
      if(hit&&k==='signature-piston')r.first++;
      if(type==='signature-cue'&&k==='snap-back')r.second++;
      break;
    case 'muhahan':
      if(type==='signature-cue'&&k==='gap-crack'&&once(r,e.objectId))r.first++;
      if(hit&&k==='signature-gap-release')r.second++;
      break;
    case 'sig_siege':
      if(skill&&k==='siege-shell')r.first++;
      if(skill&&k==='siege-launch')r.first+=e.count;
      if(hit&&shells.has(k))r.second++;
      break;
    case 'sig_golden_spin':
      if(skill&&k==='phi-complete')r.first++;
      if(hit&&k==='body'&&h?.phi)r.links.set(link(),tick);
      if(skill&&k==='phi-impact'&&r.links.get(link())===tick&&r.links.delete(link()))r.second++;
      break;
    case 'sig_daldong':
      if(skill&&k==='pantry-pick'){
        r.mask=(r.mask??0)|(e.mask&0x3fff);
        r.first=0;for(let m=r.mask;m;m&=m-1)r.first++;
      }
      if(skill&&k==='pantry-complete'&&e.count===14){r.first=14;r.complete=true;}
      if(hit&&r.complete)r.second+=damage;
      break;
    case 'sig_eclosion':
      if(skill&&k==='eclosion-open'&&r.first==null)r.first=tick/60;
      if(hit&&r.first!=null)r.second+=damage;
      break;
    case 'sig_slot':
      if(skill&&k==='slot-paid'){
        if(e.grade==='triple')r.first++;
        else if(e.grade==='jackpot')r.second++;
      }
      break;
    case 'sig_golden':
      if(skill&&k==='golden-shot')r.first++;
      if(skill&&k==='golden-goal')r.second++;
      break;
    case 'sig_judge':
      if(skill&&k==='judge-trial')r.first++;
      if(hit&&k==='judge-verdict')r.second++;
      break;
    case 'sig_stormcloud':
      if(skill&&k==='storm-closed')r.first++;
      if(hit&&(lightning.has(k)||k==='storm-after'&&root===b.sig.state.v323.cast?.r.id))r.second+=damage;
      break;
    case 'sig_blackfang':
      if(skill&&k==='fang-leap')r.first++;
      if(hit&&k==='fang-devour')r.second++;
      break;
    case 'sig_tagbomb':
      if(skill&&k==='tag-pass'&&e.fromId===b.id&&e.holderId!==b.id)r.first++;
      if(hit&&k==='tag-blast')r.second++;
      break;
    case 'sig_baseball':
      if(skill&&k==='baseball-swing'&&once(r,e.swingId)){
        if(e.result==='홈런')r.first++;
        if(e.struck)r.second++;
      }
      break;
  }
}

// The event sequence is strictly increasing at emit. Reading an old event,
// an extra snapshot or a second viewer can never repeat a payment.
export function observeMoment(a,e,h,amount){
  if(!a.sig||e.matchId!==a.id)return;
  const t=a.index.get(e.targetId);
  const pass=e.type==='skill'&&e.kind==='tag-pass';
  const b=a.index.get(pass?e.fromId:e.sourceId);
  if(e.type==='hit'&&h)receipts.set(e,{amount,bombId:h.bombId,bat323:h.bat323,
    stormAt:h.cast323?.at,phi:!!h.phi,channel:h.channel});
  if(!b||!Object.hasOwn(MOMENTS324,b.classId))return;
  const r=ledger(b);
  if(!Number.isInteger(e.seq)||e.seq<=(r.seq??0))return;
  r.seq=e.seq;
  if(pass&&(b.classId!=='sig_tagbomb'||!a.index.has(e.holderId)))return;
  if(e.type==='hit'){
    if(!(amount>0)||!hostile(b,t))return;
    // The KO receipt identifies the largest paid strike by this attacker.
    if(r.tick!==e.tick){r.tick=e.tick;r.lethal=[];}
    r.lethal.push({event:e,amount});
    if(e.reflected&&b.classId!=='crystal')return;
  }
  if(e.type==='ko'&&e.lethalAttackId&&r.tick===e.tick&&hostile(b,t)&&e.killedById===b.id){
    const strike=r.lethal.find(({event:v})=>v.targetId===t.id&&v.kind===e.lethalKind&&
      v.attackId===e.lethalAttackId);
    if(strike){
      // Base abilities can also accompany a normal contact. The receipt
      // identifies a body collision even when the skill itself never landed.
      const name=e.lethalKind==='body'?'몸체 충돌':attackName(strike.event,a.balls);
      const tag=e.lethalKind==='tag-blast';
      if(tag||name!=='기타 피해'){
        ledger(t).loss=tag?'폭탄을 들고 폭발':name+'에 탈락';
        r.scene=name+' · 상대 탈락';
      }
    }
  }
  consume(b,r,e,h,amount);
}

// Snapshot once into the existing per-match damage chart. Older reports
// without this field stay unchanged even after a player changes builds.
export function battleMoments(a,b){
  const spec=MOMENTS324[b.classId];
  if(!spec||!a.sig||!b.sig?.state||!a.done||!a.outcome?.winnerId||a.outcome.draw||a.index?.get(b.id)!==b)return;
  const r=ledger(b),stats=b.sig.state.v321?.stats;
  // These counters advance only when a live line is attached or bleeding
  // starts. No hook contact, animation or periodic DoT counts as a new one.
  const values=[b.classId==='sig_angler'?stats.hits:r.first,b.classId==='sig_bido'?stats.bleeds:r.second];
  const metrics=spec.metrics.map(({metricId},i)=>({metricId,value:values[i]}));
  let {loss,scene}=r;
  if(b.cause==='three-outs')loss='3아웃 탈락';
  if(b.cause==='self-bomb'||b.cause==='ally-bomb')loss='폭탄을 들고 폭발';
  if(b.elimination==='golden_out'||a.outcome.reason==='golden_goal'&&b.id!==a.outcome.winnerId)
    loss='세 번째 골로 탈락';
  if(b.goalEliminations)scene='세 번째 골 · 상대 탈락';
  if(a.outcome.reason==='golden_goal'&&b.id===a.outcome.winnerId)scene='세 번째 골 · 승리';
  return {classId:b.classId,metrics,...(loss?{loss}:{}),...(scene?{scene}:{})};
}
