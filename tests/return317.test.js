import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {masonBodies311} from '../packages/sim/mason-walls311.js';
import {heatCap} from '../packages/sim/rebound313.js';
import {paintView} from '../packages/sim/paint314.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,`${x} ≠ ${y}`);
function place(b,x,y,vx=150,vy=0){
  Object.assign(b,{x,y,px:x,py:y,vx,vy,kx:0,ky:0});
}
function setup(job,level=20,lane='a',seat=0){
  const builds=Array.from({length:4},(_,i)=>({
    ...signaturePreset(i===seat?'sig_'+job:'sig_pure_basic',Math.min(19,level-1),lane,'a',
      Math.max(0,level-20),level===23?'b':null),id:'seat'+i,name:'P'+i
  }));
  const a=createArena(builds,{id:'return',mode:'duo',seed:317,limitTicks:2400});
  const b=a.balls[seat],m=a.balls[1-seat],[,,x,y]=a.balls,c=b.sig.adapter;
  place(b,42,110);place(m,42,210);place(x,130,76);place(y,130,179);
  const hits=[];
  a.traceContactDamage=()=>{};
  a.traceHit317=(h,lost)=>{if(h.source===b)hits.push({h,lost});};
  return {a,b,m,x,y,c,hits};
}
function paid(hits,kind){
  const rows=hits.filter(v=>v.h.kind===kind);
  assert.equal(rows.length,1,kind);
  const [{h,lost}]=rows;
  assert.ok(lost>0);
  if(h.audit)assert.ok(!h.audit.rootCapped);
  return h;
}

test('X02 · return requires the same stream and the same enemy, from either owner seat',()=>{
  for(const seat of [0,1])for(const swap of ['same','other enemy','other stream','split match']){
    const {a,b,c,x,y,hits}=setup('current',20,'ccccccb',seat);
    const split=swap==='other stream'||swap==='split match';
    c.s.state.current311.ready=1;
    c.s.charged=split;
    stepArena(a);
    const {streams,root,amount}=c.s.state.current311.cast;
    assert.equal(streams.length,split?2:1);
    const [first,second]=streams;
    // Freeze a segment on either side of the planned turn. Movement,
    // overlap, recipient selection and damage all run in the server integrator.
    Object.assign(first,{x:x.x-5,y:x.y,angle:0});
    stepArena(a);
    const out=paid(hits,'current311-out');
    assert.equal(out.target,x);
    near(out.audit.rawBeforeModifiers,amount[0]*root.scale);
    const recipient=swap==='other enemy'?y:x;
    const returning=swap==='other stream'?second:first;
    if(returning!==first)Object.assign(first,{x:210,y:40});
    Object.assign(returning,{x:recipient.x+6,y:recipient.y,angle:Math.PI,returning:true,remaining:85});
    stepArena(a);stepArena(a);
    const back=paid(hits,'current311-back');
    assert.equal(back.target,recipient);
    const paired=returning===first&&recipient===x;
    near(back.audit.rawBeforeModifiers,amount[1]*root.scale*(recipient===x?1:.7)*(paired?1.28:1));
    assert.equal(back.reward317,paired?'return':undefined);
    assert.equal(a.events.filter(e=>e.kind==='current311-whirl').length,+paired);
    assert.equal(b.hp,b.maxHp);
  }
});

