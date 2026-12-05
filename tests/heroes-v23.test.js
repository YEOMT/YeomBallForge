import {prepareSignatureFixture} from './domain-fixtures.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,arenaSnapshot,primeEvolutionDemo} from '../packages/sim/arena.js';
import {BALL_CATALOG,getBallChoices} from '../packages/content/balls.js';
import {AWAKENINGS,HERO_AWAKENING_META} from '../packages/content/awakening.js';
import {HERO_IDS,HEROES} from '../packages/content/heroes.js';
import {compatibleTraits} from '../packages/content/traits.js';
import {heroContractMetrics,applyHardControl} from '../packages/sim/hero-contracts.js';
import {createDemoArena} from '../packages/sim/demo.js';
import {createHeroFinisherFixture} from '../tools/domain-v24-finisher-fixtures-heroes.mjs';
const form=(id,tier=5,extra={})=>{const f=BALL_CATALOG.find(f=>f.classId===id&&f.tier===tier);return {...f,ballId:f.id,id:'a',name:id,...extra};};
function scene(id,{tier=5,traitId=null,enemy='basic',distance=50}={}){const a=createArena([form(id,tier,{traitId}),form(enemy,enemy==='basic'?19:5,{id:'b'})],{seed:2301});for(const [i,b]of a.balls.entries()){Object.assign(b,{x:80+i*distance,y:108,px:80+i*distance,py:108,vx:0,vy:0,kx:0,ky:0,heading:i?Math.PI:0,next:99999});b.cl.speed=0;}a.balls[0].hero.next=1;return a;}
function steps(a,n){let events=[];for(let i=0;i<n&&!a.done;i++){const seq=a.seq;stepArena(a);events.push(...a.events.filter(e=>e.seq>seq));}return events;}
function incoming(a,{power=1,push=0,tags=['physical','metal','small','capturable','reflectable'],x}={}){const [b,q]=a.balls;const o={id:'incoming-'+(++a.serial),kind:'crescent',owner:q,field:false,x:x??b.x+15,y:b.y,vx:-300,vy:0,r:5,power,push,tags,born:-1,expires:a.tick+30,hit:new Set(),maxTargets:1,rootAttackId:'incoming-root-'+a.serial,reflected:0};a.objects.push(o);return o;}

