import test from 'node:test';
import assert from 'node:assert/strict';
import {bomb311,bombSnapshot} from '../packages/sim/bomb311.js';
import {current311,currentSnapshot} from '../packages/sim/current311.js';
import {dice311,diceSnapshot} from '../packages/sim/dice311.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' vs '+y);
const wall={nx:1,ny:0};
const episode={contactEpisodeId:'episode1',measuredClosing:80,nx:1,ny:0};
const one=(level,pick)=>({[level]:pick});

// Adapter-level fixtures isolate a single choice, including the misses. The
// integration test below also runs the real root ledger, modifiers and health.
function fixture(run,picks={},zone,ult,draws=[]){
  const b={x:35,y:122,r:17,hp:200,alive:true},t={...b,x:125,y:122};
  const a={width:244,height:244,balls:[b,t],random:()=>{
    const n=draws.shift();assert.ok(n!=null,'unexpected extra draw');return n;
  }};
  const bodies={b,t},s={state:{},ultimate:{id:'test'},zone:zone?{}:null,enemy:t};
  b.sig=s;t.sig={state:{},enemy:b};
  const hits=[],notes=[],kicks=[],roots=[];
  const c={...bodies,a,s,hits,notes,kicks,roots,tick:0,D:100,skillUnit:100,J:100,ult,
    p:n=>picks[n],zone:()=>s.zone&&zone,room:()=>true,
    use(){const old=this.ult;this.ult=undefined;return old;},
    root(limit){const r={limit,scale:1,skillAllocated:limit,id:String(roots.length),spent:0};roots.push(r);return r;},
    note(kind,extra){notes.push({kind,...extra});},
    kick(target,nx,ny,impulse){kicks.push({target,nx,ny,impulse});},
    hit(root,kind,amount,extra){
      root.spent+=amount;assert.ok(root.spent<=root.limit+1e-7,'overspent root');
      const h={attackId:root.id,kind,amount,...extra};
      hits.push(h);run(c,'hit',{h,amount});
    },
    step(tick){for(let n=c.tick+1;n<=tick;n++){c.tick=a.tick=n;run(c,'step');}},
  };
  run(c,'init');
  return c;
}

const bomb=(picks={},zone,ult)=>{
  const c=fixture(bomb311,picks,zone,ult);
  bomb311(c,'contact',episode);
  const s=c.s.state.bomb311;
  const fuse=s.mark.until;
  c.step(fuse);
  return {...c,fuse,ready:s.ready,blast:s.blast,h:c.hits[0]};
};

test('311 bomb • physical-only contact, one charge, late ownership and cancellation',()=>{
  const c=fixture(bomb311);
  for(const invalid of [{}, {...episode,measuredClosing:0},{...episode,measuredClosing:-10}])bomb311(c,'contact',invalid);
  assert.equal(c.roots.length,0);
  bomb311(c,'contact',episode);
  bomb311(c,'contact',{...episode,contactEpisodeId:'other'});
  assert.equal(c.roots.length,1);
  c.t.x=170;c.ult='c';c.step(47);
  assert.equal(c.hits.length,0);
  assert.equal(bombSnapshot(c.b).attached.x,170);
  c.step(48);
  near(c.hits[0].amount,55);
  assert.equal(c.ult,'c');
  c.step(168);
  bomb311(c,'contact',episode);
  assert.equal(c.roots.length,1);
  bomb311(c,'contact',{...episode,contactEpisodeId:'new'});
  assert.equal(c.roots.length,2);
  c.t.alive=false;bomb311(c,'end');
  c.step(300);
  assert.equal(c.hits.length,1);
  assert.equal(c.s.state.bomb311.stats.cancelledByKO,1);
});

