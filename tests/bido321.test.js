import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {roll321} from '../packages/sim/five321.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} != ${y}`);
function fixture(picks={},zone=null,duo=false,opponent='sig_rebound',seed=321){
  const pattern=[3,6,9,12,15,18,20].map((lv,i)=>picks[lv]??'bbaccac'[i]).join('');
  const builds=Array.from({length:duo?4:2},(_,i)=>({
    ...signaturePreset(i?opponent:'sig_bido',i?1:19,pattern,zone??'a'),id:'b'+i,name:'b'+i}));
  const a=createArena(builds,{id:'knife',mode:duo?'duo':'duel',seed});
  const b=a.balls[0],c=b.sig.adapter,{s,t}=c,f=s.state.v321,hits=[];
  for(const [i,v] of a.balls.entries()){
    v.vx=v.vy=v.cl.speed=0;
    v.x=v.px=i?150:40;v.y=v.py=i&&v!==t?170:100;
    v.initialMaxHp=v.hp=v.maxHp=10000;
  }
  if(duo){
    const ally=a.balls[1];ally.x=ally.px=200;ally.y=ally.py=100;
  }
  a.traceHit317=(h,amount)=>{
    if(h.source===b&&h.kind.startsWith('bido-'))
      hits.push({kind:h.kind,at:a.tick,target:h.target.id,id:h.attackId,ability:h.abilityId,
        units:amount/c.skillUnit/h.signatureRoot.scale,knife:h.knife321});
  };
  function run(tick,phase='step'){a.tick=tick;dispatch(b,phase);}
  function next(tick=a.tick+1){
    a.tick=tick-1;stepArena(a);
    assert.ok(f.knives.length<=6);
  }
  function launch(){
    if(zone)s.zone={left:0,right:a.width,bottom:a.height,rightClosed:true};
    run(f.next);s.zone=null;
    return f.knives[0];
  }
  function until(done,limit=340){
    for(let i=0;i<limit&&!done();i++)next();
    assert.ok(done(),'event missing at '+a.tick);
  }
  function prepare(charged=false){
    launch();s.charged=charged;
    until(()=>{
      if(!charged)s.charged=false;
      return !!f.home;
    });
    return f.home;
  }
  function finish(){until(()=>!f.home);}
  const of=kind=>hits.filter(h=>h.kind==='bido-'+kind);
  return {a,b,t,c,s,f,hits,run,next,launch,until,prepare,finish,of,view:()=>arenaSnapshot(a).balls[0].four};
}