test('all new legal forms and pack choices preserve original early pools and limited packs',()=>{
  assert.equal(BALL_CATALOG.length,788);assert.equal(HERO_IDS.length,28);
  for(const id of HERO_IDS){assert.equal(BALL_CATALOG.filter(f=>f.classId===id).length,10);assert.equal(compatibleTraits(id).length,3);}
  for(const packId of ['all','intro','defense'])for(let tier=18;tier>=11;tier--)assert.equal(getBallChoices({level:20-tier,pendingChoice:true,packId}).length,2);
  assert.equal(getBallChoices({level:10,path:'fire',pendingChoice:true}).length,18);
  assert.equal(getBallChoices({level:10,path:'fire',pendingChoice:true,packId:'intro'}).filter(f=>HERO_IDS.includes(f.classId)).length,0);
});
test('representative one punch has real charge, fixed warning, hit/miss and recoil recovery',()=>{
  const a=scene('one_punch'),[b,q]=a.balls;steps(a,230);assert.equal(q.hp,q.maxHp);assert.equal(b.hero.phase,'fist-warning');
  const events=steps(a,28);assert.ok(q.hp<q.maxHp);assert.ok(q.kx>100);assert.equal(b.hero.phase,'folded');assert.ok(events.some(e=>e.kind==='hero-fist'&&e.type==='hit'&&e.damage>0));
  const miss=scene('one_punch');steps(miss,230);miss.balls[1].y=30;steps(miss,30);assert.equal(miss.balls[1].hp,miss.balls[1].maxHp);assert.equal(miss.balls[0].hero.phase,'folded');
});
test('sand spends same finite resource on real front defense and never attacks with negative stock',()=>{
  const a=scene('sand_regent'),[b]=a.balls;b.hero.next=9999;incoming(a);const hp=b.hp;steps(a,1);assert.ok(b.hp<hp);assert.ok(b.blocked>0);assert.equal(b.hero.resource,2);
  b.blockedAt=-999;incoming(a);steps(a,1);b.blockedAt=-999;incoming(a);steps(a,1);assert.equal(b.hero.resource,0);
  b.hero.next=a.tick;const hits=steps(a,32).filter(e=>e.kind==='sand_regent'&&e.type==='hit');assert.equal(hits.length,0);assert.ok(b.hero.resource>=0);
});
test('magnetic field bends tagged metal without changing damage owner and denies untagged energy',()=>{
  const a=scene('magnet_lord'),[b,q]=a.balls;steps(a,2);const field=a.objects.find(o=>o.kind==='hero-magnetic-field');assert.ok(field);
  const metal={id:'metal-fixture',kind:'fixture',owner:q,field:false,x:b.x+30,y:b.y+20,vx:180,vy:0,r:3,power:.1,born:-1,expires:100,hit:new Set(),maxTargets:1,tags:['metal','physical']};
  const energy={...metal,id:'energy-fixture',y:b.y-20,hit:new Set(),tags:['energy']};a.objects.push(metal,energy);steps(a,1);
  assert.notEqual(metal.vy,0);assert.equal(energy.vy,0);assert.equal(metal.owner,q);assert.ok(Math.abs(Math.hypot(metal.vx,metal.vy)-180)<1e-7);
});
test('symbiote has four counted colliders, actual independent part damage and timed regrowth',()=>{
  const a=scene('symbiote'),[b,q]=a.balls;steps(a,3);assert.equal(heroContractMetrics(a).usage.proxy,4);
  const part=b.hero.parts[0],tip=a.heroProxies.find(p=>p.index===0);assert.ok(tip.hp>0);const hp=b.hp;
  a.objects.push({id:'part-hit',kind:'fixture',owner:q,field:false,x:tip.x+10,y:tip.y,vx:-300,vy:0,r:7,power:10,born:-1,expires:100,hit:new Set(),maxTargets:1,rootAttackId:'part-hit'});
  steps(a,2);assert.equal(part.hp,0);assert.equal(b.hp,hp);assert.equal(b.kills,0);const regrow=part.regrowAt;steps(a,regrow-a.tick);assert.ok(part.hp>0);
});
test('chronarch freezes only target motion while tick DOT and expiry continue',()=>{
  const a=scene('chronarch'),[b,q]=a.balls;steps(a,2);const field=a.objects.find(o=>o.kind==='hero-time-field');field.x=q.x;field.y=q.y;field.readyAt=a.tick+1;field.expires=field.readyAt+9;q.vx=120;q.cl.speed=120;
  q.dots.set('fixture',{owner:b,kind:'poison',power:.2,stacks:1,next:a.tick+2,end:a.tick+8,attackId:'dot'});steps(a,1);const x=q.x,hp=q.hp;steps(a,4);assert.equal(q.x,x);assert.ok(q.hp<hp);assert.equal(applyHardControl(a,q,{duration:15}),0);steps(a,7);assert.ok(q.x>x);assert.equal(q.dots.size,0);
});
test('room swap preserves health and actor identity and resets sweep origin',()=>{
  const a=scene('room_surgeon',{distance:60}),[b,q]=a.balls;steps(a,2);const field=a.objects.find(o=>o.kind==='hero-room-zone');field.readyAt=a.tick+1;const old=[b.x,q.x],hp=[b.hp,q.hp];steps(a,1);
  assert.equal(b.x,old[1]);assert.equal(q.x,old[0]);assert.equal(b.px,b.x);assert.deepEqual([b.hp,q.hp],hp);assert.equal(b.id,'a');assert.equal(q.id,'b');assert.ok(a.events.some(e=>e.type==='swap'));
});
test('bomb pair uses staggered launch/fuse, one chain budget and genuine self damage',()=>{
  const a=scene('fuse_bomber',{distance:120}),[b,q]=a.balls;steps(a,2);const bombs=a.objects.filter(o=>o.kind==='hero-bomb');assert.equal(bombs.length,2);assert.equal(bombs[1].launchAt-bombs[0].launchAt,18);assert.equal(new Set(bombs.map(o=>o.rootAttackId)).size,1);
  for(const bomb of bombs){bomb.x=b.x+12;bomb.y=b.y;bomb.vx=bomb.vy=0;bomb.phase='armed';bomb.armAt=0;bomb.launchAt=0;}bombs[0].fuseAt=a.tick+1;const hp=b.hp;steps(a,1);assert.ok(b.hp<hp);assert.equal(b.kills,0);assert.equal(b.effective,0);assert.ok(bombs[1].fuseAt<=a.tick+9);assert.equal(q.hp,q.maxHp);
});
test('turret is attackable, charges shots and does not count as a participant or kill',()=>{
  const a=scene('turret_engineer',{distance:100}),[b,q]=a.balls;steps(a,3);const turret=a.objects.find(o=>o.kind==='hero-turret');assert.ok(turret.hp>0);assert.equal(a.objects.filter(o=>o.kind==='hero-turret-shot').length,0);steps(a,14);assert.ok(a.objects.some(o=>o.kind==='hero-turret-shot'));
  b.x=b.px=turret.x-40;incoming(a,{power:20,x:turret.x+18});steps(a,3);assert.equal(turret.hp,0);assert.equal(q.kills,0);assert.equal(a.balls.length,2);assert.equal(b.hero.stage,0);assert.ok(b.hero.next>=a.tick+110);
});
for(const id of HERO_IDS)test(`new hero natural physics is deterministic and finite: ${id}`,()=>{
  const run=()=>{const a=createArena([form(id),form('blade',5,{id:'b'})],{seed:2317,outcomePolicy:'ranking'});while(!a.done)stepArena(a);return a;};
  const a=run(),b=run();assert.deepEqual(arenaSnapshot(a),arenaSnapshot(b));assert.ok(a.results.every(r=>Number.isFinite(r.hp)&&Number.isFinite(r.damage)));const usage=heroContractMetrics(a).usage;assert.ok(usage.field<=30&&usage.projectile<=120&&usage.proxy<=120);assert.ok(a.events.length<=128);
});
for(const id of HERO_IDS)test(`prepared Lv.20 domain uses one signature; uncharged Lv.19 cannot activate early: ${id}`,()=>{
  const existingObjectFixture=['thread_puppet','ember_pact'].includes(id);
  const a=existingObjectFixture?createHeroFinisherFixture(id):['volt_yoyo','scrap_mech'].includes(id)?scene(id,{tier:1,distance:id==='volt_yoyo'?45:35}):createDemoArena(id,{awakening:true,signatureFixture:true});
  if(id==='one_punch')steps(a,240);
  if(id==='volt_yoyo'){primeEvolutionDemo(a,a.balls[0]);a.balls[0].hero.next=1;for(let i=0;i<45&&!a.balls[0].hero.effectiveTipRoot;i++)steps(a,1);assert.ok(a.balls[0].hero.effectiveTipRoot,'actual head hit before late-domain opportunity');}
  if(!existingObjectFixture)prepareSignatureFixture(a);
  if(id==='scrap_mech'){primeEvolutionDemo(a,a.balls[0]);a.balls[0].angle=-.032;for(let i=0;i<55&&!a.balls[0].domainState.scrapParts?.some(p=>p?.recovered);i++)steps(a,1);assert.ok(a.balls[0].domainState.scrapParts?.some(p=>p?.recovered),'actual detached-part hit and physical return');a.balls[0].hero.next=a.tick+1;}
  const events=steps(a,360);assert.equal(events.filter(e=>e.type==='domain-finisher'&&e.sourceId===a.balls[0].id).length,1,id);assert.equal(a.balls[0].awakeningState.actionCount,1);assert.ok(a.balls[0].awakeningState.used);
  const bad=scene(id,{tier:2});primeEvolutionDemo(bad,bad.balls[0]);steps(bad,360);assert.equal(bad.balls[0].awakeningState.used,false);
});


