import test from 'node:test';
import assert from 'node:assert/strict';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {domainTick,domainObjectBefore,advanceDomainObject,domainControlDuration,domainRecordControl,refreshDomains,domainFinish} from '../packages/sim/domains.js';
import {applyHardControl} from '../packages/sim/hero-contracts.js';
import {heroObject} from '../packages/sim/heroes.js';
import {applyDomainAwareSlow,assignDomainBodyValue} from '../packages/sim/domain-control.js';
import {awakeningAction,awakeningTick} from '../packages/sim/awakening.js';
import {evolutionTick} from '../packages/sim/evolution.js';
import {domainShapeContains} from '../packages/content/domain-geometry.js';
import {createDomainProfileFixture} from '../tools/domain-v24-fixtures.mjs';
const build=(id,level,pid)=>{const f=BALL_CATALOG.find(f=>f.classId===id&&f.level===level-1);return {...f,id:pid,ballId:f.id};};
function scene(id,level=19){const a=createArena([build(id,level,'owner'),build('blade',level,'target')],{combatTuning:{classicLayout:true},seed:203});for(const [i,b]of a.balls.entries()){Object.assign(b,{x:100+i*30,px:100+i*30,y:109,py:109,vx:0,vy:0,kx:0,ky:0,next:1e6});b.cl.speed=0;if(b.hero){b.hero.next=1e6;b.hero.baseSpeed=0;}}a.balls[0].domainState.side='left';a.balls[1].domainState.side='right';a.tick=100;for(const b of a.balls){b.domainState.status='warning';b.domainState.warningAt=82;}domainTick(a,{emit:()=>{}});return a;}
const pose=(b,x)=>Object.assign(b,{x,px:x,vx:0,vy:0,kx:0,ky:0});
test('Lv19 vampire earns one wider real melee only from applied lifesteal; Lv18 and outside/end retain normal body reach',()=>{
  const run=(level,outside=false,end=false,noHeal=false)=>{
    const a=scene('vampire',level),[b,q]=a.balls;b.hp=noHeal?b.maxHp:b.maxHp*.7;
    if(noHeal){pose(b,80);pose(q,115);}else stepArena(a);
    if(!noHeal)assert.ok(b.state.lifestealTotal>0,'real direct body hit produced actual healing');
    const earned=Number.isFinite(b.domainState.bloodWidthReadyAt);pose(b,outside?120:80);pose(q,outside?155:115);if(end){a.tick=b.domainState.endsAt;domainTick(a,{emit:()=>{}});}
    const initial=q.hp,events=[];for(let i=0;i<70&&!a.done;i++){stepArena(a);events.push(...a.tickEvents);}
    return {a,b,q,initial,earned,hits:events.filter(e=>e.type==='hit'&&e.sourceId===b.id&&e.rootAttackId.includes(':earned-melee:'))};
  };
  const full=run(19);assert.equal(full.earned,true);assert.equal(full.hits.length,1);assert.ok(full.hits[0].damage>0);assert.ok(full.q.hp<full.initial);assert.equal(full.b.domainState.bloodWidthUses,1);
  for(const result of [run(18),run(19,true),run(19,false,true),run(19,false,false,true)])assert.equal(result.hits.length,0);
});
test('bubble domain changes the real same-HP bubble drift and restores no extra lifetime or block body',()=>{
  const a=scene('bubble_crafter',18),b=a.balls[0],events=[],c={emit:(a,type,kind,owner,target,x,y,e)=>events.push({type,...e})};
  const o={owner:b,creatorId:b.id,kind:'hero-bubble',field:true,x:110,y:100,vx:55,vy:0,r:27,hp:30,maxHp:30,expires:208};a.objects.push(o);
  domainObjectBefore(a,o,c);assert.ok(o.vy>0);assert.ok(Math.abs(Math.hypot(o.vx,o.vy)-55)<1e-8);assert.equal(o.hp,30);assert.equal(o.r,27);assert.equal(o.expires,208);assert.equal(a.objects.length,1);
  const vector=[o.vx,o.vy];domainObjectBefore(a,o,c);assert.deepEqual([o.vx,o.vy],vector,'one lane change, not continuous homing');assert.equal(events.length,1);
  const outside={...o,domainBubbleTurn:false,x:160,vx:55,vy:0};domainObjectBefore(a,outside,c);assert.equal(outside.vy,0);b.domainState.status='spent';const ended={...o,domainBubbleTurn:false,vx:55,vy:0};domainObjectBefore(a,ended,c);assert.equal(ended.vy,0);
});
test('trickster changes only its real warned anvil area; boundary and domain end restore the existing26-radius attack',()=>{
  const a=scene('trickster',18),b=a.balls[0],c={emit:()=>{}},o={owner:b,creatorId:b.id,kind:'hero-anvil',field:true,x:110,y:100,r:26,readyAt:127,expires:128,budgetIds:[],rootAttackId:'actual-spring'};
  a.objects.push(o);domainObjectBefore(a,o,c);assert.equal(o.r,30);assert.equal(o.readyAt,127);assert.equal(o.expires,128);assert.equal(a.objects.length,1);
  o.x=160;domainObjectBefore(a,o,c);assert.equal(o.r,26);o.x=110;domainObjectBefore(a,o,c);assert.equal(o.r,30);a.tick=b.domainState.endsAt;domainTick(a,c);domainObjectBefore(a,o,c);assert.equal(o.r,26);
});
test('magnet lord fixed attract/repel grades turn only real eligible metal trajectories in opposite directions',()=>{
  const run=(polarity,tags=['physical','metal'],outside=false,end=false)=>{const a=scene('magnet_lord',19),[b,q]=a.balls,p={owner:q,kind:'crescent',field:false,x:outside?155:105,y:110,vx:100,vy:0,r:4,power:.5,tags};
    a.objects.push(p);const field={domain:true,owner:b,domainId:b.domainState.id,shape:'circle',x:100,y:100,r:40,readyAt:100,expires:101,rootAttackId:'polarity',polarity};
    if(end)b.domainState.status='spent';advanceDomainObject(a,field,a.balls,new Set(),{emit:()=>{},hit:()=>{}});return p;};
  assert.ok(run('attract').vy<0);assert.ok(run('repel').vy>0);
  assert.equal(run('repel',['energy','reflectable']).vy,0);assert.equal(run('repel',['physical','metal'],true).vy,0);assert.equal(run('repel',['physical','metal'],false,true).vy,0);
});
test('actual portal teleport leaves two fixed local zones, never the whole teleport route',()=>{
  for(const level of [18,19]){const a=createDomainProfileFixture('portal',level);let jump;
    while(a.tick<60&&!jump){stepArena(a);jump=a.tickEvents.find(e=>e.type==='skill'&&e.kind==='portal'&&e.sourceId==='demo');}
    assert.ok(jump);const field=a.objects.find(o=>o.domain&&o.owner.id==='demo');assert.ok(field);assert.equal(field.segments.length,2);
    const [departure,exit]=field.segments;assert.equal((departure.x+departure.x2)/2,jump.fromX);assert.equal((departure.y+departure.y2)/2,jump.fromY);
    assert.equal((exit.x+exit.x2)/2,jump.x);assert.equal((exit.y+exit.y2)/2,jump.y);
    assert.equal(domainShapeContains(field,{x:(jump.fromX+jump.x)/2,y:(jump.fromY+jump.y)/2},15),false,'safe interval between local endpoints');
    const fixed=structuredClone(field.segments);a.balls[1].y=170;stepArena(a);assert.deepEqual(field.segments,fixed,'warning does not follow a moved target');
  }
  const a=scene('portal',19),[b,q]=a.balls;q.x=140;
  const field={domain:true,owner:b,domainId:b.domainState.id,shape:'line',x:50,y:109,r:5,segments:[{x:50,y:90,x2:50,y2:125,r:5},{x:150,y:90,x2:150,y2:125,r:5}],readyAt:100,expires:101,power:.3,push:0,rootAttackId:'endpoint',budgetIds:[b.awakeningState.root]};
  let hits=0;advanceDomainObject(a,field,a.balls,new Set(),{emit:()=>{},hit:()=>hits++});assert.equal(hits,0,'an outside endpoint cannot reach inside across the border');
});
test('time-field extra control cannot outlive elapsed/KO/territory; original nine ticks and spent control budget remain',()=>{
  const prepare=()=>{const a=scene('chronarch',19),[b,q]=a.balls;const field={x:110,y:109,domainNeedleAngle:0,domainControlRoot:b.awakeningState.root};return {a,b,q,field};};
  {const {a,b,q,field}=prepare();a.tick=b.domainState.endsAt-3;const control=domainControlDuration(a,b,field,q,9);assert.equal(control.duration,9);assert.equal(control.domainId,undefined);const granted=applyHardControl(a,q,{duration:control.duration,ownerId:b.id});assert.equal(domainRecordControl(a,b,q,control,granted),false);a.tick=b.domainState.endsAt;domainTick(a,{emit:()=>{}});assert.equal(q.heroControl.until,a.tick+6,'original9tick effect survives');}
  for(const cause of ['ko','outside','source-outside']){const {a,b,q,field}=prepare(),control=domainControlDuration(a,b,field,q,9),granted=applyHardControl(a,q,{duration:control.duration,ownerId:b.id});assert.equal(granted,15);assert.equal(domainRecordControl(a,b,q,control,granted),true);b.domainState.control=granted;a.tick=103;
    if(cause==='ko'){b.hp=0;b.alive=false;}else if(cause==='outside')q.x=155;else q.heroControl.domainExtension.source.x=155;
    domainTick(a,{emit:()=>{}});assert.equal(q.heroControl.until,109,cause);assert.equal(q.heroControl.intervals[0].end,109);assert.equal(q.heroControl.immune.time,229);assert.equal(b.domainState.control,9);assert.equal(q.heroControl.domainExtension,undefined);
  }
  {const {a,b,q,field}=prepare(),control=domainControlDuration(a,b,field,q,9),granted=applyHardControl(a,q,{duration:control.duration,ownerId:b.id});domainRecordControl(a,b,q,control,granted);a.tick=112;b.hp=0;b.alive=false;domainTick(a,{emit:()=>{}});assert.equal(q.heroControl.until,112);assert.equal(q.heroControl.intervals[0].end,112,'elapsed extra ticks remain spent, never refunded');}
  {const {a,b,q,field}=prepare();field.awakeningId=b.awakeningState.id;const inside=domainControlDuration(a,b,field,q,15);assert.equal(inside.duration,15);assert.equal(inside.baseDuration,9);q.x=155;assert.equal(domainControlDuration(a,b,field,q,15).duration,9);q.x=130;a.tick=b.domainState.endsAt;domainTick(a,{emit:()=>{}});assert.equal(domainControlDuration(a,b,field,q,15).duration,9,'signature15 never becomes an ordinary fallback');}
});

