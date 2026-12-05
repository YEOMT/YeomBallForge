import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,primeEvolutionDemo} from '../packages/sim/arena.js';
import {HERO_IDS,HEROES} from '../packages/content/heroes.js';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {compatibleTraits} from '../packages/content/traits.js';
import {prepareSignatureFixture} from './domain-fixtures.js';

// Prepared legal T10 scenes isolate a particular mechanical event. They do not
// pretend that a naturally moving duel has the same hit rate or damage output.
const close=(actual,expected,label='value')=>assert.ok(Math.abs(actual-expected)<1e-6,`${label}: ${actual} != ${expected}`);
const form=(id,extra={},tier=10)=>{const f=BALL_CATALOG.find(x=>x.classId===id&&x.tier===(id==='basic'?19:tier));return {...f,ballId:f.id,id:'hero',...extra};};
const pose=(b,x,y,vx=0,vy=0)=>Object.assign(b,{x,y,px:x,py:y,vx,vy,kx:0,ky:0,heading:Math.atan2(vy,vx)});
function scene(id,traitId=null,tier=10){
  const a=createArena([form(id,{traitId},tier),form('basic',{id:'target'})],{seed:23084});
  const [b,q]=a.balls;pose(b,80,100);pose(q,240,170);b.next=q.next=99999;b.hero.next=99999;q.cl.speed=0;
  const records=[];const push=a.pending.push.bind(a.pending);a.pending.push=(...hits)=>{records.push(...hits.map(h=>({h,originalPower:h.power})));return push(...hits);};
  return {a,b,q,records};
}
const step=(s,n=1)=>{for(let i=0;i<n&&!s.a.done;i++)stepArena(s.a);return s;};
function quiet(s){const {a,b,q}=s;b.hero.next=99999;b.hero.phase='idle';b.hero.until=0;b.hero.wallReady=false;b.cl.speed=0;pose(b,80,100);pose(q,240,170);a.objects.length=0;return s;}
function incoming(s,options={}){const {a,b,q}=s;const h={source:q,target:b,kind:'trait-fixture',power:1,nx:-1,ny:0,x:b.x,y:b.y,push:100,attackId:'incoming/'+a.serial++,...options};a.pending.push(h);step(s);return h;}
function primaryFixture(s,{armed=false}={}){
  const {a,b,q}=s,id=b.classId;quiet(s);pose(q,125,100);b.hero.aim=0;b.hero.root=`${id}/primary/${a.serial++}`;b.hero.next=a.tick+1;
  // First reserve a real proxy/spawn through the same admission path as combat.
  step(s,3);pose(b,80,100);pose(q,125,100);b.hero.aim=0;b.cl.speed=0;b.hero.baseSpeed=0;
  if(armed)b.tactic.readyUntil=a.tick+360;
  const start=s.records.length;
  const expire=()=>{b.hero.until=a.tick+1;b.hero.next=99999;};
  switch(id){
    case 'ember_pact':b.hero.phase='contract';b.hero.until=a.tick+40;pose(q,80+Math.cos(.4)*41,100+Math.sin(.4)*41);break;
    case 'tai_chi':case 'sand_regent':b.hero.phase='windup';expire();b.hero.resource=id==='sand_regent'?3:0;break;
    case 'one_punch':b.hero.phase='fist-warning';expire();break;
    case 'duel_guard':b.hero.phase='guard';b.hero.parried=false;expire();break;
    case 'burrower':b.hero.phase='burrow';expire();pose(q,115,100);break;
    case 'flash_draw':case 'wall_runner':case 'balloon_brawler':b.hero.phase=id==='flash_draw'?'draw':id==='wall_runner'?'jump':'air-dash';b.hero.until=a.tick+20;b.hero.dashHits=new Set();pose(q,111,100);break;
    case 'symbiote':b.hero.phase='tentacle';b.hero.side=0;b.hero.aim=.5;b.hero.until=a.tick+30;pose(q,128,100);break;
    case 'scrap_mech':b.hero.resource=2;b.angle=-(b.cl.spin||.032);pose(q,80+b.cl.orbit,100);break;
    case 'crescent_reaper':b.hero.phase='reap';b.hero.until=a.tick+40;b.angle=-(b.cl.spin||.032);pose(q,80+b.cl.orbit,100);break;
    case 'volt_yoyo':b.hero.phase='extend';b.hero.until=a.tick+25;b.hero.tipHits=new Map();b.hero.marks.clear();pose(q,116,100);break;
    case 'gulper':b.hero.phase='spit-warning';expire();break;
    case 'domino_builder':b.hero.phase='windup';expire();break;
    case 'magnet_lord':b.hero.metalAt=a.tick+1;break;
    case 'chronarch':b.hero.needleAt=a.tick+1;break;
  }
  for(let n=0;n<160;n++){
    for(const o of a.objects.filter(o=>o.owner===b)){
      if(o.kind==='hero-bomb'){o.phase='armed';o.armAt=0;o.launchAt=0;o.fuseAt=a.tick+1;o.x=q.x-20;o.y=q.y;o.vx=o.vy=0;}
      else if(o.kind==='hero-powder'){o.ignited=true;o.x=q.x;o.y=q.y;}
      else if(o.kind==='hero-bubble'){o.expires=a.tick+1;o.x=q.x-20;o.y=q.y;o.vx=o.vy=0;}
      else if(['hero-ice','hero-cue'].includes(o.kind)){o.x=q.x-20;o.y=q.y;o.vx=220;o.vy=0;}
      else if(o.kind==='hero-space-barrier'){o.releaseAt=a.tick+1;}
      else if(o.kind==='hero-room-zone'){o.readyAt=a.tick+1;}
      else if(o.kind==='hero-spring'){o.x=q.x;o.y=q.y;}
      else if(o.kind==='hero-anvil'){o.x=q.x;o.y=q.y;o.readyAt=a.tick+1;}
      else if(o.kind==='hero-turret'){o.fireAt=a.tick+1;}
      else if(o.kind==='hero-puppet'){o.x=q.x-22;o.y=q.y;}
      else if(o.kind!=='hero-time-field'&&!o.field){o.x=q.x-18;o.y=q.y;o.vx=250;o.vy=0;}
    }
    step(s);
    const found=s.records.slice(start).find(r=>r.h.source===b&&r.h.target===q&&r.h.heroPrimary&&r.h.value>0&&!(id==='trickster'&&r.h.kind==='hero-spring'));
    if(found)return {...s,...found};
  }
  assert.fail(`${id}: prepared real primary never hit`);
}
function excludedHit(s,extra={}){
  quiet(s);const {a,b,q}=s;const h={source:b,target:q,kind:'residualheat',power:.1,nx:1,ny:0,x:q.x,y:q.y,attackId:'excluded/'+a.serial++,heroPrimary:false,...extra};
  a.pending.push(h);step(s);return h;
}
function wall(s){const {a,b}=s;pose(b,b.r+.1,100,-200,0);b.cl.speed=200;b.hero.wallReady=false;step(s);assert.ok(a.events.some(e=>e.type==='wall'&&e.tick===a.tick));pose(b,80,100);b.cl.speed=0;}

