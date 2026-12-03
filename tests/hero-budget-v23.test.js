import {prepareSignatureFixture} from './domain-fixtures.js';
import {prepareDomainDemo} from '../packages/sim/domains.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,primeEvolutionDemo} from '../packages/sim/arena.js';
import {BALL_CATALOG} from '../packages/content/balls.js';

const near=(actual,expected,message)=>assert.ok(Math.abs(actual-expected)<1e-7,`${message}: ${actual} != ${expected}`);
function form(classId,id,tier=1){const f=BALL_CATALOG.find(b=>b.classId===classId&&b.tier===tier);assert.ok(f);return {...f,id,name:id,ballId:f.id};}
function still(b,x,y){Object.assign(b,{x,px:x,y,py:y,vx:0,vy:0,kx:0,ky:0,next:99999,heading:Math.PI});b.cl.speed=0;if(b.hero){b.hero.phase='idle';b.hero.next=99999;b.hero.until=0;}}
function step(a,count=1){for(let i=0;i<count&&!a.done;i++)stepArena(a);}
// Activate through the real prepared T1 state machine and real spawn queue.
// Subsequent fixtures relocate only attacks/targets to exercise exact budget
// boundaries; they are not natural-balance or natural-activation evidence.
function setup(ids=['photon_disc','turret_engineer'],{activationAttack,crystalTier=5}={}){
  const a=createArena(ids.map((id,i)=>form(id,'p'+i,id==='crystal'?crystalTier:1)),{id:'hero-budget',seed:230701,mode:ids.length>2?'rumble':'duel'});
  a.balls.forEach((b,i)=>still(b,55+i*100,60+i*45));
  for(const b of a.balls)if(['photon_disc','fuse_bomber'].includes(b.classId)){if(activationAttack!=null)b.atk=activationAttack;primeEvolutionDemo(a,b);prepareSignatureFixture(a,b,{whole:!a.balls.some(q=>q!==b&&q.domainState.status==='active')});b.hero.next=a.tick+24;}
  const defender=a.balls.find(b=>b.classId==='turret_engineer');if(defender)defender.hero.next=1;
  step(a,24);for(const b of a.balls)still(b,b.x,b.y);
  for(const b of a.balls)if(['photon_disc','fuse_bomber'].includes(b.classId)){assert.ok(b.awakeningState.used);assert.ok(a.heroBudgets.has(b.awakeningState.root));}
  return a;
}
function fixtureShot(a,owner,target,{root='shot-'+(++a.serial),budgetIds=[owner.awakeningState.root],power=100,hero=true,awakeningId=owner.awakeningState.id}={}){
  const o={id:'boundary-'+(++a.serial),hero,kind:hero?'hero-needle':'crescent',owner,creatorId:owner.id,damageOwnerId:owner.id,field:false,x:target.x-(target.r??12)-6,y:target.y,vx:300,vy:0,r:5,power,push:0,born:a.tick-1,expires:a.tick+60,hit:new Set(),maxTargets:1,rootAttackId:root,budgetIds,awakeningId,tags:['physical','metal','small','reflectable','cuttable'],reflected:0,lineageDepth:0};
  a.objects.push(o);return o;
}
function turret(a,owner){const o=a.objects.find(o=>o.kind==='hero-turret'&&o.owner===owner);assert.ok(o);Object.assign(o,{x:140,y:60,fireAt:99999,chargeAt:99999,warning:false});return o;}
const cap=(budget,target)=>Math.min(budget.attack*(budget.coefficient??2.75),target.initialMaxHp*(budget.hpFraction??.30));