test('X03 · masonry tests incident normal speed, actual paid increment and one crack only',()=>{
  for(const level of [19,20,23])for(const speed of [144.99,145]){
    const {a,c,x,hits}=setup('mason',level);
    const damage=5,group={root:c.root(damage)};
    const wall={c,active:true,x:130,y:76,length:76,thickness:8,tx:0,ty:1,remainingDurability:5,
      restitution:.87,tilt:0,damage,expireTick:120,group};
    a.mason311.push(wall);
    a.tick=1;
    place(x,130-x.r-3,76,speed,180);
    x.px=x.x-2;
    masonBodies311(a);masonBodies311(a);
    assert.ok(x.vx<0);
    assert.equal(a.pending.length,1);
    const impact=a.events.find(e=>e.kind==='mason311-body');
    near(impact.impulse,speed);
    stepArena(a);
    const hit=paid(hits,'mason311-impact');
    near(hit.audit.rawBeforeModifiers,damage*group.root.scale*(speed<145?1:level<20?1.12:1.05));
    assert.equal(hit.reward317,speed>=145?'crack':undefined);
  }
  const {a,c,m}=setup('mason');
  a.mason311.push({c,active:true,x:130,y:76,length:76,thickness:8,tx:0,ty:1,remainingDurability:5,
    restitution:.87,tilt:0,damage:5,expireTick:120,group:{root:c.root(5)}});
  place(m,130-m.r-3,76,210);m.px-=2;
  masonBodies311(a);
  assert.ok(m.vx<0);assert.equal(a.pending.length,0);
});

test('X03 · only pre-consumption maximum heat scales the increment, one payout across both foes',()=>{
  for(const level of [15,16,19,20,23])for(const full of [true,false]){
    const {a,b,c,x,y,hits}=setup('rebound',level);
    const count=heatCap(c)-Number(!full);
    for(let i=1;i<=count;i++){
      a.tick=i;
      dispatch(b,'wall',{x:100,y:0,nx:0,ny:1,speed:154});
      dispatch(b,'wall',{x:100,y:0,nx:0,ny:1,speed:154});
    }
    assert.equal(c.s.state.heat,count);
    place(b,100,100,155);place(x,132,100,-155);
    stepArena(a);
    const h=paid(hits,'body');
    const gain=full?level<16?1.10:level<20?1.04:1.18:1;
    const extra=.06*count*(level>=20&&full?1.10:1);
    near(h.audit.rawBeforeModifiers,c.D*(b.contactScale??1)*(1+extra*gain));
    assert.equal(h.reward317,full?'heat':undefined);
    assert.equal(c.s.state.heat,0);
    const second={power:b.cl.bodyPower};
    dispatch(b,'contact',{body:second,rootAttackId:'second',J_actual:c.J,nx:1,ny:0},y);
    assert.equal(second.reward317,undefined);
    near(second.power,b.cl.bodyPower*(b.contactScale??1));
    assert.equal(a.events.filter(e=>e.kind==='heat-release').length,1);
  }
});

test('X03 · same target and pattern required for perfect print; wall group settles once',()=>{
  const wall={x:260,y:110,nx:1,ny:0};
  for(const mode of ['matching','other ink','other enemy']){
    const {a,b,x,y,c,hits}=setup('paint',20,'b');
    const f=c.s.state.v314;
    a.tick=1;
    dispatch(b,'wall',wall);dispatch(b,'step');
    a.tick=f.original.arm;
    place(b,100,100,152);place(x,132,100,-152);
    stepArena(a);
    const body=paid(hits,'body');
    near(body.power,b.cl.bodyPower*(b.contactScale??1)*.88);
    assert.equal(f.stamp.targetId,x.id);
    if(mode==='other ink')f.stamp.pattern=(f.stamp.pattern+1)%3;
    const {strips:[strip],stamp}=paintView(c);
    assert.equal(stamp.pattern===strip.pattern,mode!=='other ink');
    const target=mode==='other enemy'?y:x;
    const perfect=mode==='matching';
    place(b,40,40);place(x,144,80);place(y,144,180);
    a.tick++;
    dispatch(b,'enemy-wall',wall,target);dispatch(b,'enemy-wall',wall,target);dispatch(b,'step');
    stepArena(a);
    const hit=paid(hits,perfect?'paint-print':'paint-burst');
    assert.equal(hit.target,target);
    near(hit.audit.rawBeforeModifiers,c.skillUnit*(perfect?2.30:1.10)*hit.signatureRoot.scale);
    assert.equal(hit.reward317,perfect?'print':undefined);
    const pops=a.events.filter(e=>e.kind==='paint-pop');
    assert.equal(pops.length,1);
    assert.equal(pops[0].pattern,strip.pattern);
    assert.equal(pops[0].perfect,perfect);
    assert.equal(!!f.stamp,!perfect);
  }
});
