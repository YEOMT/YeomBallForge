import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {interceptWard} from '../packages/sim/signature-primitives.js';

const basic='sig_pure_basic',gold='sig_golden';
const preset=(job,i,level=19)=>({...signaturePreset(job,level,'abc','a'),id:'duo-'+i,name:'공'+i});
const game=(jobs,level=19,seed=316001)=>createArena(Array.from({length:4},(_,i)=>preset(jobs[i]??basic,i,level)),{mode:'duo',seed});
const advance=(a,n)=>{for(let i=0;i<n&&!a.done;i++)stepArena(a);};
function pose(b,x,y,vx,vy=0){Object.assign(b,{x,y,vx,vy,px:x,py:y,kx:0,ky:0});}
function park(a){
  for(const [i,b] of a.balls.entries())pose(b,i<2?46:170,i%2?190:65,155);
}
const health=b=>b.hp;
function contact(source,target){
  const body={power:source.cl.bodyPower};
  dispatch(source,'contact',{body,measuredClosing:145,J_actual:250,J_ref:190,tangent:0,nx:1,ny:0,x:source.x+source.r,y:source.y,
    rootAttackId:'attempt-'+source.id+'-'+target.id+'-'+source.sig.adapter?.tick,contactEpisodeId:'test-contact'},target);
  return body;
}
function shoot(a,b,t){
  const f=b.sig.state.v315;
  f.ready=0;
  f.goal={wall:'right',x:a.width,y:114,width:60};
  // Inject an already launched ball for the six-goal settlement sequence.
  f.shot={id:'test/'+b.id+'/'+a.tick,targetId:t.id,goal:{...f.goal},at:a.tick,until:a.tick+108};
  assert.equal(f.shot.targetId,t.id);
  pose(t,a.width-t.r-.5,114,176);
}