test('T1 ignition burns the inner circle then outer ring after fifteen fixed ticks without doubling a target',()=>{
  const a=scene('spark_alchemist',{tier:1,distance:130}),[b,q]=a.balls;primeEvolutionDemo(a,b);prepareSignatureFixture(a,b);b.hero.next=a.tick+24;steps(a,25);const o=a.objects.find(o=>o.kind==='hero-powder');assert.ok(o?.awakeningId);o.x=150;o.y=108;o.ignited=true;q.x=q.px=192;q.y=q.py=108;const hp=q.hp;
  steps(a,1);assert.equal(o.phase,'inner-fire');assert.equal(q.hp,hp);assert.ok(o.innerR<o.r);
  steps(a,14);assert.equal(q.hp,hp);steps(a,1);assert.ok(q.hp<hp);assert.equal(o.phase,'outer-fire');assert.equal(a.events.filter(e=>e.type==='hit'&&e.kind==='hero-powder'&&e.targetId===q.id).length,1);
});

test('only a supported cutting projectile can sever the real puppet tether and trigger rebuild delay',()=>{
  for(const [kind,cut]of [['fixture',false],['crescent',true]]){
    const a=scene('thread_puppet',{distance:150}),[b,q]=a.balls;steps(a,3);const puppet=a.objects.find(o=>o.kind==='hero-puppet');puppet.x=135;puppet.y=108;applyHardControl(a,puppet,{duration:9});
    a.objects.push({id:'tether-cutter',kind,owner:q,field:false,x:108,y:88,vx:0,vy:300,r:3,power:.3,born:-1,expires:100,hit:new Set(),maxTargets:1,rootAttackId:'cut-fixture',tags:['physical','metal','small']});
    const events=steps(a,5);assert.equal(events.some(e=>e.kind==='hero-puppet-thread'&&e.type==='part-break'),cut);if(cut){assert.ok(b.hero.next>=a.tick+110);assert.equal(q.kills,0);}else assert.ok(a.objects.includes(puppet));
  }
});