test('311 bomb • six rows of fuse, explosive and pressure picks',()=>{
  for(const [l,dt,cd] of [[3,3,0],[6,0,10],[9,4,0],[12,0,8],[15,5,0],[18,4,0]]){
    const x=bomb(one(l,'a'),l===18?'b':null);
    assert.equal(x.fuse,(l===18?56:48)-dt);
    assert.equal(x.ready,168-cd);
  }
  for(const [l,pct] of [[3,5],[6,6],[9,8],[12,7],[15,8],[18,10]]){
    const x=bomb(one(l,'b'),l===18?'b':null);
    near(x.h.amount,(l===18?66:55)*(1+pct/100));
    if(l===9)assert.ok(x.blast.r<28);
  }
  near(bomb({3:'c'}).h.push,52);
  const bias=fixture(bomb311,{6:'c'});bias.t.y=40;
  bomb311(bias,'contact',episode);bias.t.y=210;bias.step(48);
  near(bias.hits[0].ny,-Math.sin(Math.PI/36));
  const impact=bomb({9:'c'});
  for(let i=0;i<2;i++)bomb311(impact,'enemy-wall',wall);
  assert.deepEqual(impact.kicks.map(k=>k.impulse),[15,5]);
  near(bomb({12:'c'}).h.push,54);
  near(bomb({15:'c'}).kicks[0].impulse,13.8);
  near(bomb({18:'c'},'b').h.push,56);
  assert.equal(bomb({3:'a',6:'a',9:'a',12:'a',15:'a',18:'a'},'a').fuse,30);
  const outside=bomb();
  for(const k of 'abc'){
    const o=bomb(one(18,k));near(o.h.amount,outside.h.amount);
    near(o.h.push,outside.h.push);assert.equal(o.fuse,48);
  }
  const leaving=fixture(bomb311,{18:'b'},'a');
  bomb311(leaving,'contact',episode);
  leaving.s.zone=null;leaving.step(36);near(leaving.hits[0].amount,49.5);
});

test('311 bomb • arming location controls the domain, only detonation consumes charge',()=>{
  for(const zone of 'ab')for(const ult of 'abc'){
    const c=fixture(bomb311,{},zone,ult);
    bomb311(c,'contact',episode);
    const at=zone==='a'?36:56;
    c.step(at-1);assert.equal(c.ult,ult);c.step(at);
    assert.equal(c.ult,undefined);
    const expected=(zone==='a'?49.5:66)*({a:1.30,b:1.12,c:1.08})[ult];
    near(c.hits[0].amount,expected*(ult==='b'?.45:1));
    if(ult==='c')near(c.hits[0].push,57.6);
    c.step(at+10);assert.equal(c.hits.length,1);
    c.step(at+11);
    assert.equal(c.hits.length,ult==='b'?2:1);
    near(c.roots[0].spent,expected);
    assert.equal(c.s.state.bomb311.ready,zone==='a'?143:168);
  }
});

const current=(picks={},zone,ult,targetX=125)=>{
  const c=fixture(current311,picks,zone,ult);c.t.x=targetX;
  c.step(30);return c;
};
const wave=c=>c.s.state.current311.cast;

test('311 current • two capped legs, genuine misses, one return point and bounded lifetime',()=>{
  const c=current();
  c.t.y=218;c.step(57);
  const [w]=currentSnapshot(c.b).waves;
  assert.equal(w.returning,true);
  c.b.y=60;c.t.y=122;c.step(130);
  assert.equal(c.hits.length,1);
  near(c.hits[0].amount,40);
  assert.equal(c.hits[0].kind,'current311-back');
  assert.equal(c.s.state.current311.stats.onlyReturn,1);
  assert.equal(currentSnapshot(c.b),undefined);
  const missed=current();missed.t.y=230;missed.step(150);
  assert.equal(missed.hits.length,0);
  assert.equal(missed.s.state.current311.stats.missed,1);
  assert.ok(missed.s.state.current311.stats.maxObjectLife<=116);
  const outgoing=current();outgoing.step(55);outgoing.t.y=53;outgoing.step(150);
  assert.equal(outgoing.hits.length,1);near(outgoing.hits[0].amount,40);
});

