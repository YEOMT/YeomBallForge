import test from 'node:test';
import assert from 'node:assert/strict';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {domainTick,domainPrepareHit} from '../packages/sim/domains.js';
import {domainHeroCue,domainGulperBody,domainSandStrike,domainHeroPartAfterHit,domainHeroWeapon,domainHeroProxyOptions,domainTurretShot} from '../packages/sim/domain-hero-parts.js';
function scene(id,level=18){
  const form=BALL_CATALOG.find(x=>x.classId===id&&x.level===level),other=BALL_CATALOG.find(x=>x.classId==='blade'&&x.level===level);
  const a=createArena([{...form,id:'owner',ballId:form.id},{...other,id:'enemy',ballId:other.id}],{mode:'duel',combatTuning:{classicLayout:true},seed:203}),[b,q]=a.balls,events=[];
  for(const [i,p]of a.balls.entries()){Object.assign(p,{x:55+i*150,y:100,px:55+i*150,py:100,vx:0,vy:0,kx:0,ky:0,heading:0,next:1e6});p.cl.speed=0;if(p.hero){p.hero.next=1e6;p.hero.baseSpeed=0;}}
  const c={emit:(a,type,kind,source,target,x,y,extra)=>events.push({type,kind,x,y,...extra})};a.tick=100;q.domainState.status='locked';b.domainState.status='warning';b.domainState.warningAt=82;domainTick(a,c);return {a,b,q,c,events};
}
const step=(a,n=1)=>{for(let i=0;i<n&&!a.done;i++)stepArena(a);};
const weapon=(b,theta=0)=>({x:b.x+35,y:b.y,r:7,theta,reach:35});

