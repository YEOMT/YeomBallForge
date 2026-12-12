import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyAugments} from '../tools/signature-v3-augment-fixtures.mjs';
import {SIGNATURE_AUGMENTS,signaturePick} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {augmentTrigger,signatureCooldown,runAugment} from '../packages/sim/signature-augments.js';
import {makeContext} from '../packages/sim/signature-primitives.js';

function collector(id){
  const arena=createArena([{...signaturePreset(id,18,'a','a'),name:id,id},
    {rulesetId:'signature-v3',id:'rival',classId:'basic',level:0,name:'rival'}],{id:'collect',seed:30073});
  const [owner,enemy]=arena.balls;
  Object.assign(owner,{x:105,y:119,vx:155,vy:0});
  function object(kind,x,vx=0){
    const item={owner,x,y:119,vx,vy:0,r:8,kind,id:'piece'+arena.objects.length};
    arena.objects.push(item);
    return item;
  }
  function run(tick,level,direction='b'){
    arena.tick=tick;
    const pick=signaturePick(id,level,direction);
    const ctx=makeContext(arena,owner,enemy,{emit(){}}).select(pick);
    return runAugment(ctx,pick,{kind:'tick',tick});
  }
  return {arena,owner,object,run};
}
test('the giant fruit consumes exactly three separate contacts, including a mixed-build pickup',()=>{
  const {arena,owner,object,run}=collector('seed');
  object('seed',110);
  assert.equal(run(91,15,'c'),false);
  assert.equal(run(132,15,'c'),false);
  const carrier=arena.sig.objects.find(o=>o.kind==='pip');
  assert.ok(carrier&&!carrier.damage);
  assert.equal(owner.sig.state.augments.harvested,1);
  carrier.x=owner.x;
  assert.equal(run(133,15,'c'),false);
  assert.equal(owner.sig.state.augments.harvested,2);
  object('seed',108);
  assert.equal(run(174,15,'c'),true);
  assert.equal(owner.sig.state.augments.harvested,0);
  assert.equal(arena.sig.objects.filter(o=>o.kind==='fruit').length,1);
});
test('only overlapping white balls accelerate both bodies',()=>{
  const {object,run}=collector('cue_master');
  const first=object('hero-cue',70,195),second=object('cue',160,-220);
  assert.equal(run(60,9),false);
  assert.deepEqual([first.vx,second.vx],[195,-220]);
  second.x=84;
  assert.equal(run(61,9),true);
  assert.ok(first.vx<-195&&second.vx>220);
});
test('armor loss alone cannot award a recovery, one plate can trigger both 3B and 9B once',()=>{
  const {arena,owner,run}=collector('scrap_mech');
  owner.hero.resource=2;
  assert.equal(run(60,3),false);
  assert.equal(run(60,9),false);
  assert.equal(owner.sig.guard,0);
  const plate=arena.sig.objects.find(o=>o.kind==='plate');
  assert.ok(plate&&!plate.damage);
  plate.x=owner.x;
  assert.equal(run(61,3),true);
  assert.equal(run(61,9),true);
  assert.ok(plate.retired);
  assert.equal(owner.hero.resource,3);
  assert.equal(owner.sig.guard,7);
  assert.equal(run(180,3),false);
  assert.equal(run(180,9),false);
});

test('every Lv3..18 choice has an isolated mechanical effect and a gated replayable fixture',()=>{
  const r=verifyAugments();
  assert.equal(r.count,270);
  for(const row of r.rows)assert.ok(row.changed.length||row.spawned.length,row.id);
  for(const p of SIGNATURE_AUGMENTS){
    const args=[p.classId,p.level,p.direction];
    if(p.level===20){
      assert.equal(signatureCooldown(...args),undefined);
      assert.equal(augmentTrigger(...args),undefined);
    }else{
      assert.ok(signatureCooldown(...args)>0);
      assert.ok(augmentTrigger(...args));
    }
  }
});

test('ordinary contacts cannot trigger a false wall slam or a hidden domain effect',()=>{
  const ctx={self:{id:'p',level:18,classId:'mace'},enemy:{id:'q'},tick:301,state:{},zone:null,
    spawn(){throw Error('fabricated contact');}};
  const hit={kind:'hit',attack:'body',damage:17};
  assert.equal(runAugment(ctx,signaturePick('mace',9,'a'),hit),false);
  assert.equal(runAugment(ctx,signaturePick('mace',18,'a'),{kind:'domain'}),false);
  assert.equal(runAugment(ctx,signaturePick('seed',3,'a'),{kind:'wall'}),false);
  assert.equal(runAugment(ctx,signaturePick('mace',20,'c'),{kind:'tick'}),false);
});

test('pilot builds cross directions, attach effects to equipped picks, and bound primitive memory',()=>{
  for(const [source,target] of [['crimson','mace'],['cue_master','scrap_mech']]){
    const arena=createArena([source,target].map((id,i)=>({
      ...signaturePreset(id,18,i?'bca':'abc',i?'a':'b'),name:id,id
    })),{id:'mixed',seed:30073});
    const active=new Set(),damage=new Set();
    while(!arena.done){
      stepArena(arena);
      for(const ev of arena.tickEvents){
        if(!ev.abilityId)continue;
        const b=arena.index.get(ev.sourceId);
        if(ev.type==='signature'&&ev.kind==='augment'){
          assert.ok(b.sig.picks.some(p=>p.id===ev.abilityId));
          assert.equal(ev.procDepth,1);
          active.add(b.id);
        }
        if(ev.type==='hit'&&ev.damage>0&&b.sig.picks.some(p=>p.id===ev.abilityId))damage.add(b.id);
      }
      for(const b of arena.balls){
        const memory=b.sig.state.augments;
        if(!memory)continue;
        assert.ok(memory.path.length<=8&&memory.trail.length<=6);
        assert.ok(Object.keys(memory.ready).length<=6);
      }
    }
    assert.deepEqual(active,new Set([source,target]));
    assert.deepEqual(damage,active);
  }
});