test('grown finite boundary changes the actual radial force once and never acts after energy is empty',()=>{
  const a=scene('infinity_adept',{distance:100}),[b,q]=a.balls;b.hero.stage=1;steps(a,2);const o=a.objects.find(o=>o.kind==='hero-space-barrier');q.x=q.px=o.x+60;q.y=q.py=o.y;q.kx=q.ky=0;steps(a,1);assert.ok(q.kx<0);
  a.tick=o.born+30;q.x=q.px=o.x+60;q.y=q.py=o.y;q.vx=q.vy=q.kx=q.ky=0;steps(a,1);assert.ok(q.kx>0);assert.equal(o.polarity,'repel');
  o.energy=0;q.x=q.px=o.x+60;q.y=q.py=o.y;q.vx=q.vy=q.kx=q.ky=0;steps(a,1);assert.equal(q.kx,0);
});

test('flash warning carries a bounded fixed path and later target movement does not retarget it',()=>{
  const a=scene('flash_draw',{tier:1,distance:150}),[b,q]=a.balls;primeEvolutionDemo(a,b);prepareSignatureFixture(a,b);b.hero.next=a.tick+24;steps(a,25);assert.equal(b.hero.phase,'draw-warning');assert.ok(b.hero.path.length<=3);const fixed=structuredClone(b.hero.path),start={x:b.x,y:b.y};q.y=30;steps(a,10);assert.deepEqual(b.hero.path,fixed);assert.equal(b.x,start.x);assert.equal(b.y,start.y);const snapshot=arenaSnapshot(a);assert.deepEqual(snapshot.balls.find(x=>x.id===b.id).hero.waypoints,fixed);
});

test('a gulper opening takes at most one projectile and keeps food for the later actual spit',()=>{
  const a=scene('gulper',{distance:140}),[b,q]=a.balls;steps(a,1);for(let i=0;i<2;i++)a.objects.push({id:'food-'+i,kind:'crescent',owner:q,field:false,x:b.x+23+i*10,y:b.y,vx:-180,vy:0,r:3,power:.1,born:-1,expires:100,hit:new Set(),maxTargets:1,rootAttackId:'food-'+i,tags:['physical','metal','small','capturable']});
  steps(a,10);assert.equal(b.hero.resource,1);steps(a,20);assert.equal(b.hero.resource,1);assert.equal(a.objects.some(o=>o.kind==='hero-spit'),false);assert.ok(b.r>b.hero.baseR);
});


test('T1 disc and cue route points are stationary visible warnings for eighteen ticks before motion',()=>{
  for(const id of ['photon_disc','cue_master']){const a=scene(id,{tier:1,distance:150}),b=a.balls[0];primeEvolutionDemo(a,b);prepareSignatureFixture(a,b);b.hero.next=a.tick+24;steps(a,25);const o=a.objects.find(o=>o.kind===(id==='photon_disc'?'hero-disc':'hero-cue'));assert.ok(o.awakeningId);assert.equal(o.launchAt-o.born,18);assert.equal(o.waypoints.length,id==='photon_disc'?2:3);const pos=[o.x,o.y];steps(a,o.launchAt-a.tick-1);assert.deepEqual([o.x,o.y],pos);assert.equal(arenaSnapshot(a).objects.find(p=>p.id===o.id).warning,true);steps(a,1);assert.notDeepEqual([o.x,o.y],pos);assert.equal(o.warning,false);}
});

test('balloon burst has an independent first-contact root despite an existing ordinary body cooldown',()=>{
  const a=scene('balloon_brawler',{distance:100}),[b,q]=a.balls;b.hero.phase='air-dash';b.hero.until=24;b.hero.aim=0;b.hero.root='independent-burst';b.hero.dashHits=new Set();b.immunity.set('body/'+q.id,36);q.x=q.px=b.x+25;q.y=q.py=b.y;const hp=q.hp;const events=steps(a,1);assert.ok(q.hp<hp);assert.equal(events.filter(e=>e.type==='hit'&&e.kind==='balloon_brawler').length,1);assert.equal(events.filter(e=>e.type==='hit'&&e.kind==='body'&&e.sourceId===b.id).length,0);
});

test('balloon natural state cycle starts inflation every 180 ticks rather than adding cooldown after recovery',()=>{
  const a=scene('balloon_brawler',{distance:160});a.balls[1].x=a.balls[1].px=250;a.balls[1].y=a.balls[1].py=20;const events=steps(a,365).filter(e=>e.type==='skill'&&e.kind==='balloon_brawler'&&e.phase==='inflate'&&e.duration===48);assert.ok(events.length>=2);assert.equal(events[1].tick-events[0].tick,180);
});


