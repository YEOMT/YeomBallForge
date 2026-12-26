import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {place321} from '../packages/sim/five321.js';
import {startArmor} from '../packages/sim/unstoppable-v393.js';
import {fourView,defendFour} from '../packages/sim/four313.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' ≠ '+y);
function fixture(picks={},options={}){
  const {zone,ult,focus,duo,enemy='sig_pure_basic'}=options;
  const ids=duo?['sig_judge',enemy,enemy,enemy]:['sig_judge',enemy];
  const a=createArena(ids.map((id,i)=>({...signaturePreset(id,i?1:19,ult??'b',zone??'a'),id:'p'+i,name:'same'})),
    {seed:32191,mode:duo?'duo':'duel'});
  for(const [i,v] of a.balls.entries()){
    Object.assign(v,{vx:0,vy:0,kx:0,ky:0,x:i<2?55:190,px:i<2?55:190,y:i%2?195:55,py:i%2?195:55});
    v.cl.speed=0;
    if(i)v.hp=v.initialMaxHp=v.maxHp=1000;
  }
  const b=a.balls[0],s=b.sig,c=s.adapter,t=c.t;
  s.public.augmentPicks={...picks};
  s.focus=focus;s.charged=!!ult;
  if(zone){
    s.status='active';s.until=1200;
    s.zone={left:0,right:a.width,rightClosed:true,bottom:a.height};
  }
  dispatch(b,'init');
  const f=s.state.v321,d=f.cases.get(t.id);
  const phase=(tick,kind='settle321',e,target)=>{a.tick=tick;dispatch(b,kind,e,target);};
  const record=(code,tick,q=d)=>{q.events.push(code);phase(tick);};
  const charge=(code=3,other=t,tick=120)=>{
    const q=f.cases.get(other.id);
    const codes=[1,2,3,4,5,6,7].filter(k=>k!==code).slice(0,2);
    q.codes=codes;q.times=[tick-115,tick-58];q.next=tick;
    record(code,tick,q);
    return f.trial;
  };
  const strike=(amount,fields={},source=t)=>c.m.hit(a,source,b,'test-contact',amount/source.atk,source,
    {abilityId:'test-direct',normalized:true,attackId:'attack/'+a.tick,...fields});
  const step=tick=>{a.tick=tick-1;stepArena(a);};
  return {a,b,t,s,c,f,d,phase,record,charge,strike,step};
}
test('J01 · judge observes paid attacks, one original root, and a real outward impact instead of a second assault',()=>{
  const x=fixture(),{a,b,d,t,step,strike}=x;
  b.x=225;t.x=110;
  strike(5,{push:250,nx:1,ny:0,attackId:'root'});
  step(1);assert.equal(d.codes.length,0);assert.ok(x.f.cause);
  step(2);assert.deepEqual(d.codes,[1]);assert.equal(x.f.cause,null);
  for(const fields of [{attackId:'root'},{channel:'dot'},{dot321:true},{child321:true},{damageCopy:true},{reflected:true},{wallContact:true}]){
    strike(2,fields);step(a.tick+60);
  }
  assert.deepEqual(d.codes,[1]);
  strike(3,{channel:'body'});step(a.tick+60);
  assert.deepEqual(d.codes,[1,3]);
  const y=fixture();y.strike(2,{push:195,nx:1,ny:0});
  y.step(1);y.phase(30);assert.deepEqual(y.d.codes,[]);
  y.phase(31);assert.deepEqual(y.d.codes,[2]);
  const z=fixture();z.strike(2,{push:195,nx:1,ny:0});z.step(1);
  z.b.forcedAt321=2;
  z.phase(3,'wall',{nx:1,ny:0,incomingX:230,incomingY:0});z.phase(3);
  assert.deepEqual(z.d.codes,[2]);
});
test('J01 · same-tick order, cooldown, independent installation IDs and exclusion of allies',()=>{
  const x=fixture({},{duo:true}),{b,d,t,a}=x;
  x.strike(30,{},a.balls[1]);x.step(1);assert.equal(d.codes.length,0);
  x.strike(5,{channel:'body'});x.strike(4,{attackId:'ability'});x.step(2);
  assert.deepEqual(d.codes,[2]);near(b.hp,b.maxHp-9);
  const place=(id,tick)=>place321({a,b:t,tick},id);
  place('1',5);place('1',58);x.phase(58);assert.deepEqual(d.codes,[2]);
  place('2',155);x.phase(155);assert.deepEqual(d.codes,[2,4]);
  x.record(5,205);assert.deepEqual(d.codes,[2,4]);
  x.record(5,206);assert.equal(x.f.trial.id,t.id);
  const y=fixture();
  place321({a:y.a,b:y.t,tick:1},'1');place321({a:y.a,b:y.t,tick:152},'2');y.phase(152);
  assert.deepEqual(y.d.codes,[]);
});
test('J01 · 6A, 9A and 12A change only their own motor threshold, escape duration and approach window',()=>{
  for(const on of [false,true]){
    const x=fixture(on?{6:'a',9:'a',12:'a'}:{});
    const {b,t,d,phase}=x;
    t.vx=207;for(let i=1;i<=10;i++)phase(i);
    assert.deepEqual(d.codes,[]);phase(11);assert.deepEqual(d.codes,on?[5]:[]);
    t.vx=240;t.kx=12;
    for(let i=12;i<64;i++)phase(i);
    assert.equal(d.speed,0);t.kx=0;t.vx=160;t.y=b.y;t.x=b.x+39;
    phase(65);t.x=b.x+80;phase(66);
    t.x=b.x+38;phase(225);assert.equal(d.codes.includes(6),on);
    t.x=b.x+45;t.teleportedAt=230;phase(230);
    for(let i=1;i<=24;i++){t.x+=2.5;phase(230+i);}
    assert.equal(d.codes.includes(7),false); // still cooling after the second entry
    const y=fixture(on?{9:'a'}:{});
    y.t.y=y.b.y;y.t.x=y.b.x+65;y.t.vx=150;
    y.t.teleportedAt=1;y.phase(1);
    for(let i=1;i<=24;i++){y.t.x+=2.5;y.phase(i+1);}
    assert.equal(y.d.codes.includes(7),on);
    if(!on){for(let i=25;i<=42;i++){y.t.x+=2.5;y.phase(i+1);}assert.deepEqual(y.d.codes,[7]);}
  }
});
test('J02 · all seven sentences attach to a confirmed verdict, never to full defense',()=>{
  for(let code=1;code<=7;code++){
    const x=fixture(),{a,b,c,t,d}=x;
    b.hp-=100;
    const tr=x.charge(code);
    const hp=t.hp;
    x.step(tr.end);
    assert.equal(x.f.result.kind,'guilty');assert.equal(d.guilty,1);assert.deepEqual(d.codes,[]);
    const extra=code===3?.38:code===4?.22:0;
    near(hp-t.hp,.52*c.skillUnit+.08*t.maxHp+extra*c.skillUnit);
    near(b.hp,b.maxHp-100+(code===1?.04*b.maxHp:0));
    near(Math.hypot(t.kx,t.ky),(.34+.45*(code===6))*c.J/t.cl.mass);
    if(code===2){
      assert.equal(t.disarm321.until,tr.end+120);
      t.kx=t.ky=0;
      x.step(tr.end+120);
      assert.equal(t.disarm321,undefined);
      near(hp-t.hp,.72*c.skillUnit+.08*t.maxHp);
      assert.equal(a.tickEvents.filter(e=>e.kind==='judge-fine').length,1);
    }
    if([4,5,7].includes(code)){
      const [duration,factor]=({4:[36,.88],5:[54,.75],7:[27,.35]})[code];
      assert.equal(t.sentence321.until,tr.end+duration);near(t.sentence321.factor,factor);
    }
  }
  const x=fixture();const tr=x.charge(4);x.t.invulnerableUntil=tr.end;
  x.step(tr.end);assert.equal(x.f.result.kind,'blocked');assert.equal(x.d.guilty,0);
  assert.equal(x.t.sentence321,undefined);assert.deepEqual(x.d.codes,[]);
  const y=fixture();const hearing=y.charge(5);
  startArmor(y.a,y.t,'test','immune',100);y.step(hearing.end);
  assert.equal(y.d.guilty,1);assert.equal(y.t.sentence321,undefined);near(y.t.ky,0);
});
test('J02 · disarm delays an ordinary timer only once, preserves a charge already in flight and does not also fine',()=>{
  const x=fixture({},{enemy:'bolt'}),{a,t}=x;
  const tr=x.charge(2);t.next=tr.end+1;
  x.step(tr.end);const hp=t.hp;
  x.step(tr.end+1);assert.equal(t.next,tr.end+22);
  assert.equal(t.disarm321,undefined);assert.equal(t.charge,0);
  x.step(t.next);assert.equal(t.charge,1);
  x.step(tr.end+120);near(t.hp,hp);assert.equal(a.tickEvents.some(e=>e.kind==='judge-fine'),false);
  const y=fixture({},{enemy:'bolt'}),trial=y.charge(2);
  y.t.charge=1;y.t.aim=1;y.t.next=trial.end+1;
  y.step(trial.end);y.step(trial.end+1);
  assert.equal(y.t.charge,0);assert.ok(y.t.disarm321);
});
test('J03 · a paid single impact from the actual defendant can interrupt through the deadline, never after it',()=>{
  for(const dt of [-1,0,1]){
    const x=fixture(),tr=x.charge(6);
    if(dt===1)x.step(tr.end);
    x.strike(.05*x.b.maxHp);x.step(tr.end+dt);
    assert.equal(x.f.result.kind,dt<=0?'objection':'guilty');
    if(dt<=0){
      assert.equal(x.d.trialAt,tr.end+dt+90);
      assert.equal(x.d.codes.length,2);
      x.record(4,tr.end+dt+23);assert.equal(x.d.codes.length,2);
      x.record(4,tr.end+dt+24);assert.equal(x.d.codes.length,3);assert.equal(x.f.trial,null);
      x.phase(x.d.trialAt);assert.equal(x.f.trial.code,4);
    }
  }
  for(const scenario of ['tiny','dot','other','reflection']){
    const x=fixture({},{duo:true}),tr=x.charge(6);
    const source=scenario==='other'?x.b.foes.find(t=>t!==x.t):x.t;
    x.strike((scenario==='tiny'?.049:.06)*x.b.maxHp,{dot321:scenario==='dot',reflected:scenario==='reflection'},source);
    x.step(tr.end);assert.equal(x.f.result.kind,'guilty');
  }
});
test('J03 · 3C, 6C, 9C and 15C defend only during the hearing. 12C and focus C shorten retry and preserve one missing incident',()=>{
  const x=fixture({3:'c',6:'c',9:'c',12:'c',15:'c'},{focus:'c'});
  const {b,d,f}=x;
  near(defendFour(b,{},100),100);
  const tr=x.charge(6);
  assert.equal(tr.end-tr.start,45);near(f.shield,.03*b.initialMaxHp);
  x.strike(40,{push:100,nx:1,ny:0});const hp=b.hp;
  x.step(tr.end-1);
  near(hp-b.hp,36-.03*b.maxHp);near(b.kx,75/b.cl.mass);
  x.strike(80);x.step(tr.end);
  assert.equal(f.result.kind,'objection');assert.equal(f.shield,0);
  assert.equal(d.trialAt,tr.end+66);assert.deepEqual(d.codes,[1,8]);
  x.phase(d.trialAt);assert.equal(f.trial,null);
  x.record(2,d.trialAt+1);assert.equal(f.trial.code,2);
});
test('J04 · 3A, 18A, 20A abbreviate collection with a 21 tick floor. Focus A permits one pair after four seconds',()=>{
  const x=fixture({3:'a',18:'a'},{focus:'a',zone:'b',ult:'a'});
  x.record(3,70);assert.equal(x.d.next,91);
  x.record(3,309);assert.deepEqual(x.d.codes,[3]);
  x.record(3,310);assert.deepEqual(x.d.codes,[3,3]);
  x.record(3,550);assert.deepEqual(x.d.codes,[3,3]);
  x.record(2,551);assert.equal(x.d.need,4);
  x.record(7,572);
  assert.equal(x.f.trial.end,605);assert.equal(x.s.charged,false);
  near(x.f.trial.factor,1+.65-.15);
  const y=fixture({3:'a',18:'a'});y.record(4,12);assert.equal(y.d.next,51);
  const z=fixture({18:'a'},{zone:'b'});z.record(4,12);assert.equal(z.d.next,51);
});
test('J04 · quick arrest inserts one supporting clue, robust hearing collapses only if fourth evidence is still absent',()=>{
  const x=fixture({},{zone:'a'});
  x.record(2,25);x.record(3,91);
  assert.deepEqual(x.d.codes,[2,9,3]);assert.equal(x.f.trial.code,3);
  const y=fixture({},{zone:'a'});y.record(2,25);y.record(3,92);assert.deepEqual(y.d.codes,[2,3]);
  const z=fixture({},{zone:'b'});z.charge(7);
  assert.equal(z.d.need,4);assert.equal(z.f.trial,undefined);
  z.s.zone=null;z.phase(121);
  assert.equal(z.f.trial.code,7);near(z.f.trial.factor,1);
  const w=fixture({},{zone:'b'});w.charge(7);w.record(5,171);
  near(w.f.trial.factor,1.65);near(w.f.trial.push,.34*1.25);
  w.s.status='spent';w.s.zone=null;
  w.strike(.06*w.b.maxHp);w.step(w.f.trial.end);
  assert.equal(w.f.result.kind,'objection');
  w.phase(w.d.trialAt);assert.equal(w.f.trial,null);assert.equal(w.d.codes.length,2);
  w.record(4,w.d.trialAt+1);assert.equal(w.f.trial.code,4);
});
test('J04 · 18C and 20A have an exact 0.4s floor, 15A affects post-verdict cooldown only',()=>{
  const x=fixture({3:'c',15:'a',18:'c'},{zone:'a',ult:'a'});
  const tr=x.charge(3);
  assert.equal(tr.end-tr.start,24);near(tr.factor,.85);
  x.step(tr.end);assert.equal(x.d.next,tr.end+51);
  const y=fixture({18:'c'});assert.equal(y.charge(3).end,168);
});
test('J05 · 3B, 6B, 9B, 12B, 15B, 18B and focus B add only to the applicable verdict, penalty and healing',()=>{
  const x=fixture({3:'b',6:'b',9:'b',12:'b',15:'b',18:'b'},{zone:'a',focus:'b'});
  const {b,t,c,d}=x;
  d.guilty=4;d.streak=true;
  b.hp-=100;
  const tr=x.charge(3);near(tr.factor,1.8);near(tr.push,.425);
  x.step(tr.end);near(t.maxHp-t.hp,1.8*(.52*c.skillUnit+.08*t.maxHp)+.38*1.35*c.skillUnit);
  const next=x.charge(1,t,320);
  x.step(next.end);near(b.hp,b.maxHp-100+.06*b.initialMaxHp);
  const y=fixture({15:'b',18:'b'});near(y.charge().factor,1);
});
test('J05 · 20B prison ends with a single extra hit and the same attack ID',()=>{
  const x=fixture({},{ult:'b'}),{t,a,b,c}=x;
  const tr=x.charge(5);x.step(tr.end);
  assert.equal(t.sentence321.factor,.25);assert.equal(t.sentence321.until,tr.end+42);
  assert.equal(arenaSnapshot(a).balls[0].four.prison.id,t.id);
  const hp=t.hp;t.kx=t.ky=0;
  x.step(tr.end+41);near(t.hp,hp);
  x.step(tr.end+42);near(hp-t.hp,.45*c.skillUnit);
  const hit=a.tickEvents.find(e=>e.kind==='judge-prison');
  assert.equal(hit.rootAttackId,tr.root.id);assert.equal(hit.abilityId,b.sig.ultimate.id);
  x.step(tr.end+43);near(hp-t.hp,.45*c.skillUnit);assert.equal(fourView(b).prison,undefined);
});
test('J05 · same-tick cases break ties by seat order. 20C is once per judge and never totals multiple defendants',()=>{
  const x=fixture({},{duo:true,ult:'c'}),{f,b,t,a,s}=x;
  for(const q of f.cases.values()){
    q.codes=[1,2];q.times=[1,60];q.events.push(3);
  }
  x.phase(120);const first=f.trial.id;
  assert.equal(first,b.foes[0].id);
  x.step(f.trial.end);
  assert.equal(f.cases.get(first).guilty,1);
  x.step(a.tick+1);assert.equal(f.trial.id,b.foes[1].id);
  x.step(f.trial.end);
  const cleared=()=>{for(const k of b.foes)k.kx=k.ky=0;};
  cleared();x.charge(3,t,320);x.step(f.trial.end);
  assert.equal(f.stats.guilty,3);assert.equal(f.stats.third,0);assert.equal(s.charged,true);
  cleared();x.charge(3,t,470);x.step(f.trial.end);
  assert.equal(f.stats.third,1);assert.equal(f.stats.ult,1);assert.equal(f.result.ult,'c');
  assert.ok(t.hp>0);
  const final=a.tickEvents.find(e=>e.kind==='judge-final');
  assert.equal(final.targetId,t.id);assert.equal(final.abilityId,s.ultimate.id);
  s.charged=true;cleared();x.charge(3,t,620);x.step(f.trial.end);
  assert.equal(f.stats.ult,1);assert.equal(s.charged,true);
  const other=b.foes.find(v=>v!==t);
  cleared();x.charge(1,other,750);other.hp=0;x.step(751);
  assert.equal(f.cases.has(other.id),false);assert.equal(f.trial,null);
});