const event=(a,kind,type='hit')=>a.events.filter(e=>e.type===type&&e.kind===kind);
const meet=(b,t,x=74,y=90)=>{pose(b,x,y,168);pose(t,x+32,y,-168);};
const line=(a,step=56)=>a.balls.forEach((b,i)=>pose(b,36+step*i,130,150));
function parts(a){
  const [b,m,x,y]=a.balls;
  const mech=a.balls.find(b=>b.sig.adapter)?.sig.adapter.m;
  return {a,b,m,x,y,q:b.sig.state,mx:mech,f:b.sig.state.v315};
}
function row(n,job,fn,others=['sig_rebound'],level=1){
  test('Interactions_45 #'+n+' '+job,()=>{
    assert.ok(SIGNATURE_CLASSES[job]);
    const a=game([job,...others],level);
    fn(parts(a));
    for(const e of a.events)if(e.type==='hit'&&e.sourceId!==e.targetId&&a.index.has(e.sourceId))
      assert.notEqual(a.index.get(e.targetId).teamId,a.index.get(e.sourceId).teamId,JSON.stringify(e));
  });
}
row(1,'crimson',({a,b,m,x})=>{
  b.charge=1;meet(b,m);stepArena(a);
  assert.equal(b.charge,1);park(a);meet(b,x);stepArena(a);
  assert.equal(event(a,'blaze').length,1);assert.equal(m.dots.size,0);assert.equal(x.dots.size,1);
});
row(2,'frost',({a,b,m,x,y})=>{
  pose(b,120,120,158);pose(x,73,120,158);pose(y,170,120,158);pose(m,120,70,158);
  b.next=1;stepArena(a);
  assert.ok(x.slowUntil>0&&y.slowUntil>0&&!(m.slowUntil>0));
  assert.deepEqual(event(a,'icewave').map(e=>!!e.secondary),[false,true]);
});
row(3,'bolt',({a,b,m,x,y})=>{
  line(a);pose(y,88,218,155);b.next=1;stepArena(a);
  assert.equal(b.charge,1);assert.equal(b.sig.enemy,x);
  x.hp=0;advance(a,3);
  assert.equal(b.sig.enemy,y);assert.equal(event(a,'charge','skill').length,2);
  assert.ok(b.aim>.5&&!event(a,'dash').length);
});
row(4,'mace',({a,b,x,y,mx})=>{
  mx.hit(a,b,x,'mace',1,b,{push:190,wall:true});stepArena(a);
  assert.equal(x.wallHit?.source,b);
  pose(y,242.5,188,178);y.kx=90;stepArena(a);assert.equal(event(a,'wallslam').length,0);
  pose(x,242.5,80,178);x.kx=90;stepArena(a);
  assert.deepEqual(event(a,'wallslam').map(e=>e.targetId),[x.id]);
});
row(5,'seed',({a,b,m,x,y,mx})=>{
  mx.spawn(a,b,'seed',{x:120,y:130,r:30,born:-100,expires:300},true);
  pose(m,120,130,166);stepArena(a);assert.equal(event(a,'bloom','skill').length,0);
  pose(m,120,187,166);pose(x,101,130,164);pose(y,139,130,164);advance(a,2);
  assert.equal(event(a,'bloom','skill').length,1);assert.equal(event(a,'bloom').length,2);
});
row(6,'blade',({a,b,m,x,y})=>{
  line(a);b.state.bladeAim={angle:0};b.next=1;stepArena(a);
  const crescent=a.objects.find(o=>o.kind==='crescent');
  assert.equal(crescent.maxTargets,2);
  for(let i=0;i<42;i++){line(a);stepArena(a);}
  assert.deepEqual([...crescent.hit],[x.id,y.id]);assert.equal(m.hp,m.maxHp);
});
row(7,'portal',({a,b,m,x,y})=>{
  a.tick=4;shoot(a,x,b);
  for(const p of [b,m]){p.state.portalExit={x:242,y:114,targetId:y.id};p.next=a.tick+1;}
  stepArena(a);
  assert.equal(event(a,'portal','skill').length,2);assert.equal(x.totalGoals,0);
  assert.equal(arenaSnapshot(a).contacts?.length??0,0);
},['portal',gold,basic]);
row(8,'summoner',({a,b,m,x,y})=>{
  for(const p of a.balls)p.next=1;
  stepArena(a);assert.equal(new Set(a.objects.filter(o=>o.kind==='familiar').map(o=>o.owner)).size,4);
  x.hp=y.hp=0;stepArena(a);
  assert.equal(a.results.length,4);assert.equal(a.outcome.winnerTeamId,'A');
},Array(3).fill('summoner'));
row(9,'crystal',({a,b,m,x,y,mx})=>{
  meet(b,m);stepArena(a);park(a);line(a);pose(b,114,130,156);pose(m,114,190,154);pose(y,50,130,-160);
  for(const [p,angle] of [[y,0],[x,Math.PI]])mx.shoot(a,p,'crescent',angle,{origin:{x:b.x-24*Math.cos(angle),y:b.y,r:1},power:1});
  stepArena(a);
  assert.deepEqual(event(a,'crystal','block').map(e=>e.targetId),[x.id]);
  assert.equal(event(a,'shard','shot').length,1);
});
row(10,'beam',({a,b,x,y})=>{
  line(a);b.next=1;stepArena(a);const aim=b.aim;
  pose(y,148,130,160);pose(x,201,130,160);b.next=2;stepArena(a);
  assert.equal(b.aim,aim);assert.equal(event(a,'beam','skill').length,1);
  assert.deepEqual(event(a,'beam').map(e=>e.targetId),[y.id,x.id]);
});
row(11,'cue_master',({a,b,m,x})=>{
  b.hero.next=1;let cue;
  for(let i=0;i<160&&!cue;i++){line(a);stepArena(a);cue=a.objects.find(o=>o.kind==='hero-cue');}
  assert.ok(cue);
  for(const p of [m,x]){
    line(a);Object.assign(cue,{x:p.x-24,y:p.y,vx:220,vy:0});
    stepArena(a);assert.equal(cue.owner,b);
  }
  assert.ok(event(a,'hero-cue').some(e=>e.targetId===x.id));assert.equal(a.balls.length,4);
  assert.equal(b.totalGoals,0);
});
row(12,'scrap_mech',({a,b,m,x,y,mx})=>{
  meet(b,m);stepArena(a);assert.equal(b.hero.armorDamage,0);park(a);
  for(const t of [x,y])mx.hit(a,t,b,'jab',b.maxHp*.09/t.atk);
  stepArena(a);assert.ok(b.hero.resource<3);stepArena(a);
  assert.ok(arenaSnapshot(a).objects.some(o=>o.kind==='hero-scrap-blade'));
});
row(13,'prism',({a,b,x,y})=>{
  line(a);b.next=1;stepArena(a);
  const rays=a.objects.filter(o=>o.kind==='prism');assert.equal(rays.length,3);
  for(let i=0;i<36;i++){line(a);stepArena(a);}
  assert.equal(event(a,'prism','shot').length,3);
  assert.ok(rays.some(o=>o.hit.size>0));
  assert.equal(event(a,'prism').length,rays.reduce((n,o)=>n+o.hit.size,0));
});
row(14,'gravity',({a,b,m,x,mx})=>{
  line(a);pose(b,94,78,166);pose(m,94,182,166);
  for(const p of [b,m])mx.spawn(a,p,'gravity',{x:86,y:130,r:100,expires:100},true);
  stepArena(a);
  assert.ok(x.vx<150&&Math.hypot(x.vx,x.vy)<=320);assert.ok(Math.abs(m.vy)<1);
},['gravity','sig_rebound']);
row(15,'hourglass',({a,b,x,y,mx})=>{
  mx.hit(a,x,b,'jab',1);stepArena(a);
  assert.equal(b.delayed?.target,x);
  mx.hit(a,y,b,'jab',1);x.hp=0;stepArena(a);
  assert.ok(!b.delayed);advance(a,b.cl.delay+1);
  assert.equal(event(a,'echo').filter(e=>e.sourceId===b.id&&e.targetId===y.id).length,0);
});
row(16,'gomu_pirate',({a,b,m,x,q})=>{
  pose(b,66,130,160);pose(m,104,130,160);pose(x,148,130,160);
  b.next=1;stepArena(a);assert.ok(q.hand);
  pose(x,198,212,160);advance(a,6);assert.ok(!q.knuckle);
  pose(m,104,76,160);pose(x,149,130,160);advance(a,2);
  assert.ok(q.knuckle);assert.equal(m.hp,m.maxHp);
});
row(17,'muhahan',({a,b,m,x,q,mx})=>{
  q.wardNext=true;b.next=1;stepArena(a);
  const ward=q.ward;assert.ok(ward);a.tick=ward.from;
  const go=owner=>interceptWard(a,mx,{owner,power:1,r:6},b.x+55,b.y,b.x+38,b.y);
  assert.ok(!go(m));assert.ok(!ward.retired);assert.ok(go(x));
});

