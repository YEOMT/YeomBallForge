import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,SKILL_MULTIPLIERS} from '../packages/sim/arena.js';
import {DOMAIN_TIMING} from '../packages/sim/signature-domains.js';

const open=DOMAIN_TIMING.start, end=open+DOMAIN_TIMING.duration;
function match(job,level=19){
  const picks=job==='mace'?'bbbabc':'bbcbac';
  const a=createArena([job,'crystal'].map((j,i)=>({
    ...signaturePreset(j,i?1:level-1,picks,'a'),id:i?'r':'l',name:i?'R':'L'
  })),{id:'touch',seed:341});
  for(const b of a.balls)Object.assign(b,{element:'neutral',next:4000,hp:10000,maxHp:10000});
  return a;
}
function queue(a,kind,extra={}){
  const [source,target]=a.balls;
  a.pending.push({source,target,kind,power:10/source.atk,reactive:true,
    nx:1,ny:0,x:target.x,y:target.y,attackId:kind,contactEnergy:0,...extra});
}
function step(a){
  stepArena(a);
  return a.tickEvents.filter(e=>e.sourceId==='l');
}

test('bolt increases real dash/coil damage once, never common, status, reflected or copied damage',()=>{
  const a=match('bolt',2);
  const [b,e]=a.balls;
  const factor=SKILL_MULTIPLIERS.bolt;
  assert.ok(factor>1&&factor<=1.12);
  const hp=e.hp;
  const base=['body','wallslam','poison','burn','residualheat'];
  for(const k of base)queue(a,k);
  queue(a,'copy',{damageCopy:true});
  queue(a,'reflection',{projectile:{reflected:1,creatorId:e.id}});
  queue(a,'dash');queue(a,'signature-thunder',{abilityId:'v3:bolt:6:c'});
  const events=step(a);
  const damage=k=>events.find(ev=>ev.type==='hit'&&ev.kind===k)?.damage;
  for(const k of [...base,'copy','reflection'])assert.equal(damage(k),10,k);
  assert.equal(damage('dash'),10*factor);
  assert.equal(damage('signature-thunder'),10*factor);
  assert.ok(Math.abs(hp-e.hp-(70+20*factor))<.01);
  const own=b.hp;
  queue(a,'self',{target:b});
  step(a);
  assert.equal(own-b.hp,10);
});

test('bolt defensive guard does not amplify blocked damage',()=>{
  const a=match('bolt',2),[b,e]=a.balls;
  b.sig.guard=5;b.sig.guardUntil=100;
  b.sig.guards=[{hp:5,id:'v3:bolt:12:c',root:'guard'}];
  const hp=b.hp;
  queue(a,'body',{source:e,target:b,power:10/e.atk});
  step(a);
  assert.equal(hp-b.hp,5);
  assert.equal(b.sig.guard,0);
});

function domainTrace(job,killAt){
  const a=match(job),rows=[];
  while(!a.done&&a.tick<end+5){
    if(a.tick===killAt-1){
      a.balls[0].hp=1;
      queue(a,'body',{source:a.balls[1],target:a.balls[0],power:100});
    }
    rows.push(...step(a).filter(e=>e.abilityId==='v3:'+job+':18:c'||e.type.startsWith('domain-')));
  }
  if(killAt)assert.ok(a.done);
  return rows;
}
test('bolt 18C only fires once on real opening and has an eight tick warning',()=>{
  const appearances=rows=>rows.filter(e=>e.type==='signature');
  assert.equal(appearances(domainTrace('bolt',open-2)).length,0);
  for(const killAt of [open+14,undefined]){
    const rows=domainTrace('bolt',killAt);
    assert.deepEqual(appearances(rows).map(e=>e.tick),[open]);
    assert.equal(rows.find(e=>e.type==='signature-spawn').from,open+8);
    assert.equal(rows.find(e=>e.type==='domain-start').tick,open);
  }
});

test('mace 18C warns with a locked point, commits on elapsed only and cancels even one tick before',()=>{
  const rows=domainTrace('mace');
  assert.deepEqual(domainTrace('mace'),rows);
  const warning=rows.find(e=>e.type==='signature-spawn');
  assert.equal(warning.tick,end-13);
  assert.equal(warning.from,end);
  assert.equal(warning.expires,end+1);
  const casts=rows.filter(e=>e.type==='signature');
  assert.equal(casts.length,1);
  assert.equal(casts[0].tick,end);
  assert.equal(casts[0].rootAttackId,warning.rootAttackId);
  assert.ok(rows.find(e=>e.type==='domain-end'&&e.reason==='elapsed').seq<casts[0].seq);
  assert.ok(rows.every(e=>e.type!=='hit'||e.tick===end));
  const lost=domainTrace('mace',end-1);
  assert.ok(lost.some(e=>e.type==='domain-end'&&e.reason==='match-ended'));
  assert.ok(!lost.some(e=>e.type==='signature'||e.type==='hit'));
});

test('mace 12A requires real wall damage and accepts the first valid slam',()=>{
  const a=match('mace',15);
  const active=()=>step(a).some(e=>e.abilityId==='v3:mace:12:a'&&e.type==='signature');
  queue(a,'body');
  assert.equal(active(),false);
  assert.equal(active(),false);
  queue(a,'wallslam');
  assert.equal(active(),false);
  assert.equal(active(),true);
  queue(a,'wallslam');
  assert.equal(active(),false);
  assert.equal(active(),false);
});

test('bolt locks the 220/270ms estimate before telegraph, never retargets during charge',()=>{
  for(const lv of [14,15,20]){
    const a=match('bolt',lv),[b,e]=a.balls;
    Object.assign(b,{x:45,y:100,vx:10,vy:0,next:1,charge:0});
    Object.assign(e,{x:185,y:100,vx:0,vy:160});
    const expected=Math.atan2(100+160*(lv>=15?.27:.22)-100,140);
    const warning=step(a).find(x=>x.type==='skill'&&x.kind==='charge');
    assert.equal(warning.angle,expected);
    Object.assign(e,{x:78,y:207,vx:0,vy:-180});
    let dash;
    while(!dash&&a.tick<40)dash=step(a).find(x=>x.type==='skill'&&x.kind==='dash');
    assert.equal(dash.angle,warning.angle);
  }
});
