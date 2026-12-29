import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {LAST_PICKS,LAST_PICK_IDS,lastPickById} from '../packages/content/last-pick.js';
import {createArena,stepArena,arenaSnapshot,createCompetition} from '../packages/sim/index.js';

const basic='sig_pure_basic';
const build=(i,id,job=basic)=>({...signaturePreset(job,1),id:'p'+i,name:'공'+i,...(id?{lastPickId:id}:{})});
const game=(picks,jobs=[])=>createArena(picks.map((id,i)=>build(i,id,jobs[i])),{mode:picks.length===4?'duo':'duel',seed:325});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b);
function park(a){
  for(const [i,b] of a.balls.entries()){
    Object.assign(b,{x:i%2?160:40,y:i<2?66:160,vx:0,vy:0,kx:0,ky:0,hp:100,maxHp:100,initialMaxHp:100});
    b.cl.speed=0;
  }
}
function hit(a,source,target,n=10,push=0){
  a.pending.push({source,target,kind:source?'body':'pressure',attackId:'probe/'+a.pending.length,
    channel:'body',x:target.x,y:target.y,nx:1,ny:0,power:n/(source?.atk??1),push,normalized:true});
}

test('325 · finals keep one valid pick per build, with fresh state every round',()=>{
  assert.equal(new Set(LAST_PICK_IDS).size,10);
  for(const item of LAST_PICKS)assert.equal(lastPickById(item.id),item);
  assert.throws(()=>game(['invalid',null]),RangeError);
  assert.equal('lastPickId' in arenaSnapshot(game([null,null])).balls[0],false);
  const players=[{...build(0,'survive'),lastPickUsed:true},build(1,'giant')];
  const c=createCompetition(players);
  assert.equal(c.byId.get('p0').lastPickId,'survive');
  const a=c.active[0];
  park(a);
  const b=a.balls.find(b=>b.id==='p0');
  hit(a,a.balls.find(t=>t!==b),b,200);
  stepArena(a);
  assert.equal(b.hp,1);
  assert.equal(c.byId.get('p0').lastPickUsed,undefined);
  const fresh=createArena(c.builds);
  assert.equal(arenaSnapshot(fresh).balls.find(b=>b.id==='p0').lastPickActive,true);
});

test('325 · glass, giant and fortress scale initial stats, including duo HP',()=>{
  for(const n of [2,4]){
    const picks=Array(n).fill(null);
    const base=game(picks).balls[0];
    for(const [id,hp,speed] of [['glass',.85,1],['giant',1.12,.88],['fortress',1,1]]){
      picks[0]=id;
      const [b,t]=game(picks).balls;
      close(b.maxHp,base.maxHp*hp);
      close(b.hp,b.maxHp);
      close(b.cl.speed,base.cl.speed*speed);
      close(Math.hypot(b.vx,b.vy),Math.hypot(base.vx,base.vy)*speed);
      close(t.cl.speed,base.cl.speed);
      close(t.maxHp,base.maxHp);
    }
  }
});

test('325 · bonuses settle once, respect HP thresholds and switch at four and fifteen seconds',()=>{
  function damage(id,tick=1,hp=100,enemyHp=100,extra={}){
    const a=game([id,null]); park(a);
    const [b,t]=a.balls;
    b.hp=hp;t.hp=enemyHp;a.tick=tick-1;
    hit(a,b,t);
    Object.assign(a.pending[0],extra);
    stepArena(a);
    close(t.receivedDamage,b.damage);
    return b.damage;
  }
  close(damage(null),10);
  close(damage('glass'),12.5);
  close(damage('glass',1,100,100,{damageCopy:true}),10);
  close(damage('glass',1,100,100,{damageCopy:true,freshShare:.5}),11.25);
  close(damage('berserk',1,100),10);
  close(damage('berserk',1,50),11.5);
  close(damage('opener',240),13);
  close(damage('opener',241),10);
  close(damage('late',900),10);
  close(damage('late',901),12);
  close(damage('execute',1,100,21),10);
  close(damage('execute',1,100,20),12.5);
});

