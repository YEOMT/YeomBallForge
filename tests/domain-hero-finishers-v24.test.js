import test from 'node:test';
import assert from 'node:assert/strict';
import {stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {domainTick,refreshDomains} from '../packages/sim/domains.js';
import {createHeroFinisherFixture} from '../tools/domain-v24-finisher-fixtures-heroes.mjs';
import {prepareSignatureFixture} from './domain-fixtures.js';
const step=(a,n=1)=>{const events=[];for(let i=0;i<n&&!a.done;i++){stepArena(a);events.push(...a.tickEvents);}return events;};
const context={emit:()=>{}};
for(const id of ['bubble_crafter','thread_puppet','ember_pact'])test(`${id}: actual Lv20 fixed warning resolves inside its window, with no fabricated object or HP`,()=>{
 const a=createHeroFinisherFixture(id),off=createHeroFinisherFixture(id,{enabled:false}),[b,q]=a.balls,initial=a.objects.map(o=>({id:o.id,hp:o.hp,expires:o.expires})),hp=b.hp,cost=b.hero.cost,contractUntil=b.hero.until;
 const first=step(a),warning=first.find(e=>e.type==='domain-finisher-warning');assert.ok(warning);assert.equal(b.domainState.signatureUsed,true);assert.equal(b.awakeningState.actionCount,1);assert.equal(b.hp,hp);assert.equal(b.hero.cost,cost);
 if(id!=='ember_pact'){const object=a.objects.find(o=>o.owner===b);assert.equal(object.id,initial[0].id);assert.equal(object.hp,initial[0].hp);assert.equal(object.expires,initial[0].expires);assert.equal(a.objects.filter(o=>o.owner===b).length,1);assert.ok(object.segments.length);}
 if(id==='ember_pact'){assert.equal(b.hero.until,contractUntil,'an existing contract is not restarted or extended');assert.ok(arenaSnapshot(a).objects.some(o=>o.kind==='hero-pact-release'&&o.warning));}
 assert.equal(step(a,17).filter(e=>e.type==='domain-finisher-resolve').length,0);
 const events=step(a,65);step(off,83);assert.ok(events.some(e=>e.type==='domain-finisher-resolve'));assert.ok(events.some(e=>e.type==='hit'&&e.sourceId===b.id&&e.domainId&&e.damage>0));assert.ok(q.hp<off.balls[1].hp);assert.equal(b.awakeningState.actionCount,1);
 const ledger=a.heroBudgets.get(b.awakeningState.root);assert.ok((ledger.used.get(q.id)??0)<=Math.min(ledger.attack*2.75,q.initialMaxHp*.3)+1e-6);
});

test('bubble needs one actual living bubble and enough original life; no replacement or free HP on signature',()=>{
 for(const mode of ['absent','dead','short']){const a=createHeroFinisherFixture('bubble_crafter'),b=a.balls[0],o=a.objects[0];if(mode==='absent')a.objects=[];if(mode==='dead'){o.hp=0;o.destroyed=true;}if(mode==='short')o.expires=a.tick+18;step(a);assert.equal(b.domainState.signatureUsed,false);assert.equal(b.awakeningState.actionCount,0);}
});
test('bubble destruction cancels the large warning but retains its original small pop',()=>{
 const a=createHeroFinisherFixture('bubble_crafter'),[b,q]=a.balls;Object.assign(q,{x:130,px:130});step(a);const o=a.objects.find(o=>o.owner===b);o.hp=0;o.destroyed=true;const es=step(a,2);assert.equal(es.some(e=>e.type==='domain-finisher-resolve'),false);assert.ok(es.some(e=>e.type==='hit'&&e.kind==='hero-bubble'&&e.damage>0&&!e.awakeningId));
});
test('bubble end restores ordinary movement/HP/lifetime; large added reach cannot survive end',()=>{
 const a=createHeroFinisherFixture('bubble_crafter'),b=a.balls[0];step(a);const o=a.objects.find(o=>o.owner===b),hp=o.hp,expires=o.expires;b.domainState.endsAt=a.tick+1;const es=step(a,20);assert.ok(a.objects.includes(o));assert.equal(o.domainPop,undefined);assert.equal(o.hp,hp);assert.equal(o.expires,expires);assert.notEqual(o.x,100);assert.equal(es.some(e=>e.type==='domain-finisher-resolve'),false);
});
test('puppet warning retains a real cuttable tether and a severing projectile cancels the crossing',()=>{
 const a=createHeroFinisherFixture('thread_puppet'),[b,q]=a.balls;Object.assign(q,{x:250,px:250});step(a);const o=a.objects.find(o=>o.kind==='hero-puppet');assert.ok(o.domainCross);for(let i=0;i<50&&Math.hypot(o.x-b.x,o.y-b.y)<40;i++)step(a);const thread=a.heroProxies.find(p=>p.kind==='hero-puppet-thread'&&p.active);assert.ok(thread&&Math.hypot(thread.x2-thread.x,thread.y2-thread.y)>35);
 // Aim at the middle of the actual tether, away from both HP bodies.
 const x=(thread.x+thread.x2)/2,y=(thread.y+thread.y2)/2;a.objects.push({id:'cut',kind:'crescent',owner:q,creatorId:q.id,field:false,x,y:y-9,vx:0,vy:600,r:2,power:.1,born:a.tick,expires:a.tick+5,hit:new Set(),maxTargets:1,rootAttackId:'cut-real-thread',tags:['physical','cuttable']});
 const es=step(a,55);assert.ok(es.some(e=>e.type==='part-break'&&e.kind==='hero-puppet-thread'));assert.equal(es.some(e=>e.type==='domain-finisher-resolve'),false);assert.equal(es.some(e=>e.type==='hit'&&e.kind==='hero-puppet'&&e.domainId&&e.damage>0),false);
});
test('puppet actual crossed paths can miss their bounding box, cancel on expiry, and never duplicate a target',()=>{
 const a=createHeroFinisherFixture('thread_puppet'),[b,q]=a.balls;step(a);const o=a.objects.find(o=>o.kind==='hero-puppet');Object.assign(q,{x:98,px:98,y:159,py:159});const es=step(a,70);assert.ok(es.some(e=>e.type==='domain-finisher-resolve'));assert.equal(es.some(e=>e.type==='hit'&&e.kind==='hero-puppet'&&e.domainId&&e.damage>0),false);
 const end=createHeroFinisherFixture('thread_puppet');step(end);const p=end.objects.find(o=>o.kind==='hero-puppet'),until=p.expires;end.balls[0].domainState.endsAt=end.tick+1;const ended=step(end,3);assert.equal(ended.some(e=>e.type==='domain-finisher-resolve'),false);assert.equal(p.expires,until);assert.equal(p.domainCross,undefined);
 const hit=createHeroFinisherFixture('thread_puppet');const hits=step(hit,80).filter(e=>e.type==='hit'&&e.kind==='hero-puppet'&&e.domainId&&e.damage>0);assert.equal(hits.length,1);
});
test('ember release keeps its fixed aim and normal contract/cost, but cannot fire after end or KO',()=>{
 for(const mode of ['miss','end','ko']){const a=createHeroFinisherFixture('ember_pact'),[b,q]=a.balls,cost=b.hero.cost;step(a);const origin={...b.hero.pactRelease},until=b.hero.until;b.hero.aim=Math.PI;
  if(mode==='miss')Object.assign(q,{x:120,px:120,y:160,py:160});if(mode==='end')b.domainState.endsAt=a.tick+1;if(mode==='ko'){b.hp=0;b.alive=false;domainTick(a,context);refreshDomains(a,context);}
  const es=step(a,25);assert.equal(es.some(e=>e.type==='hit'&&e.kind==='ember-pact-release'&&e.damage>0),false);assert.equal(b.hero.cost,cost);assert.equal(b.hero.until,until);if(mode==='miss'){const done=es.find(e=>e.type==='domain-finisher-resolve');assert.ok(done);assert.equal(done.x,origin.x);assert.equal(done.angle,origin.angle);}else assert.equal(es.some(e=>e.type==='domain-finisher-resolve'),false);
 }
});

test('enemy damage alone cannot grant an unpaid contract or release; paid expired contract retains the old 120-tick re-entry',()=>{
 for(const paid of [false,true]){const a=createHeroFinisherFixture('ember_pact'),b=a.balls[0];b.hero.phase='folded';b.hero.until=a.tick+40;b.hero.next=1e6;if(!paid)b.hero.cost=0;
  const hp=b.hp,cost=b.hero.cost,until=b.hero.until;const es=step(a);assert.equal(b.hp,hp);assert.equal(b.hero.cost,cost);
  assert.equal(es.some(e=>e.type==='domain-finisher-warning'),paid);assert.equal(b.domainState.signatureUsed,paid);
  if(paid){assert.equal(b.hero.phase,'contract');assert.equal(b.hero.until,a.tick+120);}else{assert.equal(b.hero.phase,'folded');assert.equal(b.hero.until,until);assert.equal(b.hero.pactRelease,undefined);}
 }
});

test('bubble foreign territory clips only added reach and retains the ordinary smaller pop',()=>{
 for(const ordinaryReach of [true,false]){const a=createHeroFinisherFixture('bubble_crafter'),[b,q]=a.balls,o=a.objects.find(o=>o.owner===b);prepareSignatureFixture(a,q,{whole:false});
  const border=(a.domain.bounds.left+a.domain.bounds.right)/2;Object.assign(o,{x:border-20,y:100,vx:0,vy:0});Object.assign(q,{x:border+(ordinaryReach?10:36),px:border+(ordinaryReach?10:36),y:100,py:100,vx:0,vy:0,kx:0,ky:0});
  const es=step(a,20),hits=es.filter(e=>e.type==='hit'&&e.kind==='hero-bubble'&&e.targetId===q.id&&e.damage>0);assert.equal(hits.length,ordinaryReach?1:0);
  if(ordinaryReach){assert.equal(hits[0].domainId,undefined);assert.equal(hits[0].awakeningId,undefined);}
  const ledger=a.heroBudgets.get(b.awakeningState.root);assert.equal(ledger.used.get(q.id)??0,0);
 }
});

test('puppet actual HP destruction and owner KO cancel its fixed cross without replacing the object',()=>{
 for(const mode of ['part','owner']){const a=createHeroFinisherFixture('thread_puppet'),[b,q]=a.balls;Object.assign(q,{x:250,px:250});step(a);const o=a.objects.find(o=>o.kind==='hero-puppet'),expires=o.expires;
  if(mode==='owner'){b.hp=0;b.alive=false;domainTick(a,context);refreshDomains(a,context);}else{
   a.objects.push({id:'part-destroyer',kind:'fixture',owner:q,creatorId:q.id,field:false,x:o.x+20,y:o.y,vx:-1200,vy:0,r:2,power:100,born:a.tick,expires:a.tick+3,hit:new Set(),maxTargets:1,rootAttackId:'destroy-existing-puppet',tags:['physical','metal','small']});
  }
  const es=step(a,70);assert.equal(es.some(e=>e.type==='domain-finisher-resolve'),false);assert.equal(o.expires,expires);assert.equal(a.objects.some(p=>p.owner===b&&p.kind==='hero-puppet'&&p!==o),false);
  if(mode==='part')assert.ok(es.some(e=>e.type==='part-break'&&e.kind==='hero-puppet'));
 }
});
