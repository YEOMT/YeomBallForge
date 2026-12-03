import test from 'node:test';
import assert from 'node:assert/strict';
import {stepArena} from '../packages/sim/arena.js';
import {domainShapeContains} from '../packages/content/domain-geometry.js';
import {domainTick,refreshDomains} from '../packages/sim/domains.js';
import {createLegacyFinisherFixture} from '../tools/domain-v24-fixtures-finishers.mjs';
const run=(a,n)=>{const events=[];for(let i=0;i<n&&!a.done;i++){stepArena(a);events.push(...a.tickEvents);}return events;};
const isFinisher=(e,id)=>e.type==='hit'&&e.sourceId==='demo'&&e.damage>0&&(id==='seed'?e.kind==='bloom'&&e.domainId:e.kind==='mythic-exit-cross'||e.kind==='mythic-rewind-echo');
function warn(a,id){const events=[];for(let n=0;n<40;n++){events.push(...run(a,1));const event=events.find(e=>e.type==='domain-action'&&e.action==='warning'&&(e.finisherKind||e.reusedObjectId==='prior-seed-0'));if(event)return {event,events};}assert.fail(id+' warning missing');}

for(const id of ['portal','seed','rewind'])test(id+' real late-domain action resolves its fixed unique finisher',()=>{
  const a=createLegacyFinisherFixture(id),events=run(a,75),b=a.balls[0];
  const warnings=events.filter(e=>e.type==='domain-action'&&e.action==='warning'&&(e.finisherKind||e.reusedObjectId==='prior-seed-0'));
  assert.equal(warnings.length,1,id+' one real warning');assert.equal(warnings[0].duration,24);
  const hits=events.filter(e=>e.type==='hit'&&e.sourceId===b.id&&e.damage>0&&(id==='seed'?e.kind==='bloom'&&e.domainId:e.kind==='mythic-exit-cross'||e.kind==='mythic-rewind-echo'));
  assert.ok(hits.length>0,id+' actual positive finisher hit');assert.ok(hits.every(e=>e.tick>=warnings[0].tick+24));
  assert.equal(b.domainState.signatureUsed,true);assert.equal(b.awakeningState.actionCount,1);
  assert.ok(hits.reduce((s,e)=>s+e.damage,0)<=Math.min(b.atk*2.75,a.balls[1].maxHp*.30));
  const off=createLegacyFinisherFixture(id,{enabled:false});assert.equal(off.balls[0].maxHp,b.maxHp);assert.equal(off.balls[0].atk,b.atk);assert.ok(!run(off,75).some(e=>isFinisher(e,id)),id+' same-build spent-signature control has no final hit');
});

for(const id of ['portal','seed','rewind'])test(id+' finisher can miss and never follows the target after its warning',()=>{
  const a=createLegacyFinisherFixture(id),{event}=warn(a,id),q=a.balls[1];
  const field=a.objects.find(o=>o.finisherKind),fixed=field?structuredClone({x:field.x,y:field.y,segments:field.segments}):structuredClone(a.objects.find(o=>o.domainSeedFinisher).domainSeedFinisher);
  Object.assign(q,{x:35,px:35,y:180,py:180,vx:0,vy:0,kx:0,ky:0});
  const events=run(a,23);assert.ok(!events.some(e=>isFinisher(e,id)));
  if(field)assert.deepEqual({x:field.x,y:field.y,segments:field.segments},fixed);
  assert.ok(!run(a,4).some(e=>isFinisher(e,id)));assert.equal(event.duration,24);
});

