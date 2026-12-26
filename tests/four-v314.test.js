import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {SIGNATURE_CLASSES as classes,SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {signaturePreset,resumeOffers,signatureHiddenEligible} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {dispatch,closeExpansion} from '../packages/sim/signature-expansion.js';
import {guard314,view314,arc314} from '../packages/sim/four314.js';
import {resolveBallVisual} from '../public/visual-assets.js';

const ids=Object.keys(classes),fresh=ids.slice(36,40);
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);
function duel(job,level=2,lane='a',area='a',other='crimson',seed=314,bulk='b'){
  const specs=[job,other].map((id,i)=>({...signaturePreset(id,Math.min(level,20)-1,lane,area,
    level===23?3:0,level===23?bulk:null),id:i?'R':'L',name:id}));
  return createArena(specs,{id:'gate',mode:'duel',seed,limitTicks:2400,outcomePolicy:'ranking'});
}
function fixture(i,...args){
  const a=duel(fresh[i],...args),b=a.balls[0],c=b.sig.adapter;
  a.tick=1;
  return {a,b,c,t:c.t,s:c.s,d:c.s.state.v314};
}
function contact(c,angle=0){
  const body={power:c.b.cl.bodyPower},r=angle*Math.PI/180;
  dispatch(c.b,'contact',{x:100,y:100,nx:Math.sin(r),ny:Math.cos(r),body,
    measuredClosing:160,J_actual:120,rootAttackId:'contact-'+c.tick});
  return body;
}
const enter=(c,tick)=>{c.a.tick=tick;dispatch(c.b,'before')};
const zone=c=>c.s.zone={left:0,right:c.a.width,rightClosed:true,bottom:c.a.height,until:800};
const wall=(b,point,enemy=false)=>dispatch(b,enemy?'enemy-wall':'wall',{nx:0,ny:-1,x:point,y:0});
const step=b=>dispatch(b,'step');
test('314 · exact approved IDs, rarity, 92 unique choices and stale restoration without wallet changes',()=>{
  const rows=readFileSync('docs/evidence-v3.14.0/roster_40.csv','utf8').trim().split(/\r?\n/).slice(1);
  assert.equal(rows.length,40);
  for(const row of rows){
    const [i,id,name,grade]=row.split(',');
    assert.equal(ids[+i],id);assert.equal(classes[id].hidden,grade==='히든'&&!['gravity','sig_one_punch','sig_polarity','sig_vampire','sig_balloon','sig_paint'].includes(id),name);
  }
  const all=[...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS];
  assert.equal(new Set(all.map(v=>v.id)).size,1242);
  for(const id of fresh)assert.equal(new Set(all.filter(v=>v.classId===id).map(v=>v.name)).size,23);
  const gate={totalCost:1,targetDisplayLevel:5};
  for(const id of ['prism','hourglass','sig_pendulum','sig_sporearmor','sig_twin_shadow']){
    const b=Object.assign(signaturePreset(id,3),{hidden:true,hiddenClass:id,tickets:12,investedTickets:7});
    resumeOffers(b,100,()=>0);
    assert.equal(b.hidden,false);assert.equal(b.hiddenClass,null);assert.ok(signatureHiddenEligible(b,gate,true));
    assert.equal(b.classId,id);
    Object.assign(b,{lastForge:{acknowledged:true,resultId:'x'},pendingChoice:'hidden-offer',
      hiddenOffer:{candidates:['sig_paint',id,'sig_balloon'],expiresAt:400}});
    resumeOffers(b,200,()=>0);
    assert.equal(b.hiddenOffer,null);assert.equal(b.lastForge.resolvedOffer.decision,'expired');
    assert.equal(b.tickets,12);assert.equal(b.investedTickets,7);
  }
  assert.equal(signatureHiddenEligible(signaturePreset('sig_balloon',3),gate,true),true);
});
test('314 · polarity selects the approved stage and form from interlock only, including demotion',()=>{
  for(const [level,stage] of [[1,'base'],[15,'awaken'],[19,'transcend'],[14,'base']]){
    for(const guard of ['fist','star'])for(const interlock of [true,false]){
      const art=resolveBallVisual({classId:'sig_polarity',abilityRevision:20,level,four:{guard,interlock}});
      assert.equal(art.stage,stage);near(art.bodyDiameter,.71875);
      for(const url of [art.coreUrl,art.iconUrl,art.cardUrl])assert.equal(url.includes('attack'),interlock);
    }
  }
});
test('314 · opponent normal, inclusive arc, no repeated touch, protection and next-only bonus',()=>{
  for(const angle of [0,18,18.0001,60,60.0001,180]){
    const {c,d}=fixture(0),h=contact(c,angle);
    near((h.signatureDirect??0)/c.skillUnit,angle<=18?.72:angle<=60?.48:0);
    assert.equal(d.axis,angle<=60?1:-1);
    assert.equal(contact(c,180).signatureDirect,undefined);
  }
  const {a,c,d,s}=fixture(0,20,'c','b');s.charged=true;
  contact(c,179);assert.ok(!s.charged);assert.equal(d.fails,1);
  near(guard314(c,{share314:.5},100),97);
  assert.equal(arc314(c,'b').outer,90);
  a.tick=55;
  assert.ok(contact(c,90).signatureDirect>c.skillUnit);
  const h={share314:1,push:100};guard314(c,h,100);near(h.push,85);
  a.tick++;assert.ok(!contact(c).signatureDirect);
  closeExpansion(a);assert.equal(view314(c).misses,0);
});
test('314 · cocoon runs post-settlement once, respects double KO and the last damaging tick',()=>{
  for(const death of ['owner','enemy','none']){
    const {a,c,b,d,t}=fixture(1);
    b.hp=death==='owner'?0:.35*b.maxHp;if(death==='enemy')t.hp=0;
    dispatch(b,'post');
    if(death!=='none'){assert.equal(d.phase,'larva');continue}
    const h={source:t};assert.equal(d.phase,'shell');near(guard314(c,h,10),10);
    a.tick=49;near(guard314(c,h,10),3.5);dispatch(b,'post');
    assert.equal(d.wings,2);enter(c,290);assert.equal(d.wings,2);enter(c,410);assert.equal(d.wings,0);
    dispatch(b,'post');assert.equal(d.phase,'adult');
  }
  const {a,b,c,t,d}=fixture(1);b.hp=1;dispatch(b,'post');a.tick=49;
  near(guard314(c,{source:t},b.maxHp),.895*b.maxHp);
  dispatch(b,'post');assert.equal(d.phase,'larva');assert.ok(d.torn);
});
function pass(c,distance){
  const {b,t}=c,R=b.r+t.r;
  t.x=t.px=120;t.y=t.py=120;
  b.px=120-2*R;b.x=120+2*R;b.y=b.py=120+distance*R;
  step(b);
}
test('314 · graze is one swept near miss with clearance, not a collision, teleport or held overlap',()=>{
  for(const gap of [1,1.02,1.021,1.3,1.3001]){
    const {c,a,b,d}=fixture(1);d.outside=true;pass(c,gap);
    assert.equal(a.pending.length,+(gap>1.02&&gap<=1.3),String(gap));
    const n=a.pending.length;enter(c,110);b.teleportedAt=110;pass(c,1.15);assert.equal(a.pending.length,n);
    enter(c,111);d.outside=true;contact(c);pass(c,1.18);assert.equal(a.pending.length,n);
  }
  const {c,a,b,d}=fixture(1,20,'bbbbbbb','b');zone(c);d.outside=true;c.s.charged=true;
  pass(c,1.45);assert.equal(a.pending.length,1);assert.ok(!c.s.charged);
  enter(c,36);pass(c,1.28);assert.equal(a.pending.length,1);
  enter(c,37);pass(c,1.28);assert.equal(a.pending.length,2);
  assert.ok(a.pending[1].power>a.pending[0].power);assert.ok(d.duet==null);
  b.hp=1;dispatch(b,'post');enter(c,85);dispatch(b,'post');assert.equal(d.wings,2);
  enter(c,86);d.outside=true;pass(c,1.6);assert.equal(d.wings,1);
});
test('314 · mixed root only shields the matching share. No retrospective interlock, lock bypass or DoT',()=>{
  const {c,a,d}=fixture(2);
  const hit=(attackId,share314)=>guard314(c,{attackId,share314},20);
  near(hit('dot',null),20);near(hit('first',.25),17.25);
  near(hit('locked',0),20);enter(c,19);near(hit('first',.5),20);
  near(hit('second',.25),11.75);assert.ok(view314(c).interlock);
  assert.equal(contact(c).signatureDirect,undefined);
  a.tick++;near(contact(c).signatureDirect,.32*c.skillUnit);
  assert.ok(!view314(c).interlock);
  enter(c,40);near(hit('vulnerable',0),23);assert.equal(view314(c).form,'attack');
  enter(c,200);near(hit('third',0),20);near(hit('fourth',0),20);
  assert.equal(d.guard,'fist');enter(c,201);assert.equal(d.guard,'star');
  near(hit('fifth',0),20);assert.equal(d.lock,213);
});
test('314 · guard caps and expiry, actual absorbed type and no charge at zero budget',()=>{
  const {c,d,s}=fixture(2,20,'a');zone(c);s.charged=true;
  guard314(c,{attackId:'a',share314:0},1e4);
  assert.ok(!s.charged);assert.equal(d.guard,'fist');near(d.used,c.b.maxHp*.1);
  enter(c,100);guard314(c,{attackId:'b',share314:1},30);
  enter(c,190);assert.ok(view314(c).interlock);enter(c,191);assert.ok(!view314(c).interlock);
  enter(c,281);d.used=c.b.maxHp*.40;s.charged=true;
  near(guard314(c,{attackId:'c',share314:1},100),100);assert.ok(s.charged);
});

