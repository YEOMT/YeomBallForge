import test from 'node:test';
import assert from 'node:assert/strict';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {DOMAINS} from '../packages/content/domains.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {domainTick,domainPrepareHit,advanceDomainObject,domainSnapshot} from '../packages/sim/domains.js';
import {flushHealing} from '../packages/sim/mechanics.js';
const build=(id,level,pid)=>{const f=BALL_CATALOG.find(f=>f.classId===id&&f.level===level-1);return {...f,id:pid,ballId:f.id};};
function scene(id,level=18){const a=createArena([build(id,level,'owner'),build('blade',level,'target')],{seed:24077});for(const [i,b]of a.balls.entries()){Object.assign(b,{x:50+i*(a.width-100),px:50+i*(a.width-100),y:109,py:109,vx:0,vy:0,kx:0,ky:0,next:1e6});b.cl.speed=0;if(b.hero){b.hero.next=1e6;b.hero.baseSpeed=0;}}a.balls[0].domainState.side='left';a.balls[1].domainState.side='right';return a;}
const context={emit:()=>{},nearby:()=>[]};
function activate(a){a.tick=100;for(const b of a.balls){b.domainState.status='warning';b.domainState.warningAt=82;}domainTick(a,context);}

for(const id of Object.keys(DOMAINS))test(`${id}: legal Lv18/19/20 natural clocks, source/target border gates, elapsed cleanup and fresh match`,()=>{
  for(const level of [18,19,20]){
    const a=scene(id,level),b=a.balls[0];let starts=0,ends=0;
    for(let i=0;i<1458;i++){stepArena(a);starts+=a.tickEvents.filter(e=>e.type==='domain-start'&&e.sourceId===b.id).length;ends+=a.tickEvents.filter(e=>e.type==='domain-end'&&e.sourceId===b.id).length;}
    assert.equal(b.domainState.startTick,978);assert.equal(b.domainState.endsAt,1458);assert.equal(starts,1);assert.equal(ends,1);assert.equal(b.domainState.status,'spent');assert.ok(b.awakeningState.actionCount<=1,'passive orbit may attempt a missed finisher, never repeat it');
    const p=scene(id,level);activate(p);const [owner,target]=p.balls;owner.x=90;target.x=p.width/2-15;
    const extra=()=>({source:owner,target,kind:'domain-test',domainId:owner.domainState.id,heroBudgetIds:[owner.awakeningState.root],power:.3});
    let h=extra();domainPrepareHit(p,h,{x:100,y:109});assert.notEqual(h.cancelled,true);
    h=extra();domainPrepareHit(p,h,{x:150,y:109});assert.equal(h.cancelled,true,'actual source outside');
    target.x=150;h=extra();domainPrepareHit(p,h,{x:100,y:109});assert.equal(h.cancelled,true,'target center outside');
    const ordinary={source:owner,target,kind:'body',power:1};domainPrepareHit(p,ordinary,{x:100,y:109});assert.equal(ordinary.power,1);assert.notEqual(ordinary.cancelled,true);
    p.tick=owner.domainState.endsAt;domainTick(p,context);target.x=p.width/2-15;h=extra();domainPrepareHit(p,h,{x:100,y:109});assert.equal(h.cancelled,true);assert.equal(domainSnapshot(p).regions.length,0);
    const fresh=scene(id,level).balls[0];assert.equal(fresh.domainState.status,'charging');assert.equal(fresh.domainState.bonus,0);assert.equal(fresh.domainState.actions,0);assert.equal(fresh.domainState.signatureUsed,false);assert.equal(fresh.awakeningState.used,false);
  }
});
test('KO during warning or active cancels domain and prevents later start or effects',()=>{
  for(const active of [false,true]){const a=scene('mace'),b=a.balls[0];a.tick=100;b.domainState.status='warning';b.domainState.warningAt=active?82:100;if(active)domainTick(a,context);b.hp=0;b.alive=false;domainTick(a,context);assert.equal(b.domainState.status,'cancelled');a.tick+=30;domainTick(a,context);assert.equal(b.domainState.status,'cancelled');assert.equal(a.domain.regions.some(r=>r.ownerId===b.id),false);}
});
test('ordinary direct melee geometry survives border/end; added-only reach and signature roots do not',()=>{
  const a=scene('sand_regent',19);activate(a);const [b,q]=a.balls;b.x=120;q.x=157;
  const normal={shape:'sector',x:120,y:109,r:64,angle:0,halfAngle:.6,power:1.1,push:180,budgetIds:[]};
  const make=()=>({source:b,target:q,power:1.6,push:220,domainId:b.domainState.id,domainSource:{x:110,y:109},heroBudgetIds:[b.awakeningState.root],domainNormal:normal});
  let h=make();domainPrepareHit(a,h,b);assert.notEqual(h.cancelled,true);assert.equal(h.power,1.1);assert.equal(h.push,180);assert.deepEqual(h.heroBudgetIds,[]);assert.equal(h.domainFallback,true);
  q.x=230;h=make();domainPrepareHit(a,h,b);assert.equal(h.cancelled,true,'no original contact');
  q.x=157;a.tick=b.domainState.endsAt;domainTick(a,context);h=make();domainPrepareHit(a,h,b);assert.notEqual(h.cancelled,true,'original melee survives end');
  h={...make(),domainNormal:{...normal,budgetIds:[b.awakeningState.root],awakeningId:b.awakeningState.id}};domainPrepareHit(a,h,b);assert.equal(h.cancelled,true,'original Lv20 finisher has no ordinary fallback');
});
test('domain lifesteal consumes the existing35percent match healing cap and cannot revive',()=>{
  const a=scene('vampire'),b=a.balls[0],events=[];b.hp=b.maxHp*.1;b.state.lifestealTotal=b.maxHp*.349;
  const c={emit:(a,type,kind,owner,target,x,y,e)=>events.push({type,kind,...e})};
  a.healing=[{ball:b,amount:b.maxHp,kind:'domain-lifesteal',attackId:'actual-mark'}];flushHealing(a,c);
  assert.ok(Math.abs(b.state.lifestealTotal-b.maxHp*.35)<1e-8);assert.ok(Math.abs(events[0].healing-b.maxHp*.001)<1e-8);assert.equal(events[0].domainId,b.domainState.id);
  b.hp=0;a.healing=[{ball:b,amount:10,kind:'domain-lifesteal'}];flushHealing(a,c);assert.equal(b.hp,0);assert.equal(events.length,1);
});
test('defense-card domain field only reduces an eligible ordinary shot, never an awakening or beam',()=>{
  const a=scene('cards',19);activate(a);const [b,q]=a.balls;b.x=100;q.x=120;
  const field={domain:true,owner:b,domainId:b.domainState.id,shape:'circle',x:100,y:109,r:25,readyAt:100,expires:101,rootAttackId:'guard',defensive:true};
  const shot=(id,tags,extra={})=>({id,owner:q,kind:'crescent',field:false,x:105,y:109,r:4,power:.8,tags,...extra});
  const ordinary=shot('ordinary',['physical','absorbable']),awake=shot('awake',['physical','absorbable'],{awakeningId:'kept',budgetIds:['foreign']}),beam=shot('beam',['beam','unblockable']);
  a.objects=[awake,beam,ordinary];advanceDomainObject(a,field,a.balls,new Set(),context);assert.ok(ordinary.power<.8);assert.equal(awake.power,.8);assert.equal(beam.power,.8);assert.ok(b.domainState.defense>0);
});