function stability(id){
  const base=scene(id),trait=scene(id,'stability');
  for(const s of [base,trait]){pose(s.b,80,100,s.b.cl.speed,0);step(s);}
  close((trait.b.x-80)/(base.b.x-80),.94,'movement cost');
  for(const s of [base,trait]){quiet(s);incoming(s,{reactive:true});}
  close(trait.b.kx/base.b.kx,.65,'actual incoming impulse benefit');
  const old=[base.b.kx,trait.b.kx];step(base);step(trait);close(base.b.kx/old[0],.955);close(trait.b.kx/old[1],.90);
  close(trait.b.hp,base.b.hp,'stability must not mitigate HP damage');
  const self=scene(id,'stability');quiet(self);const hp=self.b.hp;incoming(self,{source:self.b,target:self.b,heroSelf:true,push:0});assert.ok(self.b.hp<hp);close(self.b.maxHp,base.b.maxHp,'no body HP benefit');
}
function charged(id,traitId){
  const base=primaryFixture(scene(id)),plain=primaryFixture(scene(id,traitId)),ready=scene(id,traitId);
  const factor=traitId==='wall_charge'?.94:.95,bonus=traitId==='wall_charge'?1.35:1.3;
  close(plain.h.power/base.h.power,factor,'primary damage cost');
  if(traitId==='wall_charge'){
    quiet(ready);wall(ready);step(ready,12);wall(ready);step(ready,12);wall(ready);assert.ok(ready.b.tactic.readyUntil>=ready.a.tick,'three owner reflections charge');
    const n=ready.b.tactic.count;for(let i=0;i<6;i++){pose(ready.b,ready.b.r,100,0,0);step(ready);}assert.equal(ready.b.tactic.count,n,'resting against wall is not a bounce');
  }else{
    // Replay the captured real primary into the damage resolver with three
    // distinct action roots, isolating count semantics from target movement.
    quiet(ready);for(let i=0;i<3;i++){const h={...plain.h,source:ready.b,target:ready.q,power:base.originalPower,attackId:`direct/${i}`,heroBudgetIds:[],heroAttackReservation:undefined,heroReserved:undefined};ready.a.pending.push(h);step(ready);}
    assert.ok(ready.b.tactic.readyUntil>=ready.a.tick,'three actual primary damage events charge');
  }
  const before=ready.b.tactic.readyUntil;excludedHit(ready);assert.equal(ready.b.tactic.readyUntil,before,'DOT cannot consume readiness');
  excludedHit(ready,{kind:'reflected-fixture',projectile:{reflected:1}});assert.equal(ready.b.tactic.readyUntil,before,'reflected damage cannot consume readiness');
  const powered=primaryFixture(ready,{armed:true});close(powered.h.power/base.h.power,factor*bonus,'next eligible primary benefit');
  assert.ok(powered.b.tactic.readyUntil<powered.a.tick,'consumed once');
  if(traitId==='impact_rhythm'){const s=scene(id,traitId);excludedHit(s,{kind:'summon-fixture',summon:true});assert.equal(s.b.tactic.count,0);}
}
function residual(id){
  const base=primaryFixture(scene(id)),heat=primaryFixture(scene(id,'residual_heat'));
  close(heat.h.power/base.h.power,.94,'direct cost');const dot=heat.q.dots.get('traitheat/'+heat.b.id);assert.ok(dot,'actual own flame schedules heat');
  const start=heat.a.tick;quiet(heat);const hp=heat.q.hp;step(heat,61);const events=heat.a.events.filter(e=>e.type==='hit'&&e.kind==='residualheat'&&e.tick>start);assert.equal(events.length,2,'two heat ticks');assert.ok(heat.q.hp<hp);assert.equal(heat.q.dots.size,0,'heat does not refresh itself');
  const s=scene(id,'residual_heat');excludedHit(s,{kind:heat.h.kind,heroSelf:true,source:s.b,target:s.b});assert.equal(s.b.dots.size,0);excludedHit(s,{kind:heat.h.kind,projectile:{reflected:1}});assert.equal(s.q.dots.size,0);
}
function reinforced(id){
  const base=primaryFixture(scene(id)),parts=primaryFixture(scene(id,'reinforced_parts'));
  close(parts.h.power/base.h.power,.94,'real primary damage cost');close(parts.b.maxHp,base.b.maxHp,'body HP excluded');
  const obtain=s=>{quiet(s);s.b.hero.next=s.a.tick+1;step(s,3);return id==='symbiote'?s.b.hero.parts[0]:s.a.objects.find(o=>o.owner===s.b&&o.maxHp>0);};
  const a=obtain(base),b=obtain(parts);assert.ok(a&&b,'actual spawned destructible part');close(b.maxHp/a.maxHp,1.3,'spawned part durability benefit');
  const oldHp=parts.b.hp;excludedHit(parts,{source:null,target:parts.b,kind:'pressure',power:3});close(parts.b.hp,oldHp-3,'environment still damages body');
}
function reach(id){
  const base=scene(id),long=scene(id,'long_reach');
  for(const s of [base,long]){quiet(s);step(s,2);s.b.hero.resource=2;s.b.hero.phase=id==='crescent_reaper'?'reap':'idle';s.b.hero.until=s.a.tick+60;s.b.angle=0;step(s);}
  const p=s=>s.a.heroProxies.find(p=>p.owner===s.b&&p.active);assert.ok(p(base)&&p(long));close(Math.hypot(p(long).x-long.b.x,p(long).y-long.b.y)/Math.hypot(p(base).x-base.b.x,p(base).y-base.b.y),1.2,'actual collider reach');close(long.b.angle/base.b.angle,.82,'actual rotation cost');
  const targetDistance=base.b.cl.orbit+base.q.r+7+2;
  for(const s of [base,long]){s.b.angle=-(s.b.cl.spin||.032);pose(s.q,s.b.x+targetDistance,s.b.y);s.b.hero.marks.clear();step(s);}
  assert.equal(base.q.hp,base.q.maxHp);assert.ok(long.q.hp<long.q.maxHp,'larger collider reaches otherwise missed target');
  const folded=scene(id,'long_reach');quiet(folded);step(folded,2);folded.b.hero.resource=3;folded.b.hero.phase='idle';pose(folded.q,120,100);step(folded);assert.equal(folded.q.hp,folded.q.maxHp,'folded weapon does not deal fake direct hit');
}

