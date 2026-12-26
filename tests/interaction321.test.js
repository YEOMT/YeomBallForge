import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {count321} from '../packages/sim/five321.js';

function duo(ids,seed=321){
  const builds=ids.map((id,i)=>({...signaturePreset(id,19,'abcabc',i%2?'b':'a'),id:'slot'+i,name:'같은 이름'}));
  const a=createArena(builds,{id:'321-interaction',mode:'duo',seed});
  for(const v of a.balls)v.hp=v.maxHp=v.initialMaxHp=10000;
  a.traceHit317=(h,amount)=>{
    if(h.source&&h.source!==h.target&&amount>0)assert.notEqual(h.source.teamId,h.target.teamId,h.kind);
  };
  return a;
}

// Controlled duos keep the same victim, coordinates, attack and seed. Change
// just the second slot to isolate any accidental partner damage modifier.
function firstImpact(job,partner){
  const a=duo([job,partner,'sig_rebound','sig_rebound']);
  const [b,ally,t,other]=a.balls;
  const place=(v,x,y)=>{
    v.x=v.px=x;v.y=v.py=y;v.vx=v.vy=v.cl.speed=0;
    v.next=1000;
  };
  place(b,40,100);place(ally,95,100);place(t,150,100);place(other,210,215);
  b.sig.enemy=t;
  let result,enemyDamage=0;
  const trace=a.traceHit317;
  a.traceHit317=(h,amount)=>{
    trace(h,amount);
    if(h.target===ally&&h.source?.teamId!==ally.teamId)enemyDamage+=amount;
    if(h.source===b&&amount>0)result??={kind:h.kind,target:h.target.id,amount};
  };
  if(job==='sig_iai'){
    b.x=224;t.y=t.py=146;a.tick=5;dispatch(b,'step');
  }
  while(!result&&a.tick<100)stepArena(a);
  assert.ok(result);assert.equal(result.target,t.id);
  assert.ok(Math.abs(ally.maxHp-ally.hp-enemyDamage)<1e-6);
  return result;
}
for(const [job,partner,kind] of [
  ['sig_angler','sig_siege','angler-hook'],
  ['sig_angler','sig_one_punch','angler-hook'],
  ['sig_bido','gravity','bido-throw'],
  ['sig_iai','sig_potential','iai-cut']
]){
  test('X01 · '+job+' + '+partner+' have the same impact through an ally and remain hostile only to foes',()=>{
    const hit=firstImpact(job,partner);
    assert.equal(hit.kind,kind);
    assert.deepEqual(hit,firstImpact(job,'sig_rebound'));
    const a=duo([job,partner,'sig_angler','sig_bido']);
    for(let i=0;i<360;i++)stepArena(a);
    for(const v of a.balls)assert.ok(v.alive&&Number.isFinite(v.damage)&&v.damage>0);
  });
}

function verifyOwnership(a){
  const frame=arenaSnapshot(a);
  for(const [i,b] of a.balls.entries()){
    const view=frame.balls[i].four,f=b.sig.state.v321;
    assert.ok(count321(b,false)<=6);
    for(const o of [...f.knives??[],...f.hooks??[]])assert.equal(o.owner,b);
    for(const id of [view.mark,view.trial?.id,view.prison?.id,...(view.lines??[]).map(l=>l.target),
      ...(view.bleeds??[]).map(w=>w.target),...(b.alive?view.cases??[]:[]).map(d=>d.id)]){
      if(!id)continue;
      const t=a.index.get(id);
      assert.ok(t.alive);assert.notEqual(t.teamId,b.teamId);
    }
    if(b.alive)continue;
    assert.equal(count321(b,false),0);
    assert.ok(!view.trial&&!view.mark&&!view.home&&!view.fish&&!view.lines?.length&&!view.bleeds?.length);
    assert.equal(b.sig.zone,null);
  }
}
for(const job of ['sig_iai','sig_siege','sig_angler','sig_bido','sig_judge']){
  test('X02 · '+job+' isolates four mirror states and removes each eliminated owner',()=>{
    const a=duo(Array(4).fill(job));
    const states=a.balls.map(v=>v.sig.state.v321);
    assert.equal(new Set(states).size,4);assert.equal(new Set(states.map(f=>f.stats)).size,4);
    for(const key of ['passes','follow','knives','bleeds','windows','lines','hooks','bullets','shots','cases'])
      if(states[0][key])assert.equal(new Set(states.map(f=>f[key])).size,4);
    for(let i=0;i<330;i++){
      stepArena(a);
      if(i%12===0)verifyOwnership(a);
    }
    const zones=a.balls.map(b=>b.sig.zone);
    assert.equal(new Set(zones.map(z=>z.ownerId)).size,4);
    for(const z of zones)assert.equal((z.right-z.left)*(z.bottom-z.top),a.width*a.height/4);
    for(const index of [0,2,1]){
      const victim=a.balls[index];
      victim.hp=0;stepArena(a);assert.equal(victim.alive,false);
      verifyOwnership(a);
      if(!a.done)for(let i=0;i<30;i++)stepArena(a);
    }
    assert.equal(a.done,true);assert.equal(a.outcome.winnerTeamId,'B');
    assert.equal(a.balls.reduce((n,b)=>n+count321(b,false),0),0);
  });
}