test('325 · fortress softens hostile knockback, last stand grants a single two-second window',()=>{
  function impulse(id){
    const a=game([null,id]);park(a);
    const [b,t]=a.balls;
    hit(a,b,t,10,30);
    stepArena(a);
    return t.kx;
  }
  assert.ok(impulse(null)>0);
  close(impulse('fortress'),impulse(null)*.6);
  const a=game([null,'last-stand']);park(a);
  const [s,t]=a.balls;
  hit(a,s,t,80);stepArena(a);
  assert.equal(t.armor.reason,'last-stand');
  assert.equal(t.armor.untilTick-a.tick,120);
  hit(a,s,t,1,30);stepArena(a);
  close(t.kx,0);
  close(t.hp,19);
  a.tick=t.armor.untilTick-1;
  stepArena(a);
  assert.equal(t.armor,undefined);
  hit(a,s,t,1,30);stepArena(a);
  assert.ok(t.kx>0);
  assert.equal(arenaSnapshot(a).balls[1].lastPickActive,false);
});

test('325 · acceleration counts one bounce at a corner and stops at eight',()=>{
  const a=game(['accelerate',null]);
  const [b]=a.balls;
  const speed=b.cl.speed;
  for(let i=1;i<=10;i++){
    Object.assign(b,{x:b.r+.2,y:b.r+.2,vx:-120,vy:-120});
    stepArena(a);
    const stacks=Math.min(8,i);
    assert.equal(arenaSnapshot(a).balls[0].lastPickStacks,stacks);
    close(b.cl.speed,speed*(1+.03*stacks));
  }
});

test('325 · simultaneous duo lethal hits reserve 1 HP once and credit only real damage',()=>{
  const a=game(['survive','glass',null,null]);park(a);
  const [t,ally,p,q]=a.balls;
  hit(a,ally,t,300);
  hit(a,p,t,120);
  hit(a,q,t,60);
  stepArena(a);
  close(ally.damage,0);
  close(t.hp,1);
  close(t.receivedDamage,99);
  close(p.damage,66);
  close(q.damage,33);
  assert.equal(arenaSnapshot(a).balls[0].lastPickUsed,true);
  hit(a,q,t,20);stepArena(a);
  assert.equal(t.alive,false);
  close(t.receivedDamage,100);
});

test('325 · survival cannot undo self or ally risk, three outs, pressure or a third goal',()=>{
  for(const cause of ['self-bomb','ally-bomb','three-outs','pressure','golden_out']){
    const a=game(['survive',null,null,null],[cause==='three-outs'?'sig_baseball':'sig_tagbomb',basic,'sig_golden']);
    park(a);
    const [t,,s]=a.balls;
    if(cause==='golden_out'){
      const f=s.sig.state.v315;
      f.ready=0;f.goals=2;f.goal={wall:'right',x:a.width,y:114,width:60};
      f.shot={id:'goal',targetId:t.id,goal:{...f.goal},at:a.tick,until:a.tick+108};
      Object.assign(t,{x:a.width-t.r-.5,y:114,vx:176});t.cl.speed=176;
    }else if(cause==='pressure')hit(a,null,t,300);
    else if(cause==='three-outs')t.threeOuts323=true;
    else a.losses323=[{b:t,raw:500,cause,id:'loss'}];
    stepArena(a);
    assert.equal(t.alive,false);
    assert.equal(t.cause,cause);
    assert.equal(t.lastPickUsed,undefined);
  }
});

test('325 · every class accepts every pick, with deterministic snapshots from the same builds',()=>{
  for(const job of Object.keys(SIGNATURE_CLASSES)){
    for(const pick of LAST_PICK_IDS){
      const a=game([pick,null],[job]);stepArena(a);
      const b=arenaSnapshot(a).balls[0];
      assert.equal(b.lastPickId,pick);
      assert.ok([b.x,b.y,b.hp].every(Number.isFinite));
    }
  }
  const replay=()=>{
    const a=game(['accelerate','late','fortress','survive'],['sig_pendulum','sig_golden','sig_tagbomb','sig_baseball']);
    for(let i=0;i<600&&!a.done;i++)stepArena(a);
    return arenaSnapshot(a);
  };
  assert.deepEqual(replay(),replay());
});