function until(s,predicate,max=360){for(let i=0;i<max;i++){if(predicate(s))return;step(s);}assert.fail(`${s.b.classId}: awaited real phase/entity never appeared`);}
function returning(id){
  const base=primaryFixture(scene(id)),quick=primaryFixture(scene(id,'quick_return'));
  close(quick.h.power/base.h.power,.85,'actual flying weapon damage cost');
  const waits=[];
  for(const s of [base,quick]){
    pose(s.q,240,170);s.b.hero.next=99999;
    if(id==='volt_yoyo'){s.b.hero.phase='retract';s.b.hero.until=s.a.tick+1;}
    else {const o=s.a.objects.find(o=>o.owner===s.b&&o.kind===(id==='photon_disc'?'hero-disc':'hero-puppet'));assert.ok(o);o.returning=true;o.x=s.b.x+15;o.y=s.b.y;o.expires=s.a.tick+100;}
    const start=s.a.seq;step(s);assert.ok(s.a.events.some(e=>e.seq>start&&e.type==='return-complete'),'physical arrival emits return');waits.push(s.b.hero.next-s.a.tick);
  }
  assert.equal(waits[1],Math.round(waits[0]*.65),'actual next preparation benefit');
  const miss=scene(id,'quick_return');quiet(miss);miss.b.hero.next=1;
  if(id==='volt_yoyo'){
    until(miss,s=>s.b.hero.phase==='extend');miss.b.hero.phase='idle';miss.b.hero.next=99999;step(miss,100);assert.ok(!miss.a.events.some(e=>e.type==='return-complete'),'cancelled weapon phase is not a return');
  }else {
    until(miss,s=>s.a.objects.some(o=>o.owner===s.b));const o=miss.a.objects.find(o=>o.owner===miss.b);o.x=230;o.y=25;o.expires=miss.a.tick+1;miss.b.hero.next=99999;step(miss,3);assert.ok(!miss.a.events.some(e=>e.type==='return-complete'),'expiry away from owner is not a return');assert.equal(miss.b.hero.next,99999,'expiry cannot grant cooldown discount');
  }
}
function guard(id){
  const base=scene(id),guarded=scene(id,'guard_riposte'),values=[];
  for(const s of [base,guarded]){
    quiet(s);pose(s.q,125,100);s.b.hero.phase=id==='duel_guard'?'guard':'idle';s.b.hero.until=s.a.tick+60;s.b.hero.resource=id==='sand_regent'?3:0;
    const h=incoming(s,{kind:'blade',push:0});values.push(h.blocked);assert.ok(h.blocked>0,'actual HP damage prevented');
  }
  close(values[1]/values[0],.85,'actual defensive tradeoff');assert.ok(guarded.b.tactic.readyUntil>=guarded.a.tick);
  const raw=[],buff=[];
  for(const [s,list] of [[base,raw],[guarded,buff]]){
    const start=s.records.length;pose(s.b,80,100);pose(s.q,125,100);s.b.hero.aim=0;s.b.hero.root='counter';s.b.hero.until=s.a.tick+1;
    if(id!=='duel_guard'){s.b.hero.phase='windup';if(id==='sand_regent')s.b.hero.resource=3;}
    step(s);const h=s.records.slice(start).find(r=>r.h.source===s.b&&r.h.target===s.q&&r.h.heroPrimary);assert.ok(h,'actual post-block primary');list.push(h.h.power);
  }
  close(buff[0]/raw[0],1.3,'actual next counter benefit');assert.ok(guarded.b.tactic.readyUntil<guarded.a.tick);
  const zero=scene(id,'guard_riposte');quiet(zero);zero.b.hero.phase=id==='duel_guard'?'guard':'idle';zero.b.hero.until=99;zero.b.hero.resource=id==='sand_regent'?3:0;
  incoming(zero,{power:0,push:100});assert.equal(zero.b.tactic.readyUntil,-1,'momentum or resource expenditure without HP defense is not a block');
  incoming(zero,{reactive:true});assert.equal(zero.b.tactic.readyUntil,-1,'reactive damage cannot create a parry loop');
}
function focusSetup(id,traitId){
  const s=scene(id,traitId);quiet(s);s.b.hero.next=1;pose(s.q,230,100);
  const object=kind=>s.a.objects.find(o=>o.kind===kind&&o.owner===s.b);
  const phase=name=>{until(s,x=>x.b.hero.phase===name);return s.b.hero.until-s.a.tick;};
  let cost,benefit,excluded={};
  if(['spark_alchemist','magnet_lord','chronarch','turret_engineer','infinity_adept','room_surgeon'].includes(id)){
    const kind={spark_alchemist:'hero-powder',magnet_lord:'hero-magnetic-field',chronarch:'hero-time-field',turret_engineer:'hero-turret',infinity_adept:'hero-space-barrier',room_surgeon:'hero-room-zone'}[id];until(s,()=>object(kind));const o=object(kind);
    cost=id==='magnet_lord'?s.b.hero.metalAt-s.a.tick:id==='chronarch'?s.b.hero.needleAt-s.a.tick:id==='turret_engineer'?o.fireAt-o.chargeAt:id==='infinity_adept'?o.releaseAt-o.born-30:o.readyAt-o.born;
    excluded={r:o.r,life:o.expires-o.born};
    if(id==='spark_alchemist'){benefit=o.r;pose(s.q,o.x+49,o.y);o.ignited=true;step(s);}
    else if(id==='infinity_adept'){benefit=null;pose(s.q,s.b.x+90,s.b.y);o.releaseAt=s.a.tick+1;step(s);benefit=s.a.events.findLast(e=>e.type==='skill'&&e.kind===id)?.r;}
    else if(id==='room_surgeon'){o.phase='cut';o.x=80;o.y=100;o.angle=0;o.readyAt=s.a.tick+1;pose(s.q,120,100+s.q.r+6);step(s);benefit=s.records.some(r=>r.h.source===s.b&&r.h.value>0);}
    else {const shotKind={magnet_lord:'hero-metal',chronarch:'hero-needle',turret_engineer:'hero-turret-shot'}[id];until(s,()=>object(shotKind));const shot=object(shotKind);benefit=shot.maxTargets;excluded.shotR=shot.r;const q2=createArena([form('basic',{id:'target2'})]).balls[0];pose(s.q,150,100);pose(q2,190,100);q2.cl.speed=0;q2.next=99999;s.a.balls.push(q2);s.a.index.set(q2.id,q2);shot.x=130;shot.y=100;shot.vx=300;shot.vy=0;step(s,15);excluded.secondHit=s.records.some(r=>r.h.projectile===shot&&r.h.target===q2&&r.h.value>0);}
  }else if(id==='trickster'){
    until(s,()=>object('hero-spring'));const o=object('hero-spring');pose(s.q,o.x,o.y);step(s);assert.equal(o.kind,'hero-anvil');cost=o.readyAt-s.a.tick;benefit=o.r;excluded.springR=19;
    pose(s.q,o.x+30,o.y);o.readyAt=s.a.tick+1;s.q.kx=s.q.ky=0;const hp=s.q.hp;step(s);excluded.wideHit=s.q.hp<hp;
  }else {
    const name={domino_builder:'windup',gulper:'spit-warning',burrower:'burrow-warning',flash_draw:'draw-warning',one_punch:'fist-warning',wall_runner:'jump-warning'}[id];
    if(id==='wall_runner'){step(s,3);s.b.hero.phase='wall-run';s.b.hero.wall='left';s.b.hero.wallSign=1;s.b.hero.until=s.a.tick+1;}
    cost=phase(name);excluded={};
    if(id==='domino_builder'){until(s,()=>object('hero-domino'));const o=object('hero-domino');benefit=o.r;const baseRadius=22,edge=baseRadius+s.q.r+(baseRadius*.35)/2;pose(s.q,o.x+edge,o.y);o.nextAt=s.a.tick+1;step(s);}
    else if(id==='gulper'){until(s,()=>object('hero-spit'));const o=object('hero-spit');benefit=o.r;excluded.maxTargets=o.maxTargets;const baseR=o.r/(traitId==='pulse_focus'?1.35:1);pose(s.q,150,100+s.q.r+baseR*1.175);o.x=145;o.y=100;o.vx=250;o.vy=0;const start=s.records.length;step(s);excluded.edgeHit=s.records.slice(start).some(r=>r.h.projectile===o&&r.h.target===s.q&&r.h.value>0);}
    else if(id==='burrower'){until(s,x=>x.b.hero.phase==='burrow');excluded.duration=s.b.hero.until-s.a.tick;pose(s.b,80,100);pose(s.q,130,100);s.b.hero.until=s.a.tick+1;step(s);benefit=s.a.events.findLast(e=>e.type==='skill'&&e.kind===id&&!e.phase)?.r;}
    else if(id==='one_punch'){pose(s.b,80,100);pose(s.q,80+Math.cos(.47)*60,100+Math.sin(.47)*60);s.b.hero.aim=0;s.b.hero.until=s.a.tick+1;step(s);const event=s.a.events.findLast(e=>e.type==='skill'&&e.kind==='hero-fist');benefit=event.halfAngle;excluded.recovery=s.b.hero.until-s.a.tick;}
    else {until(s,x=>x.b.hero.phase===(id==='flash_draw'?'draw':'jump'));const p=s.a.heroProxies.find(p=>p.owner===s.b&&p.kind==='hero-draw-path');benefit=p.r;excluded.duration=s.b.hero.until-s.a.tick;pose(s.b,80,100);const ordinary=HEROES[id].attackWidth??6;pose(s.q,86,100+s.q.r+ordinary*1.175);s.b.hero.aim=0;s.b.hero.dashHits.clear();const start=s.records.length;step(s);excluded.edgeHit=s.records.slice(start).some(r=>r.h.kind===id&&r.h.heroPrimary&&r.h.value>0);}
  }
  return {...s,cost,benefit,excluded,hit:id==='trickster'?excluded.wideHit:['gulper','flash_draw','wall_runner'].includes(id)?excluded.edgeHit:s.q.hp<s.q.maxHp};
}
function focus(id){
  const base=focusSetup(id),focused=focusSetup(id,'pulse_focus');assert.equal(focused.cost,Math.ceil(base.cost*1.3),'actual warning duration tradeoff');
  if(['magnet_lord','chronarch','turret_engineer'].includes(id)){assert.equal(focused.benefit,base.benefit+1,'real projectile pierce');close(focused.excluded.shotR,base.excluded.shotR,'pierce mode does not also widen');assert.equal(base.excluded.secondHit,false);assert.equal(focused.excluded.secondHit,true,'second physical target actually hit');}
  else if(id==='room_surgeon'){assert.equal(base.benefit,false);assert.equal(focused.benefit,true,'wider actual cut collision');}
  else {close(focused.benefit/base.benefit,1.35,'actual width/range benefit');assert.equal(base.hit,false,'prepared edge target outside base attack');assert.equal(focused.hit,true,'prepared edge target inside focused attack');}
  if(['magnet_lord','chronarch','infinity_adept'].includes(id)){close(focused.excluded.r,base.excluded.r,'unrelated field radius unchanged');close(focused.excluded.life,base.excluded.life,'field duration unchanged');}
  if(id==='gulper')assert.equal(focused.excluded.maxTargets,1,'width mode cannot also pierce');
  if(['burrower','flash_draw','wall_runner'].includes(id))close(focused.excluded.duration,base.excluded.duration,'movement window not extended');
  if(id==='one_punch')close(focused.excluded.recovery,base.excluded.recovery,'post-punch recovery unchanged');
}

