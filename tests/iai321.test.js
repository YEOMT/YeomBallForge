import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {resistance321,roll321} from '../packages/sim/five321.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,`${x} != ${y}`);
function fixture(picks={},area='a',duo=false,seed=321){
  const pattern=[3,6,9,12,15,18,20].map((lv,i)=>picks[lv]??'accacba'[i]).join('');
  const builds=Array.from({length:duo?4:2},(_,i)=>({
    ...signaturePreset(i?'sig_rebound':'sig_iai',i?1:19,pattern,area),id:'r'+i,name:'fighter'+i}));
  const a=createArena(builds,{id:'iai',mode:duo?'duo':'duel',seed});
  for(const [i,v] of a.balls.entries()){
    v.vx=v.vy=v.cl.speed=0;v.x=v.px=120;v.y=v.py=100+(i%2)*70;
  }
  const b=a.balls[0],c=b.sig.adapter,{s,t}=c,f=s.state.v321,hits=[];
  // Measure the full strike rather than a fraction clipped at knockout.
  for(const other of a.balls.slice(1))other.initialMaxHp=other.hp=other.maxHp=10000;
  a.traceHit317=(h,amount)=>{if(h.source===b&&h.kind.startsWith('iai-'))hits.push({...h,amount});};
  const run=(tick,phase='step',e)=>{a.tick=tick;dispatch(b,phase,e);};
  const step=tick=>{a.tick=tick-1;stepArena(a);};
  const zone=()=>{s.zone={left:0,right:a.width,rightClosed:true,bottom:a.height};};
  function pass(at=12,gap=12,start=37,end=203){
    b.px=start;b.x=end;b.py=b.y=100;
    t.px=t.x=120;t.py=t.y=b.y+b.r+t.r+gap;
    run(at);
  }
  const fire=(flash=false,life=1)=>{
    if(flash)f.charge=3;
    t.hp=t.maxHp*life;
    pass();step(27);
    return hits[0];
  };
  return {a,b,c,s,t,f,hits,run,step,zone,pass,fire,view:()=>arenaSnapshot(a).balls[0].four};
}
function damage(picks,flash=false,life=1,zone=false){
  const x=fixture(picks);
  if(zone)x.zone();
  return x.fire(flash,life).amount/x.c.skillUnit;
}

