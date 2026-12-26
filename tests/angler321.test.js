import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {resistance321} from '../packages/sim/five321.js';
import {startArmor} from '../packages/sim/unstoppable-v393.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} != ${y}`);
function fixture(picks={},zone=null,duo=false,opponent='sig_rebound'){
  const pattern=[3,6,9,12,15,18,20].map((lv,i)=>picks[lv]??'cbaabca'[i]).join('');
  const builds=Array.from({length:duo?4:2},(_,i)=>({
    ...signaturePreset(i?opponent:'sig_angler',i?1:19,pattern,zone??'a'),id:'f'+i,name:'f'+i}));
  const a=createArena(builds,{id:'hook',mode:duo?'duo':'duel',seed:321});
  const b=a.balls[0],c=b.sig.adapter,{s,t}=c,f=s.state.v321,hits=[];
  for(const [i,v] of a.balls.entries()){
    v.vx=v.vy=v.cl.speed=0;
    v.x=v.px=i?100:40;v.y=v.py=i&&v!==t?190:100;
    v.initialMaxHp=v.hp=v.maxHp=10000;
  }
  if(duo){a.balls[1].x=a.balls[1].px=50;a.balls[1].y=a.balls[1].py=235;}
  a.traceHit317=(h,amount)=>{
    if(h.source===b&&h.kind.startsWith('angler-'))hits.push({...h,units:amount/c.skillUnit/h.signatureRoot.scale});
  };
  function run(tick,phase='step'){a.tick=tick;dispatch(b,phase);}
  function next(tick=a.tick+1){a.tick=tick-1;stepArena(a);}
  function cast(at=80){
    if(zone)s.zone={left:0,right:a.width,bottom:a.height,rightClosed:true};
    run(at);s.zone=null;
  }
  function connect(charged=false){
    s.charged=charged;cast();
    for(let i=0;i<60&&f.hooks.length;i++)next();
    assert.ok(f.lines.length);
    return f.lines[0];
  }
  function pull(){
    t.x=t.px=197;
    run(a.tick+1);
    return f.windows[0];
  }
  function contact(at=a.tick+1){
    b.x=60;t.x=94.01;b.y=t.y=100;
    b.vx=120;t.vx=-120;b.ky=t.ky=b.kx=t.kx=b.vy=t.vy=0;
    b.cl.speed=t.cl.speed=120;
    next(at);
  }
  function miss(){
    cast();t.y=t.py=205;
    while(f.hooks.length)next();
  }
  return {a,b,t,c,s,f,hits,run,next,cast,connect,pull,contact,miss,view:()=>arenaSnapshot(a).balls[0].four};
}
test('A01 · tension integrates only growth, relaxes on approach, ignores micro-motion, expires and breaks at a warp',()=>{
  const x=fixture({12:'b'}),l=x.connect();
  x.run(l.start+1);near(l.tension,0);
  x.t.x+=23;x.run(l.start+2);near(l.tension,25);
  x.t.x-=15;x.run(l.start+3);near(l.tension,24.7);
  x.t.x+=.01;x.run(l.start+4);near(l.tension,24.7);
  x.t.teleportedAt=l.start+5;x.t.x=205;x.run(l.start+5);
  assert.equal(x.view().lines.length,0);assert.equal(x.f.stats.reels,0);
  for(const pick of 'ab'){
    const y=fixture({9:pick}),q=y.connect();
    assert.equal(q.until-q.start,pick==='a'?204:168);
    y.run(q.until-1);assert.equal(y.view().lines.length,1);y.run(q.until);assert.equal(y.view().lines.length,0);
  }
});
test('A02 · equal impulses, mass, temporary resistance, armor, shot protection and zero-distance overlap',()=>{
  for(const ratio of [.75,1,1.5]){
    const x=fixture({6:'b',15:'b'});x.connect();x.t.cl.mass=x.b.cl.mass*ratio;
    x.pull();near(x.b.kx*x.b.cl.mass,x.c.J);near(-x.t.kx*x.t.cl.mass,x.c.J);
    near(x.b.kx/(-x.t.kx),ratio);
  }
  const x=fixture();x.connect();x.t.sig.state.formResistance=.45;x.pull();
  near(-x.t.kx*x.t.cl.mass,.45*x.c.J);
  const y=fixture();y.connect();startArmor(y.a,y.t,'protection','root',8);y.pull();
  assert.ok(y.b.kx>0);near(y.t.kx,0);
  const z=fixture({},null,false,'sig_golden');z.connect();
  z.t.sig.state.v315.shot={targetId:z.b.id,until:140};z.pull();
  near(z.b.kx,0);assert.equal(z.t.sig.state.v315.shot.targetId,z.b.id);
  const h=fixture(),l=h.connect();l.tension=100;l.previous=0;
  h.t.x=h.b.x;h.run(h.a.tick+1);assert.ok(Number.isFinite(h.t.kx+h.t.ky));
  assert.equal(h.f.windows[0].armed,false);
  h.t.x+=60;h.run(h.a.tick+1);assert.equal(h.f.windows[0].armed,true);
});
test('A03 · one fresh body collision per window, exact edge, two hooks one opponent, two separate opponents, force cap',()=>{
  for(const extra of [0,1]){
    const x=fixture();x.connect();const w=x.pull();x.contact(w.until+extra);
    assert.equal(x.f.stats.collisions,1-extra);
    x.contact();assert.equal(x.f.stats.collisions,1-extra);
  }
  const dual={3:'c',6:'c',9:'c',12:'c'};
  const x=fixture(dual);x.cast();
  assert.equal(x.view().hooks.length,2);
  const [h,k]=x.f.hooks;assert.ok(h.angle<0&&k.angle>0);
  while(x.f.hooks.length)x.next();
  assert.equal(x.f.lines.length,1);assert.equal(x.hits.length,1);
  const y=fixture(dual,null,true);
  const other=y.b.foes.find(o=>o!==y.t);
  other.x=other.px=100;other.y=other.py=151;
  y.connect();assert.equal(y.f.lines.length,2);
  for(const t of y.b.foes)t.x=t.px=240;
  y.run(y.a.tick+1);
  assert.equal(y.f.windows.length,2);assert.ok(y.b.foes.every(o=>o.kx<0));
  near(Math.hypot(y.b.kx,y.b.ky)*y.b.cl.mass,1.4*y.c.J);
  dispatch(y.b,'detach',other,other);assert.equal(y.f.windows.length,1);
  assert.equal(y.f.windows[0].target,y.t.id);
  assert.ok(y.hits.every(h=>h.target.teamId!==y.b.teamId));
});
test('A02 · the reel stays on the pendulum arc and obeys live siege deployment resistance',()=>{
  const x=fixture({},null,false,'sig_pendulum'),p=x.t.sig.state.pendulum;
  p.theta=p.speed=p.omega=0;
  x.t.x=x.t.px=p.ax;x.b.y=x.b.py=x.t.y=x.t.py=p.ay+p.L;
  const line=x.connect();
  line.tension=100;line.previous=0;
  x.next();assert.equal(x.f.stats.reels,1);assert.ok(x.b.kx>0);
  assert.equal(p.motion,'swing');near(Math.hypot(x.t.x-p.ax,x.t.y-p.ay),p.L);
  const y=fixture({},null,false,'sig_siege');y.cast(300);
  while(y.f.hooks.length)y.next();
  assert.equal(y.t.sig.state.v321.form,'deployed');
  y.pull();near(-y.t.kx*y.t.cl.mass,.45*y.c.J);
});
test('A02 · nine steps of six degrees preserve speed and existing kicks',()=>{
  const x=fixture();x.connect();const w=x.pull(),k=x.b.kx;
  x.b.vy=100;
  for(let i=1;i<=10;i++){
    x.run(w.reelAt+i,'before');
    near(Math.hypot(x.b.vx,x.b.vy),100);near(x.b.kx,k);
    near(Math.atan2(x.b.vy,x.b.vx),Math.PI/2-Math.min(9,i)*Math.PI/30);
  }
});
test('A04 · miss, first wall only, fly collision, clone interception and one failed-cast discount',()=>{
  for(const zone of [null,'b']){
    const x=fixture({3:'c',6:'c',9:'c',12:'c',15:'c',18:'a'},zone);
    x.miss();
    assert.equal(x.f.windows.length,zone?1:0);assert.equal(x.f.ready,80+240-24-48);
    if(zone){
      near(Math.hypot(x.b.kx,x.b.ky)*x.b.cl.mass,.75*x.c.J);
      const w=x.view().lines[0];assert.equal(w.target,null);
      assert.equal(w.until-w.reelAt,33);x.contact();
      assert.equal(x.hits[0].kind,'angler-fly');near(x.hits[0].units,.52);
    }else{near(x.b.kx,0);assert.equal(x.hits.length,0);}
  }
  const y=fixture({15:'a'},'b');y.miss();assert.equal(y.f.ready,80+240-30);
  const z=fixture({},null,false,'sig_twin_shadow');
  const d=z.t.sig.state.shadow;
  Object.assign(d,{x:80,px:80,y:100,py:100,since:80,lock:200});z.cast();
  while(z.f.hooks.length)z.next();
  assert.ok(d.saved>0);assert.equal(z.hits.length,0);assert.equal(z.f.lines.length,0);
});
test('3, 9C, 12A/C, 16A and 18 · charge, hook size, cast delay, projectile speed, harpoon and domain snapshot',()=>{
  for(const zone of [null,'a']){
    for(const pick of 'abc'){
      const x=fixture({3:pick,6:pick,9:pick,12:pick,18:pick,15:'a'},zone);
      assert.equal(x.f.ready,pick==='c'?36:60);
      x.cast();
      const h=x.f.hooks[0];
      near(h.r,pick==='c'?5.9:5);
      near(Math.hypot(h.vx,h.vy),pick==='c'?408:340);
      assert.equal(x.f.ready-80,240-24*(pick==='c')-30*!!(zone&&pick==='c'));
      while(x.f.hooks.length)x.next();
      const l=x.f.lines[0];
      near(l.tension,15*(pick==='a')+25*!!zone);
      near(x.hits[0].units,zone?.42:.16);
      x.t.x+=23;x.run(x.a.tick+1);
      near(l.tension,15*(pick==='a')+25*!!zone+25*(1+.18*(pick==='a')+.25*!!(zone&&pick==='a')));
    }
  }
});
test('3B, 6, 9B, 12B, 15, 18B · pull, impact time, damage bonuses, timed speed and resistance',()=>{
  for(const zone of [null,'a'])for(const pick of 'ab'){
    const x=fixture({3:pick,6:pick,9:pick,12:pick,15:pick,18:pick},zone);
    x.t.cl.mass=x.b.cl.mass;
    x.connect();const w=x.pull();
    near(x.b.kx*x.b.cl.mass/x.c.J,pick==='a'?1.3:1);
    assert.equal(w.until-w.reelAt,pick==='b'?51:39);
    near(resistance321(x.b,w.reelAt+36),pick==='b'?.75:1);
    near(resistance321(x.b,w.reelAt+37),1);
    x.run(w.reelAt+30,'before');near(x.s.state.drive,pick==='b'?1.2:1);
    x.run(w.reelAt+31,'before');near(x.s.state.drive,1);
    x.contact(w.reelAt+32);
    near(x.hits.at(-1).units,1.25*(1+.45*(pick==='b')+.28*!!(zone&&pick==='b')));
  }
});
test('20A and C · full tension collision only, fixed path with 14 ticks to leave, no simultaneous double spend',()=>{
  for(const charged of [false,true]){
    const x=fixture({20:'a'});x.connect(charged);x.pull();x.contact();
    assert.equal(x.f.stats.ult,+charged);
    if(charged){
      near(x.hits.at(-1).units,.75);assert.equal(x.hits.at(-1).kind,'angler-splash');
      assert.equal(x.hits[0].attackId,x.hits.at(-1).attackId);
    }
    const y=fixture({20:'c'});y.connect(charged);y.pull();
    assert.equal(!!y.view().fish,charged);
    if(charged){
      const f=y.view().fish;assert.equal(f.at-y.a.tick,14);
      y.t.kx=y.b.kx=0;y.next(f.at);assert.equal(y.hits.at(-1).kind,'angler-fish');
      near(y.hits.at(-1).units,1.1);
    }
  }
  const z=fixture({20:'c'});z.connect(true);z.pull();z.t.y=200;z.next(z.f.fish.at);
  assert.equal(z.hits.length,1);assert.equal(z.f.stats.ult,1);
});
test('20B · second reel exactly once, threshold and fallback, no charge on a missed hook',()=>{
  for(const charged of [false,true])for(const tense of [false,true]){
    const x=fixture({20:'b'});x.connect(charged);const first=x.pull().reelAt;
    assert.equal(x.f.lines.length,+charged);
    if(!charged)continue;
    // Reel once more after 48 ticks only when the new span grew enough.
    if(tense){x.t.x=240;x.b.x=20;}
    x.run(first+47);assert.equal(x.f.stats.reels,1);
    x.run(first+48);assert.equal(x.f.stats.reels,tense?2:1);
    x.run(first+96);assert.equal(x.f.stats.reels,2);assert.equal(x.f.lines.length,0);
    x.run(first+97);assert.equal(x.f.stats.reels,2);assert.equal(x.f.stats.ult,1);
  }
  const y=fixture({20:'b'});y.s.charged=true;y.miss();assert.equal(y.s.charged,true);
});
test('focus A and B · delayed partial reel excludes full rewards, relative weight ramp saturates',()=>{
  const x=fixture({3:'a',6:'a',9:'a',12:'a',15:'a',20:'a'}),l=x.connect(true);
  x.t.x+=40;x.run(l.start+119);assert.equal(x.f.windows.length,0);
  x.run(l.start+120);assert.equal(x.f.windows.length,1);
  near(x.b.kx*x.b.cl.mass/x.c.J,(.45+.55*l.tension/100)*1.12);
  x.contact();assert.equal(x.s.charged,true);assert.equal(x.f.stats.ult,0);
  for(const ratio of [.9,1.125,1.25,1.5]){
    const y=fixture({3:'b',6:'b',9:'b',12:'b',15:'a'});
    y.t.cl.mass=y.b.cl.mass*ratio;y.connect();y.pull();y.contact();
    near(y.hits.at(-1).units,1.25*(1.15+Math.max(0,Math.min(.4,(ratio-1)*1.6))));
  }
});