for(const id of ['portal','seed','rewind'])for(const cause of ['elapsed','ko','outside'])test(id+' cancels only its finisher after '+cause,()=>{
  const a=createLegacyFinisherFixture(id),{event}=warn(a,id),[b,q]=a.balls;
  if(cause==='elapsed')b.domainState.endsAt=a.tick;
  if(cause==='ko'){b.hp=0;b.alive=false;}
  if(cause==='outside'){
    q.domainState.status='warning';q.domainState.warningAt=a.tick-18;domainTick(a,{emit:()=>{}});
    b.domainState.side='left';q.domainState.side='right';a.domainKey='';refreshDomains(a,{emit:()=>{}});
    // Keep the actual danger point in the other owner's half.
    if(id==='seed'){const old=a.objects.find(o=>o.id==='prior-seed-0');old.x=old.domainSeedFinisher.x=190;}
    else if(id==='rewind'){const field=a.objects.find(o=>o.finisherKind);field.x=190;}
  }
  refreshDomains(a,{emit:()=>{}});const events=run(a,32);assert.ok(!events.some(e=>isFinisher(e,id)),`${id}/${cause}`);
  if(id==='seed'&&cause!=='ko')assert.ok(a.objects.some(o=>o.id==='prior-seed-0'),'ordinary seed remains alive');
  assert.ok(event.rootAttackId);
});

test('portal final danger is two short exit lines, with safe diagonal and no whole-teleport-route hit',()=>{
  const a=createLegacyFinisherFixture('portal');warn(a,'portal');const o=a.objects.find(o=>o.finisherKind);
  assert.equal(o.segments.length,2);assert.ok(domainShapeContains(o,{x:o.x+25,y:o.y},1));
  assert.equal(domainShapeContains(o,{x:o.x+23,y:o.y+23},1),false);
  assert.equal(domainShapeContains(o,{x:(60+o.x)/2,y:o.y},15),false);
});

test('seed selects the oldest existing seed once without adding a seed or extending either lifetime',()=>{
  const a=createLegacyFinisherFixture('seed'),before=a.objects.map(o=>({id:o.id,expires:o.expires}));warn(a,'seed');
  assert.deepEqual(a.objects.filter(o=>o.kind==='seed').map(o=>({id:o.id,expires:o.expires})),before);
  assert.equal(a.objects.find(o=>o.domainSeedFinisher)?.id,'prior-seed-0');
  run(a,25);assert.ok(!a.objects.some(o=>o.id==='prior-seed-0'));assert.ok(a.objects.some(o=>o.id==='prior-seed-1'));
});

test('rewind keeps exactly the original one recovery while adding an independently avoidable echo',()=>{
  const on=createLegacyFinisherFixture('rewind'),off=createLegacyFinisherFixture('rewind',{enabled:false}),events=run(on,75),baseline=run(off,75);
  const heals=es=>es.filter(e=>e.type==='heal'&&e.kind==='rewind').map(e=>e.healing);
  assert.deepEqual(heals(events),heals(baseline));assert.equal(heals(events).length,1);assert.equal(on.balls[0].state.used,true);
  assert.ok(events.some(e=>isFinisher(e,'rewind')));assert.ok(!baseline.some(e=>isFinisher(e,'rewind')));
});

test('a seed early normal bloom survives its pending warning, while a forced final bloom cannot leak early ordinary damage across the border',()=>{
  const a=createLegacyFinisherFixture('seed');warn(a,'seed');const q=a.balls[1];
  Object.assign(q,{x:135,px:135,kx:0,ky:0});const ordinary=run(a,1).filter(e=>e.type==='hit'&&e.kind==='bloom'&&e.damage>0);
  assert.ok(ordinary.length);assert.ok(ordinary.every(e=>!e.domainId));assert.ok(!a.objects.some(o=>o.id==='prior-seed-0'));
  const x=createLegacyFinisherFixture('seed');warn(x,'seed');const [owner,target]=x.balls;
  target.domainState.status='warning';target.domainState.warningAt=x.tick-18;domainTick(x,{emit:()=>{}});owner.domainState.side='left';target.domainState.side='right';x.domainKey='';refreshDomains(x,{emit:()=>{}});
  const seed=x.objects.find(o=>o.id==='prior-seed-0');seed.x=seed.domainSeedFinisher.x=130;Object.assign(target,{x:165,px:165,kx:0,ky:0});
  assert.ok(!run(x,25).some(e=>e.type==='hit'&&e.kind==='bloom'&&e.damage>0),'35-unit target is outside ordinary trigger27 and belongs to the opposing domain');
});
