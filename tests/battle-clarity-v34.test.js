import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {signaturePick} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {arenaSnapshot,createArena,stepArena,SKILL_MULTIPLIERS,signatureSkillMultiplier} from '../packages/sim/arena.js';
import {advanceSignatures,inside,interceptWard,makeContext} from '../packages/sim/signature-primitives.js';
import {DOMAIN_TIMING,updateZones} from '../packages/sim/signature-domains.js';
import {runHiddenBase} from '../packages/sim/signature-hidden.js';
import {runFinisher} from '../packages/sim/signature-finishers.js';
import {foldBoundary,orbitField} from '../public/signature-ink.js';
import {runAugment} from '../packages/sim/signature-augments.js';

const rules=JSON.parse(readFileSync(new URL('../spec/rules.json',import.meta.url),'utf8'));
function setup(job='gravity',opponent='muhahan',level=2){
  const builds=[job,opponent].map((classId,i)=>({...signaturePreset(classId,level-1,'abc','a'),id:'s'+i,name:'p'+i}));
  const a=createArena(builds,{id:'B01',seed:34051});
  const [b,e]=a.balls;
  for(const [i,v] of a.balls.entries())Object.assign(v,{x:60+i*120,y:120,px:60+i*120,py:120,
    vx:0,vy:100,kx:0,ky:0,next:1000,element:'neutral'});
  const hits=[],events=[];
  const m={emit(_a,type,kind,_b,_e,x,y,data){events.push({type,kind,x,y,...data});},
    hit(_a,_b,_e,kind,power,_o,data){hits.push({kind,power,...data});}};
  const context=pick=>makeContext(a,b,e,m).select(pick);
  function card(level,direction,ev={kind:'tick'}){
    const p=signaturePick(job,level,direction);
    return runAugment(context(p),p,ev);
  }
  return {a,b,e,m,hits,events,context,builds,card};
}

test('B01 centre belongs to right, wall and teleport ceilings follow actual radius and layout',()=>{
  const {a,b,e,m,context,builds}=setup('gravity','muhahan',16);
  const f=arenaSnapshot(a);
  assert.deepEqual([f.width,f.height,b.r,e.r],[rules.arena.width,rules.arena.height,17,17]);
  a.tick=DOMAIN_TIMING.start;
  updateZones(a,m);
  const [left,right]=a.balls.map(v=>v.sig.zone).sort((p,q)=>p.x-q.x);
  const cx=f.width/2,cy=f.height/2;
  assert.deepEqual([cx,cy],[122,122]);
  assert.deepEqual([left.x,left.y,right.x,right.y],[cx/2,cy,1.5*cx,cy]);
  assert.ok(inside(left,{x:cx-.001,y:cy})&&!inside(left,{x:cx,y:cy}));
  assert.ok(inside(right,{x:cx,y:cy}));
  context(b.sig.domain).teleport(b,-100,400);
  assert.deepEqual([b.x,b.y,b.px,b.py],[b.r,f.height-b.r,b.r,f.height-b.r]);
  Object.assign(b,{vx:-180,vy:180});
  stepArena(a);
  assert.ok(b.x>=b.r&&b.y<=a.height-b.r&&b.vx>0&&b.vy<0);
  const end=b.sig.zone.until;
  a.tick=e.sig.until=end-60;
  updateZones(a,m);
  assert.equal(e.sig.zone,null);
  assert.deepEqual([b.sig.zone.x,b.sig.zone.y,b.sig.zone.until],[cx,cy,end]);
  const old=createArena(builds,{combatTuning:{classicLayout:true}});
  assert.deepEqual([old.width,old.height],[290,218]);
  const rumble=createArena(builds.map(b=>({id:b.id,name:b.name,classId:'basic'})),{mode:'rumble'});
  assert.deepEqual([rumble.width,rumble.height],[304,226]);
});

