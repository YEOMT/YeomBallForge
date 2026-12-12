import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {burningMultiplier,decideDuel,createDecisionLedger,recordEffectiveHostile} from '../packages/sim/knockout.js';
import {COMBAT} from '../packages/content/classes.js';
import {HEROES} from '../packages/content/heroes.js';

function arena(options={}){const {classes=['basic','basic'],...settings}=options;const a=createArena([{id:'a',name:'A',classId:classes[0],level:0},{id:'b',name:'B',classId:classes[1],level:0}],{seed:'v25-rules',outcomePolicy:'ranking',...settings});a.balls.forEach((b,i)=>{Object.assign(b,{x:60+i*160,y:55+i*100,px:60+i*160,py:55+i*100,vx:0,vy:0,kx:0,ky:0,next:99999});b.cl.speed=0;});return a;}
function queue(a,{source=a.balls[0],target=a.balls[1],kind='test',power=1,attackId='root',...extra}={}){a.pending.push({source,target,kind,power,attackId,nx:1,ny:0,x:target.x-target.r,y:target.y,...extra});}
function step(a,n=1){for(let i=0;i<n;i++)stepArena(a);}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);

test('a non-contact duel lasts exactly 2400 ticks with no pressure, HP drain, shrink or normal draw',()=>{
 const a=arena(),events=[];while(!a.done){step(a);events.push(...a.tickEvents);}
 assert.equal(a.tick,2400);assert.equal(a.inset,0);assert.ok(a.balls.every(b=>b.hp===b.maxHp));
 assert.equal(events.filter(e=>e.type==='burning-start').length,1);assert.equal(events.find(e=>e.type==='burning-start').tick,1800);
 assert.ok(!events.some(e=>e.kind==='pressure'||e.type==='hit'));assert.equal(a.outcome.draw,false);assert.equal(a.outcome.reason,'decision_time');
 assert.deepEqual(a.results.map(r=>r.rank),[1,2]);assert.equal(a.outcome.tieRule,'seeded_order');
 const s=arenaSnapshot(a);assert.equal(s.combatVersion,'2.6.0');assert.equal(s.burning,true);assert.equal(s.burningMultiplier,1.6);assert.ok(!('pressure' in s));assert.ok(!('pressureTick' in s));
 const frozen=structuredClone(s);step(a,20);assert.deepEqual(arenaSnapshot(a),frozen,'no damage, revive, or second settlement after the last legal tick');
});