test('B01 · missed shot pins one corner, an absorbed or reflected knife frees its slot',()=>{
  const x=fixture();x.b.y=x.b.py=40;x.t.y=x.t.py=150;
  x.next(20);assert.equal(x.f.knives.length,0);x.next();
  x.t.x=45;x.t.y=190;
  x.until(()=>x.f.stats.installs>0);
  const [k]=x.f.knives;assert.equal(x.f.knives.length,1);
  near(k.ox,x.a.width);near(k.oy,x.a.height);assert.ok(['right','bottom'].includes(k.side));
  assert.equal(x.f.stats.installs,1);assert.equal(x.of('throw').length,0);
  for(const mirror of [false,true]){
    const y=fixture(),h=y.launch(),defender=y.t.sig.adapter;
    y.a.mason311=[{active:true,remainingDurability:1,c:defender,x:95,y:100,tx:0,ty:1,length:80,thickness:8,
      group:{mirror,root:defender.root(1)}}];
    y.run(h.end);y.run(h.end,'after321');
    assert.equal(h.cancelled,true);assert.equal(y.f.stats.installs,0);
    assert.equal(y.f.knives.length,0);
    assert.equal(y.a.objects.some(o=>o.owner===y.t&&o.reflected),mirror);
    y.run(y.f.next);assert.equal(y.f.knives.length,1);assert.notEqual(y.f.knives[0].id,h.id);
  }
});
test('B02 · warning pins home and timing, moving the owner cannot move the lines, each actual blade pierces once',()=>{
  const x=fixture(),home=x.prepare();
  assert.equal(home.due-home.at,21);assert.equal(x.f.stats.firstAt,home.at);
  const view=x.view();assert.equal(view.knives.length,4);assert.ok(view.knives.every(k=>k.phase==='warn'));
  const arrival=view.knives[0].end;
  x.b.x=202;x.b.y=50;x.next(home.due-1);
  assert.deepEqual(x.view().home,home);assert.equal(x.of('recall').length,0);
  x.next();x.finish();assert.equal(x.a.tick,arrival);
  assert.equal(new Set(x.of('recall').map(h=>h.knife)).size,4);
  assert.equal(x.of('recall').length,4);assert.equal(x.f.stats.bleeds,1);
  assert.equal(x.of('throw').length,4);assert.equal(x.view().home,null);
});
test('B02 · relative sweep catches a fast crossing but never interpolates a warp',()=>{
  for(const warp of [false,true]){
    const x=fixture(),k=x.launch();x.t.x=x.t.px=k.x+3;x.t.py=30;x.t.y=180;
    if(warp)x.t.teleportedAt=22;
    x.run(22);assert.equal(x.a.pending.length,warp?0:1);
    x.t.py=x.t.y;x.run(23);assert.equal(x.a.pending.length,warp?0:1);
  }
});
test('B03 · split 2+2 never bleeds, three physical recalls on one enemy do, no friendly damage',()=>{
  for(const count of [2,3]){
    const x=fixture({},null,true),other=x.b.foes.find(t=>t!==x.t);
    for(let i=0;i<4;i++){
      x.s.enemy=i===0||i===2&&count===2?other:x.t;
      x.run(x.f.next);
      const end=x.f.knives.at(-1).end;
      x.next(end);
    }
    assert.ok(x.f.home);x.finish();
    assert.equal(x.of('recall').filter(h=>h.target===x.t.id).length,count);
    assert.equal(x.of('recall').filter(h=>h.target===other.id).length,4-count);
    assert.ok(x.hits.every(h=>x.a.index.get(h.target).teamId!==x.b.teamId));
    assert.equal(x.f.bleeds.size,count===3?1:0);
    if(count===3)assert.equal(x.view().bleeds[0].target,x.t.id);
  }
});
test('B03 · the proxy consumes the whole blade in this pass, even if the body is behind it',()=>{
  const x=fixture({},null,false,'sig_twin_shadow'),d=x.t.sig.state.shadow;
  Object.assign(d,{x:100,px:100,y:100,py:100,since:21,lock:100});
  const k=x.launch();x.next(k.end);
  assert.ok(d.saved>0);assert.equal(x.of('throw').length,0);assert.equal(x.f.stats.installs,1);
});
test('3, 6, 9 and 12A · intervals, first bonus, cumulative third throw, speed, throw damage and consecutive bonus',()=>{
  for(const pick of 'abc'){
    const x=fixture({3:pick,6:pick,9:pick,12:'b',18:'c'}),k=x.launch();
    assert.equal(x.f.next-21,pick==='a'?39:45);assert.equal(x.f.knives.length,pick==='a'?2:1);
    near(Math.hypot(k.vx,k.vy),340*(pick==='a'?1.18:1));
    x.next(k.end);
    if(pick!=='a')near(x.of('throw')[0].units,.16*(pick==='c'?1.25:1));
    x.until(()=>!!x.f.home);
    const first=x.f.knives[0];
    near(first.r,8*(pick==='b'?1.15:1));near(Math.hypot(first.vx,first.vy),510*(pick==='b'?1.18:1));
    x.finish();
    const hits=x.of('recall');
    if(pick!=='a'){
      near(hits[0].units,.52*(pick==='b'?1.14:1));
      near(hits[1].units-hits[0].units,pick==='c'?.52*.16:0);
    }
  }
  const x=fixture({12:'a'});x.prepare();assert.equal(x.f.volleys,3);
  x.finish();x.next(x.f.next);assert.equal(x.f.volleys,4);
  const y=fixture({12:'b'});y.prepare();assert.equal(y.f.volleys,4);
});
test('12B, 15A/B/C · warning duration, reload delay, close-range damage, throws during active bleed',()=>{
  for(const pick of 'abc'){
    const x=fixture({3:'a',12:'b',15:pick,9:'b'}),h=x.prepare();
    assert.equal(h.due-h.at,18);
    x.b.x=45;x.b.y=190;x.t.x=62;
    x.finish();near(x.of('recall')[0].units,.52*(pick==='b'?1.25:1));
    assert.equal(x.f.next-x.a.tick,pick==='a'?24:39);
    x.b.x=40;x.b.y=100;x.t.x=145;
    x.until(()=>x.of('throw').length===5);
    near(x.of('throw').at(-1).units,.16*(pick==='c'?1.35:1));
  }
});
test('16A, 18A/B and focus A · fan count and cap, overflow lasts one volley, cycle snapshots all modifiers',()=>{
  for(const zone of [null,'a']){
    const x=fixture({3:'a',6:'a',9:'a',12:'b',18:'a'},zone);
    x.launch();const n=zone?5:4;
    assert.equal(x.f.knives.length,n);
    near(x.f.knives[1].angle-x.f.knives[0].angle,14*Math.PI/180);
    assert.equal(x.f.carry,0);
    x.until(()=>!!x.f.home);assert.equal(x.f.knives.length,zone?6:4);
    if(zone)assert.equal(x.f.carry,1);
    x.finish();x.next(x.f.next);assert.equal(x.f.carry,0);
    const y=fixture({18:'b'},zone);
    y.launch();assert.equal(y.f.knives.length,zone?2:1);
    y.until(()=>!!y.f.home);
    const k=y.f.knives[0];
    near(Math.hypot(k.vx,k.vy),510*(zone?1.38:1.18));
  }
});
test('16B · ten real movement steps precede the warning, motor lock only skips movement',()=>{
  for(const blocked of [false,true]){
    const x=fixture({18:'b'},'b');x.launch();x.until(()=>x.f.volleys===4);
    if(blocked)x.b.heroControl={family:'grab',until:x.a.tick+120,ownerId:x.t.id};
    x.until(()=>x.f.stats.installs===4);
    const at=x.a.tick;
    if(!blocked){assert.ok(x.f.sidestep);assert.equal(x.f.home,undefined);}
    x.until(()=>!!x.f.home);
    assert.equal(x.f.home.at-at,blocked?0:10);
    near(Math.hypot(x.f.home.x-40,x.f.home.y-100),blocked?0:1.3*x.b.r);
  }
});
test('3C, 12C, 18C and focus C · immediate half, scheduled half, dose count, actual tick and root',()=>{
  for(const zone of [null,'b'])for(const burst of [false,true]){
    const x=fixture(burst?{3:'c',6:'c',9:'c',12:'c',18:'c'}:{3:'b',12:'b',18:'c'},zone);
    x.prepare();x.finish();
    const dose=.16*(1+.25*burst+.35*!!zone),rounds=burst?4:3;
    const third=x.of('recall')[2];
    assert.equal(x.of('burst').length,+burst);
    if(burst){near(x.of('burst')[0].units,.5*dose*rounds);assert.equal(x.of('burst')[0].at,third.at);}
    x.until(()=>!x.f.bleeds.size);
    const dots=x.of('bleed');
    assert.equal(dots.length,rounds);
    for(const [i,h] of dots.entries()){
      near(h.units,dose*(burst?.5:1));assert.equal(h.id,third.id);assert.equal(h.at,third.at+24*(i+1));
    }
  }
});
test('20A, 20C and focus B · delayed ghost and reverse hits never count as extra real blades, finisher only on three',()=>{
  for(const pick of 'ac')for(const charged of [false,true]){
    const x=fixture({20:pick});x.prepare(charged);
    assert.equal(x.f.stats.ult,pick==='a'?+charged:0);
    x.finish();x.next(x.of('recall')[2].at+12);
    assert.equal(x.f.stats.ult,+charged);
    assert.equal(x.f.stats.bleeds,1);
    const extra=x.of(pick==='a'?'echo':'cut');
    assert.equal(extra.length,charged?(pick==='a'?4:1):0);
    if(charged){
      const first=x.of('recall')[0];
      assert.equal(extra[0].at-first.at,pick==='a'?7:12);assert.equal(extra[0].id,first.id);
      assert.equal(extra[0].ability,x.s.ultimate.id);
      near(extra[0].units,pick==='a'?first.units*.35:1.05);
    }
  }
  const y=fixture({3:'b',6:'b',9:'b',12:'b',20:'a'});
  y.prepare(true);y.b.x=180;y.b.y=195;
  y.until(()=>y.f.knives[0].phase==='reverse');
  y.t.x=20;y.finish();
  assert.equal(y.of('reverse').length,4);assert.equal(y.f.stats.installs,4);
  assert.equal(y.f.stats.bleeds,1);assert.equal(y.f.knives.length,0);
  near(y.of('reverse')[0].units,.35*y.of('recall')[0].units);
  const z=fixture({20:'c'});z.prepare(true);z.t.y=205;z.finish();
  assert.equal(z.s.charged,true);assert.equal(z.f.stats.bleeds,0);
});
test('B04 and 20B · seeded two-slot restore never duplicates active knives, death drops all scheduled work',()=>{
  const seen=new Set();
  for(let seed=1;seed<=16&&seen.size<2;seed++){
    const x=fixture({20:'b'},null,false,'sig_rebound',seed);
    x.prepare(true);x.finish();
    const restored=roll321(x.c,'bido-restore',1)<.65;
    seen.add(restored);assert.equal(x.f.knives.length,restored?2:0);
    assert.ok(x.f.knives.every(k=>k.phase==='wall'&&k.x===x.a.width));
    x.s.zone=null;x.launch();assert.equal(x.f.knives.length,restored?3:1);
    x.run(x.a.tick,'end');
    assert.equal(x.view().knives.length+x.view().bleeds.length,0);
  }
  assert.equal(seen.size,2);
});
