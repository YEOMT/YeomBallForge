import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,arenaSnapshot,signatureSkillMultiplier} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {phiVertex,outerBounce,phiTick,phiView,bendImpact} from '../packages/sim/phi3132.js';
import {recordTime,considerRewind,resolveRewind,collectColor,growSeed,splitSpectrum} from '../packages/sim/identity3132.js';
import {elasticPose} from '../public/contact-art.js';

const gold='sig_golden_spin',basic='sig_pure_basic',tau=2*Math.PI;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
function duel(id=gold,target=basic,lane='b',level=20){
  return createArena([id,target].map((job,i)=>({
    ...signaturePreset(job,Math.min(19,level-1),'abcabca',lane,Math.max(0,level-20)),id:''+i,name:job
  })),{id:'identity',seed:313222,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
}
function bounce(c,i,t,delay=20){
  c.a.tick+=delay;
  const {a,b}=c,edge=(i+4)%4,[x,y]=phiVertex(t,edge),lo=a.inset+b.r;
  b.x=lo+x*(a.width-2*lo);
  b.y=lo+y*(a.height-2*lo);
  const [nx,ny]=[[0,-1],[1,0],[0,1],[-1,0]][edge];
  const heading=Math.atan2(-ny,-nx)+.12;
  Object.assign(b,{vx:Math.cos(heading)*156,vy:Math.sin(heading)*156,kx:0,ky:0});
  phiTick(c,'before');outerBounce(c,{nx,ny,incomingX:nx*150,incomingY:ny*150});
  near(Math.hypot(b.vx,b.vy),156);
  const delta=Math.atan2(b.vy,b.vx)-heading;
  assert.ok(Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))<=7*tau/360+1e-7);
  return c.s.state.phi;
}
for(const t of [.382,.618])for(const dir of [-1,1])test('four walls '+t+' / '+dir+' with both launch directions and four starting walls',()=>{
  for(let first=0;first<4;first++){
    const a=duel(),c=a.balls[0].sig.adapter;
    a.inset=4;
    for(let i=0;i<4;i++){
      const p=bounce(c,first+i*dir,t,150);
      assert.equal(p.points.length,i+1);assert.equal(p.dir,i?dir:0);
    }
    const p=c.s.state.phi,until=c.tick+180;
    assert.equal(p.until,until);assert.equal(p.left,2);
    assert.equal(c.b.armor.reason,'phi-complete');assert.equal(c.b.armor.untilTick,c.tick+36);
    assert.deepEqual(arenaSnapshot(a).balls[0].signature.phi,phiView(p));
    bounce(c,first,t);assert.equal(p.until,until);
    a.tick=until;phiTick(c,'before');assert.equal(c.s.state.phi.left,0);
  }
});
test('tolerance, failed edge as new start, timeout, a corner, held state, teleport and real cast isolation',()=>{
  for(const [lane,offset] of [['a',.20],['b',.16]]){
    const a=duel(gold,basic,lane),c=a.balls[0].sig.adapter;
    assert.equal(bounce(c,0,.382-offset).points.length,1);
    assert.equal(bounce(c,2,.382).points.length,1);
    assert.equal(bounce(c,3,.382,151).points.length,1);
    assert.equal(bounce(c,0,.382-offset-.001).points.length,0);
    const p=bounce(c,1,.618);
    outerBounce(c,{nx:1,ny:1,incomingX:30,incomingY:100});
    assert.equal(p.points.length,1);
    a.sig.grip39={};phiTick(c,'post');assert.equal(c.s.state.phi.points.length,0);
    delete a.sig.grip39;
    bounce(c,1,.382);c.b.teleportedAt=a.tick;phiTick(c,'post');assert.equal(c.s.state.phi.points.length,0);
    bounce(c,0,.382);dispatch(c.b,'before');
    a.tick=c.s.state.spinAim.until;dispatch(c.b,'step');
    assert.ok(c.s.state.steel.length);assert.equal(c.s.state.phi.points.length,1);
    assert.equal(bounce(c,1,.382).points.length,2);
  }
});
test('phi rewards only the first two paid body episodes, and never adds B twice',()=>{
  const c=duel().balls[0].sig.adapter;
  for(let i=0;i<4;i++)bounce(c,i,.382);
  c.s.zone={left:0,right:244,bottom:244,rightClosed:true};
  const body=()=>{const h={kind:'body',power:1};
    dispatch(c.b,'contact',{body:h,x:125,y:114,nx:1,ny:0,J_actual:100,rootAttackId:'root'});
    return h;
  };
  const first=body();near(first.power,2.2);near(first.push,65);
  assert.equal(c.a.pending.length,0);assert.equal(c.s.state.bodyAt,c.tick+120);
  assert.equal(c.s.state.phi.left,2);
  dispatch(c.b,'hit',{h:first,amount:1});assert.equal(c.s.state.phi.left,1);
  c.a.tick+=10;
  const second=body();near(second.power,1.40);near(second.push,40);dispatch(c.b,'hit',{h:second,amount:1});
  near(body().power,1);assert.equal(c.s.state.phi.left,0);
});
test('a real moving velocity bends in the steel handedness, resisted or constrained motion does not',()=>{
  for(const dir of [-1,1]){
    const t={vx:154,vy:0,kx:-10,ky:122},s={dir,angle:0,turn:4,tangent:.25};
    const v=()=>({x:t.vx+t.kx,y:t.vy+t.ky,speed:Math.hypot(t.vx+t.kx,t.vy+t.ky)});
    const u=v();bendImpact(t,{x:154,y:0,speed:154},u,s,40);
    near(u.speed,v().speed);const angle=Math.atan2(v().y,v().x)*360/tau*dir;
    assert.ok(angle>=18&&angle<=28);
    const before=v();bendImpact(t,before,v(),s,0);assert.deepEqual(v(),before);
    t.sig={state:{pendulum:{}}};bendImpact(t,before,v(),s,180);assert.deepEqual(v(),before);
  }
});
function rewind(lane='a'){
  const a=duel('hourglass',basic,lane),[b,t]=a.balls;
  Object.assign(t,{x:48,y:82});Object.assign(b,{x:48,y:82,vx:0,vy:100});
  const hit={kind:'body',target:b,source:t,attackId:'history'};
  for(a.tick=1;a.tick<=71;a.tick++){
    recordTime(b,a.tick);b.x=110;
  }
  const signal=()=>considerRewind(a,hit,b.maxHp*.08);
  signal();assert.ok(!b.sig.state.clock.request);recordTime(b,72);
  b.x=184;b.y=188;b.delayed={rootAttackId:hit.attackId,at:98,target:t};
  return {a,b,t,hit,signal,s:b.sig.state.clock,commit:()=>resolveRewind(a,b,()=>{})};
}
test('hourglass skips occupied past, never restores HP or resources and splits an existing counter once',()=>{
  for(const lane of ['a','b']){
    const {a,b,t,hit,s,signal,commit}=rewind(lane);
    const hp=b.hp-=50;
    const next=b.next;
    for(const kind of ['burn','poison','echo','signature-duplicate'])considerRewind(a,{...hit,kind},hp);
    assert.ok(!s.request);
    signal();commit();commit();
    near(b.x,110);near(b.y,82);assert.equal(hp,b.hp);assert.equal(next,b.next);
    assert.equal(s.ready,492);assert.equal(s.rift.share,lane==='a'?.2:.35);
    near(s.rift.share+b.delayed.share,1);assert.equal(s.rift.at,96);
    assert.equal(s.guardUntil,lane==='a'?96:undefined);
    assert.ok(!JSON.stringify(arenaSnapshot(a)).includes('poses'));
    assert.equal(t.x,48);signal();assert.ok(!s.request);
  }
});
test('held for 30 ticks, timeout, no legal pose, and simultaneous KO all have bounded outcomes',()=>{
  for(const kind of ['release','timeout','blocked','KO']){
    const {a,b,t,s,signal,commit}=rewind();
    signal();a.sig.grip39={};commit();assert.ok(s.request);
    a.tick+=30;
    if(kind!=='timeout')delete a.sig.grip39;
    if(kind==='blocked')a.mason311=[{active:true,remainingDurability:1,x:110,y:82,length:50,tx:1,ty:0,thickness:8}];
    if(kind==='KO')b.hp=t.hp=0;
    commit();assert.ok(!s.request);
    assert.equal(b.x,kind==='release'?110:184);
    if(kind!=='release'){assert.equal(s.ready,0);assert.equal(b.delayed.share,undefined);}
  }
});
test('unique spectrum colors, one focused volley with a shared budget, and no self-refill',()=>{
  const s={};for(const colorIndex of [3,3,3,5])collectColor(s,{colorIndex});
  assert.ok(!s.white);collectColor(s,{colorIndex:6});assert.ok(s.white);
  const shots=[],b={id:'a',x:32,y:34,r:18,cl:{power:10},sig:{state:s}};
  splitSpectrum({id:'r',tick:100},b,.5,1,(...args)=>shots.push(args.at(-1)),()=>{});
  near(shots.reduce((n,o)=>n+o.power,0)+6,30);
  for(const o of shots)collectColor(s,o.projectile);
  assert.equal(s.spectrumMask,0);assert.equal(s.focus.at,109);
});
test('growth changes age only, atomically harvested seeds cannot burst',()=>{
  const a=duel('seed'),[b,t]=a.balls;
  const o={born:0,expires:180,x:50,y:50,owner:b,kind:'seed',r:27,id:'flower',field:true};
  b.x=b.y=50;near(growSeed(o,20),0);b.x=100;near(growSeed(o,59),0);
  b.x=50;near(growSeed(o,60),1);near(growSeed(o,90),2);assert.equal(o.expires,180);
  a.tick=179;t.x=50;t.y=78;o.gathered=true;a.objects.push(o);stepArena(a);
  assert.ok(!a.objects.includes(o));assert.ok(!a.tickEvents.some(e=>e.kind==='bloom'&&e.attackId==='flower'));
});
test('balloon compression and release are absolute transforms, with unchanged collision radius',()=>{
  const b={classId:'sig_balloon',abilityRevision:19,r:18},h={elastic:true,at:0,duration:316};
  const frame=n=>elasticPose({power:1},b,h,n*1000/60,{});
  near(frame(2).sx,.70);near(frame(2).sy,1.20);near(frame(9).sx,1.15);near(frame(15).sx,1);
  assert.equal(b.r,18);
});