test('311 current • six outbound, return and width controls',()=>{
  for(const [l,k,ratio] of [[3,'a',1.06],[3,'b',1.06],[12,'a',1.07],[15,'a',1.08],
    [15,'b',1.08],[18,'a',1.10],[18,'b',1.10]]){
    const c=current(one(l,k),l===18?'b':null);c.step(130);
    const i=Number(k==='b');
    near(c.hits[i].amount,(l===18?80*(i?.65:.35):40)*ratio*(i?1.28:1));
  }
  for(const [l,k] of [[6,'a'],[6,'b']]){
    const i=Number(k==='b');
    near(wave(current(one(l,k))).speed[i],wave(current()).speed[i]*1.05);
    const c=current(one(9,k));c.step(130);
    near(c.hits[i].push,i?12:16);near(c.hits[1-i].push,8);
  }
  const refund=current({12:'b'});refund.step(130);assert.equal(refund.s.state.current311.ready,146);
  near(wave(current({3:'c'})).r,17*1.09);
  near(wave(current({6:'c'})).distance,145*1.06);
  for(const pick of [null,'c']){
    const c=current({9:pick});c.t.y+=34.5;c.step(110);
    assert.equal(c.hits.length,Number(pick==='c'));
  }
  near(wave(current({12:'c'})).r,17*1.06);
  const bank=current({15:'c'});const w=wave(bank).streams[0];
  w.x=243;bank.step(31);near(w.loss,.96);
  w.x=1;bank.step(32);near(w.loss,.96*.88);
  near(wave(current({18:'c'},'a')).r,17*1.08);
  for(const k of 'abc'){
    const c=current(one(18,k));near(wave(c).r,17);c.step(130);near(c.roots[0].spent,40+40*1.28);
  }
});

test('311 current • 6 domain/ultimate crosses preserve a capped shared budget',()=>{
  for(const z of 'ab')for(const u of 'abc'){
    const c=current({},z,u),v=wave(c);
    assert.equal(v.streams.length,u==='b'?2:1);
    const total=80*(z==='a'?1.08:1)*({a:1.18,b:1.20,c:1.15})[u];
    near(v.amount[0],total*(u==='a'||z==='a'?.65:.35));
    near(v.amount[0]+v.amount[1],total);
    if(u==='a')assert.ok(v.r<17&&v.speed[0]>340);
    if(u==='c')assert.ok(v.r>17&&v.speed[1]<306);
    c.step(149);
    assert.equal(c.hits.length,2);
    assert.equal(new Set(c.hits.map(h=>h.kind)).size,2);
    const linked=c.hits[0].wave===c.hits[1].wave;
    const earned=linked?v.amount[1]*.28:0;
    near(c.roots[0].limit,total+earned);
    near(c.roots[0].spent,total+earned);
    near(c.hits[1].push,z==='a'?8:14);
  }
});

function dice(face,picks={},zone,ult,extraDraws=[]){
  const c=fixture(dice311,picks,zone,ult,[(face-.5)/6,...extraDraws]);
  c.step(28);return c;
}
const die=c=>c.s.state.dice311;
const release=c=>{c.step(die(c).cast.releaseAt+7);return c;};

test('3132 dice • 6 / 66 / 666 use one primary draw per cast. Held and ultimate sixes break the chain',()=>{
  const c=dice(6,{},null,null,[.99,.99]);
  const single=die(c).cast.arms[0].scale;
  assert.equal(die(c).cast.double,false);
  c.step(166);assert.equal(die(c).cast.double,true);near(die(c).cast.arms[0].scale,1.25*single);
  c.step(304);near(die(c).cast.arms[0].scale,single);
  assert.equal(c.notes.filter(v=>v.kind==='double-six').length,1);
  const held=dice(6,{},'a',null,[.99]);held.step(166);held.s.zone=null;held.step(304);
  assert.equal(die(held).stats.held,1);assert.equal(die(held).cast.double,false);
  const forced=dice(6,{},null,'c',[.99]);forced.step(166);
  assert.equal(die(forced).cast.double,false);
});