test('314 · paint endpoints, wall priority, teleports, arming, consumption and expiry',()=>{
  for(const [tick,x,expected] of [[12,52,0],[13,52,1],[13,51.9999,0],[222,148,1],[223,148,0]]){
    const {c,a,b}=fixture(3);wall(b,100);step(b);enter(c,tick);wall(b,x,true);step(b);
    assert.equal(a.pending.length,expected);
    if(expected){near(a.pending[0].power,c.skillUnit*1.1/b.atk);assert.equal(view314(c).strips.length,0)}
  }
  const {b,c,d}=fixture(3);b.teleportedAt=1;wall(b,100);step(b);assert.ok(!d.original);
  enter(c,2);dispatch(b,'wall',{nx:1,ny:-1,incomingX:100,incomingY:-100,x:c.a.width,y:0});
  wall(b,150);step(b);assert.equal(d.original.side,1);assert.equal(d.original.lo,0);
});
test('314 · two painters resolve previous strips before both installs and same-tick stamps',()=>{
  const {a,b,t}=fixture(3,2,'a','a','sig_paint');
  for(const ball of [b,t]){wall(ball,100);step(ball)}
  a.tick=37;
  for(const ball of [t,b]){
    wall(ball,100);wall(ball,100,true);contact(ball.sig.adapter);step(ball);
  }
  assert.equal(a.pending.length,2);
  for(const ball of [b,t]){
    const d=ball.sig.state.v314;
    assert.equal(d.original.group,2);assert.equal(d.original.pattern,1);assert.ok(!d.stamp);
  }
});
test('314 · wet stamp, matched print, linked impressions, protected overwrite, second print and zone clipping',()=>{
  for(const lane of ['a','b','c']){
    const {b,c,s,d,a}=fixture(3,20,'cccccc'+lane);s.charged=true;wall(b,100);step(b);
    assert.ok(!s.charged);enter(c,2);contact(c);step(b);assert.equal(d.stamp.from,3);
    if(lane==='a'){
      enter(c,38);wall(b,210);step(b);assert.equal(d.original.group,1);
    }else enter(c,13);
    if(lane==='b'){
      assert.equal(d.copy.side,2);
      dispatch(b,'enemy-wall',{x:100,y:a.height,nx:0,ny:1});
    }else wall(b,100,true);
    step(b);assert.equal(a.pending.length,1);assert.equal(a.pending[0].kind,'paint-print');
    assert.ok(!d.stamp);
    if(lane!=='c')assert.ok(!d.copy);
    if(lane==='c'){
      assert.equal(d.copy.kind,'repeat');
      enter(c,24);wall(b,100,true);step(b);assert.equal(a.pending.length,1);
      enter(c,40);dispatch(b,'wall',{x:154,y:a.height,nx:0,ny:1});step(b);
      assert.equal(d.copy.kind,'repeat');assert.equal(d.original.side,2);
      enter(c,41);wall(b,100,true);step(b);assert.equal(a.pending.length,2);
      assert.equal(d.copy,null);assert.equal(d.original.side,2);
      assert.ok(a.pending.reduce((sum,h)=>sum+h.power*b.atk,0)<=3.10*c.skillUnit+1e-7);
    }
    if(lane!=='c')assert.ok(!d.original);
  }
  for(const area of ['a','b']){
    const {c,d,b}=fixture(3,16,'a',area);zone(c);wall(b,64);step(b);
    if(area==='b')assert.equal(d.copy.kind,'mirror');else near(d.original.hi-d.original.lo,128);
    c.s.zone=null;enter(c,14);assert.ok(!d.copy);near(d.original.hi-d.original.lo,96);
    d.stamp={pattern:2,from:2,until:17};wall(b,64,true);step(b);assert.ok(d.stamp);
  }
});
for(const id of fresh)test('314 · deterministic replay, 6 lanes × 3 bulk picks · '+id,()=>{
  for(let i=0;i<18;i++){
    const run=()=>{
      const a=duel(id,23,'abc'[i%3],'ab'[i%2],fresh[(fresh.indexOf(id)+1)%4],314000+i,'abc'[Math.floor(i/6)]);
      const hash=createHash('sha256');
      while(!a.done){
        stepArena(a);if(a.tickEvents.length)hash.update(JSON.stringify(a.tickEvents));
        if(a.tick%60===0)hash.update(JSON.stringify(arenaSnapshot(a)));
      }
      assert.ok(a.outcome.winnerId&&!a.eventOverflow);
      return [a.outcome.winnerId,a.tick,hash.digest('hex')];
    };
    assert.deepEqual(run(),run());
  }
});

