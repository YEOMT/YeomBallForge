import test from 'node:test';
import assert from 'node:assert/strict';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {domainTick,refreshDomains,domainPrepareHit} from '../packages/sim/domains.js';
import {flushHeroSpawns,heroBudgetUsage} from '../packages/sim/hero-contracts.js';
import {domainProjectileBefore,domainProjectileSignal,domainProjectileTick,domainDiscBounce,domainYoyoGeometry,domainYoyoRetractTicks,domainBombChainAt} from '../packages/sim/domain-projectiles.js';

function fixture(profile,level=18){
  const form=BALL_CATALOG.find(x=>x.classId===profile&&x.level===level),enemy=BALL_CATALOG.find(x=>x.classId==='blade'&&x.level===level);
  const a=createArena([{...form,id:'owner',ballId:form.id},{...enemy,id:'enemy',ballId:enemy.id}],{mode:'duel',combatTuning:{classicLayout:true},seed:410});
  const [b,q]=a.balls;Object.assign(b,{x:55,y:100,heading:0});Object.assign(q,{x:235,y:100,heading:Math.PI});b.domainState.side='left';q.domainState.side='right';q.domainState.status='locked';
  const events=[],hits=[],c={emit:(a,type,kind,source,target,x,y,extra)=>events.push({type,kind,sourceId:source?.id,targetId:target?.id,x,y,...extra}),hit:(...args)=>hits.push(args)};
  a.tick=100;b.domainState.status='warning';b.domainState.warningAt=82;domainTick(a,c);domainProjectileTick(a,c);
  return {a,b,q,c,events,hits};
}
function shot(b,props={}){return {id:'shot',kind:'prism',owner:b,creatorId:b.id,damageOwnerId:b.id,x:90,y:100,vx:300,vy:0,r:2,power:.6,push:0,maxTargets:1,rootAttackId:'original',hit:new Set(),tags:['energy','reflectable','absorbable'],expires:400,...props};}
function mirror(f,extra={}){const {a,b,c}=f;domainProjectileSignal(a,b,{type:'block',kind:'crystal',blocked:8,x:80,y:100,nx:1,ny:0,rootAttackId:'blocked-root',...extra},c);flushHeroSpawns(a);return a.objects.find(o=>o.domainProjectileField);}

