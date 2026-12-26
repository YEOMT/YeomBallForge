import {foes321} from './five321.js';
import {deniesMotion} from './unstoppable-v393.js';
import {isMotionFrozen} from './hero-contracts.js';
import {untouchable} from './signature-grab39.js';
import {round} from './geometry313.js';

// Codes 1..7 follow the published precedence. 8 and 9 are supporting
// evidence only, never the cause of a sentence.
const alive=b=>b?.alive&&b.hp>0;
const dist=(b,t)=>Math.hypot(t.x-b.x,t.y-b.y);
function openCase(b,t){
  const distance=dist(b,t);
  return {id:t.id,codes:[],times:[],events:[],roots:new Set(),objects:new Set(),
    lastPlacement:-Infinity,entered:-Infinity,approach:distance>3*b.r,
    need:3,guilty:0,next:0,trialAt:0,speed:0,escape:0,gain:0,distance};
}
function bind(c,id,fn){
  const previous=c.s.eventTarget;
  c.s.eventTarget=c.a.index.get(id);
  try{return fn();}finally{c.s.eventTarget=previous;}
}
function eligible(c,d){
  return d&&c.tick>=d.next&&d.complete==null&&c.s.state.v321.trial?.id!==d.id;
}
function direct(h){
  return !h.wallContact&&!h.dot321&&!h.child321&&!h.reflected&&!h.projectile?.reflected&&
    !h.damageCopy&&h.channel!=='dot'&&!h.continuous321&&!h.reasonTags?.includes('dot')&&
    !h.field&&!h.projectile?.derived&&!h.projectile?.summon;
}
function finishCause(c,f,code){
  const q=f.cause;
  if(!q)return;
  const d=f.cases.get(q.id);
  if(eligible(c,d))d.events.push(code??q.code);
  f.cause=null;
}
function hurt(c,f,{h,amount}){
  const {b,tick}=c;
  const d=f.cases.get(h.source?.id);
  if(!d||!alive(h.source)||!(amount>0)||!direct(h))return;
  const tr=f.trial;
  if(tr?.id===d.id&&tick<=tr.end&&amount>=b.initialMaxHp*.05)tr.objection=true;
  const id=h.attackId;
  if(d.roots.has(id))return;
  d.roots.add(id);
  const kick=h.kick321??0;
  const body=h.channel==='body'||h.signatureBody&&!(h.signatureDirect>0);
  const force=body?(h.contactForce321??h.J_actual??0)/b.cl.mass:0;
  if(kick||force)finishCause(c,f);
  if(!eligible(c,d))return;
  const code=body?3:2;
  // A real impulse must have a plausible outgoing wall trajectory. Until
  // it resolves, this root has no second assault entry in the queue.
  const nx=h.nx,ny=h.ny;
  const toward=(b.vx+b.kx)*nx+(b.vy+b.ky)*ny;
  if((kick>0||force>=155)&&toward>=155){
    f.cause={id:d.id,code,at:tick,nx,ny};
  }else d.events.push(code);
}
function wall(c,f,e){
  const q=f.cause;
  if(!q)return;
  const valid=c.tick-q.at<=30&&!(c.b.forcedAt321>q.at)&&!(c.b.teleportedAt>=q.at)&&
    Math.max(e.nx*e.incomingX,e.ny*e.incomingY)>=155&&e.nx*q.nx+e.ny*q.ny>0;
  finishCause(c,f,valid?1:undefined);
}