for(const activationAttack of [undefined,80])test(`one frozen awakening budget sums part/body damage under ${activationAttack?'initial HP':'attack'} bound`,()=>{
  const a=setup(undefined,{activationAttack}),[owner,target]=a.balls,part=turret(a,target),root=owner.awakeningState.root,budget=a.heroBudgets.get(root),frozenA=budget.attack,expected=cap(budget,target),bodyHp=target.hp,partHp=part.hp;
  near(expected,activationAttack?target.initialMaxHp*.30:frozenA*2.75,'requested min branch is exercised');
  a.objects=a.objects.filter(o=>o===part);still(owner,45,150);still(target,230,150);
  // Increase the live attack and maximum HP after activation: neither may
  // enlarge the budget's frozen attack / initial defender maximum HP cap.
  owner.atk*=4;target.maxHp*=2;
  fixtureShot(a,owner,part,{root:'one-awakening/part'});step(a);
  near(part.hp,0,'part destroyed');near(target.hp,bodyHp,'part damage does not copy to body');near(budget.used.get(target.id),partHp,'part spent against owner id');assert.equal(budget.used.has(part.id),false);
  fixtureShot(a,owner,target,{root:'one-awakening/body'});step(a);
  const bodyDamage=bodyHp-target.hp;near(partHp+bodyDamage,expected,'shared part/body cap');near(budget.used.get(target.id),expected,'actual shared spend');assert.equal(budget.attack,frozenA);
  const hp=target.hp;fixtureShot(a,owner,target,{root:'one-awakening/third'});step(a);near(target.hp,hp,'new attack root cannot reset same awakening budget');
});

test('a shared attack root cannot damage a defender body after damaging its tangible part',()=>{
  const a=setup(),[owner,target]=a.balls,part=turret(a,target),budget=a.heroBudgets.get(owner.awakeningState.root),hp=target.hp,partHp=part.hp;
  a.objects=a.objects.filter(o=>o===part);still(owner,45,150);still(target,230,150);
  fixtureShot(a,owner,part,{root:'one-contact'});fixtureShot(a,owner,target,{root:'one-contact'});step(a);
  near(part.hp,0,'part hit');near(target.hp,hp,'same root body duplicate rejected');near(budget.used.get(target.id),partHp,'only part actually spent');assert.equal(owner.kills,0);assert.equal(a.balls.length,2);
});

test('overkill reserves at most remaining budget and spends only actual part and body HP',()=>{
  const a=setup(),[owner,target]=a.balls,part=turret(a,target),budget=a.heroBudgets.get(owner.awakeningState.root);
  a.objects=a.objects.filter(o=>o===part);still(owner,45,150);still(target,230,150);part.hp=3;target.hp=7;
  fixtureShot(a,owner,part,{root:'overkill-part'});step(a);near(budget.used.get(target.id),3,'part overkill clipped to actual HP');
  fixtureShot(a,owner,target,{root:'overkill-body-a'});fixtureShot(a,owner,target,{root:'overkill-body-b'});step(a);
  near(budget.used.get(target.id),10,'simultaneous body overkill spent only seven');near(budget.reserved?.get(target.id)??0,0,'all same-tick reservations released');near(target.hp,0,'target dead');assert.equal(owner.kills,1);
});

test('multi-owner armed bomb chain preserves attribution and debits both inherited budgets',()=>{
  const a=setup(['fuse_bomber','fuse_bomber','turret_engineer']),[left,right,target]=a.balls;
  const first=a.objects.find(o=>o.owner===left&&o.kind==='hero-bomb'),second=a.objects.find(o=>o.owner===right&&o.kind==='hero-bomb');assert.ok(first&&second);
  still(left,40,40);still(right,280,40);still(target,90,100);a.objects=[first,second];
  for(const [i,o]of [first,second].entries())Object.assign(o,{x:85+i*50,y:100,vx:0,vy:0,phase:'armed',armAt:0,launchAt:0,fuseAt:i?a.tick+100:a.tick+1,expires:a.tick+120});
  const leftRoot=left.awakeningState.root,rightRoot=right.awakeningState.root,lb=a.heroBudgets.get(leftRoot),rb=a.heroBudgets.get(rightRoot),hp=target.hp;
  step(a);const firstApplied=hp-target.hp;assert.ok(firstApplied>0);assert.deepEqual(new Set(second.budgetIds),new Set([leftRoot,rightRoot]));assert.equal(second.owner,right);assert.equal(second.damageOwnerId,right.id);assert.equal(second.creatorId,right.id);assert.equal(second.causalRootId,first.rootAttackId);
  const secondFuse=second.fuseAt;assert.equal(secondFuse,a.tick+9);for(let i=0;i<9;i++){still(target,180,100);step(a);}const secondApplied=hp-target.hp-firstApplied;assert.ok(secondApplied>0);
  near(lb.used.get(target.id),firstApplied+secondApplied,'causal root pays direct and chain');near(rb.used.get(target.id),secondApplied,'second owner root pays its actual chain damage');assert.ok(lb.used.get(target.id)<=cap(lb,target)+1e-7);assert.ok(rb.used.get(target.id)<=cap(rb,target)+1e-7);
  const hits=a.events.filter(e=>e.type==='hit'&&e.targetId===target.id&&e.kind==='hero-bomb'&&e.damage>0);assert.deepEqual(new Set(hits.map(e=>e.sourceId)),new Set([left.id,right.id]));
});