function decisionPair(){return [{id:'a',hp:100,maxHp:200,tie:1,lethalTickHpRatio:.2,decisionLedger:createDecisionLedger()},{id:'b',hp:100,maxHp:200,tie:0,lethalTickHpRatio:.2,decisionLedger:createDecisionLedger()}];}
for(const rule of ['hp_ratio','effective_damage','max_root_damage','effective_roots','first_hit_tick','seeded_order'])test(`timeout uses raw ordered criterion: ${rule}`,()=>{
 const [a,b]=decisionPair();a.tie=0;b.tie=1;
 if(rule==='hp_ratio'){a.hp=100.00001;assert.equal(Math.round(a.hp*10),Math.round(b.hp*10));}
 if(rule==='effective_damage')a.decisionLedger.effective=.1;
 if(rule==='max_root_damage')a.decisionLedger.maxRoot=.1;
 if(rule==='effective_roots')a.decisionLedger.roots.set('real',.1);
 if(rule==='first_hit_tick'){a.decisionLedger.firstHitTick=5;b.decisionLedger.firstHitTick=6;}
 const r=decideDuel([b,a]);assert.equal(r.outcome.winnerId,'a');assert.equal(r.outcome.tieRule,rule);assert.equal(r.outcome.reason,'decision_time');
});
test('double KO compares hostile damage before lethal-tick HP, then root/first-hit/seed criteria',()=>{
 const [a,b]=decisionPair();a.hp=b.hp=0;a.decisionLedger.effective=.3;b.lethalTickHpRatio=.8;
 assert.equal(decideDuel([b,a]).outcome.tieRule,'effective_damage');assert.equal(decideDuel([b,a]).outcome.winnerId,'a');
 b.decisionLedger.effective=.3;assert.equal(decideDuel([a,b]).outcome.tieRule,'pre_lethal_hp');assert.equal(decideDuel([a,b]).outcome.winnerId,'b');
 a.lethalTickHpRatio=.8;a.decisionLedger.maxRoot=.2;assert.equal(decideDuel([b,a]).outcome.tieRule,'max_root_damage');
 b.decisionLedger.maxRoot=.2;a.decisionLedger.roots.set('real',.2);assert.equal(decideDuel([b,a]).outcome.tieRule,'effective_roots');
 b.decisionLedger.roots.set('real-b',.2);a.decisionLedger.firstHitTick=4;b.decisionLedger.firstHitTick=5;assert.equal(decideDuel([b,a]).outcome.tieRule,'first_hit_tick');
 b.decisionLedger.firstHitTick=4;assert.equal(decideDuel([b,a]).outcome.tieRule,'seeded_order');assert.equal(decideDuel([b,a]).outcome.reason,'decision_double_ko');
});
test('same-tick lethal hits are both applied, overkill excluded, array order never selects a winner',()=>{
 const run=reverse=>{const a=arena();const [x,y]=a.balls;x.hp=y.hp=1;queue(a,{source:x,target:y,power:10,attackId:'x'});queue(a,{source:y,target:x,power:20,attackId:'y'});if(reverse){a.balls.reverse();a.pending.reverse();}step(a);return a;};
 const a=run(false),b=run(true);assert.ok(a.balls.every(x=>x.hp===0));assert.equal(a.outcome.reason,'decision_double_ko');assert.deepEqual(a.outcome,b.outcome);
 for(const x of a.balls){close(x.damage,1);close(x.decisionLedger.effective,1/200);assert.equal(x.decisionLedger.roots.size,1);close(x.lethalTickHpRatio,1/200);}
});
test('double KO remembers tick-start HP before a same-tick contract HP cost',()=>{
 const a=arena({classes:['ember_pact','basic']}),[x,y]=a.balls;x.hero.next=99999;step(a); // Admit the real horn proxies first.
 x.hp=x.maxHp*.6;y.hp=y.maxHp*.6;x.hero.next=a.tick+1;
 // Disclosed earlier hostile damage balances the new tick's HP cost. The
 // equal tick-start HP must reach the next root criterion, not prefer the
 // participant whose timer did not pay a cost in this lethal tick.
 y.decisionLedger.effective=.04;
 queue(a,{source:x,target:y,power:100,attackId:'x-lethal'});queue(a,{source:y,target:x,power:100,attackId:'y-lethal'});step(a);
 assert.ok(a.tickEvents.some(e=>e.type==='cost'&&e.kind==='ember-pact'));close(x.lethalTickHpRatio,.6);close(y.lethalTickHpRatio,.6);assert.equal(a.outcome.reason,'decision_double_ko');assert.equal(a.outcome.tieRule,'max_root_damage');assert.equal(a.outcome.winnerId,x.id);
});
test('root ledger excludes self damage and merges DOT/reflection/wall descendants of the same hostile root',()=>{
 const a=arena(),[x,y]=a.balls;for(const [kind,source,target] of [['test',x,y],['poison',x,y],['wallslam',x,y],['test',x,x]])queue(a,{source,target,kind,power:.1,reactive:true,attackId:'same'});step(a);
 assert.equal(x.decisionLedger.roots.size,1);close(x.decisionLedger.effective,3/200);close(x.decisionLedger.maxRoot,3/200);close(x.damage,3);
 const before=x.decisionLedger.effective;recordEffectiveHostile(a,{source:x,target:x,attackId:'self'},999);recordEffectiveHostile(a,{source:null,target:y,attackId:'world'},999);close(x.decisionLedger.effective,before);
});
test('self KO awards the surviving opponent while retaining self cause',()=>{
 const a=arena(),x=a.balls[0];x.hp=1;queue(a,{source:x,target:x,power:100});step(a);assert.equal(a.outcome.winnerId,'b');assert.equal(a.outcome.reason,'ko');assert.equal(x.cause,'self');assert.equal(x.decisionLedger.effective,0);assert.equal(a.balls[1].kills,0);
});
test('decision epsilon is explicit and a seeded exact tie is input-order invariant',()=>{
 const [a,b]=decisionPair();a.hp+=1e-9;const d=decideDuel([a,b]);assert.equal(d.outcome.tieRule,'seeded_order');assert.equal(d.outcome.tolerance,1e-10);
 const builds=[{id:'a',classId:'basic'},{id:'b',classId:'basic'}];const x=createArena(builds,{seed:17}),y=createArena([...builds].reverse(),{seed:17});assert.equal(x.index.get('a').decisionTie,y.index.get('a').decisionTie);
});
test('renaming participant IDs changes no physical tie, RNG continuation or combat state',()=>{
 const make=ids=>createArena(ids.map(id=>({id,classId:'basic',level:0})),{seed:1702});const a=make(['a','z']),b=make(['zz','aa']);
 const physical=x=>x.balls.map(q=>[q.tie,q.x,q.y,q.vx,q.vy,q.hp,q.damage,q.effective]);assert.deepEqual(physical(a),physical(b));assert.equal(a.random(),b.random(),'original tie lottery still consumes the same RNG draw');
 for(let i=0;i<120;i++){step(a);step(b);assert.deepEqual(physical(a),physical(b));}
});
for(const kind of ['poison','burn','wallslam','reflection','summon','domain'])test(`burning is applied once to hostile ${kind} at its actual application tick`,()=>{
 const a=arena(),[x,y]=a.balls;a.tick=1799;queue(a,{kind,power:1,reactive:true,domainId:kind==='domain'?'fixture-domain':undefined,attackId:'ancestry',projectile:kind==='reflection'?{reflected:1,creatorId:'b',budgetIds:[]}:undefined});step(a);
 close(y.maxHp-y.hp,13.5);const hit=a.tickEvents.find(e=>e.type==='hit');assert.equal(hit.rootAttackId,'ancestry');assert.equal(hit.sourceId,x.id);assert.equal(hit.burningMultiplier,1.35);
});
test('direct-hit multiplier precedes original caps; self damage is not multiplied',()=>{
 const a=arena(),[x,y]=a.balls;a.tick=1799;queue(a,{power:1,heroAttackCap:1.2});queue(a,{source:x,target:x,power:1,attackId:'cost'});step(a);close(y.maxHp-y.hp,12);close(x.maxHp-x.hp,10);
 assert.equal(burningMultiplier({...a,tick:1799}),1);close(burningMultiplier({...a,tick:2100}),1.475);assert.equal(burningMultiplier({...a,tick:2400}),1.6);
});
test('curse banks effective marks without already applied burning and multiplies its delayed release once',()=>{
 const a=arena({classes:['curse','basic']}),[x,y]=a.balls;a.tick=1799;
 for(let i=0;i<3;i++){queue(a,{kind:'body',power:1,attackId:'mark'+i});step(a);}
 const release=x.state.queued[0];close(release.power,1.05);assert.equal(release.root,'mark2');
 const hp=y.hp;while(a.tick<release.at)step(a);close(hp-y.hp,x.atk*1.05*burningMultiplier(a));assert.equal(x.decisionLedger.roots.size,3,'the delayed mark retains its last real primary root');
});
test('a pre-burning projectile gets the multiplier only on impact, with unchanged stored power',()=>{
 const a=arena(),[x,y]=a.balls;a.tick=1798;const o={id:'old-shot',rootAttackId:'fired-before-burning',kind:'test-projectile',owner:x,x:y.x-30,y:y.y,vx:240,vy:0,r:1,power:1,born:1798,expires:1850,maxTargets:1,hit:new Set(),field:false};a.objects.push(o);
 const events=[];while(!events.length&&a.tick<1810){step(a);events.push(...a.tickEvents.filter(e=>e.type==='hit'));}assert.equal(o.power,1);assert.ok(events[0].tick>=1800);assert.equal(events[0].rootAttackId,'fired-before-burning');close(y.maxHp-y.hp,12.5*burningMultiplier(a));
});
test('an actual crystal reflection preserves unmultiplied projectile power and changes damage ownership once',()=>{
 const a=arena({classes:['crystal','basic']}),[reflector,attacker]=a.balls;Object.assign(attacker,{x:200,px:200,y:55,py:55});reflector.heading=0;a.tick=1799;
 a.objects.push({id:'incoming',rootAttackId:'reflect-root',kind:'crescent',owner:attacker,creatorId:attacker.id,damageOwnerId:attacker.id,x:83,y:55,vx:-300,vy:0,r:5,power:1,born:1790,expires:1880,maxTargets:1,hit:new Set(),field:false,reflected:0,tags:['physical','small','reflectable']});
 step(a);const reflected=a.objects.find(o=>o.kind==='shard');assert.ok(reflected);assert.equal(reflected.power,1);assert.equal(reflected.owner.id,reflector.id);assert.equal(reflected.creatorId,attacker.id);assert.equal(reflected.rootAttackId,'reflect-root');
 const before=attacker.hp;let impact;for(let i=0;i<45&&!impact;i++){step(a);impact=a.tickEvents.find(e=>e.type==='hit'&&e.sourceId===reflector.id&&e.targetId===attacker.id);}
 assert.ok(impact);assert.equal(impact.reflected,true);assert.equal(impact.rootAttackId,'reflect-root');close(before-attacker.hp,reflector.atk*burningMultiplier(a));
});
test('heavy hits create measurable 100/200/350 ms displacement rather than a cap-only visual increase',()=>{
 const measure=heavyScale=>{const a=arena({combatTuning:{heavyScale}}),[x,y]=a.balls;Object.assign(y,{x:125,px:125,y:109,py:109});queue(a,{kind:'mace',push:120});step(a);const start=y.x,dist=[];for(let i=1;i<=21;i++){step(a);if([6,12,21].includes(i))dist.push(y.x-start);assert.ok(Math.hypot(y.vx+y.kx,y.vy+y.ky)<=425);}return dist;};
 const old=measure(1),current=measure(1.18);current.forEach((d,i)=>assert.ok(d>old[i]*1.15,`${[100,200,350][i]}ms ${d} vs ${old[i]}`));
});
test('radius 17 and actual orbit geometry leave weapons clear of the body',()=>{
 const a=createArena([{id:'a',classId:'thorn'},{id:'b',classId:'basic'}]);assert.equal(COMBAT.radius,17);assert.ok(a.balls.every(b=>b.r===17));const b=a.balls[0],w=arenaSnapshot(a).objects.find(o=>o.ownerId==='a'&&o.kind==='thorn');assert.ok(Math.hypot(w.x-b.x,w.y-b.y)-w.r>=b.r-.15);
});
for(const classId of ['flash_draw','wall_runner'])test(`${classId} front reaches the larger physical body but side width is not silently expanded`,()=>{
 const run=side=>{const a=arena({classes:[classId,'basic']}),[b,q]=a.balls;Object.assign(q,{x:110,px:110,y:55+(side?q.r+HEROES[classId].attackWidth*1.175:0),py:55+(side?q.r+HEROES[classId].attackWidth*1.175:0)});Object.assign(b.hero,{phase:classId==='flash_draw'?'draw':'jump',until:100,aim:0,next:99999,path:[{x:250,y:55}],pathIndex:0,dashHits:new Set(),root:'real-dash'});const hits=[];for(let i=0;i<12;i++){step(a);hits.push(...a.tickEvents.filter(e=>e.type==='hit'&&e.kind===classId&&e.damage>0));const path=arenaSnapshot(a).objects.find(o=>o.kind==='hero-draw-path');if(path){const reach=Math.max(0,b.r-path.r)+(classId==='flash_draw'?b.r*.5:0);close(path.x2,b.x+Math.cos(b.hero.aim)*reach);close(path.y2,b.y+Math.sin(b.hero.aim)*reach);}}return hits;};
 assert.equal(run(false).length,1,'actual front contact earns one primary root');assert.equal(run(true).length,0,'ordinary body-side contact cannot become a blade hit');
});