test('B01 raw 10 goes through the server ledger once before guards, per-root and lethal limits',()=>{
  assert.deepEqual(SKILL_MULTIPLIERS,rules.initialSkillMultipliers);
  for(const [job,factor] of Object.entries({...rules.initialSkillMultipliers,gravity:1})){
    const {a,b,e}=setup(job);
    const queue=(kind,extra={})=>a.pending.push({source:b,target:e,kind,power:10/b.atk,reactive:true,
      nx:1,ny:0,x:e.x,y:e.y,attackId:kind,contactEnergy:0,...extra});
    queue('skill');
    queue('wallslam');queue('body');
    queue('reflected',{projectile:{reflected:1,creatorId:e.id}});
    queue('image',{reflected:true});
    queue('duplicate',{damageCopy:true});
    queue('independent',{projectile:{reflected:1,independentShard:true}});
    queue('wallfire',{derived:true});
    const root={id:'paired',used:0,strikes:0};
    for(let i=0;i<2;i++)queue('paired',{signatureRoot:root,signatureLimit:13});
    stepArena(a);
    const got=kind=>a.tickEvents.filter(ev=>ev.type==='hit'&&ev.kind===kind).reduce((n,ev)=>n+ev.damage,0);
    for(const kind of ['skill','independent','wallfire'])assert.equal(got(kind),Number((10*factor).toFixed(1)),job+' '+kind);
    for(const kind of ['wallslam','body','reflected','image','duplicate'])assert.equal(got(kind),10,job+' '+kind);
    assert.equal(got('paired'),13);assert.equal(root.used,13);
    assert.equal(signatureSkillMultiplier(a,{source:b,target:b,kind:'own'}),1);
    assert.equal(signatureSkillMultiplier({},{source:b,target:e,kind:'legacy'}),1);
  }
});

// The original B01 fixture still applies after the v3.9.1 early ember window.
for(const [level,expected] of [[2,10.3],[6,13.2],[16,13.2]])
test('B01 burn uses independent power and clips overkill at Lv.'+level,()=>{
  const {a,b,e}=setup('crimson','muhahan',level);
  e.dots.set('burn',{owner:b,kind:'burn',next:1,end:35,stacks:1,power:10/b.atk,attackId:'fire'});
  stepArena(a);
  assert.equal(a.tickEvents.find(h=>h.kind==='burn').damage,expected);
  e.hp=3;e.dots.get('burn').next=2;stepArena(a);
  assert.equal(a.tickEvents.find(h=>h.kind==='burn').damage,3);
  assert.equal(e.hp,0);
});

test('the image of a reflected shot inherits its creator and no new multiplier',()=>{
  for(const independentShard of [false,true]){
    const {a,b,e,card}=setup('crystal','seed',15);
    a.objects.push({kind:'shard',owner:b,x:100,y:90,reflected:1,creatorId:e.id,independentShard});
    a.tick=43;
    assert.ok(card(15,'a',{kind:'hurt',attack:'block',damage:2}));
    const image=a.sig.objects.find(o=>o.kind==='image');
    assert.equal(image.creatorId,e.id);assert.equal(image.reflected,!independentShard);
    assert.equal(signatureSkillMultiplier(a,{source:b,target:e,reflected:image.reflected}),independentShard?1.4:1);
  }
});

test('one valid entry cracks one ward, consumes the shot, preserves release clock and budget',()=>{
  const {a,b,e,m,events,context,hits}=setup('muhahan','crimson');
  Object.assign(b,{x:80,y:100,next:0});b.sig.state.wardNext=true;
  runHiddenBase(context(b.sig.base),[]);
  const [ward,release]=a.sig.objects;
  assert.equal(ward.root,release.root);assert.equal(release.from,17);assert.equal(release.expires,27);
  const shot={owner:e,power:1,r:5};
  const cross=(s=shot)=>interceptWard(a,m,s,130,100,126,100);
  a.tick=4;assert.ok(!cross());
  a.tick=5;assert.ok(!interceptWard(a,m,shot,125,100,126,100));
  assert.ok(cross());assert.ok(shot.cancelled);
  assert.ok(!cross()&&!cross({owner:e,power:1,r:5}));
  assert.equal(events.filter(e=>e.kind==='gap-crack').length,1);
  assert.equal(hits.length,0);
  a.tick=6;runHiddenBase(context(b.sig.base),[]);
  assert.equal(b.sig.state.intercept.tick,6);
  e.x=138;e.y=100;
  a.tick=16;advanceSignatures(a,m);assert.equal(hits.length,0);
  a.tick=17;advanceSignatures(a,m);
  assert.deepEqual(hits.map(h=>h.kind),['signature-gap-release']);
  assert.equal(hits[0].attackId,ward.root.id);
});