test('promoting an existing normal cue to T1 caps repeated actual contacts at one 1.8A shot',()=>{
  const a=scene('cue_master',{tier:1,distance:150}),[b,q]=a.balls;steps(a,3);const o=a.objects.find(o=>o.kind==='hero-cue');assert.equal(o.awakeningId,undefined);primeEvolutionDemo(a,b);prepareSignatureFixture(a,b);b.hero.next=a.tick+19;steps(a,20);assert.ok(o.awakeningId);assert.equal(a.objects.filter(p=>p.kind==='hero-cue').length,1);
  // High HP isolates the specified 1.8A shot cap from the stricter 30%-HP awakening cap.
  q.hp=q.maxHp=q.initialMaxHp=1000;o.launchAt=0;o.waypoints=undefined;b.hero.next=9999;let total=0;
  for(let i=0;i<2;i++){if(i)a.tick+=36;q.x=q.px=210;q.y=q.py=108;q.vx=q.vy=q.kx=q.ky=0;o.x=191;o.y=108;o.vx=220;o.vy=0;total+=steps(a,1).filter(e=>e.type==='hit'&&e.kind==='hero-cue'&&e.targetId===q.id).reduce((n,e)=>n+e.damage,0);}
  assert.ok(total>0);assert.ok(total<=1.8*b.atk+.11,'later contacts cannot inherit the old normal 2.4A cap');
});


test('a real normal hit with prepared prerequisites cannot bypass the hero-specific T1 resource, health, or healthy-part conditions',()=>{
  for(const id of ['tai_chi','scrap_mech','sand_regent','symbiote']){
    const a=scene(id,{tier:1,distance:45}),[b,q]=a.balls;primeEvolutionDemo(a,b);a.tick=18;b.hero.next=19;b.hero.aim=0;
    if(id==='tai_chi'){b.hero.resource=40;b.hero.phase='windup';b.hero.until=19;}
    if(id==='sand_regent'){b.hero.resource=2;b.hero.phase='windup';b.hero.until=19;}
    if(id==='scrap_mech'){b.hp=b.maxHp*.6;b.hero.resource=0;b.angle=0;q.x=q.px=b.x+35;q.y=q.py=b.y;}
    if(id==='symbiote'){b.hero.parts[0].hp=0;b.hero.parts[0].regrowAt=9999;b.hero.phase='tentacle';b.hero.side=1;b.hero.until=50;b.hero.aim=0;q.x=q.px=b.x+Math.cos(.5)*52.8;q.y=q.py=b.y+Math.sin(.5)*52.8;}
    const events=steps(a,2);assert.ok(events.some(e=>e.type==='hit'&&e.sourceId===b.id&&e.kind===id),id+' actual normal hit');assert.equal(b.awakeningState.used,false,id+' cannot consume a generic awakening');assert.equal(events.some(e=>e.type==='awakening-start'),false,id);assert.equal(a.heroBudgets?.size??0,0,id);
  }
});


test('all hero T1 descriptions state their own effect and timing separately from the common safety timeout',()=>{
  for(const id of HERO_IDS){const d=AWAKENINGS[id];assert.notEqual(d.effect,HEROES[id].description);assert.equal(d.durationTicks,360);assert.equal(d.activationTimeoutTicks,360);assert.equal(d.budgetLifetime,'match');assert.equal(d.actionTiming,HERO_AWAKENING_META[id].actionTiming);assert.ok(d.description.includes(d.actionTiming));}
});

test('natural legal Lv.20 domains start from time/action charge with frozen owner ledgers',()=>{
  let starts=0;for(const id of HERO_IDS)for(const seed of [101,211]){const a=createArena([form(id,1),form('mace',1,{id:'b'})],{seed,outcomePolicy:'ranking'});while(!a.done){stepArena(a);for(const e of a.tickEvents)if(e.type==='domain-start'&&e.sourceId==='a'){starts++;assert.ok(e.rootAttackId.endsWith(':domain'),id+' single domain root');assert.equal(e.duration,480,id);assert.equal(a.heroBudgets?.get(e.rootAttackId)?.ownerId,'a',id+' real frozen ledger');}}}assert.ok(starts>0,'natural actions actually activate');
});


test('real captured food persists through the wait, actual fed spit hit advances growth, and warning aim stays fixed',()=>{
  const a=scene('gulper',{distance:140}),[b,q]=a.balls;steps(a,1);incoming(a,{x:b.x+22,power:.1});steps(a,3);assert.equal(b.hero.resource,1,'actual small projectile captured');assert.equal(b.hero.progress,0,'eating alone cannot farm growth');
  let shot=null;for(let i=0;i<280&&!shot;i++){steps(a,1);shot=a.objects.find(o=>o.kind==='hero-spit'&&o.ateFood);}assert.ok(shot?.ateFood,'real fed projectile preserves consumed-food flag');steps(a,35);assert.ok(b.hero.progress>=1,'actual fed hit drives growth');assert.equal(b.hero.resource,0);
  const warning=scene('gulper',{distance:140}),[g,target]=warning.balls;while(warning.tick<90&&g.hero.phase!=='spit-warning')steps(warning,1);assert.equal(g.hero.phase,'spit-warning');const fixed=g.hero.aim;target.y=30;steps(warning,8);assert.equal(g.hero.aim,fixed,'no pursuit after the explicit final warning starts');
});