test('actual time-field projectile loop applies grade control once and restores only its ordinary nine ticks',()=>{
  for(const level of [18,19,20])for(const cause of ['ko','outside','partition','finished']){
    const a=scene('chronarch',level),[b,q]=a.balls;
    const p={id:'incoming',owner:q,kind:'crescent',field:false,x:130,y:109,r:3,vx:20,vy:0,expires:200};
    const field={id:'clock',creatorId:b.id,owner:b,hero:true,kind:'hero-time-field',field:true,x:110,y:109,r:42,warning:true,readyAt:a.tick,expires:200,phase:'warning',held:[],domainNeedleAngle:0,domainControlRoot:b.awakeningState.root,...(level===20?{awakeningId:b.awakeningState.id}:{}),rootAttackId:'clock-root'};
    a.objects.push(p,field);heroObject(a,field,[],new Set(),{nearby:()=>[],emit:()=>{}});
    assert.equal(p.heroControl.until,100+(level===18?12:15));assert.ok(p.heroControl.domainExtension);
    a.tick=103;
    if(cause==='ko'){b.hp=0;b.alive=false;refreshDomains(a,{emit:()=>{}});}
    if(cause==='outside'){p.x=155;refreshDomains(a,{emit:()=>{}});}
    if(cause==='partition'){b.domainState.side='right';q.domainState.side='left';a.domainKey='force-partition';refreshDomains(a,{emit:()=>{}});}
    if(cause==='finished'){a.done=true;domainFinish(a,{emit:()=>{}});}
    assert.equal(p.heroControl.until,109,`${level}/${cause}`);assert.equal(p.heroControl.domainExtension,undefined);
    assert.equal(p.vx,20,'the integrator freeze never changes saved velocity');
  }
});