test('3132 waves • return of another split cannot manufacture a double hit',()=>{
  const c=current({},'b','b'),[a,b]=wave(c).streams;
  const pay=(wave,final)=>current311(c,'hit',{h:{wave,final,kind:final?'current311-back':'current311-out'},amount:2});
  pay(a,false);pay(b,true);assert.ok(!a.combined&&!b.combined);
  pay(a,true);pay(a,true);assert.ok(a.combined);
  assert.equal(c.notes.filter(v=>v.kind==='current311-whirl').length,1);
});

test('311 dice • show one committed face then attack in the announced shape',()=>{
  for(let face=1;face<=6;face++){
    const c=dice(face),i=Math.floor((face-1)/2);
    const snap=diceSnapshot(c.b);
    assert.equal(snap.face,face);assert.equal(snap.releaseAt,46);
    c.step(45);assert.equal(c.hits.length,0);
    c.b.x=180;c.b.y=30;
    release(c);
    assert.equal(c.hits.length,face===1?3:1);
    near(c.roots[0].spent,[52,49,68][i]);
    assert.equal(die(c).stats.hits[face-1],1);
    c.step(62);assert.equal(diceSnapshot(c.b),undefined);
    const miss=dice(face);miss.t.y+=80;miss.step(120);
    assert.equal(miss.hits.length,0);
    assert.equal(miss.roots.length,1);
  }
});

test('311 dice • each speciality changes the corresponding real cast, wall and rhythm',()=>{
  const wide=dice(1,{3:'a'});wide.t.x=202;release(wide);
  assert.equal(wide.hits.length,3);
  const narrow=dice(1);narrow.t.x=202;release(narrow);
  assert.equal(narrow.hits.length,0);
  assert.equal(die(dice(1,{6:'a'})).ready,159);
  near(release(dice(1,{9:'a'})).hits[2].push,10);
  const rhythm=dice(1,{12:'a'});rhythm.step(46);
  assert.equal(die(rhythm).ready,166);rhythm.step(49);assert.equal(die(rhythm).ready,157);
  near(release(dice(2,{15:'a'})).roots[0].spent,52*1.08);
  near(release(dice(2,{18:'a'},'a')).roots[0].spent,52*1.10);
  near(release(dice(3,{3:'b'})).hits[0].push,43);
  const rebound=release(dice(3,{6:'b'}));
  for(let i=0;i<2;i++)dice311(rebound,'enemy-wall',wall);
  assert.deepEqual(rebound.kicks.map(k=>k.impulse),[4]);
  near(release(dice(3,{9:'b'})).hits[0].ny,Math.sin(Math.PI/36));
  near(release(dice(4,{12:'b'})).hits[0].amount,49*1.06);
  near(release(dice(4,{15:'b'})).hits[0].push,47);
  near(release(dice(4,{18:'b'},'a')).hits[0].push,47);
  near(release(dice(5,{3:'c'})).hits[0].amount,68*1.06);
  assert.equal(diceSnapshot(dice(6,{6:'c'}).b).releaseAt,44);
  near(release(dice(5,{9:'c'})).hits[0].amount,68*1.07);
  const edge=dice(5,{9:'c'});edge.t.y+=23;
  near(release(edge).hits[0].amount,68);
  near(release(dice(5,{12:'c'})).hits[0].amount,68*1.08);
  near(release(dice(5,{15:'c'})).hits[0].push,30);
  near(release(dice(6,{18:'c'},'a')).hits[0].amount,68*1.10);
  for(const k of 'abc'){
    const face={a:1,b:3,c:5}[k],base=release(dice(face)),noZone=release(dice(face,one(18,k)));
    near(noZone.roots[0].spent,base.roots[0].spent);near(noZone.hits[0].push,base.hits[0].push);
    const off=die(dice(face,one(3,k==='a'?'c':'a')));
    assert.equal(off.ready,165);
  }
});