test('fixed natural gulper/reactor seed panel contains real eating-hit evolution without priming',t=>{
  const rows=[];for(let seed=1;seed<=24;seed++){
    const a=createArena([form('reactor',5,{id:'O'}),form('gulper',5,{id:'G'})],{seed,outcomePolicy:'ranking'}),g=a.index.get('G'),fedRoots=new Set();let captures=0,fedHits=0;
    while(!a.done){stepArena(a);for(const o of a.objects)if(o.owner===g&&o.kind==='hero-spit'&&o.ateFood)fedRoots.add(o.rootAttackId);for(const e of a.tickEvents)if(e.sourceId===g.id){if(e.kind==='hero-gulp'&&e.captured)captures++;if(e.type==='hit'&&e.kind==='hero-spit'&&e.damage>0&&fedRoots.has(e.rootAttackId))fedHits++;}}
    if(g.hero.stage>=1){assert.ok(captures>=2,'growth requires actual captures');assert.ok(fedHits>=2,'growth requires actual fed hits');}
    rows.push({seed,captures,fedHits,stage:g.hero.stage});
  }
  t.diagnostic(JSON.stringify(rows));assert.ok(rows.some(r=>r.stage>=1),'predeclared contiguous panel has at least one natural completed growth');
});


test('spark actual ignition body hits advance at two and four distinct roots, then enable its own T1 action',()=>{
  // Positions are prepared; ignition, damage, cooldown, growth and T1 are real simulation actions.
  const a=scene('spark_alchemist',{tier:1,distance:70}),[b,q]=a.balls;
  for(let cycle=1;cycle<=4;cycle++){
    if(cycle>1)steps(a,b.hero.next-a.tick-1);
    Object.assign(q,{x:150,px:150,y:108,py:108,vx:0,vy:0,kx:0,ky:0});
    steps(a,1);const powder=a.objects.find(o=>o.kind==='hero-powder');assert.ok(powder);assert.equal(powder.ignited,undefined);
    const events=steps(a,45),hits=events.filter(e=>e.type==='hit'&&e.kind==='hero-powder'&&e.damage>0&&e.rootAttackId===powder.rootAttackId);
    assert.equal(hits.length,1,'real spark must ignite this field and hit the enemy');
    assert.equal(b.hero.progress,cycle);assert.equal(b.hero.stage,Math.floor(cycle/2));
    assert.equal(b.awakeningState.used,false,'growth never consumes T1 itself');
  }
  assert.equal(b.awakeningState.status,'charging','growth and domain charge remain separate');steps(a,Math.max(0,b.hero.next-a.tick-30));prepareSignatureFixture(a,b);steps(a,Math.max(1,b.hero.next-a.tick));
  const awakened=a.objects.find(o=>o.kind==='hero-powder'&&o.awakeningId);assert.ok(awakened,'new awakened powder is distinct from lingering previous ordinary powder');
  assert.equal(b.awakeningState.actionCount,1);assert.equal(a.heroBudgets.get(b.awakeningState.root).ownerId,b.id);
});

test('spark growth excludes zero damage, chained ignition, and owner-only overlap',()=>{
  for(const mode of ['zero','chain','self']){
    const a=scene('spark_alchemist',{distance:70}),[b,q]=a.balls;steps(a,2);const powder=a.objects.find(o=>o.kind==='hero-powder');
    powder.ignited=true;b.hero.igniteAt=0;
    if(mode==='zero')powder.power=0;
    if(mode==='chain')powder.chainDepth=1;
    if(mode==='self'){powder.x=b.x;powder.y=b.y;q.x=q.px=250;}
    const hp=q.hp,ownerHp=b.hp;const events=steps(a,1);
    assert.equal(b.hero.progress,0,mode+' cannot grow');assert.equal(b.hp,ownerHp,'own powder never harms its owner');
    if(mode==='chain')assert.ok(q.hp<hp,'a real positive derived hit still cannot grow');
    else assert.equal(events.some(e=>e.type==='hit'&&e.kind==='hero-powder'&&e.damage>0),false);
  }
});