const edge=(b)=>pose(b,260-b.r-.05,b.y,182);
row(18,'sig_brawler',({a,b,x,y,q})=>{
  meet(b,x);stepArena(a);assert.equal(q.punch39.target,x);
  x.hp=0;stepArena(a);assert.ok(!q.punch39);
  meet(b,y);advance(a,12);
  assert.equal(event(a,'brawler-start','skill').length,1);
});
row(19,'sig_taichi',({a,b,m,x,y,q})=>{
  for(let i=0;i<3;i++){meet(b,m);stepArena(a);park(a);stepArena(a);}
  assert.ok(!q.stored);
  contact(b,x);contact(b,y);assert.equal(event(a,'taichi-release','skill').length,1);
});
row(20,'sig_rail',({a,b,m,x,y,q})=>{
  pose(b,b.r+.2,122,-180);stepArena(a);assert.ok(q.rail39?.sliding);
  for(let i=0;i<60&&q.rail39?.sliding;i++)stepArena(a);
  assert.equal(event(a,'rail-launch','skill').length,1);
  meet(b,m);stepArena(a);assert.ok(q.rail39);
  contact(b,x);contact(b,y);stepArena(a);
  assert.equal(event(a,'rail-ram').length,1);
});
row(21,'sig_one_punch',({a,b,x,y,q})=>{
  meet(b,x);stepArena(a);contact(b,y);
  assert.equal(event(a,'punch-contact','skill').length,1);
  assert.ok(q.rider?.landed);edge(y);stepArena(a);assert.ok(q.rider);
  edge(x);stepArena(a);assert.equal(event(a,'wallslam').length,1);assert.ok(!q.rider);
});
row(22,'sig_balloon',({a,b,m,x,q})=>{
  assert.ok(b.r>17);
  pose(b,100,130,145);pose(m,68,130,211);pose(x,132,130,-180);
  stepArena(a);assert.equal(m.hp,m.maxHp);assert.equal(event(a,'balloon-contact','skill').length,1);
  assert.ok(q.readyAt>125&&b.vx<0);
});
row(23,'sig_warlord',({a,b,m,x})=>{
  pose(b,90,75,180);pose(m,90,111,180);pose(x,118,93,-150);
  stepArena(a);assert.equal(event(a,'grab-start','skill').length,1);
  x.hp=0;stepArena(a);assert.ok(!b.grip&&!m.grip&&!x.grip);
},['sig_warlord']);
row(24,basic,({a,b,m})=>{
  meet(b,m);b.sig.guard=27;b.sig.guardUntil=50;stepArena(a);
  assert.ok(b.vx<0&&m.vx>0);assert.equal(b.sig.guard,27);assert.equal(b.hp,b.maxHp);
},[basic],19);
row(25,'sig_golden_spin',({a,b,m,x,y,q})=>{
  q.phi.left=2;meet(b,m);stepArena(a);assert.equal(q.phi.left,2);
  park(a);meet(b,x);stepArena(a);assert.equal(q.phi.left,1);
  park(a);meet(b,y);stepArena(a);assert.equal(q.phi.left,0);
  assert.equal(event(a,'phi-impact','skill').length,2);
});
row(26,'sig_vampire',({a,b,m,x,q})=>{
  b.hp/=2;meet(b,m);stepArena(a);assert.equal(q.leech,0);
  function bite(){
    park(a);pose(x,b.x+44,b.y,160);q.fangAim={angle:0,range:65,until:a.tick+1,rootAttackId:'bite-'+a.tick};
    stepArena(a);
  }
  x.sig.guard=100;x.sig.guardUntil=55;bite();
  const partial=q.leech,loss=x.maxHp-x.hp;
  assert.ok(x.sig.absorbed>0&&partial>0&&partial<loss);
  x.sig.guard=0;x.hp=1;bite();
  assert.ok(Math.abs((q.leech-partial)-partial/loss)<1e-6);
});
row(27,'sig_bomb_reborn',({a,b,m,x,y,q})=>{
  contact(b,m);assert.ok(!q.bomb311.mark);contact(b,y);
  q.bomb311.mark.until=1;
  pose(x,87,130,158);pose(y,126,130,158);pose(m,126,169,158);stepArena(a);
  assert.equal(event(a,'bomb311-fused','skill').length,1);
  assert.deepEqual(event(a,'bomb311-blast').map(e=>e.targetId),[y.id,x.id]);
});
row(28,'sig_current',({a,b,m,x,y,q})=>{
  q.current311.ready=1;
  for(let i=0;i<75;i++){line(a,42);stepArena(a);}
  for(const kind of ['current311-out','current311-back']){
    const impacts=event(a,kind);assert.equal(impacts.length,2);
    assert.equal(new Set(impacts.map(e=>e.targetId)).size,2);
  }
});
row(29,'sig_dice',({a,b,x,y,q})=>{
  q.dice311.ready=1;pose(b,100,130,148);pose(x,68,130,210);pose(y,132,130,-180);
  stepArena(a);assert.equal(event(a,'dice311-roll','skill').length,1);
  assert.equal(q.dice311.cast.arms.length,1);
});
row(30,'sig_mason',({a,b,m,x})=>{
  a.mason311.push({c:b.sig.adapter,active:true,x:130,y:130,length:76,thickness:8,tx:0,ty:1,
    remainingDurability:5,restitution:.87,tilt:0,damage:5,expireTick:120,group:{root:b.sig.adapter.root(15)}});
  pose(m,108,108,162);pose(x,108,152,162);
  stepArena(a);assert.ok(m.vx<0&&x.vx<0);assert.equal(m.hp,m.maxHp);
  assert.equal(event(a,'mason311-body','skill').length,2);
  assert.equal(event(a,'wallslam').length,0);assert.equal(b.totalGoals,0);
});
row(31,'sig_pendulum',({a,b,x})=>{
  for(let i=0;i<5&&!b.grip;i++){pose(x,b.x+33,b.y,-190);stepArena(a);}
  assert.equal(b.grip?.owner,x);advance(a,19);assert.ok(!b.grip&&b.alive);
  assert.equal(event(a,'grab-release','skill').length,1);
  advance(a,120);assert.ok(Number.isFinite(b.x+b.y));
},[basic,'sig_warlord']);
row(32,'sig_sporearmor',({a,b,m,x,y,q})=>{
  dispatch(b,'hurt',{h:{source:x,target:b,kind:'body',x:120,y:130},amount:10});
  const arrange=()=>{pose(x,100,130,158);pose(y,140,130,158);pose(m,120,163,158);};
  arrange();stepArena(a);park(a);stepArena(a);arrange();stepArena(a);
  const s=q.spore;
  assert.equal(s.marks.length,2);assert.equal(new Set(s.marks.map(v=>v.target)).size,2);
  assert.equal(s.ready,151);
  for(let i=0;i<31;i++){park(a);stepArena(a);}
  assert.equal(event(a,'spore311-dot').length,2);
});

