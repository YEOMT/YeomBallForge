import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {dispatch} from '../packages/sim/signature-expansion.js';

const id='sig_vampire';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b);
// Position both moving bodies on the last legal tick of the telegraph.
// The actual warning, queued hits, batch damage and post phase run normally.
function bite({hp=90,victim=150,guard=0,mirror=false,final=false,spent=0,reverse=false}={}){
  const builds=[id,mirror?id:'sig_pure_basic'].map((j,i)=>({...signaturePreset(j,2,'a'),id:String(i),name:j}));
  const a=createArena(reverse?builds.reverse():builds,{seed:39212});
  const b=a.index.get('0'),t=a.index.get('1');
  const warning=b.cl.fang.warning;
  if(final){a.tick=2399-warning;b.sig.state.readyAt=a.tick+1;}
  if(hp!==null)b.hp=hp;
  t.hp=victim;t.sig.guard=guard;t.sig.guardUntil=3000;b.sig.state.leech=spent;
  const place=()=>{
    for(const [i,o] of [b,t].entries())Object.assign(o,{x:72+i*80,y:110,px:72+i*80,py:110,vx:0,vy:172,kx:0,ky:0});
  };
  do{place();stepArena(a);}while(!b.sig.state.fangAim&&a.tick<30);
  const end=b.sig.state.fangAim.until;
  while(a.tick<end&&!a.done){place();stepArena(a);}
  const hit=a.tickEvents.find(e=>e.sourceId==='0'&&e.kind==='fang-impact');
  const heal=a.tickEvents.find(e=>e.kind==='vampire-heal'&&e.sourceId==='0');
  assert.ok(hit);
  return {a,b,t,hit,heal};
}
test('fang guard, overkill and fractional lethal hits have one exact source',()=>{
  for(const options of [{guard:100},{victim:2},{victim:.0346}]){
    const {t,hit,heal,b}=bite(options);
    assert.equal(heal.rootAttackId,hit.rootAttackId);
    assert.equal(heal.actualDamage,hit.damage);
    if(options.guard)assert.ok(hit.blocked>0);
    near((options.victim??150)-t.hp,heal.actualDamage);
    near(heal.healAmount,heal.actualDamage*b.cl.fang.rate);
    near(b.hp,90+heal.healAmount);
  }
});
test('full health, match cap and missing HP constrain the same root',()=>{
  const full=bite({hp:null});
  assert.equal(full.heal,undefined);
  const max=full.b.maxHp;
  near(bite({hp:max-.1}).heal.healAmount,.1);
  const cap=full.b.cl.fang.cap*max;
  assert.equal(bite({spent:cap}).heal,undefined);
  near(bite({spent:cap-.01}).heal.healAmount,.01);
});
test('simultaneous lethal bites cannot rescue either fighter in either order',()=>{
  for(const reverse of [true,false]){
    const {a,b,t}=bite({mirror:true,hp:1,victim:1,reverse});
    assert.equal(b.hp+t.hp,0);
    assert.ok(a.done&&a.tickEvents.filter(e=>e.kind==='ko').length===2);
    assert.equal(a.tickEvents.filter(e=>e.type==='heal').length,0);
  }
});
test('final tick burning applies once and healing precedes the tie decision',()=>{
  const {a,hit,heal,b}=bite({final:true});
  assert.ok(a.done&&a.tick===2400&&hit.burningMultiplier>1);
  near(heal.healAmount,Math.min(hit.damage*b.cl.fang.rate,b.maxHp*.045));
});
test('copied, reflected, wrong-victim and duplicate callbacks cannot pay again',()=>{
  const {b,t}=bite(),q=b.sig.state,root={id:'one'};
  q.bite={root,stats:{cadence:0,matchCap:.26,rootCap:.045,rate:.24}};
  const h={source:b,target:t,signatureRoot:root,attackId:root.id,kind:'fang-impact'};
  for(const patch of [{damageCopy:true},{reflected:true},{projectile:{}},{target:b},{source:t},{kind:'body'},{attackId:'stale'}])
    dispatch(b,'hit',{h:{...h,...patch},amount:5});
  assert.equal(q.bite.actual,undefined);
  const before=b.hp;
  for(const amount of [5,6])dispatch(b,'hit',{h,amount});
  dispatch(b,'post');dispatch(b,'post');
  near(b.hp-before,1.2);
});