test('311 dice • no reroll, charge used once, two domain effects expire correctly',()=>{
  const c=dice(5,{},'a',null,[0]);c.step(166);
  assert.equal(diceSnapshot(c.b).face,5);assert.equal(die(c).stats.held,1);
  c.step(304);assert.equal(diceSnapshot(c.b).face,1);
  c.s.zone=null;c.step(305);assert.equal(die(c).lock,null);
  for(const z of 'ab')for(const u of 'abc'){
    const c=dice(1,{},z,u,[.30,.9]);
    const snapshot=diceSnapshot(c.b);
    const k='abc'.indexOf(u);
    assert.equal(snapshot.face,2*k+1);
    if(z==='b'){
      assert.ok(snapshot.second);
      assert.notEqual(Math.floor((snapshot.second-1)/2),k);
    }
    release(c);assert.equal(c.ult,undefined);
    if(z==='a')near(c.roots[0].spent,[52,49,68][k]*1.18);
    else assert.ok(c.roots[0].spent<=68*1.18);
    c.s.zone=null;c.step(166);
    assert.equal(die(c).stats.forced,1);assert.equal(die(c).stats.rolls.reduce((a,b)=>a+b),1);
  }
});

test('311 server • real physical events, bounded attack ledgers, playback, same seed',()=>{
  for(const [classId,prefix] of [['sig_bomb_reborn','bomb311-'],['sig_current','current311-'],['sig_dice','dice311-']]){
    const execute=()=>{
      const builds=[{...signaturePreset(classId,19,'abcabcb','a',3,'b'),id:'one'},
        {...signaturePreset('sig_pure_basic',19,'abc','a',2),id:'two'}];
      const a=createArena(builds,{seed:3112026,id:'fixture',mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
      const [b,t]=a.balls;
      Object.assign(b,{x:a.width/2-b.r,y:a.height/2,vx:170,vy:0});
      Object.assign(t,{x:a.width/2+t.r,y:a.height/2,vx:-170,vy:0});
      const raw=[],events=[],frames=[];
      a.traceContactDamage=h=>{
        assert.ok(h.used<=h.limit+1e-8);
        assert.ok(h.skillSpent<=h.skillAllocated+1e-8);
        if(h.kind.startsWith(prefix))raw.push(h.rawBeforeModifiers);
      };
      while(!a.done){
        stepArena(a);
        events.push(...a.tickEvents);
        if(a.tick%6===0||a.done)frames.push(arenaSnapshot(a));
      }
      assert.ok(raw.some(v=>v>0),classId);
      assert.ok(events.some(e=>e.type==='hit'&&e.kind.startsWith(prefix)&&e.damage>0));
      assert.ok(frames.some(f=>f.balls[0].six));
      assert.ok(!a.eventOverflow&&a.tick<=2400);
      return JSON.stringify({events,frames,outcome:a.outcome});
    };
    assert.ok(execute()===execute(),classId);
  }
});

test('311 physical barrier • no back-face damage through a solid wall, preview passes',()=>{
  const wall={x:88,y:122,tx:0,ty:1,length:68,active:true,thickness:8,remainingDurability:2};
  const river=current();
  river.a.mason311=[wall];river.step(36);
  assert.ok(Math.cos(wave(river).streams[0].angle)<0);
  river.step(150);assert.equal(river.hits.length,0);
  const shock=dice(3);
  shock.a.mason311=[wall];
  release(shock);assert.equal(shock.hits.length,0);
  const preview=dice(3);
  preview.a.mason311=[{...wall,active:false}];
  release(preview);assert.equal(preview.hits.length,1);
});