const scenarios={stability,wall_charge:id=>charged(id,'wall_charge'),impact_rhythm:id=>charged(id,'impact_rhythm'),residual_heat:residual,reinforced_parts:reinforced,long_reach:reach,quick_return:returning,guard_riposte:guard,pulse_focus:focus};
for(const id of HERO_IDS)for(const trait of compatibleTraits(id)){
  test(`T10 trait benefit/cost/exclusion: ${id} / ${trait.id}`,()=>{assert.ok(scenarios[trait.id],`missing mechanical scenario ${trait.id}`);scenarios[trait.id](id);});
}

test('E.1 chained bomb cannot spread wall charge or heat to a derived explosion',()=>{
  for(const trait of ['wall_charge','residual_heat']){
    const s=scene('fuse_bomber',trait);quiet(s);s.b.hero.next=1;step(s,2);const bombs=s.a.objects.filter(o=>o.kind==='hero-bomb');assert.equal(bombs.length,2);
    const o=bombs[0];bombs[1].retired=true;pose(s.q,150,100);Object.assign(o,{x:130,y:100,vx:0,vy:0,phase:'armed',armAt:0,launchAt:0,fuseAt:s.a.tick+1,chainDepth:1});s.b.tactic.readyUntil=s.a.tick+360;
    const ready=s.b.tactic.readyUntil;step(s);const h=s.records.find(r=>r.h.kind==='hero-bomb'&&r.h.target===s.q)?.h;assert.ok(h?.value>0,'derived bomb still damages');assert.ok(h.reasonTags.includes('derived'));assert.equal(s.b.tactic.readyUntil,ready);assert.equal(s.q.dots.size,0,'no chained heat');
  }
});
test('E.1 trickster preserves owner wall charge through spring then consumes it once on anvil',()=>{
  const s=scene('trickster','wall_charge');quiet(s);s.b.hero.next=1;step(s,2);const o=s.a.objects.find(o=>o.kind==='hero-spring');assert.ok(o);o.x=150;pose(s.q,o.x,o.y);s.b.tactic.readyUntil=s.a.tick+360;const ready=s.b.tactic.readyUntil;
  step(s);const spring=s.records.find(r=>r.h.kind==='hero-spring')?.h;assert.ok(spring?.value>0);assert.ok(spring.reasonTags.includes('derived'));assert.equal(s.b.tactic.readyUntil,ready);
  pose(s.q,o.x,o.y);o.readyAt=s.a.tick+1;step(s);assert.ok(s.records.some(r=>r.h.kind==='hero-anvil'&&r.h.value>0));assert.ok(s.b.tactic.readyUntil<s.a.tick);assert.equal(s.a.events.filter(e=>e.type==='trait'&&e.kind==='wall_charge').length,1);
});
test('E.1 Lv20 yoyo has no damaging tether and its returned-head strike preserves root rhythm deduplication',()=>{
  const s=scene('volt_yoyo','impact_rhythm',1);primaryFixture(s);assert.equal(s.b.hero.effectiveTipRoot,s.b.hero.root,'real earlier primary head hit');prepareSignatureFixture(s.a,s.b);
  pose(s.b,80,100);pose(s.q,115,100);s.b.hero.phase='retract';s.b.hero.until=s.a.tick+20;s.b.hero.aim=0;s.b.hero.tipHits=new Map([[s.q.id,2]]);s.b.hero.marks.clear();s.b.tactic.count=0;s.b.tactic.readyUntil=-1;
  const start=s.records.length;step(s);assert.equal(s.records.slice(start).filter(r=>r.h.source===s.b&&r.h.target===s.q).length,0,'body on the tether is not hit');assert.equal(s.b.tactic.count,0);
  until(s,x=>x.b.hero.phase==='head-warning');const locked=s.b.hero.yoyoStrikeAim;assert.equal(s.a.events.filter(e=>e.type==='domain-finisher'&&e.sourceId===s.b.id).length,1);pose(s.q,130,100);step(s,18);assert.equal(s.b.hero.yoyoStrikeAim,locked);assert.equal(s.b.tactic.count,0,'the warning deals no damage');
  step(s,12);const hits=s.records.slice(start).filter(r=>r.h.source===s.b&&r.h.target===s.q&&r.h.value>0);assert.equal(hits.length,1,'one real moving-head impact');assert.equal(s.b.tactic.count,0,'the original head already credited this root');assert.equal(s.a.heroProxies.some(p=>p.active&&p.kind==='hero-yoyo-line'),false);
});
test('E.1 resting wall run does not count repeated bounces and pays stability movement cost',()=>{
  const base=scene('wall_runner'),stable=scene('wall_runner','stability');
  for(const s of [base,stable]){quiet(s);step(s,2);pose(s.b,s.b.r,50);Object.assign(s.b.hero,{phase:'wall-run',wall:'left',wallSign:1,until:s.a.tick+40,corners:0});step(s,5);}
  close((stable.b.y-50)/(base.b.y-50),.94,'wall run speed cost');
  const charged=scene('wall_runner','wall_charge');quiet(charged);step(charged,2);pose(charged.b,charged.b.r,50);Object.assign(charged.b.hero,{phase:'wall-run',wall:'left',wallSign:1,until:charged.a.tick+40,corners:0});step(charged,20);assert.equal(charged.b.tactic.count,0);assert.equal(charged.b.tactic.readyUntil,-1);
});
test('E.1 enemy-propelled iceberg damage does not consume the owner primary charge',()=>{
  const s=scene('iceberg_sculptor','wall_charge');quiet(s);s.b.hero.next=1;step(s,2);const o=s.a.objects.find(o=>o.kind==='hero-ice');assert.ok(o);pose(s.q,150,100);Object.assign(o,{x:130,y:100,vx:220,vy:0,ownerPropelled:false,lastImpulseActor:s.q.id});s.b.tactic.readyUntil=s.a.tick+360;const ready=s.b.tactic.readyUntil;step(s);const hit=s.records.find(r=>r.h.kind==='hero-ice'&&r.h.target===s.q)?.h;assert.ok(hit?.value>0);assert.equal(s.b.tactic.readyUntil,ready,'environmental slide cannot spend owner primary boost');
});
