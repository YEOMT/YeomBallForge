import {lastPickById} from '../content/last-pick.js';
import {COMBAT} from '../content/classes.js';
import {mergeArmor} from './unstoppable-v393.js';

// The server places the selected ID on a frozen finals build. Never copy
// combat counters from that build. A new arena always starts a fresh charge.
export function selectedPick(b) {
  const id=b.lastPickId;
  if(id==null)return {};
  if(!lastPickById(id))throw new RangeError('결선 한 수를 확인하세요.');
  return {lastPickId:id};
}

export function applyPickStats(b){
  switch(b.lastPickId){
    case 'glass': b.maxHp*=.85; break;
    case 'giant': b.maxHp*=1.12; b.lastPickSpeed=.88; break;
    case 'accelerate': b.lastPickStacks=0; break;
  }
  b.initialMaxHp=b.hp=b.maxHp;
  if(b.lastPickSpeed){
    b.cl.speed*=b.lastPickSpeed;
    b.vx*=b.lastPickSpeed;
    b.vy*=b.lastPickSpeed;
  }
}

// One real impact can touch both axes at a corner. The caller has already
// excluded teleport corrections, aliases and non-hit shadow passes.
export function accelerateOnBounce(b){
  if(b.lastPickStacks>=8)return;
  const before=b.lastPickSpeed??1;
  b.lastPickSpeed=1+.03*(++b.lastPickStacks);
  b.cl.speed*=b.lastPickSpeed/before;
}

export function pickDamage(a,h){
  const {source:b,target:t}=h;
  if(!b?.lastPickId||b===t||h.kind==='pressure')return 1;
  // Damage copied from a settled hit already carries its original bonuses.
  const share=h.damageCopy?h.freshShare??0:1;
  let extra=0;
  switch(b.lastPickId){
    case 'glass': extra=.25; break;
    case 'berserk': extra=.30*Math.max(0,Math.min(1,1-b.stepStartHpRatio));break;
    case 'opener': if(a.tick<=4*COMBAT.hz)extra=.30;break;
    case 'late': if(a.tick>15*COMBAT.hz)extra=.20;break;
    case 'execute': if(t.hp<=.20*t.maxHp)extra=.25;break;
  }
  return 1+extra*share;
}

export function pickImpulse(b,source){
  if(b.lastPickId!=='fortress'||!source||source===b||(b.teamId&&source.teamId===b.teamId))return 1;
  return .60;
}

export function triggerResistance(a,b){
  if(b.lastPickUsed||b.hp<=0||b.hp>b.maxHp*.20)return;
  b.lastPickUsed=true;
  b.lastPickUntil=a.tick+2*COMBAT.hz;
  mergeArmor(a,b,'last-stand',a.id+':last-stand:'+b.id,2*COMBAT.hz);
}

// All simultaneous hits share the same budget. Reserve the last point before
// any attack, lifesteal or medal records damage. Never heal fractional HP.
// Goal eliminations, three outs and friendly/self risk bypass this path.
export function reserveLastHp(a,b,hits,total,emit){
  if(b.lastPickUsed||b.hp<=0||total<b.hp||b.threeOuts323)return total;
  if(hits.some(h=>h.value>0&&(!h.source||h.source===b||h.kind==='pressure'||
      (b.teamId&&h.source.teamId===b.teamId))))return total;
  b.lastPickUsed=true;
  emit(a,'last-pick','survive',b,null,b.x,b.y,{procDepth:1});
  return Math.max(0,b.hp-1);
}

export function pickView(a,b){
  const id=b.lastPickId;
  let active=true;
  switch(id){
    case 'opener':active=a.tick<=4*COMBAT.hz;break;
    case 'late':active=a.tick>15*COMBAT.hz;break;
    case 'survive':active=!b.lastPickUsed;break;
    case 'last-stand':active=a.tick<b.lastPickUntil;break;
    case 'accelerate':active=b.lastPickStacks>0;break;
    case 'berserk':active=b.hp<b.maxHp;break;
    case 'execute':active=(b.foes??[b.sig.enemy]).some(t=>t?.alive&&t.hp>0&&t.hp<=t.maxHp*.20);break;
  }
  return {lastPickId:id,lastPickActive:!!(b.alive&&active),
    ...(id==='accelerate'?{lastPickStacks:b.lastPickStacks}:{}),
    ...(b.lastPickUsed?{lastPickUsed:true}:{})};
}
