import test from 'node:test';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {reserveContactDamage} from '../packages/sim/signature-expansion.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
const jobs=['brawler','taichi','one_punch','rail'];
function place(b,x,y,vx,vy=0){Object.assign(b,{x,y,vx,vy,kx:0,ky:0});}

// Only the incoming trajectories are prescribed. Contact episodes, armor,
// charges, roots, actual hits and HP loss all come from stepArena.
function trial(job,{level=20,u='a',reverse=false,ready=true}={}){
  const players=[
    {...signaturePreset('sig_'+job,Math.min(19,level-1),'aaaaaa'+u,'a',Math.max(0,level-20)),id:'p'},
    {...signaturePreset('basic',0),id:'q'}
  ];
  const a=createArena(reverse?players.reverse():players,{seed:39303,id:'window'});
  const p=a.index.get('p'),q=a.index.get('q'),s=p.sig.state;
  p.element=q.element='neutral';
  q.hp=q.maxHp=q.initialMaxHp=p.maxHp;
  const armor=[],damage=[];
  a.traceArmor=(b,kind,d)=>{if(b===p)armor.push({tick:a.tick,kind,d});};
  a.traceContactDamage=h=>{if(h.source===p.id)damage.push(h);};
  const events=(kind,type)=>a.events.filter(e=>e.sourceId==='p'&&e.kind===kind&&(!type||e.type===type));
  const tick=()=>stepArena(a);
  const apart=()=>{place(p,60,120,-100);place(q,190,120,100);tick();};
  const contact=()=>{place(p,91,120,130);place(q,91+p.r+q.r,120,-130);tick();};
  const startSlide=()=>{place(p,p.r+.1,100,-220,70);place(q,190,169,-85);tick();assert.equal(s.rail39.sliding,true);};
  const launch=()=>{
    startSlide();
    for(let i=0;i<30&&s.rail39?.sliding;i++)tick();
    assert.equal(s.rail39.sliding,false);
  };
  const wall=()=>{place(p,65,120,-90);place(q,a.width-q.r-.1,120,285);tick();};
  if(ready){a.tick=41;apart();a.tick=69;apart();}
  return {p,q,s,a,armor,damage,events,tick,apart,contact,startSlide,launch,wall};
}
function store(f){
  f.contact();
  assert.equal(f.s.stored.q,1);
  assert.equal(f.p.armor,undefined);
  f.apart();f.a.tick+=37;
}
function single(f,reason,from,until){
  const starts=f.events('armor-start','armor'),ends=f.events('armor-end','armor');
  assert.equal(starts.length,1);
  assert.equal(ends.length,1);
  assert.equal(starts[0].reason,reason);
  assert.ok(starts[0].rootAttackId);
  assert.equal(starts[0].rootAttackId,ends[0].rootAttackId);
  assert.equal(starts[0].tick,from);
  assert.equal(ends[0].tick,until);
  assert.equal(f.p.armor,undefined);
}

for(const job of jobs)test('S3 · '+job+' has no passive armor, no Lv.19 window and still requires actual motion',()=>{
  const low=trial(job,{level:19});
  if(job==='taichi')store(low);
  if(job==='rail')low.launch();
  low.contact();
  assert.ok(low.damage.length>0);
  assert.equal(low.events('armor-start').length,0);
  const f=trial(job);
  assert.equal(f.p.sig.charged,true);
  assert.equal(f.p.armor,undefined);
  place(f.p,105,120,-95);place(f.q,128,120,95);
  f.tick(); // overlap but separating
  assert.equal(f.events('armor-start').length,0);
  assert.equal(f.p.sig.charged,true);
});

for(const job of ['taichi','one_punch'])test('S3 · '+job+' guards the actual impulse solver on either side and expires after eight ticks',()=>{
  for(const reverse of [false,true]){
    const f=trial(job,{reverse,u:'c'});
    if(job==='taichi')store(f);
    const hp=f.p.hp;
    f.contact();
    const t=f.a.tick;
    assert.ok(f.p.hp<hp);
    assert.ok(f.p.vx>0);
    assert.ok(f.armor.some(e=>e.kind==='collision'&&e.tick===t));
    assert.equal(f.p.armor.untilTick,t+8);
    f.apart();f.contact();
    assert.equal(f.p.armor.untilTick,t+8);
    for(let i=0;i<6;i++)f.apart();
    single(f,job.replace('_','-'),t,t+8);
  }
});

test('S3 · brawler opens after the initial rebound, misses a distant target and cannot renew',()=>{
  const f=trial('brawler');
  f.contact();
  const t=f.a.tick;
  assert.ok(f.p.vx<0);
  assert.equal(f.s.punch39.count,6);
  assert.ok(f.p.armor.untilTick<=t+10);
  for(let i=0;i<6;i++)f.apart();
  assert.equal(f.events('brawler-fist','hit').length,1);
  assert.ok(f.damage.at(-1).skillSpent<f.damage.at(-1).skillAllocated);
  const finish=f.events('armor-end')[0].tick;
  assert.ok(finish-t>=5&&finish-t<=6);
  single(f,'brawler',t,finish);
});