test('turret uses one living grown turret and alternates real barrel origins only after accepted shots',()=>{
  const {a,b,c}=scene('turret_engineer'),turret={id:'real-turret',owner:b,kind:'hero-turret',x:80,y:100,r:12,hp:40,growth:1,shotHits:2,shots:0},props={origin:turret,theta:0,power:.35,r:4,maxTargets:2};a.objects.push(turret);
  const p=domainTurretShot(a,b,turret,props,c);assert.notEqual(p.origin.x,turret.x);assert.ok(p.origin.y<turret.y);assert.ok(p.theta<0);assert.equal(turret.shots,0,'rejected/uncommitted spawn spends no barrel turn');p.onCommit([{id:'first'}]);
  const q=domainTurretShot(a,b,turret,props,c);assert.ok(q.origin.y>turret.y);assert.ok(q.theta>0);assert.equal(a.objects.length,1);assert.equal(turret.hp,40);assert.deepEqual(q.budgetIds,[b.awakeningState.root]);assert.deepEqual(q.domainBase.budgetIds,[]);
  turret.hp=0;assert.equal(domainTurretShot(a,b,turret,props,c),props);turret.hp=40;turret.shotHits=0;assert.equal(domainTurretShot(a,b,turret,props,c),props);turret.shotHits=2;b.domainState.status='spent';assert.equal(domainTurretShot(a,b,turret,props,c),props);
});
test('Lv18 turret advances one actual barrel; Lv19 needs effective growth for its forked firing geometry',()=>{
  const f=scene('turret_engineer',17),o={id:'t',owner:f.b,kind:'hero-turret',x:80,y:100,r:12,hp:40,growth:1,shotHits:2},props={origin:o,theta:0,r:4,power:.35};
  const first=domainTurretShot(f.a,f.b,o,props,f.c);assert.equal(first.theta,0);assert.equal(first.origin.y,100);assert.equal(first.origin.x,87);
  f.b.domainState.grade=19;o.growth=0;const notYet=domainTurretShot(f.a,f.b,o,props,f.c);assert.equal(notYet.theta,0);o.growth=1;assert.notEqual(domainTurretShot(f.a,f.b,o,props,f.c).theta,0);
});
test('scrap requires a positive real detached-part impact and physical return before one part evolves',()=>{
  const {a,b,q,c,events}=scene('scrap_mech');b.hero.resource=1;const p=domainHeroWeapon(a,b,0,weapon(b),c);assert.equal(p.x,90);assert.equal(p.x2,undefined);
  const h={source:b,target:q,kind:'scrap_mech',heroPrimary:true,heroEntity:p,attackId:'real-part-hit'};domainHeroPartAfterHit(a,h,0,c);a.tick=145;let back=domainHeroWeapon(a,b,0,weapon(b),c);assert.equal(back.x2,undefined);
  domainHeroPartAfterHit(a,h,8,c);back=domainHeroWeapon(a,b,0,weapon(b),c);assert.ok(back.x2!=null);assert.equal(b.domainState.scrapParts[0].recovered,true);assert.equal(b.hero.resource,1,'lost armor is not refunded');
  const sibling=domainHeroWeapon(a,b,1,weapon(b,Math.PI),c);assert.equal(sibling.x2,undefined);assert.equal(events.filter(e=>e.type==='domain-part-return').length,1);assert.equal(domainHeroProxyOptions(a,b,back).heroEntity,back);
  b.domainState.status='spent';const normal=weapon(b);assert.equal(domainHeroWeapon(a,b,0,normal,c),normal);
});
test('scrap cannot fabricate an undetached plate and Lv18 return preserves ordinary part shape',()=>{
  const f=scene('scrap_mech',17),normal=weapon(f.b);f.b.hero.resource=3;assert.equal(domainHeroWeapon(f.a,f.b,0,normal,f.c),normal);f.b.hero.resource=2;
  const p=domainHeroWeapon(f.a,f.b,0,normal,f.c);domainHeroPartAfterHit(f.a,{source:f.b,target:f.q,kind:'scrap_mech',heroPrimary:true,heroEntity:p,attackId:'hit'},3,f.c);f.a.tick=145;const back=domainHeroWeapon(f.a,f.b,0,normal,f.c);assert.equal(back.r,7);assert.equal(back.x2,undefined);assert.equal(f.b.domainState.scrapParts[0].recovered,true);
});
test('symbiote changes a living active tip trajectory, keeps actual HP and selected-part identity',()=>{
  const f=scene('symbiote'),s=f.b.hero;s.phase='tentacle';s.side=0;f.a.tick=109;const hp=s.parts.map(p=>p.hp),normal=weapon(f.b);
  const advanced=domainHeroWeapon(f.a,f.b,0,normal,f.c);assert.notEqual(advanced.y,normal.y);assert.equal(advanced.domainPartIndex,0);assert.deepEqual(s.parts.map(p=>p.hp),hp);
  f.b.domainState.grade=18;const first=domainHeroWeapon(f.a,f.b,0,normal,f.c);assert.notEqual(first.y,advanced.y);
  s.parts[0].hp=0;assert.equal(domainHeroWeapon(f.a,f.b,0,normal,f.c),normal);s.side=1;f.b.domainState.grade=19;assert.equal(domainHeroWeapon(f.a,f.b,1,normal,f.c).domainPartIndex,1);assert.equal(s.parts[0].hp,0,'no resurrected collider');
  f.b.domainState.status='spent';assert.equal(domainHeroWeapon(f.a,f.b,1,normal,f.c),normal);
});
test('sand returns one actually spent grain only after an applied primary hit, with the shared bank cap',()=>{
  const f=scene('sand_regent');Object.assign(f.b.hero,{root:'hand',aim:0,resource:3});domainHeroCue(f.a,f.b,'windup',f.c);f.b.x=65;f.b.hero.resource-=2;
  const options=domainSandStrike(f.a,f.b,f.c,2);assert.equal(options.origin.x,55,'hand warning origin is fixed');const h={source:f.b,target:f.q,kind:'sand_regent',heroPrimary:true,attackId:'hand',...options};
  domainHeroPartAfterHit(f.a,h,0,f.c);assert.equal(f.b.hero.resource,1);domainHeroPartAfterHit(f.a,{...h,reactive:true},4,f.c);assert.equal(f.b.hero.resource,1);
  domainHeroPartAfterHit(f.a,h,4,f.c);assert.equal(f.b.hero.resource,2);domainHeroPartAfterHit(f.a,h,4,f.c);assert.equal(f.b.hero.resource,2,'one refund per paid root');
  f.b.hero.root='unpaid';domainHeroPartAfterHit(f.a,{...h,attackId:'unpaid'},4,f.c);assert.equal(f.b.hero.resource,2);f.b.domainState.status='spent';assert.deepEqual(domainSandStrike(f.a,f.b,f.c,2),{});
});
test('Lv18 sand uses the same paid bank but does not receive the Lv19 hit-earned refund',()=>{
  const f=scene('sand_regent',17);Object.assign(f.b.hero,{root:'hand',aim:0,resource:3});domainHeroCue(f.a,f.b,'windup',f.c);f.b.hero.resource=1;const x=domainSandStrike(f.a,f.b,f.c,2);domainHeroPartAfterHit(f.a,{source:f.b,target:f.q,kind:'sand_regent',heroPrimary:true,attackId:'hand',...x},5,f.c);assert.equal(f.b.hero.resource,1);
});
test('actual admitted captures change gulper body and a two-food warning locks the evolved release angle',()=>{
  const f=scene('gulper'),{a,b,q}=f;Object.assign(b.hero,{phase:'mouth',until:200,aim:0,mouthAim:0,ateThisMouth:false});
  const food=n=>({id:'food'+n,kind:'crescent',owner:q,creatorId:q.id,damageOwnerId:q.id,field:false,x:b.x+25,y:b.y+(n?3:-3),vx:-300,vy:0,r:3,power:.1,born:-1,expires:300,hit:new Set(),maxTargets:1,rootAttackId:'food'+n,tags:['physical','small','capturable']});
  a.objects.push(food(0));step(a,2);assert.equal(b.hero.resource,1);b.hero.ateThisMouth=false;b.hero.phase='mouth';b.hero.until=a.tick+30;a.objects.push(food(1));step(a,2);assert.equal(b.hero.resource,2);assert.equal(b.domainState.foodRoots.length,2);
  const ordinary={r:b.hero.baseR*1.16,mass:b.hero.baseMass*1.2,speed:0},body=domainGulperBody(a,b,ordinary);assert.ok(body.mass>ordinary.mass);assert.ok(body.r>ordinary.r);
  b.hero.until=a.tick+1;step(a);assert.equal(b.hero.phase,'spit-warning');assert.ok(Number.isFinite(b.hero.domainFedAim));const aim=b.hero.aim;q.y=180;step(a,10);assert.equal(b.hero.aim,aim,'warning direction stays fixed');
  b.domainState.status='spent';assert.equal(domainGulperBody(a,b,ordinary),ordinary);assert.equal(b.hero.resource,2,'domain end does not mint or delete food');
});
test('empty gulper receives neither body growth nor evolved spit steering',()=>{
  const f=scene('gulper'),ordinary={r:f.b.r,mass:f.b.cl.mass,speed:0};assert.equal(domainGulperBody(f.a,f.b,ordinary),ordinary);f.b.hero.aim=.4;domainHeroCue(f.a,f.b,'spit-warning',f.c);assert.equal(f.b.hero.aim,.4);assert.equal(f.events.some(e=>e.type==='domain-release-path'),false);
});

