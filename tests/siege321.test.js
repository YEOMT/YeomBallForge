import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {fourView,defendFour} from '../packages/sim/four313.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' ≠ '+y);
function siege(picks={},options={}){
  const {focus,ult,zone,duo,level=20}=options;
  const ids=duo?['sig_siege','sig_pure_basic','sig_pure_basic','sig_pure_basic']:['sig_siege','sig_pure_basic'];
  const a=createArena(ids.map((id,i)=>({...signaturePreset(id,i?1:level-1,ult??'b',zone??'a'),id:'s'+i,name:'same'})),
    {seed:'siege321',mode:duo?'duo':'duel'});
  const b=a.balls[0],s=b.sig,c=s.adapter,t=c.t;
  s.focus=focus;s.public.augmentPicks={...picks};
  if(zone)s.zone={left:0,right:a.width,rightClosed:true,bottom:a.height};
  s.charged=!!ult;
  dispatch(b,'init');
  const f=s.state.v321;
  const at=(o,x,y=110,vx=0,vy=0)=>Object.assign(o,{x,px:x,y,py:y,vx,vy,kx:0,ky:0});
  at(b,40);at(t,160);
  const call=(tick,phase='step')=>{a.tick=tick;dispatch(b,phase);};
  function fire(){
    call(f.end,'before');
    call(f.end,'before');
    call(a.tick);
  }
  return {a,b,t,s,c,f,at,call,fire};
}