test('S3 · a glancing touch cannot enable a frontal punch window',()=>{
  const f=trial('one_punch');
  place(f.p,90,119,31,165);place(f.q,90+f.p.r+f.q.r,119,-31,165);
  f.tick();
  assert.ok(f.damage.length>0);
  assert.equal(f.events('armor-start').length,0);
});

test('S3 · a first slide interruption keeps READY and schedules one next-wall opportunity without a ram',()=>{
  const f=trial('rail',{u:'c'});
  f.startSlide();
  const {p,q,s,a}=f,t=a.tick,ready=s.ready;
  assert.ok(p.armor);
  assert.equal(p.sig.charged,true);
  const direction=s.rail39.ty;
  place(q,p.x,p.y+direction*(p.r+q.r),0,-165*direction);
  f.tick();
  assert.equal(s.rail39,null);
  assert.ok(s.ready<ready);
  assert.equal(s.ready,a.tick+48);
  assert.equal(p.sig.charged,true);
  assert.equal(f.events('transcend','signature').length,0);
  assert.equal(f.events('rail-cancel').length,1);
  assert.equal(f.events('rail-launch').length,0);
  assert.equal(f.events('rail-ram').length,0);
  single(f,'rail',t,t+1);
});

test('S3 · rail spends at launch, armor ends on ram, 24 flight ticks or 48 total ticks',()=>{
  for(const early of [true,false]){
    const f=trial('rail',{u:'c'});
    f.launch();
    const {s,a,p}=f,t=a.tick,deadline=s.rail39.until;
    const start=f.events('rail-slide')[0];
    assert.equal(p.sig.charged,false);
    assert.deepEqual(f.events('transcend','signature').map(e=>e.tick),[t]);
    const cutoff=Math.min(start.tick+48,t+24);
    assert.equal(p.armor.untilTick,cutoff);
    if(!early){
      for(let i=0;i<24;i++)f.apart();
      assert.equal(s.rail39.until,deadline);
      assert.equal(p.armor,undefined);
    }
    f.contact();
    assert.equal(s.rail39,null);
    assert.equal(f.events('rail-ram','hit').length,1);
    assert.equal(f.events('rail-ram','hit')[0].abilityId,p.sig.ultimate.id);
    single(f,'rail',start.tick,early?t+1:cutoff);
  }
});

function settle(job,u,ready,stress=false,burning=false){
  const f=trial(job,{u,ready});
  if(stress){
    f.q.hp=f.q.maxHp=f.q.initialMaxHp=5000;
    f.p.sig.adapter.skillUnit*=10;
  }
  if(burning){
    f.a.tick=1799;
    f.apart();
  }
  if(job==='taichi')store(f);
  if(job==='rail')f.launch();
  if(burning)Object.assign(f.q.sig,{guard:27,guardUntil:2000});
  f.contact();
  if(job==='brawler'){
    for(let i=0;i<7&&f.s.punch39;i++){
      // Keep the target in range without a second body contact.
      place(f.p,95,120,0,110);place(f.q,142,120,0,110);f.tick();
      assert.ok(f.a.tick-f.s.started<=6);
    }
    assert.equal(f.s.punch39,null);
  }
  if(job==='one_punch'){
    const direct=f.damage.at(-1);
    assert.equal(direct.skillSpent<direct.skillAllocated,!ready||u!=='c');
    f.wall();f.wall();
    assert.equal(f.events('wallslam','hit').length,Number(!ready||u!=='c'));
  }
  const h=f.damage.at(-1);
  const D=f.p.sig.adapter.D;
  const hits=f.damage.filter(row=>row.tick>=f.events('armor-start')[0].tick);
  assert.ok(!f.a.done,'one successful root must not KO an equal-health opponent');
  assert.equal(new Set(hits.map(e=>e.id)).size,1);
  assert.equal(h.id,f.events('armor-start')[0].rootAttackId);
  assert.equal(f.events('transcend','signature').length,Number(ready));
  if(ready)assert.equal(h.abilityId,f.p.sig.ultimate.id);
  near(h.bodyAllocated,D);near(h.bodySpent,D);
  assert.ok(h.skillAllocated>0&&h.skillAllocated<=(ready?14:10)*D);
  near(h.skillSpent,h.skillAllocated);
  near(h.used,h.limit);
  near(hits.reduce((sum,e)=>sum+e.rawBeforeModifiers,0),h.limit);
  for(const e of hits){
    near(e.actualHpLost+e.blocked,e.rawBeforeModifiers*e.burning);
    assert.equal(e.rootCapped,false);
  }
  near(reserveContactDamage({signatureRoot:h,signatureLimit:h.limit},1e6),0);
  if(burning){
    assert.ok(hits.some(e=>e.burning>1));
    assert.ok(f.damage.some(e=>e.blocked>0));
  }
  return h.skillSpent/D;
}
for(const job of jobs)test('S3 · '+job+' pays each real A/B/C root once, preserving the capped allocation through shields and burning',()=>{
  for(const u of ['a','b','c']){
    const ordinary=settle(job,u,false);
    const reward=settle(job,u,true);
    assert.ok(reward>ordinary,job+' '+u+' '+ordinary+' → '+reward);
    assert.ok(settle(job,u,false,true)>8.5);
    assert.ok(settle(job,u,true,true,true)>11.9);
  }
});