test('the projected fold contacts only its visible capsule, a miss produces no block or counter',()=>{
  const {a,b,e,m,context,events,hits}=setup('muhahan','crimson');
  b.next=0;Object.assign(e,{x:100,y:110,vx:100,vy:0});
  runHiddenBase(context(b.sig.base),[]);
  const fold=a.sig.objects[0];
  assert.deepEqual([fold.x,fold.y,fold.x2,fold.y2,fold.r],[89,110,137,110,10]);
  a.tick=fold.from;e.y=138;advanceSignatures(a,m);
  assert.equal(hits.length,0);assert.equal(e.ky,0);
  a.tick++;e.y=136;advanceSignatures(a,m);
  assert.equal(hits.length,1);assert.ok(e.ky<0&&Math.abs(e.kx)<1e-8);
  assert.ok(!events.some(ev=>ev.kind==='gap-crack')&&!b.sig.state.intercept);
});

test('a bank changes only direction, a satellite cannot return out of thin air',()=>{
  const {a,b,e,card}=setup('gravity','beam',15);
  a.tick=60;Object.assign(b,{x:60,y:35});Object.assign(e,{x:120,y:35});
  assert.ok(card(12,'b'));
  assert.ok(e.ky<0&&e.kx>0);
  assert.ok(Math.abs(Math.hypot(e.kx,e.ky)-(253-120))<1e-8);
  assert.equal(card(15,'c'),false);
  const star=a.sig.objects.find(o=>o.kind==='satellite');
  assert.ok(star&&star.damage===0);
  a.tick++;assert.equal(card(15,'c'),false);
  star.contactTick=a.tick;a.tick++;
  assert.ok(card(15,'c')&&star.retired);
  assert.equal(a.sig.objects.filter(o=>o.kind==='meteor').length,1);
});

test('paired heads allow exactly 55 ticks and an evaded assist spends no activation',()=>{
  for(const age of [55,56]){
    const {a,b,card}=setup('mace','seed',15);
    a.tick=10;card(15,'b',{kind:'hit',attack:'mace'});
    assert.equal(card(15,'b'),false);
    const twin=a.sig.objects.find(o=>o.kind==='twin');
    assert.ok(twin&&twin.damage===0);
    const initial=twin.orbit;
    a.tick=11;assert.equal(card(15,'b'),false);
    assert.ok(twin.orbit>initial&&twin.orbit<=initial+4);
    assert.equal(b.sig.state.augments.ready['v3:mace:15:b'],undefined);
    a.tick=10+age;twin.contactTick=a.tick-1;
    assert.equal(card(15,'b'),age===55);
    assert.equal(card(15,'b'),false);
    assert.equal(a.sig.objects.filter(o=>o.kind==='maelstrom').length,age===55?1:0);
  }
});