test('prism redirects only its own real crossing, preserves count/speed and applies once',()=>{
  const {a,b,q,c,events}=fixture('prism'),o=shot(b);a.objects.push(o);const before=a.objects.length,speed=Math.hypot(o.vx,o.vy);
  const foreign=shot(q,{id:'foreign',owner:q,creatorId:q.id});domainProjectileBefore(a,foreign,c);assert.equal(foreign.domainRefracted,undefined);
  const miss=shot(b,{id:'miss',y:190});domainProjectileBefore(a,miss,c);assert.equal(miss.domainRefracted,undefined);
  domainProjectileBefore(a,o,c);assert.equal(o.domainRefracted,true);assert.equal(a.objects.length,before);assert.ok(Math.abs(Math.hypot(o.vx,o.vy)-speed)<1e-8);
  const v=[o.vx,o.vy];domainProjectileBefore(a,o,c);assert.deepEqual([o.vx,o.vy],v);assert.equal(o.rootAttackId,'original');assert.deepEqual(o.budgetIds,[b.awakeningState.root]);
  assert.ok(events.some(e=>e.type==='domain-deflect'&&e.objectId==='shot'));
});
test('Lv19 prism three original rays have distinct angles and share one root-target hit set',()=>{
  const {a,b,c}=fixture('prism',18),rays=[-.17,0,.17].map((th,i)=>shot(b,{id:'r'+i,vx:300*Math.cos(th),vy:300*Math.sin(th)}));
  for(const o of rays)domainProjectileBefore(a,o,c);
  assert.equal(new Set(rays.map(o=>Math.atan2(o.vy,o.vx))).size,3);assert.equal(rays[0].hit,rays[1].hit);assert.equal(rays[1].hit,rays[2].hit);
  rays[0].hit.add('enemy');assert.ok(rays[2].hit.has('enemy'));assert.equal(b.domainState.actions,1);
});
test('domain trajectories do not fire outside their half, after end or during movement freeze',()=>{
  const {a,b,q,c}=fixture('prism');q.domainState.status='warning';q.domainState.warningAt=a.tick-18;domainTick(a,c);
  const o=shot(b,{x:200});domainProjectileBefore(a,o,c);assert.equal(o.domainRefracted,undefined);
  const frozen=shot(b,{heroControl:{until:a.tick+10}});domainProjectileBefore(a,frozen,c);assert.equal(frozen.domainRefracted,undefined);
  a.tick=b.domainState.endsAt;domainTick(a,c);domainProjectileBefore(a,shot(b),c);assert.equal(b.domainState.actions,0);
});
test('crystal requires an actual positive block and admits its mirror under field limits',()=>{
  const f=fixture('crystal');assert.equal(mirror(f,{blocked:0}),undefined);assert.equal(f.b.domainState.actions,0);
  for(let i=0;i<3;i++)f.a.objects.push({id:'occupied'+i,field:true,owner:f.b,expires:999});
  assert.equal(mirror(f),undefined);assert.equal(f.b.domainState.actions,0);assert.equal(heroBudgetUsage(f.a).owners.get(f.b.id).field,3);
  f.a.objects.pop();f.a.tick+=6;flushHeroSpawns(f.a);assert.ok(f.a.objects.some(o=>o.domainProjectileField));assert.equal(f.b.domainState.actions,1);assert.equal(heroBudgetUsage(f.a).owners.get(f.b.id).field,3);
});
test('crystal reflects the first permitted swept projectile and retains foreign ancestry',()=>{
  const f=fixture('crystal',17),m=mirror(f);f.a.tick=m.readyAt;
  const p=shot(f.q,{kind:'bolt',id:'incoming',x:85,vx:-360,creatorId:f.q.id,budgetIds:['foreign-root']});f.a.objects.push(p);domainProjectileBefore(f.a,p,f.c);
  assert.equal(p.owner,f.b);assert.equal(p.creatorId,f.q.id);assert.equal(p.damageOwnerId,f.b.id);assert.equal(p.reflected,1);assert.ok(p.vx>0);assert.deepEqual(p.budgetIds,['foreign-root',f.b.awakeningState.root]);assert.equal(p.rootAttackId,'original');
  const second=shot(f.q,{id:'second',x:85,vx:-360});domainProjectileBefore(f.a,second,f.c);assert.equal(second.owner,f.q);assert.equal(m.used,true);
  domainProjectileBefore(f.a,p,f.c);assert.equal(p.reflected,1);
});
test('crystal denies nonreflectable and already reflected attacks, warning has no hit',()=>{
  const f=fixture('crystal'),m=mirror(f),p=shot(f.q,{x:85,vx:-360});domainProjectileBefore(f.a,p,f.c);assert.equal(p.owner,f.q);
  f.a.tick=m.readyAt;for(const props of [{tags:['physical']},{reflected:1},{lineageDepth:1}]){const x=shot(f.q,{x:85,vx:-360,...props});domainProjectileBefore(f.a,x,f.c);assert.equal(x.owner,f.q);}assert.equal(m.used,false);assert.equal(f.hits.length,0);
});
test('Lv19 reflection reuses its admitted field for one warned narrow actual shard fan',()=>{
  const f=fixture('crystal',18),m=mirror(f);f.a.tick=m.readyAt;const p=shot(f.q,{x:85,vx:-360});domainProjectileBefore(f.a,p,f.c);
  assert.ok(m.fan);const count=f.a.objects.length;Object.assign(f.q,{x:110,y:100,r:5});f.a.tick=m.fan.at-1;domainProjectileTick(f.a,f.c);assert.equal(f.hits.length,0);
  f.a.tick++;domainProjectileTick(f.a,f.c);assert.equal(f.hits.length,1);assert.equal(f.hits[0][3],'domain-crystal-shards');assert.equal(f.hits[0][6].attackId,'original');assert.deepEqual(f.hits[0][6].heroBudgetIds,[f.b.awakeningState.root]);assert.equal(f.a.objects.length,count-1);
  domainProjectileTick(f.a,f.c);assert.equal(f.hits.length,1);
});
test('crystal fan cannot reach targets behind the reflected ray or survive domain end',()=>{
  for(const ended of [false,true]){const f=fixture('crystal'),m=mirror(f);f.a.tick=m.readyAt;domainProjectileBefore(f.a,shot(f.q,{x:85,vx:-360}),f.c);Object.assign(f.q,{x:65,y:100});f.a.tick=ended?f.b.domainState.endsAt:m.fan.at;domainProjectileTick(f.a,f.c);assert.equal(f.hits.length,0);}
});
test('moving fuse crossing schedules existing bombs with 30tick warning and Lv19 fixed order',()=>{
  const f=fixture('fuse_bomber'),p=shot(f.b,{kind:'hero-bomb',phase:'armed',launchAt:50,fuseAt:220,expires:250}),q=shot(f.b,{id:'second',kind:'hero-bomb',rootAttackId:'second-root',phase:'armed',x:125,launchAt:50,fuseAt:230,expires:250});f.a.objects.push(p,q);
  domainProjectileBefore(f.a,p,f.c);assert.equal(p.domainFusePlan.at,130);assert.equal(q.domainFusePlan.at,142);assert.equal(p.fuseAt,220);assert.equal(q.fuseAt,230);assert.equal(f.a.objects.length,2);
  f.a.tick=129;domainProjectileTick(f.a,f.c);assert.equal(p.fuseAt,220);f.a.tick=130;domainProjectileTick(f.a,f.c);assert.equal(p.fuseAt,130);assert.equal(domainBombChainAt(f.a,q,139),142);assert.equal(q.fuseAt,230);
  f.a.tick=142;domainProjectileTick(f.a,f.c);assert.equal(q.fuseAt,142);assert.equal(p.owner,f.b);assert.equal(q.rootAttackId,'second-root');assert.equal(f.hits.length,0);
});
test('fuse never delays ordinary timers and cancels pending changes outside or after end',()=>{
  const f=fixture('fuse_bomber'),p=shot(f.b,{kind:'hero-bomb',phase:'armed',launchAt:50,fuseAt:119,expires:250});f.a.objects.push(p);domainProjectileBefore(f.a,p,f.c);assert.equal(p.domainFusePlan,undefined);assert.equal(p.fuseAt,119);
  const g=fixture('fuse_bomber'),q=shot(g.b,{kind:'hero-bomb',phase:'armed',launchAt:50,fuseAt:220,expires:250});g.a.objects.push(q);domainProjectileBefore(g.a,q,g.c);g.b.domainState.status='spent';domainProjectileTick(g.a,g.c);assert.equal(q.domainFusePlan,undefined);assert.equal(q.fuseAt,220);assert.equal(g.a.objects.includes(q),true);
});
test('disc turn requires actual bounce, preserves one real disc and only adjusts once',()=>{
  const f=fixture('photon_disc'),o=shot(f.b,{kind:'hero-disc',x:270,vx:-280,bounces:0});domainDiscBounce(f.a,o,f.c);assert.equal(o.domainDiscBent,undefined);
  o.bounces=1;o.y=150;domainDiscBounce(f.a,o,f.c);assert.equal(o.domainDiscBent,true);const speed=Math.hypot(o.vx,o.vy),angle=Math.atan2(o.vy,o.vx);assert.ok(Math.abs(speed-280)<1e-8);assert.ok(Math.abs(deltaForTest(angle,Math.PI))<=.2600001);
  o.bounces++;domainDiscBounce(f.a,o,f.c);assert.equal(Math.atan2(o.vy,o.vx),angle);assert.equal(f.a.objects.length,0);
});
const deltaForTest=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
test('Lv18 yoyo head follows a fixed real segment while the body moves, not a damaging tether',()=>{
  const f=fixture('volt_yoyo',17);Object.assign(f.b.hero,{phase:'extend',root:'head-root',aim:0});const p=domainYoyoGeometry(f.a,f.b,{length:20,theta:0},f.c);assert.equal(p.x,75);
  f.b.x=65;const q=domainYoyoGeometry(f.a,f.b,{length:30,theta:0},f.c);assert.equal(q.x,85);assert.equal(q.y,100);assert.equal(f.hits.length,0);assert.deepEqual(q.heroBudgetIds,[f.b.awakeningState.root]);assert.equal(domainYoyoRetractTicks(f.a,f.b,30),30);
});
test('Lv19 recovery evolves only after a real effective head hit; no full-line guaranteed hit',()=>{
  const f=fixture('volt_yoyo');Object.assign(f.b.hero,{phase:'extend',root:'head-root',aim:0,until:148});domainYoyoGeometry(f.a,f.b,{length:40,theta:0},f.c);
  const e={type:'hit',kind:'volt_yoyo',damage:4,targetId:f.q.id,rootAttackId:'head-root',x:100,y:100};domainProjectileSignal(f.a,f.b,e,f.c);assert.equal(domainYoyoRetractTicks(f.a,f.b,30),30);
  f.b.hero.effectiveTipRoot='head-root';domainProjectileSignal(f.a,f.b,{...e,damage:0},f.c);assert.equal(domainYoyoRetractTicks(f.a,f.b,30),30);
  domainProjectileSignal(f.a,f.b,e,f.c);assert.equal(domainYoyoRetractTicks(f.a,f.b,30),24);f.b.hero.phase='retract';const p=domainYoyoGeometry(f.a,f.b,{length:32.5,theta:0},f.c);assert.ok(p.y>100);assert.equal(f.hits.length,0);
  f.b.domainState.status='spent';const plain=domainYoyoGeometry(f.a,f.b,{length:32.5,theta:0},f.c);assert.equal(plain.y,100);assert.equal(plain.heroBudgetIds,undefined);assert.equal(domainYoyoRetractTicks(f.a,f.b,30),30);
});
test('modified projectile damage is clipped by real ownership and retains original path outside',()=>{
  const f=fixture('prism'),o=shot(f.b);domainProjectileBefore(f.a,o,f.c);f.q.domainState.status='warning';f.q.domainState.warningAt=f.a.tick-18;domainTick(f.a,f.c);Object.assign(f.q,{x:150,y:100,r:12});Object.assign(o,{x:143,y:100,vx:300,vy:0});
  const h={source:f.b,target:f.q,projectile:o,power:o.power,heroBudgetIds:o.budgetIds};domainPrepareHit(f.a,h,o);assert.equal(h.domainFallback,true);assert.equal(h.power,.6);assert.equal(h.cancelled,undefined);
});
test('reflected foreign awakening keeps its inherited ledger on fallback and cannot outlive its origin domain',()=>{
  const f=fixture('crystal'),{a,b,q,c}=f;q.domainState.status='warning';q.domainState.warningAt=a.tick-18;domainTick(a,c);const m=mirror(f);a.tick=m.readyAt;
  const p=shot(q,{x:85,vx:-360,budgetIds:[q.awakeningState.root],awakeningId:q.awakeningState.id});domainProjectileBefore(a,p,c);assert.equal(p.owner,b);
  Object.assign(p,{x:175,y:100,vx:300,vy:0});Object.assign(q,{x:185,y:100});const h={source:b,target:q,power:p.power,projectile:p};domainPrepareHit(a,h,p);assert.equal(h.cancelled,undefined);assert.deepEqual(h.heroBudgetIds,[q.awakeningState.root]);assert.equal(h.domainId,q.domainState.id);
  q.domainState.status='spent';const expired={source:b,target:q,power:p.power,projectile:p};domainPrepareHit(a,expired,p);assert.equal(expired.cancelled,true);
});
test('actual ordinary projectile reflected before movement credits the mirror owner and can hit its creator',()=>{
  const f=fixture('crystal',17),{a,b,q}=f,m=mirror(f);a.tick=m.readyAt;
  for(const actor of [b,q]){actor.next=1e6;actor.cl.speed=0;actor.vx=actor.vy=actor.kx=actor.ky=0;}Object.assign(q,{x:110,px:110,y:100,py:100});
  const p=shot(q,{kind:'crescent',x:85,y:100,vx:-600,vy:0,born:-1,rootAttackId:'real-reflected-runtime'});a.objects.push(p);stepArena(a);
  const hit=a.events.find(e=>e.type==='hit'&&e.rootAttackId==='real-reflected-runtime'&&e.damage>0);assert.ok(hit,'real reflected object hits its creator after the physical turn');assert.equal(hit.sourceId,b.id);assert.equal(hit.targetId,q.id);assert.equal(hit.creatorId,q.id);assert.equal(hit.reflected,true);
});