test('spark part interception cannot masquerade as an effective body ignition',()=>{
  const a=scene('spark_alchemist',{enemy:'turret_engineer',distance:70}),[b,q]=a.balls;q.hero.next=1;steps(a,3);
  const powder=a.objects.find(o=>o.kind==='hero-powder'),turret=a.objects.find(o=>o.kind==='hero-turret');assert.ok(turret?.hp>0);
  Object.assign(turret,{x:128,y:108,fireAt:9999});Object.assign(q,{x:153,px:153,y:108,py:108,vx:0,vy:0,kx:0,ky:0});
  powder.ignited=true;b.hero.igniteAt=0;const hp=q.hp;const events=steps(a,1);
  assert.ok(events.some(e=>e.type==='part-hit'&&e.sourceId===b.id&&e.damage>0),'actual part takes the attack');
  assert.equal(q.hp,hp);assert.equal(b.hero.progress,0,'part damage is not a valid enemy-body ignition');
});

test('one spark ignition hitting two opponents counts as only one effective root',()=>{
  const a=createArena([form('spark_alchemist'),form('basic',19,{id:'b'}),form('basic',19,{id:'c'})],{seed:2301});
  for(const [i,b]of a.balls.entries()){Object.assign(b,{x:i?143:80,y:i===1?88:i===2?128:108,vx:0,vy:0,kx:0,ky:0,next:9999,heading:0});b.px=b.x;b.py=b.y;b.cl.speed=0;}const b=a.balls[0];b.hero.next=1;steps(a,2);
  const powder=a.objects.find(o=>o.kind==='hero-powder');powder.x=118;powder.y=108;powder.ignited=true;b.hero.igniteAt=0;
  const events=steps(a,1).filter(e=>e.type==='hit'&&e.kind==='hero-powder'&&e.damage>0);assert.equal(events.length,2);assert.equal(b.hero.progress,1);
});

test('fixed natural spark/decoy seed panel contains actual ignition growth without priming',t=>{
  // Radius17 changes a seed's trajectories. Keep the old101 seed, disclose the
  // complete fixed101..112 panel, and require every growth ledger to be real.
  const rows=[];for(let seed=101;seed<=112;seed++){
    const a=createArena([form('spark_alchemist',1),form('decoy',1,{id:'b'})],{seed,outcomePolicy:'ranking'}),b=a.index.get('a'),roots=new Set();let ignitions=0;
    while(!a.done){stepArena(a);for(const e of a.tickEvents)if(e.sourceId===b.id){if(e.type==='skill'&&e.kind==='hero-ignition')ignitions++;if(e.type==='hit'&&e.kind==='hero-powder'&&e.damage>0)roots.add(e.rootAttackId);}}
    assert.equal(b.hero.progress,Math.min(4,roots.size));rows.push({seed,ignitions,roots:roots.size,stage:b.hero.stage});
  }t.diagnostic(JSON.stringify(rows));assert.ok(rows.some(r=>r.ignitions>=2&&r.roots>=2&&r.stage>=1));
});

function pose(b,x,y=108){Object.assign(b,{x,px:x,y,py:y,vx:0,vy:0,kx:0,ky:0});}
function placeInterceptor(turret,q,blocked){turret.x=blocked?q.x-25:250;turret.y=blocked?q.y:25;turret.fireAt=99999;}

test('domino growth needs two actual positive body hits, excluding a zero first fall or an intercepted second fall',()=>{
  for(const blockedStep of [0,1,2]){
    const a=scene('domino_builder',{enemy:'turret_engineer',distance:150}),[b,q]=a.balls;q.hero.next=1;steps(a,26);
    const o=a.objects.find(o=>o.kind==='hero-domino'),turret=a.objects.find(o=>o.kind==='hero-turret');assert.ok(o&&turret);
    o.x=120;o.y=108;o.index=0;o.hit.clear();o.hitCount=new Map();o.effectiveHits=new Map();o.expires=a.tick+100;
    const attack=b.atk;for(let fall=1;fall<=2;fall++){pose(q,o.x+20);placeInterceptor(turret,q,blockedStep===2&&fall===2);b.atk=blockedStep===1&&fall===1?0:attack;o.nextAt=a.tick+1;const hp=q.hp,events=steps(a,1);if(blockedStep===fall){assert.equal(q.hp,hp);if(fall===2)assert.ok(events.some(e=>e.type==='part-hit'));}else assert.ok(q.hp<hp);}
    assert.equal(b.hero.progress,blockedStep?0:1,'both falls must apply enemy body damage');
  }
});