test('real crystal reflection retains creator, root and frozen budget after damage ownership changes',()=>{
  const a=setup(['photon_disc','crystal','turret_engineer']),[creator,reflector,target]=a.balls,root=creator.awakeningState.root,budget=a.heroBudgets.get(root),frozenA=budget.attack;
  const originalAwakening=creator.awakeningState.id,reflectorApplied=reflector.awakeningState.applied,reflectorRoots={...reflector.awakeningState.rootDamage},eventStart=a.events.length;
  a.objects=[];still(creator,45,45);still(reflector,190,100);still(target,80,170);reflector.blockedAt=-9999;reflector.vx=-.001;reflector.cl.speed=.001;
  fixtureShot(a,creator,reflector,{root:'reflection-causal',hero:false,power:2});step(a);
  const shard=a.objects.find(o=>o.kind==='shard'&&o.owner===reflector);assert.ok(shard,'actual crystal block spawned return shard');assert.equal(shard.creatorId,creator.id);assert.equal(shard.damageOwnerId,reflector.id);assert.equal(shard.rootAttackId,'reflection-causal');assert.deepEqual(shard.budgetIds,[root]);assert.equal(shard.reflected,1);
  assert.equal(shard.awakeningId,originalAwakening,'return shard retains original hero awakening identity');
  const hp=target.hp,expected=cap(budget,target);reflector.atk*=20;creator.atk*=30;shard.power=100;Object.assign(shard,{x:target.x-target.r-6,y:target.y,vx:300,vy:0});step(a);
  near(hp-target.hp,expected,'reflection cannot recompute original frozen cap from new owner');near(budget.used.get(target.id),expected,'return debits inherited budget');assert.equal(budget.attack,frozenA);assert.ok(a.events.some(e=>e.type==='hit'&&e.sourceId===reflector.id&&e.targetId===target.id&&e.rootAttackId==='reflection-causal'));
  const hit=a.events.slice(eventStart).find(e=>e.type==='hit'&&e.sourceId===reflector.id&&e.targetId===target.id&&e.rootAttackId==='reflection-causal');assert.equal(hit.awakeningId,originalAwakening,'actual damage event retains original hero awakening');
  near(reflector.awakeningState.applied,reflectorApplied,'reflected damage does not inflate reflector awakening total');assert.deepEqual(reflector.awakeningState.rootDamage,reflectorRoots);assert.equal(a.events.slice(eventStart).some(e=>e.type==='awakening-hit'&&e.sourceId===reflector.id),false,'external hero damage does not emit reflector generic awakening-hit');
});