test('a missed ward cannot start a counter, a real hit sends a straight lane back along the incoming vector',()=>{
  const {a,b,card,context,m,events}=setup('muhahan','beam',15);
  b.next=0;b.sig.state.wardNext=true;
  runHiddenBase(context(b.sig.base),[]);
  for(let t=1;t<=40;t++){
    a.tick=t;
    runHiddenBase(context(b.sig.base),[]);
    advanceSignatures(a,m);
    assert.equal(card(9,'c'),false);
    assert.equal(card(12,'c'),false);
  }
  assert.ok(!events.some(e=>e.kind==='gap-crack'));
  assert.equal(card(6,'b',{kind:'hurt',attack:'block',damage:0}),false);
  a.tick++;
  assert.equal(card(6,'b',{kind:'hurt',damage:5,nx:0,ny:-1}),true);
  const lane=a.sig.objects.find(o=>o.kind==='repel');
  assert.ok(Math.abs(lane.x2-lane.x)<1e-8&&lane.y2>lane.y);
  b.sig.state.fold={x:140,y:150,tick:a.tick-28};
  assert.equal(card(15,'a'),true);
  const convergence=a.sig.objects.filter(o=>o.abilityId==='v3:muhahan:15:a');
  assert.deepEqual(convergence.map(o=>o.kind),['fold','fold','crease']);
  assert.equal(new Set(convergence.map(o=>o.root)).size,1);
  assert.equal(convergence[2].x,convergence[0].x);
  assert.equal(convergence[2].x2,convergence[1].x);
});

test('one Lv.20 portal salvo cannot charge four overlapping contacts, separate roots remain independent',()=>{
  const {a,b,e,hits,m,context}=setup('portal','seed',20);
  const p=signaturePick('portal',20,'a');
  const fire=tick=>{
    a.tick=tick;runFinisher(context(p),p,b.sig,[]);
  };
  fire(42);fire(70);
  const volley=a.sig.objects.filter(o=>o.kind==='ambush');
  assert.equal(volley.length,4);
  for(const o of volley)Object.assign(o,{x:e.x,y:e.y,vx:0,vy:0});
  a.tick=volley[0].from;
  const independent=context(p).spawn({kind:'ambush',damage:7,r:14,x:e.x,y:e.y,burstWindow:8});
  advanceSignatures(a,m);
  assert.deepEqual(hits.map(h=>h.attackId),[volley[0].root.id,independent.root.id]);
  assert.notEqual(volley[0].root,independent.root);
  assert.equal(volley[0].root.nextImpact,a.tick+8);
});

test('Lv.20 Hourglass rewinds two fixed locations and never retargets a visible warning',()=>{
  const {a,b,e,context}=setup('hourglass','seed',20);
  const p=signaturePick('hourglass',20,'c');
  for(const t of [42,70,80,90,100,110,120]){
    a.tick=t;
    e.x=t<80?190:t<100?120:t===100?70:35;
    runFinisher(context(p),p,b.sig,[]);
    const wave=a.sig.objects.filter(o=>o.born===t&&o.kind==='rewind');
    if(t===42)continue;
    assert.ok(wave.length);
    for(const o of wave){
      assert.ok(o.from-t>=6);
      assert.equal(o.x2,t<100?190:70);
    }
    a.sig.objects=a.sig.objects.filter(o=>o.expires>t+10);
  }
});

test('a fold warning and a live cut share the capsule while circular wards and gravity retain their edges',()=>{
  const arcs=[],ellipses=[];
  const c={save(){},restore(){},beginPath(){},stroke(){},fill(){},rotate(){},closePath(){},
    setLineDash(){},moveTo(){},lineTo(){},arc(...args){arcs.push(args.slice(0,3));},ellipse(...args){ellipses.push(args);}};
  const o={kind:'blue-fold',x:20,y:40,x2:68,y2:40,r:10,part:'pull',readyAt:10};
  for(const warning of [true,false]){
    arcs.length=0;
    foldBoundary(c,o,warning,warning?6:13);
    assert.deepEqual(arcs,[[0,0,10],[48,0,10]]);
  }
  arcs.length=0;
  foldBoundary(c,{part:'barrier',r:43,readyAt:10},false,17);
  assert.deepEqual(arcs,[[0,0,43]]);
  arcs.length=0;
  orbitField(c,{r:45,readyAt:10},false,17);
  assert.deepEqual(arcs[0],[0,0,45]);assert.equal(ellipses.length,1);
});