test('room growth requires a legal swap followed by positive body cut damage, not an intercepted cut',()=>{
  for(const blocked of [false,true]){
    const a=scene('room_surgeon',{enemy:'turret_engineer',distance:60}),[b,q]=a.balls;q.hero.next=1;steps(a,3);
    const o=a.objects.find(o=>o.kind==='hero-room-zone'),turret=a.objects.find(o=>o.kind==='hero-turret');placeInterceptor(turret,q,false);pose(b,80);pose(q,140);o.readyAt=a.tick+1;
    steps(a,1);assert.equal(o.swapped,true);assert.equal(b.hero.progress,0,'swap alone never grows');
    // The target is at the original owner position after the real swap.
    pose(q,80);turret.x=blocked?105:250;turret.y=blocked?108:25;turret.fireAt=99999;o.readyAt=a.tick+1;
    const hp=q.hp,events=steps(a,1);if(blocked){assert.equal(q.hp,hp);assert.ok(events.some(e=>e.type==='part-hit'));}else assert.ok(q.hp<hp);
    assert.equal(b.hero.progress,blocked?0:1);
  }
});

test('trickster growth requires the same enemy to take actual spring and anvil damage',()=>{
  for(const blockedStep of [0,1,2]){
    const a=scene('trickster',{enemy:'turret_engineer',distance:150}),[b,q]=a.balls;q.hero.next=1;steps(a,3);
    const o=a.objects.find(o=>o.kind==='hero-spring'),turret=a.objects.find(o=>o.kind==='hero-turret');assert.ok(o&&turret);
    pose(q,110);placeInterceptor(turret,q,false);const attack=b.atk;if(blockedStep===1)b.atk=0;const firstHp=q.hp;steps(a,1);assert.equal(o.kind,'hero-anvil');
    if(blockedStep===1)assert.equal(q.hp,firstHp);else assert.ok(q.hp<firstHp);b.atk=attack;
    pose(b,80);pose(q,150);o.x=150;o.y=108;o.readyAt=a.tick+1;placeInterceptor(turret,q,blockedStep===2);
    const hp=q.hp,events=steps(a,1);if(blockedStep===2){assert.equal(q.hp,hp);assert.ok(events.some(e=>e.type==='part-hit'));}else assert.ok(q.hp<hp);
    assert.equal(b.hero.progress,blockedStep?0:1);
  }
});

test('disc return growth requires positive damage after a wall bounce and keeps the actual object root',()=>{
  for(const mode of ['valid','zero','hit-before-bounce']){
    const a=scene('photon_disc',{distance:140}),[b,q]=a.balls;steps(a,3);const o=a.objects.find(o=>o.kind==='hero-disc'),attack=b.atk;
    Object.assign(o,{x:q.x-20,y:q.y,vx:300,vy:0,bounces:mode==='hit-before-bounce'?0:1});if(mode==='zero')b.atk=0;
    const hp=q.hp;steps(a,1);assert.equal(q.hp<hp,mode!=='zero');assert.equal(b.hero.progress,0,'hit alone does not complete a return');
    b.atk=attack;b.hero.root='later-action-root';Object.assign(o,{x:b.x+b.r+o.r+4,y:b.y,returning:true,bounces:1});pose(q,220);
    const events=steps(a,1),returned=events.find(e=>e.type==='return-complete');assert.ok(returned);assert.equal(returned.rootAttackId,o.rootAttackId);
    assert.equal(b.hero.progress,mode==='valid'?1:0);
  }
});

test('puppet return growth requires applied body damage and cannot count a zero-damage contact',()=>{
  for(const positive of [false,true]){
    const a=scene('thread_puppet',{distance:140}),[b,q]=a.balls;steps(a,3);const o=a.objects.find(o=>o.kind==='hero-puppet'),attack=b.atk;
    pose(q,125);o.x=105;o.y=108;if(!positive)b.atk=0;const hp=q.hp;steps(a,1);assert.equal(q.hp<hp,positive);assert.equal(b.hero.progress,0);
    b.atk=attack;b.hero.root='later-action-root';o.returning=true;o.x=b.x+b.r+o.r-2;o.y=b.y;pose(q,220);
    const events=steps(a,1),returned=events.find(e=>e.type==='return-complete');assert.ok(returned);assert.equal(returned.rootAttackId,o.rootAttackId);assert.equal(b.hero.progress,positive?1:0);
  }
});

test('yoyo counts only applied primary head hits and does not add a second growth credit for returning',()=>{
  for(const positive of [false,true]){
    const a=scene('volt_yoyo',{distance:50}),[b,q]=a.balls;steps(a,3);b.hero.phase='extend';b.hero.until=a.tick+25;if(!positive)b.atk=0;
    const hp=q.hp;steps(a,1);assert.equal(q.hp<hp,positive);assert.equal(b.hero.progress,positive?1:0);
    b.hero.phase='retract';b.hero.until=a.tick+1;pose(q,220);const events=steps(a,1);assert.ok(events.some(e=>e.type==='return-complete'));assert.equal(b.hero.progress,positive?1:0);
  }
});