test('a wall-reflected hero projectile can hit its creator and cannot hit its new damage owner',()=>{
  const a=setup(['photon_disc','mason','turret_engineer']),[creator,reflector,target]=a.balls,root=creator.awakeningState.root;
  const originalAwakening=creator.awakeningState.id,reflectorApplied=reflector.awakeningState.applied,reflectorRoots={...reflector.awakeningState.rootDamage},eventStart=a.events.length;
  a.objects=[];still(creator,45,45);still(reflector,190,100);still(target,80,180);reflector.next=a.tick;step(a);
  const wall=a.objects.find(o=>o.kind==='wallsegment'&&o.owner===reflector);assert.ok(wall,'real mason action made wall');wall.armAt=a.tick;reflector.next=99999;
  const shot=fixtureShot(a,creator,{x:wall.x+8,y:100,r:5},{root:'wall-causal',power:1});shot.x=wall.x-2;step(a);
  assert.equal(shot.owner,reflector);assert.equal(shot.creatorId,creator.id);assert.equal(shot.damageOwnerId,reflector.id);assert.deepEqual(shot.budgetIds,[root]);assert.equal(shot.reflected,1);
  assert.equal(shot.awakeningId,originalAwakening,'wall reflection retains original hero awakening identity');
  const hp=creator.hp;Object.assign(shot,{x:creator.x+creator.r+6,y:creator.y,vx:-300,vy:0});step(a);
  assert.ok(creator.hp<hp,'return must test the original creator as an enemy of the current owner');assert.ok(a.events.some(e=>e.type==='hit'&&e.sourceId===reflector.id&&e.targetId===creator.id&&e.rootAttackId==='wall-causal'));
  const hit=a.events.slice(eventStart).find(e=>e.type==='hit'&&e.sourceId===reflector.id&&e.targetId===creator.id&&e.rootAttackId==='wall-causal');assert.equal(hit.awakeningId,originalAwakening,'actual return damage event retains original hero awakening');
  near(reflector.awakeningState.applied,reflectorApplied,'returned creator damage does not inflate reflector awakening total');assert.deepEqual(reflector.awakeningState.rootDamage,reflectorRoots);assert.equal(a.events.slice(eventStart).some(e=>e.type==='awakening-hit'&&e.sourceId===reflector.id),false,'external hero damage does not emit reflector generic awakening-hit');
  // A second returning contact uses the same ownership contract; it must not
  // become friendly fire just because rendering/lifecycle still uses creator.
  const ownHp=reflector.hp,returning=fixtureShot(a,reflector,reflector,{root:'reflected-owner-contact',budgetIds:[root],awakeningId:creator.awakeningState.id});Object.assign(returning,{creatorId:creator.id,reflected:1,lineageDepth:1});step(a);near(reflector.hp,ownHp,'damage owner excluded from its own projectile collision');
});

for(const ownBudgetExhausted of [false,true])test(`an awakened wall reflector with ${ownBudgetExhausted?'exhausted':'unused'} own budget cannot constrain an inherited hero attack`,()=>{
  const a=setup(['photon_disc','mason','turret_engineer']),[creator,reflector,target]=a.balls,root=creator.awakeningState.root;
  a.objects=[];still(creator,45,45);still(reflector,190,100);still(target,80,180);
  primeEvolutionDemo(a,reflector);prepareSignatureFixture(a,reflector,{whole:false});step(a,1);reflector.next=a.tick;step(a);
  assert.equal(reflector.awakeningState.used,true,'reflector activates its own legal T1 wall awakening');
  const wall=a.objects.find(o=>o.kind==='wallsegment'&&o.owner===reflector);assert.ok(wall);wall.armAt=a.tick;reflector.next=99999;
  const ownLedger=a.heroBudgets.get(reflector.awakeningState.root);assert.ok(ownLedger);
  if(ownBudgetExhausted)ownLedger.used.set(target.id,cap(ownLedger,target));
  const ownBudget=[...ownLedger.used],ownApplied=reflector.awakeningState.applied;
  const shot=fixtureShot(a,creator,{x:wall.x+8,y:100,r:5},{root:'awake-wall-causal',power:1});shot.x=wall.x-2;step(a);assert.equal(shot.owner,reflector);
  const hp=target.hp;Object.assign(shot,{x:target.x-target.r-6,y:target.y,vx:300,vy:0});step(a);
  assert.ok(target.hp<hp,'the inherited attack genuinely applied damage');assert.deepEqual(shot.budgetIds,[root]);
  assert.deepEqual([...ownLedger.used],ownBudget,'external hero damage must not debit reflector own domain budget');
  near(reflector.awakeningState.applied,ownApplied,'external hero damage must not inflate reflector own awakening total');
});

