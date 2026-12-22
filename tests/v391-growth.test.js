import test from 'node:test';
import assert from 'node:assert/strict';
import {stepArena} from '../packages/sim/arena.js';
import {contactArena} from './archived-contact-fixture.js';

// Baseline B/D for a fully successful Lv.20 BCABBBA, domain A, at v3.9.0.
// Keep the old recipe independent of the new tuning table. The final Brawler
// glove alone earns the Lv.18 bonus, and idle bombs do not earn retake damage.
const baseline={
  brawler:   ['brawler-fist',   .52*(1.44+.08*(1/6+.08))],
  taichi:    ['taichi-counter', .60*1.47],
  rail:      ['rail-ram',       .60*1.34],
  bomb:      ['bomb-blast',     .70*1.36],
  one_punch: ['punch-contact', 1.10*1.26],
  balloon:   ['balloon-contact',.50*1.30],
  warlord:   ['grab-release',   .90*1.20]
};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);
const place=(b,x,y,vx,vy=0)=>Object.assign(b,{x,y,vx,vy,kx:0,ky:0});

function measure(job,lv,inWindow=true){
  const attacker=['p','sig_'+job,Math.min(19,lv-1),'bcabbba','a',Math.max(0,lv-20)];
  const a=contactArena([attacker,['q','basic',0]],
    {id:'growth',seed:39103});
  const [p,q]=a.balls,trace=[];
  // Neutral, unguarded target with the attacker's HP for a same-level cap.
  q.hp=q.maxHp=q.initialMaxHp=p.maxHp;
  p.element=q.element='neutral';
  a.traceContactDamage=h=>trace.push(h);
  const tick=()=>{
    stepArena(a);
    assert.equal(a.objects.length+a.sig.objects.length,0,'unexpected projectile or field');
    assert.ok(!a.tickEvents.some(e=>e.type==='shot'||e.type==='field'));
  };
  const separate=()=>{
    place(p,67,104,-120);place(q,184,104,120);tick();
  };
  const contact=()=>{
    place(p,94,120,122);place(q,94+p.r+q.r,120,-122);tick();
  };
  if(inWindow){
    // Use actual scheduler boundaries so no charge or zone is fabricated.
    for(const time of [42,70,120]){a.tick=time-1;separate();}
    a.tick=164;
  }
  if(job==='rail'){
    place(p,p.r+.1,100,-210,70);place(q,180,167,-100);
    tick();
    for(let i=0;i<30&&p.sig.state.rail39?.sliding;i++)tick();
    assert.ok(a.events.some(e=>e.kind==='rail-launch'));
  }
  if(job==='taichi'){
    contact();
    assert.ok(p.sig.state.stored);
    separate();
    a.tick+=60;
  }
  contact();
  if(job==='brawler')for(let i=0;i<6;i++)tick();
  if(job==='bomb'){
    const bomb=p.sig.state.bombs39[0];
    a.tick=bomb.fuseEndTick-1;
    place(p,38,120,0,80);place(q,128,120,0,80);
    Object.assign(bomb,{x:162,y:120,vx:0,vy:0});
    tick();
  }
  if(job==='warlord'){
    assert.ok(a.sig.grip39.duration<=18);
    for(let i=0;i<18&&a.sig.grip39;i++)tick();
  }
  if(job==='warlord'||job==='one_punch'){
    place(q,a.width-q.r-.1,120,295);
    tick();
    assert.equal(trace.filter(h=>h.kind==='wallslam').length,1);
    assert.ok(a.tickEvents.some(e=>e.type==='wall'&&e.sourceId==='q'));
  }
  assert.ok(!a.done,'one root cannot KO an equal-HP target');
  const move=baseline[job][0];
  const hits=trace.filter(h=>h.source==='p');
  assert.ok(hits.some(h=>h.kind===move&&h.actualHpLost>0),job+' Lv.'+lv+' missed');
  const last=hits.at(-1);
  assert.equal(new Set(hits.map(h=>h.id)).size,1);
  for(const h of hits){
    assert.ok(h.skillSpent<=h.skillAllocated+1e-6);
    assert.ok(h.bodySpent<=h.bodyAllocated+1e-6);
    assert.ok(h.used<=h.limit+1e-6);
    near(h.actualHpLost,h.rawBeforeModifiers);
    assert.ok(!h.rootCapped);
  }
  const D=p.atk*p.cl.bodyPower;
  near(last.bodyAllocated,D);
  near(last.bodySpent,D);
  near(last.skillSpent,last.skillAllocated);
  near(hits.reduce((sum,h)=>sum+h.actualHpLost,0),D+last.skillSpent);
  const rewarded=lv>=20&&['brawler','taichi','one_punch','rail'].includes(job);
  // The four committed Lv.20+ roots have their own finite skill budget.
  // H0 remains separate and the whole root must still be nonlethal.
  if(rewarded){
    assert.ok(last.skillAllocated<=(inWindow?14:10)*D);
    assert.ok(last.limit<p.maxHp,'equal-level one-shot '+last.limit/p.maxHp);
  }else assert.ok(last.limit<=.68*p.maxHp,'equal-level root cap '+last.limit/p.maxHp);
  const ultimates=a.events.filter(e=>e.type==='signature'&&e.kind==='transcend');
  assert.equal(ultimates.length,Number(lv>=20&&inWindow));
  if(ultimates.length)assert.equal(ultimates[0].abilityId,p.sig.ultimate.id);
  return {gain:last.skillSpent/D,paid:last.skillSpent,life:p.maxHp,
    moments:hits.map(h=>[h.kind,h.tick]),picks:p.sig.public.picks};
}

for(const [job,[,old]] of Object.entries(baseline)){
  test('3.9.1 · '+job+' pays real growth on one contact root and prestige changes only stats',()=>{
    const [early,mid,zone,eighteen,nineteen,ultimate]=[3,9,16,18,19,20].map(lv=>measure(job,lv));
    assert.ok(mid.gain>early.gain&&zone.gain>mid.gain,JSON.stringify([early.gain,mid.gain,zone.gain]));
    assert.ok(eighteen.gain>=zone.gain-1e-6);
    near(nineteen.gain,eighteen.gain);
    // The fourth B at Lv.18 now grants a full counter / wall follow-up outside the zone.
    const outside=measure(job,18,false).gain,previous=measure(job,16,false).gain;
    if(job==='taichi'||job==='one_punch')assert.ok(outside>previous&&outside<=previous*1.18);
    else near(outside,previous);
    assert.ok(ultimate.gain>nineteen.gain&&ultimate.gain>old,JSON.stringify([ultimate.gain,nineteen.gain,old]));
    for(const extra of [1,2]){
      const result=measure(job,20+extra);
      near(result.life,ultimate.life*(1+extra*.025));
      near(result.paid,ultimate.paid*(1+extra*.015));
      near(result.gain,ultimate.gain);
      assert.deepEqual(result.moments,ultimate.moments);
      assert.deepEqual(result.picks,ultimate.picks);
    }
  });
}
