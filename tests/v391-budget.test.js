import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {reserveContactDamage} from '../packages/sim/signature-expansion.js';
import {writeFileSync} from 'node:fs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
const make=(name,id)=>({...signaturePreset(name,14,'c'),id,name:id});
function duel(clock,count,opponent='sig_brawler'){
  const a=createArena([make('sig_brawler','a'),make(opponent,'b')],{id:'budget',seed:42});
  const trace=[];
  a.traceContactDamage=hit=>trace.push(hit);
  a.limitTicks=2500;
  a.tick=clock-1;
  for(const [i,b] of a.balls.entries()){
    Object.assign(b,{x:100+i*34,y:120,vx:i?-75:75,vy:25,kx:0,ky:0});
    b.sig.public.augmentPicks=count===4?{}:count===5?{3:'a'}:{3:'a',12:'a'};
  }
  return {a,trace};
}
test('S1 body cannot use B and delayed skill cannot use H0, including a fused direct and wall',()=>{
  const r={bodyAllocated:31,skillAllocated:16.12,bodySpent:0,skillSpent:0,limit:47.12,used:0};
  const spend=(raw,fields={})=>reserveContactDamage({signatureRoot:r,signatureLimit:r.limit,...fields},raw);
  near(spend(70,{signatureBody:true,signatureDirect:8,signatureLimit:39}),39);
  near(spend(70,{signatureBody:true}),0);
  near(spend(70),8.12);
  near(spend(70),0);
  near(r.bodySpent,31);near(r.skillSpent,16.12);
  const delayed={...r,bodySpent:0,skillSpent:0,used:0};
  near(spend(90,{signatureRoot:delayed}),16.12);
  near(delayed.bodySpent,0);
  near(spend(31,{signatureRoot:delayed,signatureBody:true,signatureLimit:31}),31);
});
test('S1 4/5/6 real punches keep full allocation during burning, both sides',()=>{
  const fixture=[];
  for(const count of [4,5,6]){
    let previous=0;
    for(const clock of [1,1800,2400]){
      const {a,trace}=duel(clock,count);
      for(let i=0;i<=6;i++)stepArena(a);
      for(const b of a.balls){
        const events=trace.filter(e=>e.source===b.id),last=events.at(-1);
        const punches=events.filter(e=>e.kind==='brawler-fist');
        assert.equal(punches.length,count);
        near(last.skillSpent,last.skillAllocated);near(last.bodySpent,last.bodyAllocated);
        const paid=punches.reduce((sum,e)=>sum+e.actualHpLost,0);
        for(const h of events){
          near(h.rawBeforeModifiers*h.burning,h.rawAfterModifiers);
          near(h.actualHpLost,h.rawAfterModifiers);
          assert.ok(!h.rootCapped);
        }
        if(b===a.balls[0]){
          assert.ok(paid>previous);previous=paid;
          fixture.push({count,clock,paid,events});
        }
      }
    }
  }
  if(process.env.BF_LEDGER_LOG)writeFileSync(process.env.BF_LEDGER_LOG,JSON.stringify(fixture,null,2)+'\n');
});
test('S1 lethal simultaneous bodies settle each victim HP only once, no post-KO combo',()=>{
  const {a,trace}=duel(1800,6);
  for(const b of a.balls)b.hp=2;
  stepArena(a);
  assert.ok(a.done);
  for(const id of ['a','b'])near(trace.filter(h=>h.source===id).reduce((n,h)=>n+h.actualHpLost,0),2);
  const count=trace.length;stepArena(a);assert.equal(trace.length,count);
});

test('S1 a real shield spends the blocked part once and never gifts it to another punch',()=>{
  const {a,trace}=duel(1800,6);
  Object.assign(a.balls[1].sig,{guard:30,guardUntil:1810});
  for(let i=0;i<=6;i++)stepArena(a);
  const hits=trace.filter(e=>e.source==='a');
  assert.ok(hits.some(h=>h.blocked>0));
  for(const h of hits)near(h.actualHpLost+h.blocked,h.rawAfterModifiers);
  const last=hits.at(-1);
  near(last.skillAllocated,last.skillSpent);
});
