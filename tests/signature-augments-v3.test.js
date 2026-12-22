import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyAugments} from '../tools/signature-v3-augment-fixtures.mjs';
import {SIGNATURE_AUGMENTS,signaturePick} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {augmentTrigger,signatureCooldown,runAugment} from '../packages/sim/signature-augments.js';
import {makeContext} from '../packages/sim/signature-primitives.js';

function collector(id){
  const arena=createArena([{...signaturePreset(id,18,'abc','a'),name:id,id},
    {rulesetId:'signature-v3',id:'rival',classId:'basic',level:0,name:'rival'}],{id:'collect',seed:30073});
  const [owner,enemy]=arena.balls;
  Object.assign(owner,{x:105,y:119,vx:155,vy:0});
  function object(kind,x,vx=0){
    const item={owner,x,y:119,vx,vy:0,r:8,kind,id:'piece'+arena.objects.length};
    arena.objects.push(item);
    return item;
  }
  function run(tick,level,direction='b',event={}){
    arena.tick=tick;
    const pick=signaturePick(id,level,direction);
    const ctx=makeContext(arena,owner,enemy,{emit(){}}).select(pick);
    return runAugment(ctx,pick,{kind:'tick',tick,...event});
  }
  return {arena,owner,object,run};
}
test('the giant fruit consumes exactly three separate contacts, including a mixed-build pickup',()=>{
  const {arena,owner,object,run}=collector('seed');
  const planted=object('seed',110);
  assert.equal(run(90,15,'c'),false);
  assert.ok(!planted.gathered); // planting under the owner is not a return trip
  planted.leftOwner=true;
  assert.equal(run(91,15,'c'),false);
  assert.equal(run(132,15,'c'),false);
  const carrier=arena.sig.objects.find(o=>o.kind==='pip');
  assert.ok(carrier&&!carrier.damage);
  assert.equal(owner.sig.state.augments.harvested,1);
  carrier.x=owner.x;
  assert.equal(run(133,15,'c'),false);
  assert.equal(owner.sig.state.augments.harvested,2);
  object('seed',108).leftOwner=true;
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
  assert.equal(owner.sig.guard,10);
  assert.equal(run(180,3),false);
  assert.equal(run(180,9),false);
});