test('domain slow ends on KO, finish, expiry and territory change without erasing earlier or later ordinary slow',()=>{
  for(const cause of ['ko','finished','elapsed','outside','source-outside'])for(const ordinary of ['none','before','after','expired']){
    const a=scene('frost',19),[b,q]=a.balls;
    if(ordinary==='before')applyDomainAwareSlow(a,q,{ticks:80,factor:.9});
    if(ordinary==='expired')applyDomainAwareSlow(a,q,{ticks:1,factor:.5});
    applyDomainAwareSlow(a,q,{ticks:18,factor:.82,domainId:b.domainState.id,source:b,point:{x:110,y:109}});
    assert.equal(q.slowUntil,ordinary==='before'?180:118);assert.equal(q.slowFactor,ordinary==='expired'?.5:.82);
    a.tick=103;if(ordinary==='after')applyDomainAwareSlow(a,q,{ticks:30,factor:.7});
    if(cause==='ko'){b.hp=0;b.alive=false;}
    if(cause==='finished')a.done=true;
    if(cause==='elapsed')b.domainState.endsAt=a.tick;
    if(cause==='outside')q.x=155;
    if(cause==='source-outside')q.domainSlows.effects[0].point.x=155;
    refreshDomains(a,{emit:()=>{}});
    assert.equal(q.slowFactor,ordinary==='before'?.9:ordinary==='after'?.7:1,`${cause}/${ordinary}`);
    assert.equal(q.slowUntil,ordinary==='before'?180:ordinary==='after'?133:-1);
    assert.equal(q.domainSlows,undefined);
  }
  const a=scene('frost'),[b,q]=a.balls;a.tick=b.domainState.endsAt-2;
  applyDomainAwareSlow(a,q,{ticks:18,factor:.82,domainId:b.domainState.id,source:b,point:b});
  assert.equal(q.slowUntil,b.domainState.endsAt-1,'the extra slow cannot reach the end tick');
  a.tick=b.domainState.endsAt;domainTick(a,{emit:()=>{}});assert.equal(q.slowFactor,1);
  const c=scene('cards',20),[owner,target]=c.balls;
  applyDomainAwareSlow(c,target,{ticks:90,factor:.7,domainId:owner.domainState.id,source:owner,point:owner,ordinary:{ticks:75,factor:.7}});
  assert.equal(target.slowUntil,190);c.tick=103;owner.hp=0;owner.alive=false;refreshDomains(c,{emit:()=>{}});
  assert.equal(target.slowUntil,175,'last-card keeps the original75 ticks and removes only its extra15');assert.equal(target.slowFactor,.7);
});