test('a cue only counts a real bank, including a single simultaneous corner, and keeps the last three',()=>{
  const a=duel('cue_master');
  let o;
  while(!a.done&&a.tick<480&&!(o=a.objects.find(p=>p.kind==='hero-cue')))stepArena(a);
  assert.ok(o);
  const lo=a.inset+o.r;
  Object.assign(o,{x:lo+6,y:92,vx:-250,vy:0,waypoint:0,waypoints:[{x:lo,y:92}],launchAt:0,bounces:0});
  stepArena(a);
  assert.equal(o.bounces,0);
  stepArena(a);
  assert.equal(o.bounces,1);
  assert.equal(o.bankPoints[0].x,lo);
  for(let i=2;i<=4;i++){
    Object.assign(o,{x:lo+.2,y:lo+.2,vx:-210,vy:-210,waypoints:null});
    stepArena(a);
    assert.equal(o.bounces,i);
    assert.ok(o.vx>0&&o.vy>0);
    assert.equal(a.tickEvents.filter(e=>e.kind==='cue-bank').length,1);
  }
  assert.equal(o.bankPoints.length,3);
  assert.ok(o.bankPoints.every(p=>p.x===lo&&p.y===lo));
});

test('live steel rotates actual movement while passive armor allows damage without rotation',()=>{
  for(const target of ['mace',basic]){
    const a=duel(gold,target),[b,t]=a.balls,c=b.sig.adapter;
    a.tick=18;dispatch(b,'before');a.tick=c.s.state.spinAim.until;dispatch(b,'step');
    const o=c.s.state.steel[0];
    Object.assign(b,{x:30,y:30,vx:0,vy:125,kx:0,ky:0});
    Object.assign(t,{x:145,y:123,vx:130,vy:0,kx:0,ky:0});
    Object.assign(o,{x:141,y:123,angle:0});
    stepArena(a);
    const e=a.tickEvents.find(e=>e.kind==='steelball-impact'&&e.type==='hit');
    assert.ok(e?.damage>0);
    if(target===basic){
      near(t.ky,0);near(t.vy,0);assert.equal(e.outAngle,undefined);
    }else{
      near(e.outAngle,Math.atan2(t.vy+t.ky,t.vx+t.kx));
      const degrees=e.outAngle*360/tau*o.dir;
      assert.ok(degrees>=18&&degrees<=28);
    }
  }
});