// Sample the motor separately from drift. Entering the radius needs a
// new crossing, and a continuous run can raise only one event per kind.
function motion(c,d,t){
  const {b,tick,p,a}=c;
  const r=b.r,now=dist(b,t),change=now-d.distance;
  d.distance=now;
  const skipped=t.teleportedAt===tick||b.teleportedAt===tick||t.grip||b.grip||a.sig.grip39||
    isMotionFrozen(a,t)||isMotionFrozen(a,b)||t.correctedAt===tick;
  if(now>4*r)d.approach=true;
  else if(now<=3*r&&d.approach){
    d.approach=false;
    if(!skipped){
      if(tick-d.entered<=144+60*(p(12)==='a'))d.events.push(6);
      d.entered=tick;
    }
  }
  const independent=!skipped&&!t.kickPair&&t.forcedAt321!==tick&&!(t.sentence321?.until>=tick)&&
    !(d.bounce>=tick-1)&&Math.hypot(t.kx,t.ky)<=1&&!t.tether;
  const fast=independent&&Math.hypot(t.vx,t.vy)>=235*(p(6)==='a'?.88:1);
  if(fast){
    if(++d.speed===11)d.events.push(5);
  }else d.speed=0;
  const away=now?((t.x-b.x)*t.vx+(t.y-b.y)*t.vy)/now:0;
  if(independent&&change>0&&away>0){
    d.escape++;
    d.gain+=Math.min(change,away/60);
    if(!d.escaped&&d.escape>=42-18*(p(9)==='a')&&d.gain>=55){
      d.escaped=true;d.events.push(7);
    }
  }else {d.escaped=false;d.gain=d.escape=0;}
}
function cooldown(c){
  return Math.max(21,51-12*(c.p(3)==='a')-12*!!(c.zone()&&c.p(18)==='a')-9*(c.ult==='a'));
}
function caseReady(c,d){
  d.complete=c.tick;
  d.code=d.codes.at(-1);
}
function record(c,f,d){
  const {s,tick}=c,z=c.zone();
  if(d.need===4&&z!=='b'&&d.complete==null){
    d.need=3;
    if(d.codes.length===3){
      if(d.needsIncident){d.codes.shift();d.times.shift();}
      else caseReady(c,d);
    }
  }
  if(!eligible(c,d))return;
  for(const code of d.events.sort((a,b)=>a-b)){
    const seen=d.codes.indexOf(code);
    if(seen!==-1){
      if(s.focus!=='a'||d.repeated||tick-d.times[seen]<240)continue;
      d.repeated=true;f.stats.focus++;
    }
    const extra=z==='a'&&!d.enhanced&&tick-d.local<=66&&d.codes.length===1;
    if(extra){
      d.codes.push(9);d.times.push(tick);d.enhanced=true;
      f.stats.codes[9]++;
    }
    d.codes.push(code);d.times.push(tick);
    d.needsIncident=false;
    d.local=z==='a'?tick:-Infinity;
    d.next=tick+cooldown(c);
    if(z==='b'&&d.codes.length===3)d.need=4;
    if(d.codes.length===d.need)caseReady(c,d);
    f.stats.codes[code]++;
    if(z)f.stats.zone++;
    bind(c,d.id,()=>c.note('judge-evidence',{code,count:d.codes.length,need:d.need,extra}));
    return;
  }
}
function start(c,f,d){
  const {b,p,s,tick}=c,z=c.zone(),bonus=z&&p(18);
  const ult=c.ult==='a'?c.use():undefined;
  const strong=d.need===4;
  const duration=Math.max(24,48-3*(p(3)==='c')-6*(bonus==='c')-15*(ult==='a'));
  const stacked=s.focus==='b'?Math.min(2,d.guilty):0;
  if(stacked)f.stats.focus++;
  const factor=1+.12*(p(3)==='b')+.18*(p(15)==='b'&&!!d.streak)+.15*stacked+
    .20*(bonus==='b')+.65*strong-.15*(ult==='a');
  const push=.34*(1+.25*(p(12)==='b')+.25*strong);
  f.trial={id:d.id,code:d.code,start:tick,end:tick+duration,ult,factor,push,strong};
  f.shield=p(15)==='c'?.03*b.initialMaxHp:0;
  f.stats.trials++;f.stats.firstAt??=tick;
  if(ult)f.stats.ult++;
  c.note('judge-trial',{code:d.code,duration,strong});
}
function reset(d){
  d.codes.length=d.times.length=d.events.length=0;
  d.enhanced=d.repeated=d.needsIncident=false;
  d.complete=null;d.local=-Infinity;d.need=3;
}
function resolve(c,f,d,kind){
  const {tick,p,s}=c,tr=f.trial;
  f.result={id:d.id,code:tr.code,at:tick,kind,ult:tr.ult};
  f.trial=null;f.shield=0;
  d.streak=kind==='guilty';
  if(kind==='objection'){
    d.codes.pop();d.times.pop();
    if(s.focus==='c'&&d.codes.length){
      d.codes[d.codes.length-1]=8;
      f.stats.codes[8]++;f.stats.focus++;
    }
    d.needsIncident=true;
    d.next=tick+24;d.trialAt=tick+90-24*(p(12)==='c');
    d.complete=null;d.local=-Infinity;
    d.events.length=0;
    f.stats.objections++;
  }else{
    reset(d);
    d.next=tick+75-24*(p(15)==='a');
  }
  c.note('judge-'+kind,{code:tr.code,guilty:d.guilty,rootAttackId:tr.root?.id,
    ...(tr.ult?{abilityId:s.ultimate.id}:{})});
}
function verdict(c,f,d){
  const tr=f.trial,{t,s,skillUnit:U}=c;
  const amount=tr.factor*(.52*U+.08*t.initialMaxHp);
  const enhancement=1+.35*(c.p(6)==='b');
  tr.penalty=enhancement*U*([0,0,.20,.38,.22][tr.code]??0);
  const extra=c.ult==='b'?.45:c.ult==='c'&&d.guilty>=2&&!f.final?1.45:0;
  tr.root=c.root(amount+tr.penalty+extra*U);
  if(tr.ult)tr.root.abilityId=s.ultimate.id;
  tr.issued=true;
  c.hit(tr.root,'judge-verdict',amount,{target:t,push:tr.push*c.J,judgment321:tr});
}
function settle(c,f){
  const {b,tick}=c;
  if(f.cause&&(tick-f.cause.at>=30||b.teleportedAt>=f.cause.at||b.forcedAt321>f.cause.at||b.grip))
    finishCause(c,f);
  let next=null;
  for(const t of foes321(c)){
    const d=f.cases.get(t.id);
    motion(c,d,t);
    record(c,f,d);
    d.events.length=0;
    if(d.complete!=null&&d.trialAt<=tick&&(!next||d.complete<next.complete))next=d;
  }
  const tr=f.trial;
  if(tr){
    const d=f.cases.get(tr.id);
    if(!alive(c.a.index.get(tr.id))){f.trial=null;f.shield=0;return;}
    if(tr.objection)bind(c,d.id,()=>resolve(c,f,d,'objection'));
    else if(tick>=tr.end)bind(c,d.id,()=>verdict(c,f,d));
    return;
  }
  if(next&&!b.grip&&!c.a.sig.grip39&&!isMotionFrozen(c.a,b))bind(c,next.id,()=>start(c,f,next));
}
function limitMotor(c,ticks,factor){
  const {b,t,tick}=c;
  if(!alive(t)||deniesMotion(c.a,t,b,'sentence')||t.kickPair)return;
  const old=t.sentence321;
  if(old?.until>=tick){
    if(old.judge===b&&old.start!==tick)return;
    if(old.factor<=factor)return;
    ticks=Math.min(ticks,old.until-tick);
  }
  t.sentence321={judge:b,start:tick,until:tick+ticks,factor};
}
function penalty(c,f,d){
  const {s,t,b,p,tick,skillUnit:U}=c,tr=f.trial,root=tr.root;
  if(!tr.paid){resolve(c,f,d,'blocked');return;}
  d.guilty++;f.stats.guilty++;f.stats.firstVerdictAt??=tick;
  if(d.guilty===3)f.stats.third++;
  const prison=c.ult==='b';
  if(prison||c.ult==='c'&&d.guilty>=3&&!f.final){
    tr.ult=c.use();
    if(tr.ult)f.stats.ult++;
  }
  if(tr.code===1){
    const healing=Math.max(0,Math.min(b.maxHp-b.hp,b.initialMaxHp*(p(9)==='b'?.06:.04)));
    if(healing){
      b.hp+=healing;
      c.m.emit(c.a,'heal','judge-reparation',b,b,b.x,b.y,{healing,rootAttackId:root.id,abilityId:root.abilityId});
    }
  }
  if(alive(t)){
    if(tr.code===2&&!t.disarm321)t.disarm321={judge:b,until:tick+120,root,amount:tr.penalty};
    if(tr.code===3||tr.code===4)c.hit(root,'judge-penalty',tr.penalty,{target:t,child321:true});
    if(tr.code===6)c.kick(t,tr.nx,tr.ny,.45*c.J);
    if(tr.ult==='b'){
      limitMotor(c,42,.25);
      f.prison={id:t.id,end:tick+42,root};
    }else if(tr.code===4)limitMotor(c,36,.88);
    else if(tr.code===5)limitMotor(c,54,.75);
    else if(tr.code===7)limitMotor(c,27,.35);
    if(tr.ult==='c')c.hit(root,'judge-final',1.45*U,{target:t,child321:true,push:.55*c.J,abilityId:s.ultimate.id});
  }
  if(tr.ult==='c')f.final=true;
  resolve(c,f,d,'guilty');
}
function expire(c,f){
  const prison=f.prison;
  if(prison&&c.tick>=prison.end){
    const target=c.a.index.get(prison.id);
    if(alive(target))c.hit(prison.root,'judge-prison',.45*c.skillUnit,{target,child321:true,abilityId:c.s.ultimate.id});
    f.prison=null;
  }
  for(const target of foes321(c)){
    const q=target.disarm321;
    if(q?.judge===c.b&&c.tick>=q.until){
      delete target.disarm321;
      c.hit(q.root,'judge-fine',q.amount,{target,child321:true});
    }
  }
}
export function judge321(c,phase,e){
  const {b,s,tick}=c;
  if(phase==='init'){
    s.state.v321={cases:new Map((c.a.duo?b.foes:[c.t]).map(t=>[t.id,openCase(b,t)])),shield:0,
      stats:{codes:Array(10).fill(0),trials:0,objections:0,guilty:0,third:0,focus:0,zone:0,ult:0}};
    return;
  }
  const f=s.state.v321;
  if(phase==='wall')wall(c,f,e);
  if(phase==='enemy-wall'){
    const d=f.cases.get(c.t.id);
    if(d)d.bounce=tick;
  }
  if(phase==='hurt')hurt(c,f,e);
  if(phase==='hit'&&e.h.judgment321){
    const tr=e.h.judgment321;
    tr.paid=true;tr.nx=e.h.nx;tr.ny=e.h.ny;
  }
  if(phase==='step')expire(c,f);
  if(phase==='settle321')settle(c,f);
  if(phase==='sentence321'&&f.trial?.issued){
    const d=f.cases.get(f.trial.id);
    bind(c,d.id,()=>penalty(c,f,d));
  }
  if(phase==='detach'){
    f.cases.delete(e.id);
    if(f.cause?.id===e.id)f.cause=null;
    if(f.trial?.id===e.id){f.trial=null;f.shield=0;}
    if(f.prison?.id===e.id)f.prison=null;
  }
  if(phase==='end'){
    f.cause=f.trial=f.prison=null;f.shield=0;
    for(const t of c.a.balls){
      if(t.disarm321?.judge===b)delete t.disarm321;
      if(t.sentence321?.judge===b)delete t.sentence321;
    }
    for(const d of f.cases.values())reset(d);
  }
}
export function judgeView321(c){
  const f=c.s.state.v321,tr=f.trial,r=f.result,q=f.prison;
  return {cases:[...f.cases.values()].map(d=>({id:d.id,codes:[...d.codes],need:d.need,guilty:d.guilty})),
    shield:round(f.shield),
    ...(tr?{trial:{id:tr.id,start:tr.start,end:tr.end,code:tr.code,ult:tr.ult}}:{}),
    ...(r&&c.tick-r.at<48?{result:{...r}}:{}),
    ...(q?{prison:{id:q.id,end:q.end}}:{})};
}