test('S01 · real clock, silent motor, same collision body and retained outside momentum, release at last landing + 21',()=>{
  const {a,b,t,f}=siege();
  a.tick=299;t.cl.speed=0;t.hp=t.maxHp=t.initialMaxHp=2000;b.kx=24;
  const x=b.x,hp=t.hp;
  stepArena(a);
  assert.equal(f.phase,'deploy');assert.equal(f.since,300);
  assert.equal(b.r,17);near(b.cl.bodyPower,b.baseCombat.bodyPower*.65);
  near(b.vx,0);near(b.vy,0);near(b.x,x+.4);near(b.kx,24*.955);
  assert.equal(f.form,'deployed');assert.equal(b.sig.state.formResistance,.45);
  b.kx=0;
  const center=b.x,launches=[];
  while(a.tick<483&&!a.done){
    stepArena(a);
    if(f.firedAt===a.tick)launches.push(a.tick);
    if(a.tick===321){
      const view=arenaSnapshot(a).balls[0].four;
      assert.equal(view.shots.length,1);
      assert.equal(view.shots[0].at,360);assert.equal(view.left,2);
    }
    if(a.tick<483)near(center,b.x);
    if(a.tick===462)assert.equal(f.phase,'recover');
  }
  assert.deepEqual(launches,[321,372,423]);
  assert.equal(f.stats.firstAt,321);assert.equal(f.stats.deployAt,300);
  assert.equal(f.phase,'mobile');assert.equal(f.end,783);
  assert.ok(t.hp<hp);near(b.cl.bodyPower,b.baseCombat.bodyPower);
  assert.ok(b.x>center);
});
test('S01 · 3A, 6A, 9A, 12A, 15A and 12B use separate mobile and deployment clocks',()=>{
  const x=siege({3:'a',6:'a',9:'a',12:'a',15:'a'}),{f,call}=x;
  assert.equal(f.next,78);assert.equal(f.end,252);
  call(77);assert.equal(f.bullets.length,0);call(78);
  const o=f.bullets[0];
  near(o.r,4);near(o.vx,310);near(o.damage,.28*x.c.skillUnit);
  call(79);near(o.x,57+310/60);
  x.fire();assert.equal(f.left,3);assert.equal(f.end,318);
  call(318);call(363);call(408);call(447);
  assert.equal(f.phase,'recover');
  call(468,'before');assert.equal(f.end,732);assert.equal(f.next,546);
  const y=siege({12:'b'});y.fire();y.call(372);y.call(423);y.call(462);y.call(483,'before');y.call(483);
  assert.equal(y.f.bullets[0].born,483);assert.equal(y.f.next,579);
});
test('S02 · a shell only lands on its fixed point. Inner, outer, edge, blind zone and 6B boundary',()=>{
  for(const level of [10,16,20])for(const [distance,want] of [[0,1.2],[15.3,1.2],[15.31,.8],[51,.8],[51.01,0]]){
    const {a,t,c,f,fire,call}=siege({},{level});
    assert.equal(c.b.level,level-1);
    fire();const o=f.shots[0];
    near(o.x,160);near(o.y,110);
    t.x+=distance;call(359);assert.equal(a.pending.length,0);
    call(360);assert.equal(a.pending.length,Number(!!want));
    if(want){near(a.pending[0].power*c.b.atk,want*c.skillUnit);near(a.pending[0].push,.30*c.J);}
    assert.equal(f.impact[0].x,160);
  }
  for(const safe of [false,true]){
    const x=siege(safe?{6:'b'}:{}),{b,t,f,call}=x;
    near(f.minRange,b.r*3.6*(safe?.88:1));
    t.x=b.x+f.minRange-.01;x.fire();
    assert.equal(f.shots.length,0);assert.equal(f.end,342);
    t.x=b.x+f.minRange;call(342);assert.equal(f.shots.length,1);
    t.x-=.01;call(381);assert.equal(x.a.pending.length,0);
  }
  const x=siege();x.t.x=81;x.fire();
  for(let tick=322;tick<520;tick++){x.call(tick,'before');x.call(tick);}
  assert.equal(x.f.phase,'mobile');assert.equal(x.f.stats.rounds,0);
});
test('S02 · 3B, 9B and 18B lock a once-reflected prediction no later than first landing',()=>{
  const x=siege({3:'b',9:'b',18:'b'},{zone:'b'});
  x.at(x.t,200,110,100);x.fire();
  const first=x.f.shots[0];
  near(first.x,209);assert.equal(first.at,348);
  x.call(372);near(x.f.shots[0].x,206);assert.equal(x.f.shots[0].at,405);
  const y=siege({9:'b',18:'b'});y.at(y.t,200,110,100);y.fire();
  assert.equal(y.f.shots[0].at,354);near(y.f.shots[0].x,216);
});
test('S02 · additive 3C, 6C, 9C, 12C, 15B, 18C and focus C, preserved outside the casting domain',()=>{
  for(const offset of [0,32]){
    const x=siege({3:'c',6:'c',9:'c',12:'c',15:'b',18:'c'},{zone:'a',focus:'c'});
    x.fire();near(x.f.shots[0].r,34*1.30);
    x.s.zone=null;x.t.x+=offset;x.call(360);
    const h=x.a.pending[0];
    near(h.power*x.b.atk/x.c.skillUnit,offset?.80*1.34:1.2*1.39+.32);
    near(h.push/x.c.J,.30*1.25+(offset?0:.25));
  }
  const x=siege({18:'c'});x.fire();near(x.f.shots[0].r,34);
});
test('S03 · 15C, 18A, both forms of awakening and grab delay preserve ordinary collision rules',()=>{
  const x=siege({15:'c',18:'a'},{zone:'b'}),{b,s,c,f,call}=x;
  near(defendFour(b,{},100),100);
  b.grip={};call(300,'before');assert.equal(f.phase,'mobile');
  delete b.grip;call(301,'before');assert.equal(f.phase,'deploy');
  near(f.shield,b.initialMaxHp*.06);near(s.state.formResistance,.36);
  const shield=f.shield;near(defendFour(b,{},100),88-shield);near(f.shield,0);
  call(322,'before');call(322);assert.equal(f.end,367);
  s.zone=null;call(367);assert.equal(f.end,418);
  near(c.kick(b,1,0,100),100/b.cl.mass);
  const y=siege({18:'a'},{zone:'a'});
  y.fire();near(y.s.state.drive,.28);y.s.zone=null;
  y.call(322,'before');near(y.s.state.drive,0);
  near(y.f.shield,0);near(y.s.state.formResistance,.45);
  const z=siege({18:'a'});z.fire();assert.equal(z.f.end,372);
});
test('S04 · focus A fan and ultimate A carpet never multiply. Per-target budgets tie both releases to the announced roots',()=>{
  const x=siege({},{focus:'a',ult:'a',duo:true}),{b,f,s,c,a,call}=x;
  const other=b.foes.find(t=>t!==x.t);
  x.at(other,x.t.x,x.t.y);x.at(a.balls[1],x.t.x,x.t.y);
  x.fire();assert.deepEqual(f.shots.map(o=>o.at),[360,371,382]);
  assert.ok(f.shots.every(o=>o.ult==='a'));assert.equal(s.charged,false);
  for(const tick of [360,371,382])call(tick);
  assert.equal(a.pending.length,6);
  assert.equal(new Set(a.pending.map(h=>h.attackId)).size,1);
  assert.equal(new Set(a.pending.map(h=>h.signatureRoot)).size,2);
  assert.ok(a.pending.every(h=>h.target.teamId!==b.teamId&&h.abilityId===s.ultimate.id));
  near(a.pending[0].signatureRoot.limit,1.8*c.skillUnit);
  a.pending.length=0;call(383);call(434);
  assert.equal(f.shots.length,3);assert.ok(f.shots.every(o=>o.group.fan));
  call(473);near(a.pending.at(-1).signatureRoot.limit,1.35*1.2*c.skillUnit);
  assert.ok(f.bullets.length+f.shots.length<=6);
});
test('S04 · focus B miss cap, actual hit clears tracking, 20B radius and damage, no charge use before space exists',()=>{
  const x=siege({},{focus:'b'}),{f,t,call}=x;
  x.fire();
  for(let i=0;i<3;i++){
    t.y=t.y===110?200:110;
    call(360+i*51);call(360+i*51,'after321');
    if(i<2){call(372+i*51);near(f.shots[0].r,34*(1+.06*(i+1)));}
  }
  assert.equal(f.misses,3);
  call(483,'before');x.fire();near(f.shots[0].r,34*1.18);
  x.a.tick=f.shots[0].at-1;t.cl.speed=0;stepArena(x.a);
  assert.equal(f.misses,0);assert.equal(f.stats.landed,1);
  for(const d of [0,32]){
    const y=siege({},{ult:'b'});y.a.objects=Array.from({length:6},()=>({owner:y.b}));
    y.fire();assert.equal(y.s.charged,true);
    y.a.objects=[];y.call(322);assert.equal(y.s.charged,false);
    near(y.f.shots[0].r,34*1.45);assert.equal(y.f.shots[0].at,376);
    y.t.x+=d;y.call(376);
    near(y.a.pending[0].power*y.b.atk/y.c.skillUnit,d?1.35:2.5);
  }
});
test('S04 · 20C adds a single reserve cycle, preserves airborne shells, caps protection, releases normally',()=>{
  const x=siege({9:'a',18:'a'},{zone:'b',ult:'c'});
  x.fire();const {f,b,s,call}=x;
  const shot=f.shots[0];
  assert.equal(f.left,2);assert.equal(s.charged,true);
  b.hp=.35*b.initialMaxHp;call(322,'before');
  assert.equal(f.shots[0],shot);assert.equal(f.left,3);near(f.shield,.12*b.initialMaxHp);
  assert.equal(s.charged,false);assert.equal(f.end,350);
  call(350);assert.equal(f.interval,29);call(379);call(408);call(447);
  assert.equal(f.phase,'recover');call(468,'before');
  assert.equal(f.phase,'mobile');assert.equal(f.shield,0);
  s.charged=true;call(600,'before');assert.equal(f.stats.ult,1);assert.equal(f.phase,'mobile');
  assert.equal(fourView(b).form,'mobile');
});