test('every Lv3..18 choice has an isolated mechanical effect and a gated replayable fixture',()=>{
  const r=verifyAugments();
  assert.equal(r.count,306);
  for(const row of r.rows)assert.ok(row.changed.length||row.spawned.length,row.id);
  for(const p of SIGNATURE_AUGMENTS){
    if(p.classId.startsWith('sig_')){
      assert.equal(signatureCooldown(p.classId,p.level,p.direction),undefined);
      continue;
    }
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

test('only two recent opposite wall slams unlock the heavy follow-up',()=>{
  for(const [side,tick,heavy] of [[211,132,true],[17,132,false],[211,289,false]]){
    const {arena,run}=collector('mace');
    const rival=arena.balls[1];
    Object.assign(rival,{x:16,y:119});
    assert.equal(run(99,15,'a',{kind:'slam'}),false);
    rival.x=side;
    assert.equal(run(tick,15,'a',{kind:'slam'}),false);
    rival.x=146;
    assert.equal(run(tick+8,15,'a'),true);
    const [swing]=arena.sig.objects.filter(o=>o.kind==='uppercut');
    assert.equal(swing.damage,heavy?12:7);
    assert.equal(arena.sig.objects.filter(o=>o.kind==='rubble').length,heavy?3:0);
  }
});

test('an orbit is insufficient without the second head and primary hit in the same window',()=>{
  const {arena,owner,object,run}=collector('mace');
  const secondary=object('submace',78);
  const rival=arena.balls[1];
  Object.assign(rival,{x:148,y:119});
  assert.equal(run(30,15,'b',{kind:'hit',attack:'mace'}),false);
  assert.equal(run(31,15),false);
  secondary.x=rival.x;
  assert.equal(run(86,15),false); // 56 ticks after the primary
  assert.equal(run(87,15,'b',{kind:'hit',attack:'mace'}),false);
  assert.equal(run(88,15),true);
  assert.equal(arena.sig.objects.filter(o=>o.owner===owner&&o.kind==='maelstrom').length,1);
});

test('a wall runner must actually reach the boundary before it can split or ignite',()=>{
  for(const [id,shape,count] of [['prism','split',2],['crimson','wallfire',1]]){
    const {arena,owner,run}=collector(id);
    assert.equal(run(90,9,'a'),false);
    const flight=owner.sig.state.augments.flight;
    assert.ok(flight&&flight.kind==='wall-runner'&&!flight.damage);
    assert.equal(run(91,9,'a'),false);
    assert.equal(arena.sig.objects.some(o=>o.kind===shape),false);
    Object.assign(flight,{lastWallTick:91,wallX:0,wallY:119});
    assert.equal(run(92,9,'a'),true);
    const strikes=arena.sig.objects.filter(o=>o.kind===shape);
    assert.equal(strikes.length,count);
    assert.ok(strikes.every(o=>o.damage>0&&o.x===2&&o.y===119&&o.root===strikes[0].root));
  }
});

test('the thorn finish needs contacts with different lines within one second',()=>{
  const {arena,object,run}=collector('seed');
  const first=object('bramble',99),second=object('bramble',114);
  first.field=second.field=true;
  Object.assign(first,{contactTick:85,contactX:85,contactY:86});
  assert.equal(run(86,15,'a'),false);
  first.contactTick=91;
  assert.equal(run(92,15,'a'),false);
  Object.assign(second,{contactTick:152,contactX:86,contactY:87});
  assert.equal(run(153,15,'a'),false);
  assert.equal(arena.sig.objects.filter(o=>o.kind==='vine-bud').length,0);
  first.contactTick=154;
  assert.equal(run(155,15,'a'),true);
  const [thorn]=arena.sig.objects.filter(o=>o.kind==='thorn-rise');
  assert.equal(thorn.x,85);assert.equal(thorn.y,86);
});

test('a temporary carrier cannot score a second white ball contact by itself',()=>{
  const {arena,object,run}=collector('cue_master');
  object('hero-cue',88,101);
  const aux=object('cue',115,99);
  aux.contactTick=78;
  assert.equal(run(79,15,'b'),false);
  assert.equal(run(80,15,'b',{kind:'hit',attack:'body'}),false);
  assert.equal(run(81,15,'b'),false);
  assert.equal(run(82,15,'b',{kind:'hit',attack:'hero-cue'}),false);
  assert.equal(run(83,15,'b'),true);
  assert.equal(arena.sig.objects.filter(o=>o.kind==='break').length,1);
});

test('guard breaks and blocked hits are distinct from generic damage',()=>{
  const {owner,run}=collector('frost');
  assert.equal(run(90,9,'c'),false);
  assert.equal(run(91,9,'c',{kind:'hurt',damage:10}),false);
  assert.equal(run(92,9,'c'),false);
  owner.sig.lastGuardBreak={tick:92};
  assert.equal(run(93,9,'c'),true);
  for(const [lv,dir] of [[9,'a'],[15,'a'],[9,'c']]){
    const crystal=collector('crystal');
    assert.equal(crystal.run(91,lv,dir,{kind:'hurt',attack:'body'}),false);
    assert.equal(crystal.run(92,lv,dir,{kind:'hurt',attack:'block'}),true);
  }
});

test('a prismatic flash needs three recent strikes and a satellite must touch before it ejects',()=>{
  const {owner,run}=collector('prism');
  assert.equal(run(90,15,'a'),false);
  const beams=owner.sig.state.augments.spectrum;
  assert.equal(beams.length,3);
  beams[0].contactTick=95;beams[1].contactTick=97;
  assert.equal(run(99,15,'a'),false);
  beams[2].contactTick=100;
  assert.equal(run(101,15,'a'),true);
  const g=collector('gravity'),satellite=g.object('star',91);
  assert.equal(g.run(90,9,'c'),false);
  Object.assign(satellite,{contactTick:90,contactX:90,contactY:111});
  assert.equal(g.run(91,9,'c'),true);
  assert.equal(satellite.retired,true);
  assert.ok(g.owner.sig.state.augments.ejected);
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