row(33,'sig_twin_shadow',({a,b,m,q})=>{
  const d=q.shadow,r=m.sig.state.shadow;assert.notEqual(d.id,r.id);d.lock=r.lock=0;
  Object.assign(d,{x:m.x,y:m.y});Object.assign(r,{x:b.x,y:b.y});
  stepArena(a);assert.equal(event(a,'shadow-fuse','skill').length,0);
  Object.assign(d,{x:b.x,y:b.y});stepArena(a);
  assert.equal(d.state,'fusion');assert.notEqual(r.state,'fusion');
  assert.equal(b.totalGoals+m.totalGoals,0);
},['sig_twin_shadow']);
row(34,'sig_daldong',({a,b,x,y})=>{
  const sets=a.balls.map(v=>v.sig.state.pantry.items);
  assert.equal(new Set(sets).size,4);
  a.tick=1;
  for(const v of a.balls){
    pose(v,130,130,167);
    for(const i of v.sig.state.pantry.items)Object.assign(i,{x:130,y:130});
    dispatch(v,'post');dispatch(v,'post');
  }
  assert.equal(event(a,'pantry-complete','skill').length,4);
  park(a);x.hp=0;advance(a,2);
  assert.equal(b.sig.enemy,y);assert.equal(b.sig.state.pantry.count,14);
},Array(3).fill('sig_daldong'));
row(35,'sig_shooter',({a,b,m,x,y,q})=>{
  stepArena(a);const d=q.scope,o=d.circles[0];
  Object.assign(o,{x:130,y:130,from:2});
  pose(m,130,130,158);pose(x,218,45,158);pose(y,218,215,158);
  stepArena(a);assert.equal(event(a,'scope-shot','skill').length,0);
  pose(m,130,216,158);pose(x,130-o.r-18,130,164);pose(y,130+o.r+18,130,-164);
  stepArena(a);assert.equal(event(a,'scope-shot','skill').length,1);
  assert.ok(d.ready>a.tick);
});
row(36,'sig_rebound',({a,b,m,x,y,q})=>{
  edge(b);stepArena(a);assert.ok(q.heat);
  meet(b,m);stepArena(a);assert.ok(q.heat);
  contact(b,x);contact(b,y);assert.equal(q.heat,0);
  assert.equal(event(a,'heat-release','skill').length,1);
});
row(37,'sig_fencing',({a,b,x,y,q})=>{
  const g=q.v314;g.rival=y.id;g.mark=91;
  contact(b,x);assert.equal(g.rivals.get(y.id).mark,91);assert.equal(g.fails,1);
  a.tick=1;dispatch(b,'contact',{nx:0,ny:1,x:b.x,y:b.y,measuredClosing:164,J_actual:125,
    body:{power:1},rootAttackId:'thrust'},y);
  assert.equal(event(a,'fencing-touch','skill').length,1);
});
row(38,'sig_eclosion',({a,b,m,x,y,q,mx})=>{
  b.hp=b.maxHp*.34;stepArena(a);
  const g=q.v314,health=g.shell;assert.equal(g.phase,'shell');
  meet(b,m);stepArena(a);assert.equal(g.shell,health);
  for(const p of [x,y])mx.hit(a,p,b,'jab',.1);
  stepArena(a);assert.ok(g.shell<health&&g.shell>0);park(a);
  a.tick=g.end-1;advance(a,3);
  assert.equal(event(a,'eclosion-open','skill').length,1);
  assert.equal(b.cl.bodyPower,b.baseCombat.bodyPower*1.25);
});
row(39,'sig_polarity',({a,b,m,x,y,q,mx})=>{
  meet(b,m);stepArena(a);assert.equal(q.v314.used,0);
  park(a);mx.hit(a,x,b,'jab',1);stepArena(a);
  assert.equal(q.v314.used,0);
  mx.hit(a,x,b,'body',1,x,{channel:'body'});stepArena(a);
  a.tick=q.v314.lock;mx.hit(a,y,b,'jab',1);advance(a,2);
  assert.equal(q.v314.form,'attack');assert.equal(event(a,'polarity-switch','skill').length,2);
});
row(40,'sig_paint',({a,b,m,x,y,q})=>{
  const wall={x:260,y:112,nx:1,ny:0};
  a.tick=1;
  for(const p of [b,m]){dispatch(p,'wall',wall);dispatch(p,'step');}
  assert.notEqual(q.v314.original,m.sig.state.v314.original);
  a.tick=q.v314.original.arm;contact(b,x);dispatch(b,'step');
  assert.equal(q.v314.stamp.targetId,x.id);
  a.tick++;
  for(const p of [b,m]){dispatch(p,'enemy-wall',wall,x);dispatch(p,'step');}
  assert.equal(event(a,'paint-pop','skill').filter(e=>e.perfect).length,1);
  assert.equal(event(a,'paint-pop','skill').length,2);
},['sig_paint']);
row(41,'sig_potential',({a,b,m,x,y,f})=>{
  f.charge=71;meet(b,m);stepArena(a);assert.ok(f.charge>=71);
  park(a);f.charge=100;stepArena(a);assert.equal(b.sig.enemy,x);
  assert.ok(f.warnUntil);pose(y,120,65,155);advance(a,12);
  assert.deepEqual(event(a,'potential-discharge').map(e=>e.targetId),[x.id]);
});
row(42,'sig_meteor',({a,b,m,x,y,f})=>{
  a.tick=3;Object.assign(f,{phase:'ignite',end:3});
  pose(b,139,130,169);pose(m,103,130,169);pose(x,174,130,-172);pose(y,77,130,162);
  dispatch(b,'before');contact(b,x);dispatch(b,'step');
  assert.equal(f.frontId,x.id);assert.equal(f.tailHits,1);
  assert.deepEqual(a.pending.filter(h=>h.kind==='meteor-tail').map(h=>h.target.id),[y.id]);
});
row(43,'sig_daesong',({a,b,m,x,y,f})=>{
  f.end=1;
  for(let i=0;i<50&&!f.paid;i++){
    park(a);pose(x,b.x+44,b.y,161);stepArena(a);
  }
  assert.ok(f.paid);x.hp=0;stepArena(a);
  pose(m,90,65,151);pose(y,140,65,152);advance(a,8);
  assert.equal(f.phase,'wait');assert.ok(!event(a,'daesong-jab').some(e=>e.targetId===y.id));
  const builds=Array.from({length:4},(_,i)=>({...preset(i?basic:'sig_daesong',i,15),
    ...signaturePreset(i?basic:'sig_daesong',15,'aaa','a')}));
  const alt=createArena(builds,{mode:'duo'}),state=alt.balls[0].sig.state.v315;
  park(alt);pose(alt.balls[2],96,65,156);state.end=1;stepArena(alt);assert.equal(state.style,'power');assert.equal(state.jabs,0);
});
row(44,'sig_slot',({a})=>{
  for(let i=0;i<175;i++){park(a);stepArena(a);}
  const states=a.balls.map(b=>b.sig.state.v315);
  assert.equal(new Set(states.map(s=>s.result)).size,4);
  assert.ok(states.every(s=>s.spin===1&&s.paid));
  assert.equal(new Set(event(a,'slot-paid','skill').map(e=>e.sourceId)).size,4);
},Array(3).fill('sig_slot'));
row(45,gold,({a,b,x,y})=>{
  a.tick=4;
  for(const t of [x,x,y,x,x,x]){park(a);shoot(a,b,t);stepArena(a);}
  assert.equal(b.totalGoals,6);assert.equal(b.goalEliminations,2);
  assert.equal(a.outcome.winnerTeamId,'A');
});