test('an active crystal domain keeps original hero identity when blocking an inherited attack',()=>{
  const a=setup(['photon_disc','crystal','turret_engineer'],{crystalTier:1}),[creator,reflector,target]=a.balls,root=creator.awakeningState.root,originalAwakening=creator.awakeningState.id;
  a.objects=[];still(creator,45,45);still(reflector,190,100);still(target,80,170);primeEvolutionDemo(a,reflector);prepareSignatureFixture(a,reflector,{whole:false});step(a,1);still(reflector,75,80);
  reflector.blockedAt=-9999;reflector.vx=-.001;reflector.cl.speed=.001;
  fixtureShot(a,creator,reflector,{root:'ready-crystal-causal',hero:false,power:2});step(a);
  assert.equal(reflector.awakeningState.used,true,'crystal already has its independently active domain');
  const shard=a.objects.find(o=>o.kind==='shard'&&o.owner===reflector);assert.ok(shard);assert.deepEqual(shard.budgetIds,[root]);
  assert.equal(shard.awakeningId,originalAwakening,'object decoration cannot replace inherited hero awakening identity');
  const ownBudget={...reflector.awakeningState.budgetDamage},ownApplied=reflector.awakeningState.applied;
  Object.assign(shard,{x:target.x-target.r-6,y:target.y,vx:300,vy:0});const hp=target.hp;step(a);assert.ok(target.hp<hp);
  const hit=a.events.find(e=>e.type==='hit'&&e.sourceId===reflector.id&&e.targetId===target.id&&e.rootAttackId==='ready-crystal-causal');assert.equal(hit?.awakeningId,originalAwakening);
  assert.deepEqual(reflector.awakeningState.budgetDamage,ownBudget);near(reflector.awakeningState.applied,ownApplied,'own awakening total remains separate');
});

test('an inherited return hit cannot add charge to the reflector own domain',()=>{
  const a=setup(['photon_disc','crystal','turret_engineer'],{crystalTier:1}),[creator,reflector,target]=a.balls;
  reflector.domainState.status='charging';reflector.awakeningState.status='charging';
  a.objects=[];still(creator,45,45);still(reflector,190,100);still(target,80,170);reflector.blockedAt=-9999;reflector.vx=-.001;reflector.cl.speed=.001;
  fixtureShot(a,creator,reflector,{root:'late-ready-crystal',hero:false,power:2});step(a);
  const shard=a.objects.find(o=>o.kind==='shard'&&o.owner===reflector);assert.ok(shard);assert.equal(reflector.awakeningState.used,false);
  const bonus=reflector.domainState.bonus,seen=[...reflector.domainState.seen];
  const hp=target.hp;Object.assign(shard,{x:target.x-target.r-6,y:target.y,vx:300,vy:0});step(a);assert.ok(target.hp<hp,'the inherited reflected hero attack still applies');
  assert.equal(reflector.awakeningState.used,false);assert.equal(reflector.domainState.bonus,bonus);assert.deepEqual(reflector.domainState.seen,seen);
});