test('blade fixes its direction for 24 ticks, follows the actual firing origin, and preserves the 90-tick cycle',()=>{
 const a=arena({classes:['blade','basic']}),[b,q]=a.balls;b.next=1;step(a);
 const aim=b.state.bladeAim.angle,warning=()=>arenaSnapshot(a).objects.find(o=>o.kind==='blade-warning');
 assert.equal(warning().expires,25);assert.equal(warning().readyAt,25);assert.equal(warning().lineR,b.cl.shotR);
 // Moving the target during windup cannot retarget the committed shot. The
 // shooter may move, so the warning must follow its true release origin.
 Object.assign(q,{x:260,px:260,y:20,py:20});Object.assign(b,{x:80,px:80,y:80,py:80});
 for(let i=0;i<23;i++){step(a);const w=warning();assert.ok(w);close(w.angle,aim);close(w.x,b.x+Math.cos(aim)*b.r);close(w.y,b.y+Math.sin(aim)*b.r);close(Math.hypot(w.x2-w.x,w.y2-w.y),b.cl.shotSpeed*b.cl.shotLife/60);assert.ok(!a.objects.some(o=>o.owner===b&&o.kind==='crescent'));}
 step(a);assert.equal(warning(),undefined);const shot=a.objects.find(o=>o.owner===b&&o.kind==='crescent');assert.ok(shot);close(Math.atan2(shot.vy,shot.vx),aim);assert.equal(shot.power,b.cl.power);assert.equal(shot.maxTargets,2);
 const first=a.tick,events=[];for(let i=0;i<90;i++){step(a);events.push(...a.tickEvents);}assert.equal(events.find(e=>e.type==='shot'&&e.sourceId===b.id&&e.kind==='crescent').tick-first,90);
});