test('actual Lv20 body signatures restore ordinary geometry/state on territory loss and expiry',()=>{
  for(const id of ['titan','berserk','cards']){
    const a=scene(id,20),b=a.balls[0];b.domainState.signatureAvailable=true;const c={emit:()=>{}};
    let object,key,base,kind;
    if(id==='titan'){b.state.large=true;b.r=19*15/13;object=b;key='r';base=b.r;kind='resize';}
    if(id==='berserk'){b.hp=b.maxHp*.3;object=b;key='rageUntil';base=b.rageUntil;kind='body';}
    if(id==='cards'){b.state.card=0;b.state.guardUntil=140;object=b.state;key='guardUntil';base=140;kind='card';}
    assert.equal(awakeningAction(a,b,kind,c),true);const enhanced=object[key];assert.ok(enhanced>base,id);
    b.x=155;refreshDomains(a,c);assert.equal(object[key],base,id+' outside ordinary value');
    b.x=100;refreshDomains(a,c);assert.equal(object[key],enhanced,id+' reentered still-active value');
    a.tick=b.domainState.endsAt;domainTick(a,c);assert.equal(object[key],base,id+' ended');
  }
  const a=scene('cards',20),b=a.balls[0];b.domainState.signatureAvailable=true;b.state.card=0;b.state.guardUntil=140;awakeningAction(a,b,'card',{emit:()=>{}});
  b.state.guardUntil=155;a.tick=b.domainState.endsAt;domainTick(a,{emit:()=>{}});assert.equal(b.state.guardUntil,155,'a later ordinary action owns its changed state');
});

test('Lv20 scheduled extra dash is clipped at area end and cannot start outside its territory',()=>{
  for(const outside of [false,true]){
    const a=scene('bolt',20),b=a.balls[0];b.domainState.signatureAvailable=true;
    awakeningAction(a,b,'dash',{emit:()=>{}});a.tick=b.domainState.endsAt-2;
    b.awakeningState.queue=[{kind:'dash',angle:0,at:a.tick}];b.dashUntil=a.tick-1;
    const base=b.dashUntil;if(outside){b.x=155;refreshDomains(a,{emit:()=>{}});}
    awakeningTick(a,b,{emit:()=>{}});
    assert.equal(b.dashUntil,outside?base:b.domainState.endsAt-1);
    a.tick=b.domainState.endsAt;domainTick(a,{emit:()=>{}});assert.equal(b.dashUntil,base);assert.deepEqual(b.awakeningState.queue,[]);
  }
});

test('titan ordinary evolution still expires during an active domain and signature restoration uses the current normal mass',()=>{
  for(const signature of [false,true]){
    const a=scene('titan',20),b=a.balls[0];b.state.large=true;b.cl.mass=1.9;
    Object.assign(b.evolution,{activeUntil:99,effects:{bodyMass:1.9/1.7},lastX:b.x,lastY:b.y});
    if(signature){b.domainState.signatureRunning=true;assignDomainBodyValue(a,b,'cl','mass',2,1.9);}
    evolutionTick(a,b,{emit:()=>{}});assert.deepEqual(b.evolution.effects,{});assert.equal(b.cl.mass,signature?2:1.7);
    a.tick=b.domainState.endsAt;domainTick(a,{emit:()=>{}});assert.equal(b.cl.mass,1.7,'expired evolution is never resurrected by cleanup');
  }
});