for(const id of ['sand_regent','scrap_mech','symbiote','volt_yoyo'])test(`${id} preserves actual ordinary damage across the opponent domain boundary`,()=>{
  const run=spent=>{const f=scene(id),{a,b,q,c}=f;step(a,2);q.domainState.status='warning';q.domainState.warningAt=a.tick-18;domainTick(a,c);
    const x=id==='symbiote'?98:id==='scrap_mech'?109:id==='volt_yoyo'?108:115;Object.assign(b,{x,px:x,y:100,py:100,vx:0,vy:0,kx:0,ky:0,heading:0});Object.assign(q,{x:155,px:155,y:id==='symbiote'?77:100,py:id==='symbiote'?77:100,vx:0,vy:0,kx:0,ky:0});
    Object.assign(b.hero,{root:'ordinary-root',aim:0,next:1e6});b.hero.marks.clear();
    if(id==='sand_regent'){Object.assign(b.hero,{phase:'windup',until:a.tick+1,resource:3});domainHeroCue(a,b,'windup',c);}
    if(id==='scrap_mech'){b.hero.resource=2;b.angle=-.032;}
    if(id==='symbiote')Object.assign(b.hero,{phase:'tentacle',side:0,until:a.tick+20});
    if(id==='volt_yoyo')Object.assign(b.hero,{phase:'extend',until:a.tick+24,tipHits:new Map()});
    if(spent)b.domainState.status='spent';const hp=q.hp;step(a);return {damage:hp-q.hp,resource:b.hero.resource,sandRefunded:b.domainState.sandSpent?.refunded??false,scrapHit:b.domainState.scrapParts?.some(p=>p?.effectiveRoot)??false,yoyoHit:b.domainState.yoyo?.hit??false};};
  const normal=run(true),active=run(false);assert.ok(normal.damage>0,'ordinary attack really contacts the outside target');assert.ok(Math.abs(active.damage-normal.damage)<1e-8,`${id}: active ${active.damage}, normal ${normal.damage}`);assert.equal(active.resource,normal.resource,'outside ordinary hit cannot grant territory-only resources');assert.equal(active.sandRefunded,false);assert.equal(active.scrapHit,false);assert.equal(active.yoyoHit,false);
});
test('added-only melee geometry cannot leak across another region or after expiry',()=>{
  const f=scene('scrap_mech'),{a,b,q,c}=f;q.domainState.status='warning';q.domainState.warningAt=a.tick-18;domainTick(a,c);Object.assign(q,{x:153,y:100});
  const hit=()=>({source:b,target:q,power:1,domainId:b.domainState.id,heroBudgetIds:[b.awakeningState.root],domainNormal:{shape:'circle',x:115,y:100,r:7,power:.65,budgetIds:[]}});
  const h=hit();domainPrepareHit(a,h,{x:140,y:100});assert.equal(h.cancelled,true);b.domainState.status='spent';const after=hit();domainPrepareHit(a,after,{x:140,y:100});assert.equal(after.cancelled,true);
});