test('I01 · approach and two units of retreat, a direct crossing, jitter, a warp and a grip',()=>{
  const x=fixture();
  x.pass(2,12,40,118);x.pass(3,12,118,123);assert.equal(x.f.job,undefined);
  x.pass(4,12,123,137);assert.equal(x.view().due,19);
  x.t.y=220;x.t.x=35;
  x.step(18);assert.equal(x.hits.length,0);
  x.step(19);assert.equal(x.hits.length,1);assert.equal(x.hits[0].kind,'iai-cut');
  for(const mode of ['touch','stationary','warp','grip','body','vibrate']){
    const y=fixture();
    if(mode==='warp')y.b.teleportedAt=4;
    if(mode==='grip')y.b.grip={};
    if(mode==='body')y.run(4,'contact',{measuredClosing:120});
    if(mode==='stationary'||mode==='vibrate'){
      for(let k=1;k<=30;k++)y.pass(k,12,120,120+(mode==='vibrate'?k%2:0));
    }else y.pass(4,mode==='touch'?-2:12);
    assert.equal(y.f.job,undefined,mode);
  }
});
test('I02 · only confirmed cuts charge, fourth pass spends three, fixed line can miss',()=>{
  const x=fixture();
  for(let i=0;i<3;i++){
    x.pass(5+80*i);assert.equal(x.f.charge,i);
    x.step(20+80*i);assert.equal(x.f.charge,i+1);
  }
  assert.deepEqual(x.hits.map(h=>h.kind),Array(3).fill('iai-cut'));
  x.pass(245);const view=x.view();
  assert.equal(x.f.charge,0);assert.equal(view.lines.length,1);
  assert.deepEqual([view.lines[0].x,view.lines[0].x2],[35,205]);
  x.t.y=206;x.step(260);
  assert.equal(x.hits.length,3);assert.equal(x.f.charge,0);
  const blocked=fixture();blocked.pass();blocked.t.invulnerable=true;blocked.step(27);
  assert.equal(blocked.hits.length,0);assert.equal(blocked.f.charge,0);
});
test('I03 · simultaneous passes choose nearest then stable tie, pierce two once, never harm an ally',()=>{
  const x=fixture({15:'b'},'a',true);
  const other=x.b.foes.find(v=>v!==x.t),ally=x.a.balls[1];
  other.x=other.px=75;other.y=other.py=143;
  ally.x=ally.px=165;ally.y=ally.py=143;
  x.f.charge=3;x.pass();assert.equal(x.view().mark,other.id);
  x.step(27);
  assert.equal(x.hits.length,2);assert.equal(x.f.charge,1);
  assert.equal(x.hits[0].attackId,x.hits[1].attackId);
  near(x.hits[0].amount,x.hits[1].amount);
  assert.ok(x.hits.every(h=>h.target.teamId!==x.b.teamId));
  const y=fixture({},'a',true);
  for(const t of y.b.foes){t.x=t.px=75;t.y=t.py=146;}
  y.pass();assert.equal(y.view().mark,y.b.foes[0].id);
  const z=fixture({},'a',true);
  z.pass();z.t.alive=false;dispatch(z.b,'detach',z.t,z.t);
  assert.equal(z.view().mark,undefined);z.step(27);assert.equal(z.hits.length,0);
});
test('I04 · rearming requires space, even with rapid draw and the short margin',()=>{
  for(const margin of ['a','b']){
    const x=fixture({6:margin,3:'b'});
    x.pass(3,12,37,139);x.step(18);x.pass(100,12,139,177);x.pass(101,12,177,101);
    assert.equal(x.f.stats.casts,margin==='b'?2:1);
  }
  const y=fixture({3:'a',6:'a',9:'a',12:'a'});
  y.pass();assert.equal(y.f.ready,35);
  y.step(27);y.pass(35);assert.equal(y.f.ready,92);
  y.step(50);y.pass(140);assert.equal(y.f.ready,163);
});
test('3 and 6 · profile speed, distance, cut, cooldown, slash damage',()=>{
  const a=fixture({3:'a'}),b=fixture({3:'b'});
  near(a.b.baseCombat.speed/b.b.baseCombat.speed,1.06);
  a.pass(5,29);b.pass(5,29);assert.ok(!a.f.job&&b.f.job);
  near(damage({3:'c'})/damage({3:'b'}),1.14);
  for(const pick of ['a','c']){
    const x=fixture({6:pick});x.pass();assert.equal(x.f.ready-12,pick==='a'?57:69);
  }
  near(damage({6:'c'},true)/damage({6:'a'},true),1.2);
});
test('9 and 16A · initial charge, timed acceleration and two children share one attack and one charge',()=>{
  const speed=fixture({9:'a',3:'b'});speed.pass();
  speed.run(48,'before');near(speed.s.state.drive,1.18);
  speed.run(49,'before');near(speed.s.state.drive,1);
  assert.equal(fixture({9:'b'}).f.charge,1);assert.equal(fixture({9:'c'}).f.charge,0);
  for(const inside of [false,true]){
    const x=fixture({9:'c'});
    if(inside)x.zone();
    x.pass();x.s.zone=null;x.step(27);x.step(35);x.step(45);
    assert.deepEqual(x.hits.map(h=>h.kind),inside?['iai-cut','iai-twin','iai-trace']:['iai-cut','iai-trace']);
    near(x.hits.at(-1).amount/x.hits[0].amount,.2);
    if(inside)near(x.hits[1].amount/x.hits[0].amount,.35);
    assert.equal(new Set(x.hits.map(h=>h.attackId)).size,1);
    assert.equal(x.f.charge,1);
  }
});
test('12 and 15 · unique contact episode, width, knockback, timed resistance, one refund, HP boundary',()=>{
  for(const pick of 'abc'){
    const x=fixture({12:pick,15:pick});x.pass();
    const ready=x.f.ready;
    for(let i=0;i<2;i++)x.run(16,'contact',{measuredClosing:100});
    assert.equal(x.f.ready,ready-(pick==='a'?18:0));
    near(resistance321(x.b,36),pick==='a'?.75:1);near(resistance321(x.b,37),1);
    const y=fixture({12:pick,15:pick});
    const hit=y.fire(true);near(hit.push/y.c.J,.42*(pick==='c'?1.3:1));
    near(y.view().lines[0].r,.70*y.b.r*(pick==='b'?1.3:1));
    assert.equal(y.f.charge,pick==='b'?1:0);
  }
  near(damage({15:'c'},false,.50)/damage({15:'c'},false,.51),1.25);
});
test('16B and 18 · real sidestep and 144-tick lock, domain range, delay and damage snapshot',()=>{
  for(const inside of [false,true]){
    const x=fixture({},'b');
    if(inside)x.zone();
    x.b.x=75;x.t.x=120;x.b.y=x.t.y=90;x.b.vx=160;
    x.run(11,'before');
    assert.equal(x.f.stats.dodges,+inside);assert.equal(x.b.x,75);assert.equal(x.f.stats.casts,0);
    if(inside){
      assert.ok(x.b.ky>0);
      x.b.ky=0;x.run(154,'before');assert.equal(x.b.ky,0);
      x.run(155,'before');assert.ok(x.b.ky>0);
    }
    const a=fixture({18:'a',3:'b'}),b=fixture({18:'b'});
    if(inside){a.zone();b.zone();}
    a.pass();b.pass(12,31);
    assert.equal(a.f.ready-12,inside?54:69);assert.equal(!!b.f.job,inside);
  }
  near(damage({18:'c',6:'b'},true,1,true)/damage({18:'c',6:'b'},true),1.28);
});
test('20 · flurry cap, perpendicular full-width slash with capped crossing, one mighty slash',()=>{
  for(const charged of [false,true])for(const pick of 'abc'){
    const x=fixture({20:pick,6:'b',12:'b'});x.s.charged=charged;
    const h=x.fire(true);
    near(h.amount/x.c.skillUnit,2.10*(charged&&pick==='b'?1.35:charged&&pick==='c'?1.80:1));
    near(h.push/x.c.J,.42*(charged&&pick==='c'?1.40:1));
    assert.equal(x.f.stats.ult,+charged);assert.equal(x.view().lines.length,charged&&pick==='b'?2:1);
    if(charged&&pick==='b')assert.equal(x.view().lines[0].x2,x.a.width);
    if(charged&&pick==='a'){
      for(const at of [31,50,69]){
        x.pass(at);x.step(at+15);assert.equal(x.hits.at(-1).abilityId,x.s.ultimate.id);
      }
      assert.equal(x.f.flurry.left,0);assert.ok(x.f.ready>100);
    }
  }
});
test('focus B and C · seeded bonus only on confirmed draws and execution threshold on the strike frame',()=>{
  const seen=new Set();
  for(let i=1;i<=20;i++){
    const x=fixture({3:'b',6:'b',9:'b',12:'b'},'a',false,i);
    x.fire();const gain=Number(roll321(x.c,'iai-focus',1)<.35);
    assert.equal(x.f.charge,2+gain);seen.add(gain);
  }
  assert.equal(seen.size,2);
  const picks={3:'c',6:'a',9:'c',12:'c',15:'c'};
  near(damage(picks,true,.4)/damage(picks,true,.401),1.45);
});