for(const trait of [null,'pulse_focus'])test(`flash draw predicts before its locked warning and discloses its real front reach (${trait??'ordinary'})`,()=>{
 const a=arena({classes:['flash_draw','basic']}),[b,q]=a.balls;
 if(trait)b.trait={id:trait,params:{}};
 Object.assign(b,{heading:0,x:80,px:80,y:70,py:70});Object.assign(q,{x:200,px:200,y:90,py:90,vx:0,vy:110});b.hero.next=1;
 // The first timer reserves the bounded hero proxy; the next creates a cue.
 while(b.hero.phase!=='draw-warning'&&a.tick<6)step(a);
 assert.equal(b.hero.phase,'draw-warning');const aim=b.hero.aim,path=structuredClone(b.hero.path),until=b.hero.until;
 assert.ok(Math.abs(aim)<=.85+1e-8);const w=arenaSnapshot(a).objects.find(o=>o.kind==='hero-path');assert.ok(w?.warning);close(w.r,14*(trait?1.35:1));close(w.tipReach,trait?8.5:11.5);assert.deepEqual(w.waypoints,path);
 Object.assign(q,{x:220,px:220,y:190,py:190});
 while(a.tick<until-1){step(a);close(b.hero.aim,aim);assert.deepEqual(b.hero.path,path);}
 step(a);const active=arenaSnapshot(a).objects.find(o=>o.kind==='hero-draw-path');assert.ok(active);close(active.x2,b.x+Math.cos(b.hero.aim)*w.tipReach);close(active.y2,b.y+Math.sin(b.hero.aim)*w.tipReach);assert.equal(active.lineR,w.r);
});
test('a real wall impact spends one root and preserves its damage cap and original owner',()=>{
 const a=arena(),[x,y]=a.balls;Object.assign(y,{x:250,px:250,y:109,py:109});queue(a,{kind:'hero-fist',power:.5,push:180,heroAttackCap:.8,attackId:'heavy-root'});step(a);const events=[];for(let i=0;i<30;i++){step(a);events.push(...a.tickEvents);}
 const walls=events.filter(e=>e.type==='hit'&&e.kind==='wallslam');assert.equal(walls.length,1);assert.equal(walls[0].sourceId,x.id);assert.equal(walls[0].rootAttackId,'heavy-root');assert.equal(walls[0].wallContact,true);assert.ok(walls[0].damage<=1.8,'display rounds the remaining 1.75 cap to 1.8');assert.ok(x.damage<=8+1e-8);assert.ok(!events.some(e=>e.kind==='wallslam'&&e.sourceId===y.id));
});