// Knock out just the selected perk in a private fixture. The fingerprint omits
// IDs, labels and FX and measures timing, motion, damage and gameplay state.
function effectTrace(card,on){
  const out=[];
  for(const area of card.level===16?[card.direction]:['a','b']){
    const {a,b,c,d,t,s}=fixture(fresh.indexOf(card.classId),20,'abcabc'+card.direction,area);
    if(on||card.level!==16)zone(c);
    c.p=lv=>on&&lv===card.level?card.direction:undefined;
    if(card.level===20)s.charged=on;
    const record=(...xs)=>out.push(JSON.stringify([d,b.kx,b.ky,s.state.drive,
      a.pending.map(h=>[h.power,h.push]),...xs]));
    const tap=angle=>{
      const h=contact(c,angle),inbound={share314:1,source:t,push:100,attackId:'in'+a.tick};
      record(h.signatureDirect,h.push,guard314(c,inbound,20),inbound.push);
    };
    if(d.axis){
      for(const [tick,angle] of [[1,180],[20,170],[35,0],[70,180],[110,22],[151,110]]){
        enter(c,tick);record(arc314(c,c.zone()));tap(angle);
      }
    }else if(d.phase){
      enter(c,1);record();d.outside=true;pass(c,1.34);record();
      enter(c,120);d.outside=true;pass(c,1.15);record();
      enter(c,121);record();tap(0);
      for(const hp of [.38,.34]){b.hp=hp*b.maxHp;dispatch(b,'post');record()}
      enter(c,124);record(guard314(c,{source:t},10));
      enter(c,169);dispatch(b,'post');record();
      for(const tick of [171,200]){enter(c,tick);d.outside=true;pass(c,1.32);record()}
    }else if(d.guard){
      const defend=(tick,share314,v=24)=>{
        enter(c,tick);record(guard314(c,{share314,source:t,attackId:'hit'+tick},v));
      };
      defend(1,1);defend(2,0);defend(35,0);enter(c,40);tap(0);
      defend(70,1,10000);defend(101,1);enter(c,190);record();
      defend(193,0);defend(214,1,10000);defend(244,0,10000);
      defend(274,1,10000);defend(304,0,10000);defend(334,1,10000);
      // Wait out each 180 tick assault before testing the cumulative guard budget.
      for(let i=0;i<6;i++)defend(535+i*200,d.guard==='fist'?1:0,10000);
      dispatch(b,'init');const g=s.state.v314;
      defend(1,0);defend(8,0);enter(c,103);record(g);enter(c,121);record(g);
    }else{
      const mark=(tick,x,bottom=false)=>{
        enter(c,tick);dispatch(b,'wall',{x,y:bottom?a.height:0,nx:0,ny:bottom?1:-1});step(b);record();
      };
      mark(1,100);enter(c,5);dispatch(b,'contact');step(b);record();
      enter(c,15);dispatch(b,'contact');step(b);record();
      enter(c,17);wall(b,100,true);step(b);record();
      mark(40,70);mark(67,77);mark(90,90);mark(130,128,true);mark(171,80);
      enter(c,248);wall(b,80,true);step(b);record();
      mark(290,60);enter(c,310);dispatch(b,'contact');step(b);
      enter(c,311);wall(b,d.original.hi+10,true);step(b);record();
      mark(360,105);enter(c,385);wall(b,105,true);step(b);record();
    }
  }
  return out;
}
test('314 · all 92 individual choices change a measured combat condition without UI data',()=>{
  const cards=[...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS].filter(x=>fresh.includes(x.classId));
  const missed=cards.filter(card=>effectTrace(card,true).join()===effectTrace(card,false).join());
  assert.equal(cards.length,92);assert.deepEqual(missed.map(v=>v.id),[]);
});
