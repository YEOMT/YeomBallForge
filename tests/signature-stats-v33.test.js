import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {makeContext,LIMITS} from '../packages/sim/signature-primitives.js';
import {COMBAT} from '../packages/content/classes.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signatureBaseStats,signatureStats,signatureDamageScale} from '../packages/content/signature-stats.js';

const build=(job,level,id)=>({...signaturePreset(job,level-1),id,name:id});
const duel=(job,level,other='blade',right=1)=>createArena([build(job,level,'p'),build(other,right,'q')],{seed:322});
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' / '+expected);
const round=x=>Math.round(x*10)/10;

test('signature stats match the published table, user-visible scale and all 32 real combat profiles',()=>{
  for(const [level,maxHp,baseAttack] of [[1,200,10],[5,234,13],[10,295,17.8],[15,376,23.8],[16,395,25.2],[20,477,31]]){
    assert.deepEqual(signatureBaseStats(level-1),{maxHp,baseAttack});
  }
  assert.deepEqual(signatureBaseStats(-4),signatureBaseStats(0));
  assert.deepEqual(signatureBaseStats(99),signatureBaseStats(19));
  assert.deepEqual(signatureBaseStats(13.8),signatureBaseStats(13));
  const modified=signatureStats('beam',19,{hp:1.1,attack:1.25});
  near(modified.maxHp,477*1.1);near(modified.baseAttack,31*1.25);near(modified.bodyDamage,31*1.25*.7);
  for(const job of Object.keys(SIGNATURE_CLASSES)){
    let previous=0;
    for(let level=1;level<=20;level++){
      const a=duel(job,level),b=a.index.get('p'),stats=signatureStats(b.classId,level-1,{},0,b.sig.public);
      assert.equal(b.maxHp,stats.maxHp);
      assert.equal(b.initialMaxHp,b.maxHp);
      assert.equal(b.atk,stats.baseAttack);
      assert.equal(b.atk*b.cl.bodyPower,stats.bodyDamage);
      const growth=[3,9,15].filter(lv=>b.sig.public.augmentPicks[lv]==='a').length;
      near(b.r,COMBAT.radius*(b.classId==='sig_balloon'?1.12+growth*.02:1));
      assert.ok(b.atk>previous);previous=b.atk;
      assert.equal(b.sig.damageScale,stats.baseAttack/(10+.5*(level-1)));
    }
  }
});

test('actual body collisions use class power, matchup, then burning and never credit a free wall bounce',()=>{
  function contact(job,target,level,burning=false){
    const a=duel(job,level,target,level);
    for(const [i,b] of a.balls.entries())Object.assign(b,{x:85+i*36,y:110,vx:i?-180:180,vy:0});
    if(burning)a.tick=1799;
    stepArena(a);
    const hits=a.tickEvents.filter(e=>e.type==='hit'&&e.sourceId==='p'&&e.kind==='body');
    assert.equal(hits.length,1);assert.equal(hits[0].initialMaxHp,a.index.get('q').initialMaxHp);
    return hits[0].damage;
  }
  assert.equal(contact('beam','seed',2),7.5);
  assert.equal(contact('beam','seed',20),21.7);
  assert.equal(contact('crimson','seed',5),round(13*.86*1.06));
  assert.equal(contact('crimson','frost',5),round(13*.86));
  assert.equal(contact('crimson','seed',5,true),round(13*.86*1.06*1.35));
  const a=duel('beam',5);
  Object.assign(a.index.get('p'),{x:17,y:90,vx:-180,vy:0});
  Object.assign(a.index.get('q'),{x:160,y:136,vx:170,vy:0});
  stepArena(a);
  assert.ok(a.tickEvents.some(e=>e.type==='wall'));
  assert.equal(a.tickEvents.filter(e=>e.type==='hit').length,0);
});

test('shared root caps bound same-tick hits and delayed siblings at all three tiers',()=>{
  for(const [level,cap] of [[3,32],[16,28],[20,86]]){
    const a=duel('beam',level),[b,e]=a.balls;
    if(level===16){a.tick=164;stepArena(a);}
    const ctx=makeContext(a,b,e,{emit(){}}).select(level===3?b.sig.picks[0]:level===16?b.sig.domain:b.sig.ultimate);
    const root=ctx.rootFor(),limit=cap*signatureDamageScale(level-1);
    for(let i=0;i<4;i++)ctx.spawn({x:e.x,y:e.y,r:40,damage:104,life:2,delay:i===3?2:0});
    stepArena(a);
    near(root.used,limit);
    near(e.initialMaxHp-e.hp,limit);
    const hits=a.tickEvents.filter(ev=>ev.type==='hit'&&ev.rootAttackId===root.id);
    assert.ok(hits.length>=1&&hits.every(hit=>hit.procDepth===1&&hit.damage>0));
    const spent=a.tickEvents.filter(ev=>ev.type==='resolve'&&ev.rootAttackId===root.id);
    // The domain already limits simultaneous projectiles to two.
    assert.equal(spent.length,level===16?0:1);
    assert.ok(spent.every(ev=>ev.phase==='resolve'&&ev.damage===0&&!ev.impulse));
    // C scales each beam packet by .85, never the root's overall budget.
    near(hits[0].damage,round((level===20?74:28)*signatureDamageScale(level-1)*.85));
    stepArena(a);
    near(root.used,limit);
    assert.equal(a.tickEvents.some(ev=>ev.type==='hit'&&ev.rootAttackId===root.id),false);
  }
});

test('healing and shield ceilings stay independent from attack growth and effective damage excludes overkill',()=>{
  const a=duel('beam',20),[b,e]=a.balls;
  const ctx=makeContext(a,b,e,{emit(){}}).select(b.sig.picks[0]);
  b.hp-=100;
  assert.equal(ctx.heal(100),LIMITS.maxHealed);
  assert.equal(ctx.heal(200),0);
  assert.equal(ctx.shield(100),27);
  assert.equal(ctx.shield(100),0);
  const defender=makeContext(a,e,b,{emit(){}}).select(b.sig.picks[0]);
  defender.shield(100);
  e.hp=7;
  const start=b.damage;
  ctx.spawn({x:e.x,y:e.y,r:50,damage:28});
  stepArena(a);
  near(e.sig.absorbed,27);
  near(b.damage-start,7);
  assert.ok(a.tickEvents.some(ev=>ev.type==='block'&&ev.blocked===27));
  assert.ok(a.tickEvents.some(ev=>ev.type==='hit'&&ev.damage===7));
  assert.equal(a.outcome.winnerId,'p');
});

test('the pre-signature v2 event stream still matches the v3.2 archive',()=>{
  const a=createArena(['mace','crystal'].map((classId,i)=>({classId,name:classId,id:String(i),level:i?18:19})),{seed:33400,id:'v2',combatTuning:{archived232:true}});
  assert.equal(a.width,232);
  assert.equal(a.balls[0].maxHp,314);assert.equal(a.balls[0].atk,19.5);
  const digest=createHash('sha256');
  while(!a.done){stepArena(a);digest.update(JSON.stringify(a.tickEvents));}
  assert.equal(arenaSnapshot(a).tick,1938);
  assert.equal(digest.digest('hex'),'fc5087b1ea5ceab34c600197c6708c515924695db93814b38b6e89344675c4da');
});