function gradeScene(level,count=2){
  const a=createArena(Array.from({length:count},(_,i)=>form(i?'turret_engineer':'photon_disc','grade-'+i,i?5:21-level)),{id:'grade-budget-'+level,seed:240072,mode:count>2?'rumble':'duel'});
  a.balls.forEach((b,i)=>still(b,45+i*45,50+(i%2)*90));
  prepareDomainDemo(a,{both:false});a.balls[1].hero.next=1;step(a,19);
  assert.equal(a.balls[0].domainState.status,'active');assert.equal(a.balls[0].domainState.signatureUsed,false);
  return a;
}
test('reflected projectile applies part contact inside creator territory even when new owner stands outside it',()=>{
  const a=setup(['photon_disc','crystal','turret_engineer'],{crystalTier:1}),[creator,reflector,target]=a.balls,part=turret(a,target),root=creator.awakeningState.root;
  a.objects=[part];still(creator,45,45);still(reflector,190,100);still(target,80,170);
  primeEvolutionDemo(a,reflector);prepareSignatureFixture(a,reflector,{whole:false});still(reflector,75,80);
  reflector.blockedAt=-9999;reflector.vx=-.001;reflector.cl.speed=.001;
  fixtureShot(a,creator,reflector,{root:'part-reflection',hero:false,power:2});step(a);
  const shard=a.objects.find(o=>o.kind==='shard'&&o.owner===reflector);assert.ok(shard);assert.deepEqual(shard.budgetIds,[root]);
  still(reflector,190,100);Object.assign(part,{x:80,y:120});const hp=part.hp;
  Object.assign(shard,{x:part.x-part.r-6,y:part.y,vx:300,vy:0});step(a);
  assert.ok(part.hp<hp,'actual projectile contact is inside creator territory');
  near(a.heroBudgets.get(root).used.get(target.id),hp-part.hp,'part debits original frozen ledger');
});
for(const [level,coefficient,hpFraction]of [[18,2,.20],[19,2.4,.25],[20,2.75,.30]]){
  test(`Lv.${level} actual domain shares its frozen coefficient/initial-HP cap across parts and body`,()=>{
    const a=gradeScene(level),[owner,target]=a.balls,budget=a.heroBudgets.get(owner.awakeningState.root),part=turret(a,target),partHp=part.hp,bodyHp=target.hp;
    assert.equal(budget.coefficient,coefficient);assert.equal(budget.hpFraction,hpFraction);
    const expected=cap(budget,target);a.objects=[part];still(owner,45,150);still(target,230,150);
    owner.atk*=5;target.maxHp*=3;
    fixtureShot(a,owner,part,{root:'part'});step(a);fixtureShot(a,owner,target,{root:'body'});step(a);
    near(partHp-part.hp+bodyHp-target.hp,expected,'actual part/body application is capped');near(budget.used.get(target.id),expected,'one awakening ledger');
  });
  test(`Lv.${level} rumble domain has one total three-target budget in addition to per-target caps`,()=>{
    const a=gradeScene(level,5),[owner,...targets]=a.balls,budget=a.heroBudgets.get(owner.awakeningState.root);a.objects=[];
    still(owner,30,30);targets.forEach((b,i)=>still(b,150+(i%2)*90,55+Math.floor(i/2)*100));
    const hp=targets.map(b=>b.hp);for(const [i,t]of targets.entries()){fixtureShot(a,owner,t,{root:'target-'+i});step(a);}
    near(targets.reduce((sum,t,i)=>sum+hp[i]-t.hp,0),budget.attack*coefficient*3,'total budget');
    near(targets[3].hp,hp[3],'fourth target cannot exceed already exhausted aggregate');
    assert.ok([...budget.used.values()].every(v=>v<=budget.attack*coefficient+1e-7));
  });
  test(`Lv.${level} expired domain rejects its late projectile while an ordinary attack remains legal`,()=>{
    const a=gradeScene(level),[owner,target]=a.balls;a.objects=[];still(owner,45,150);still(target,230,150);
    a.tick=owner.domainState.endsAt-1;const hp=target.hp;
    fixtureShot(a,owner,target,{root:'late-domain'});step(a);near(target.hp,hp,'expired effect cannot deal damage');
    assert.equal(owner.domainState.status,'spent');assert.equal(a.domain.regions.length,0);
    fixtureShot(a,owner,target,{root:'ordinary-after',budgetIds:[],awakeningId:null,power:.5});step(a);
    assert.ok(target.hp<hp,'normal attack still applies after expiry');
  });
}
