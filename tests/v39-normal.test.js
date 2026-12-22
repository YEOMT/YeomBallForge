import test from 'node:test';
import assert from 'node:assert/strict';
import {stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {contactArena} from './archived-contact-fixture.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {normalObjects39} from '../packages/sim/signature-normal39.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' ≠ '+y);
const build=(id,name,pattern='abc',domain='a')=>[id,'sig_'+name,19,pattern,domain];

// Real server context, contact and wall hooks. Remove unrelated passives to
// isolate a single card even when earlier tiers have different directions.
function fixture(name,picks={},domain,ult,level=20){
  const a=contactArena([['me','sig_'+name,level-1,'abcabc'+(ult||'a'),domain||'a'],build('them','brawler')],{seed:'normal39'});
  const b=a.index.get('me'),t=a.index.get('them'),c=b.sig.adapter;
  const s=b.sig.state;
  // Isolate the individual card coefficients at 1D. The separate growth
  // fixtures exercise the real level curve with normal server presets.
  c.skillUnit=c.D;
  b.sig.public.augmentPicks=picks;
  if(domain)b.sig.zone={left:0,right:244,rightClosed:true,bottom:244};
  b.sig.charged=!!ult;
  Object.assign(b,{x:100,px:100,y:100,py:100,vx:-100,vy:0});
  Object.assign(t,{x:134,px:134,y:100,py:100,vx:100,vy:0});
  a.tick=200;
  let n=0;
  function contact(j=1){
    const e={nx:1,ny:0,x:117,y:100,J_actual:c.J*j,J_ref:c.J,contactEpisodeId:'episode'+n,
      rootAttackId:'r'+n++,body:{kind:'body',power:1},incoming:{kind:'body',power:1}};
    dispatch(b,'contact',e);
    return e;
  }
  function wall(){
    dispatch(b,'wall',{nx:-1,ny:0,x:0,y:100,incomingX:-150,incomingY:60,speed:172});
  }
  function run(phase){dispatch(b,phase);}
  function acknowledge(h){dispatch(b,'hit',{h,amount:h.power*b.atk});}
  return {a,b,t,c,s,contact,wall,run,acknowledge};
}

function punch(picks,domain,ult){
  // Exercise non-transcendent cards before the Lv.20 paid-hit ramp.
  const f=fixture('brawler',picks,domain,ult,ult?20:18);
  f.contact();
  return f;
}
function combo(f,dist=34){
  const {a,t,run,acknowledge}=f;
  let observed=0;
  for(let i=0;i<=6;i++,a.tick++){
    if(i)t.x=100+dist;
    run('step');
    if(a.pending.length>observed)acknowledge(a.pending[observed++]);
  }
  const hits=a.pending;
  return {hits,total:hits.reduce((sum,h)=>sum+h.power,0),last:hits.at(-1)};
}
test('sig_brawler:2:base',()=>{
  const f=punch();
  assert.equal(f.s.ready-f.a.tick,168);
  const {hits,total,last}=combo(f);
  assert.deepEqual(hits.map(h=>h.comboIndex),[1,2,3,4]);
  near(total,.52*.89);near(last.push,.3*f.c.J);
  assert.equal(new Set(hits.map(h=>h.attackId)).size,1);
  const escape=combo(punch(),95);
  assert.equal(escape.hits.length,1);
  near(escape.total,.13*.89);near(escape.last.push,0);
});
test('sig_brawler:3:a',()=>{
  const clean=punch({3:'a'}),miss=punch({3:'a'});
  assert.equal(combo(clean).hits.length,5);combo(miss,95);
  assert.equal(clean.s.ready+9,miss.s.ready);
});
test('sig_brawler:3:b',()=>near(combo(punch({3:'b'})).total,.52*.89*1.06));
test('sig_brawler:3:c',()=>near(punch({3:'c'}).b.vx,-92));
test('sig_brawler:6:a',()=>assert.equal(punch({6:'a'}).s.ready,359));
test('sig_brawler:6:b',()=>near(combo(punch({6:'b'})).last.power,.52*.89*.33));
test('sig_brawler:6:c',()=>{
  assert.equal(combo(punch(),78).hits.length,1);
  assert.equal(combo(punch({6:'c'}),78).hits.length,4);
});
test('sig_brawler:9:a',()=>{const f=punch({9:'a'});combo(f,90);assert.equal(f.s.ready,359);});
test('sig_brawler:9:b',()=>{const f=punch({9:'b'});near(combo(f).last.push,.38*f.c.J);});
test('sig_brawler:9:c',()=>{
  const f=punch({9:'c'});f.wall();near(f.b.vx,-103.6);f.wall();near(f.b.vx,-103.6);
});
test('sig_brawler:12:a',()=>{
  assert.equal(combo(punch({12:'a'})).hits.length,5);
  const f=punch({3:'a',12:'a'},'a');
  assert.equal(combo(f).hits.length,6);assert.equal(f.s.ready,353);
});
test('sig_brawler:12:b',()=>near(combo(punch({12:'b'})).total,.52*.89*1.08));
test('sig_brawler:12:c',()=>assert.equal(combo(punch({12:'c'}),78).hits.length,4));
test('sig_brawler:15:a',()=>{
  const f=punch({15:'a'});combo(f);assert.equal(f.s.ready,353);
  const missed=punch({15:'a'});combo(missed,99);assert.equal(missed.s.ready,368);
});
test('sig_brawler:15:b',()=>near(combo(punch({15:'b'})).last.power,.52*.89*.33));
test('sig_brawler:15:c',()=>near(punch({15:'c'}).b.vx,-94));
test('sig_brawler:16:a',()=>{
  const {hits,total}=combo(punch({},'a'));
  assert.equal(hits.length,6);near(total,.52*(.89+.12));
});
test('sig_brawler:16:b',()=>{
  const f=punch({},'b');const {last}=combo(f);
  near(last.power,.52*.89*.55);near(last.push,.5*f.c.J);
});
test('sig_brawler:18:a',()=>{
  const f=punch({18:'a'},'a');combo(f);assert.equal(f.s.ready,350);
  const off=punch({18:'a'});combo(off);assert.equal(off.s.ready,368);
});
test('sig_brawler:18:b',()=>{
  const f=punch({18:'b'},'b');const {last}=combo(f);
  near(last.power,.52*.55*(.89+.08));near(last.push,.58*f.c.J);
});
test('sig_brawler:18:c',()=>{
  const f=punch({18:'c'},'b');near(f.b.vx,-94);assert.equal(combo(f,79).hits.length,4);
});
test('sig_brawler:20:a',()=>{
  const f=punch({},null,'a');const {hits,total}=combo(f);
  assert.equal(hits.length,6);near(total,.52*.94*1.18*1.06*1.20);assert.equal(f.c.ult,undefined);
});
test('sig_brawler:20:b',()=>{
  const f=punch({},'b','b'),{last}=combo(f);
  near(last.power,.52*.94*.7*1.23*1.35*1.20/(.3*1.1+.7*1.35));near(last.push,.8*1.15*f.c.J);
});
test('sig_brawler:20:c',()=>{
  const f=punch({},null,'c');near(f.b.vx,-88);near(combo(f,82).total,.52*.94*1.08*1.15*(1+1.1+1.2+1.35)/4);
});

function charge(picks,domain,ult,q=1){
  const level=ult?20:Math.max(domain?16:2,...Object.keys(picks??{}).map(Number));
  const f=fixture('taichi',picks,domain,ult,level);
  f.capture=f.contact(q);
  return f;
}
function counter(f){
  f.a.tick++;f.contact();
  return f.a.pending[0];
}
test('sig_taichi:2:base',()=>{
  const f=charge({},null,null,0);
  assert.equal(f.s.stored,undefined);f.wall();assert.equal(f.s.stored,undefined);
  f.contact(.4);near(f.s.stored.q,.4);assert.equal(f.a.pending.length,0);
  near(counter(f).power,.6*.4);assert.equal(f.s.stored,null);
  f.contact();f.contact();assert.equal(f.a.pending.length,1);
});
test('sig_taichi:3:a',()=>near(charge({3:'a'}).b.vx,-92));
test('sig_taichi:3:b',()=>near(counter(charge({3:'b'})).power,.6*1.06));
test('sig_taichi:3:c',()=>assert.equal(charge({3:'c'}).s.stored.until,596));
test('sig_taichi:6:a',()=>near(counter(charge({6:'a'})).nx,Math.cos(23*Math.PI/180)));
test('sig_taichi:6:b',()=>{const f=charge({6:'b'});counter(f);assert.equal(f.s.ready,369);});
test('sig_taichi:6:c',()=>{
  const f=charge({6:'c'});f.wall();f.wall();assert.equal(f.s.stored.until,584);
});
test('sig_taichi:9:a',()=>near(charge({9:'a'}).capture.incoming.power,.95));
test('sig_taichi:9:b',()=>near(charge({9:'b'},null,null,.5).s.stored.q,.6));
test('sig_taichi:9:c',()=>{
  const f=charge({9:'c'});f.b.vx=100;f.wall();f.wall();
  near(f.b.vx,100*Math.cos(4*Math.PI/180));
});
test('sig_taichi:12:a',()=>{const f=charge({12:'a'});counter(f);near(f.b.vx,-92);});
test('sig_taichi:12:b',()=>near(counter(charge({12:'b'})).power,.6*1.08));
test('sig_taichi:12:c',()=>{
  const f=charge({12:'c'});f.acknowledge(counter(f));near(f.b.kx,-.08*f.c.J);
});
test('sig_taichi:15:a',()=>near(counter(charge({15:'a'})).nx,Math.cos(23*Math.PI/180)));
test('sig_taichi:15:b',()=>{
  near(counter(charge({15:'b'})).power,.6*1.08);
  near(counter(charge({15:'b'},null,null,.5)).power,.3);
});
test('sig_taichi:15:c',()=>assert.equal(charge({15:'c'}).s.stored.until,596));
test('sig_taichi:16:a',()=>{
  const h=counter(charge({},'a'));near(h.nx,Math.cos(Math.PI/6));near(h.power,.6*1.05);
});
test('sig_taichi:16:b',()=>{
  const f=charge({},'b');assert.equal(f.s.stored.until,530);
  const h=counter(f);near(h.nx,1);near(h.power,.6*1.12);near(h.push,.8*f.c.J);
});
test('sig_taichi:18:a',()=>near(charge({18:'a'},'a').b.vx,-92));
test('sig_taichi:18:b',()=>near(counter(charge({18:'b'},'a')).power,.6*1.15));
test('sig_taichi:18:c',()=>{
  const f=charge({18:'c'},'a');assert.equal(f.s.stored.until,608);
  f.b.sig.zone=null;f.run('before');assert.equal(f.s.stored.until,560);
});
test('sig_taichi:20:a',()=>{
  const f=charge({},null,'a'),h=counter(f);
  near(h.nx,Math.cos(35*Math.PI/180));near(f.b.vx,-80);near(h.power,.66*1.1*1.13);
});
test('sig_taichi:20:b',()=>{
  const f=charge({},null,'b',.5);near(counter(f).power,.33*1.1*1.08);
});
test('sig_taichi:20:c',()=>{
  const f=charge({},null,'c');assert.equal(f.a.pending.length,0);near(f.s.stored.q,1);const full=counter(f);near(full.power,.66*1.24);near(full.push,.62*f.c.J);
  const g=charge({},null,'c',.5);
  const half=counter(g);near(half.power,.66*.5*1.24);near(half.push,.31*g.c.J);
});

function ride(picks,domain,ult){
  const level=ult?20:Math.max(domain?16:2,...Object.keys(picks??{}).map(Number));
  const f=fixture('rail',picks,domain,ult,level);
  f.wall();
  return f;
}
function launch(f){
  f.a.tick=f.s.rail39.until;f.run('motor');
  return f;
}
function ram(f){
  launch(f);f.contact();return f.a.pending[0];
}
function speed(o){return Math.hypot(o.vx,o.vy);}
function flight(f){return f.s.rail39.until-f.a.tick;}
test('sig_rail:2:base',()=>{
  const f=ride();
  assert.equal(flight(f),25);
  const h=ram(f);
  near(h.power,.6);near(h.push,.35*f.c.J);near(speed(f.b),172*1.2);
  f.contact();assert.equal(f.a.pending.length,1);
  f.wall();assert.equal(f.s.rail39,null);
  const g=ride();g.t.x=10;g.t.y=200;launch(g);
  near(g.b.vx,f.b.vx);near(g.b.vy,f.b.vy);
});
test('sig_rail:3:a',()=>near(speed(launch(ride({3:'a'})).b),172*1.24));
test('sig_rail:3:b',()=>near(ram(ride({3:'b'})).power,.6*1.06));
test('sig_rail:3:c',()=>assert.equal(flight(ride({3:'c'})),23));
test('sig_rail:6:a',()=>assert.equal(flight(launch(ride({6:'a'}))),90));
test('sig_rail:6:b',()=>{const f=ride({6:'b'});near(ram(f).push,.41*f.c.J);});
test('sig_rail:6:c',()=>near(launch(ride({6:'c'})).b.vx,172*1.2*Math.SQRT1_2));
test('sig_rail:9:a',()=>assert.equal(ride({9:'a'}).s.ready,386));
test('sig_rail:9:b',()=>{
  const f=launch(ride({9:'b'}));f.b.vx=-100;f.contact();near(f.b.vx,-92);
});
test('sig_rail:9:c',()=>{
  const f=launch(ride({9:'c'}));f.a.tick+=84;f.run('before');f.run('before');
  assert.equal(f.s.ready,386);assert.equal(f.s.rail39,null);
});
test('sig_rail:12:a',()=>near(speed(launch(ride({12:'a'})).b),172*1.24));
test('sig_rail:12:b',()=>near(ram(ride({12:'b'})).power,.6*1.08));
test('sig_rail:12:c',()=>near(launch(ride({12:'c'})).b.vx,172*1.2*Math.SQRT1_2));
test('sig_rail:15:a',()=>assert.equal(flight(launch(ride({15:'a'}))),90));
test('sig_rail:15:b',()=>{const f=ride({15:'b'});near(ram(f).push,.43*f.c.J);});
test('sig_rail:15:c',()=>{
  // Test the Lv.15 brace before Lv.20 slide armor supersedes the push.
  const f=fixture('rail',{15:'c'},null,null,15);
  f.wall();
  f.t.x=f.t.px=200;
  f.b.sig.adapter.hit(f.c.root(10),'test-recoil',10,{source:f.t,target:f.b,push:100,nx:-1,ny:0});
  stepArena(f.a);
  const hit=f.a.tickEvents.find(e=>e.kind==='test-recoil');
  near(hit.impulse,90);assert.ok(hit.damage>0);
});
test('sig_rail:16:a',()=>{
  const f=ride({},'a');assert.equal(flight(f),20);launch(f);
  near(speed(f.b),172*1.28);assert.equal(flight(f),78);
});
test('sig_rail:16:b',()=>{
  const f=ride({},'b');assert.equal(flight(f),29);
  f.wall();assert.ok(f.s.rail39.turned);
  f.wall();assert.equal(f.s.rail39.sliding,true);launch(f);assert.equal(f.s.rail39.sliding,false);
  assert.equal(f.a.events.filter(e=>e.kind==='rail-launch').length,1);
});
test('sig_rail:18:a',()=>near(speed(launch(ride({18:'a'},'b')).b),172*1.25));
test('sig_rail:18:b',()=>{
  near(ram(ride({18:'b'},'b')).power,.66);
  const f=ride({18:'b'},'b');f.b.sig.zone=null;near(ram(f).power,.60);
});
test('sig_rail:18:c',()=>{
  const f=launch(ride({18:'c'},'b'));f.wall();f.wall();assert.equal(f.s.ready,386);
});
test('sig_rail:20:a',()=>{
  const f=launch(ride({},null,'a'));assert.equal(flight(f),124);
  near(speed(f.b),172*1.28);f.contact();near(f.a.pending[0].power,.69*1.10*1.13);
});
test('sig_rail:20:b',()=>{
  const f=ride({},null,'b'),h=ram(f);near(h.power,.69*1.2*1.06);near(h.push,.55*f.c.J);
});
test('sig_rail:20:c',()=>{
  const f=launch(ride({},null,'c'));f.wall();assert.equal(flight(f),117);
  f.contact();near(f.a.pending[0].power,.69*1.08*1.15);
  const g=launch(ride({},null,'c'));g.wall();g.wall();g.wall();assert.equal(g.s.rail39,null);
});

function plant(picks,domain,ult){
  const f=fixture('bomb',picks,domain,ult);
  f.contact();f.o=f.s.bombs39[0];
  return f;
}
// Place the rolling bomb outside the touching radii but inside blast range.
function blast(f){
  const {a,o,t,b}=f;
  Object.assign(o,{x:170,y:100,vx:0,vy:0});
  t.x=t.px=o.currentOwnerId===t.id?50:135;
  b.x=b.px=o.currentOwnerId===t.id?135:50;
  a.tick=o.fuseEndTick;
  f.run('step');
  return a.pending[0];
}
function bank(f){
  Object.assign(f.o,{x:f.o.r+.1,y:30,vx:-100,vy:0});
  f.a.tick++;f.run('step');return f.o;
}
// Force a fresh closing collision without any direct ownership mutation.
function bat(f,ball=f.t){
  const {b,t,o,a}=f;
  const other=ball===b?t:b;
  other.x=other.px=20;
  ball.x=ball.px=130;ball.vx=0;
  Object.assign(o,{x:130-ball.r-o.r-.1,y:100,vx:100,vy:0});
  a.tick+=10;f.run('step');
  return o;
}
test('sig_bomb:2:base',()=>{
  const f=plant(),{o,a,b,t}=f;
  const {frozenPower,fuseEndTick,group}=o;
  near(frozenPower,.7*f.c.D);near(o.r,.45*17);
  assert.equal(fuseEndTick,251);assert.equal(f.s.ready,344);
  f.contact();assert.equal(f.s.bombs39.length,1);
  bat(f);assert.equal(o.currentOwnerId,t.id);assert.equal(o.originalCreatorId,b.id);
  const view=normalObjects39(b)[0];
  assert.equal(view.ownerId,t.id);assert.equal(view.creatorId,b.id);
  t.atk*=5;
  const h=blast(f);
  assert.equal(h.source,t);assert.equal(h.target,b);
  near(h.power*t.atk,frozenPower);assert.equal(h.attackId,group.root.id);
  assert.equal(h.frozenElement,b.element);assert.equal(o.fuseEndTick,fuseEndTick);
  f.run('step');assert.equal(a.pending.length,1);
  assert.equal(a.events.filter(e=>e.kind==='bomb-explode').length,1);
});
test('sig_bomb:3:a',()=>assert.equal(plant({3:'a'}).o.fuseEndTick,246));
test('sig_bomb:3:b',()=>near(blast(plant({3:'b'})).power,.7*1.06));
test('sig_bomb:3:c',()=>near(bank(plant({3:'c'})).vx,99));
test('sig_bomb:6:a',()=>assert.equal(plant({6:'a'}).s.ready,329));
test('sig_bomb:6:b',()=>near(plant({6:'b'}).o.blast,2.75*17));
test('sig_bomb:6:c',()=>near(speed(plant({6:'c'}).o),172*1.08));
test('sig_bomb:9:a',()=>{
  const f=plant({9:'a'});bat(f);bat(f,f.b);assert.equal(f.o.fuseEndTick,246);
  const g=plant({9:'a'});g.a.tick=245;bat(g);assert.equal(g.o.fuseEndTick,251);
});
test('sig_bomb:9:b',()=>{const f=plant({9:'b'});near(blast(f).push,.44*f.c.J);});
test('sig_bomb:9:c',()=>{
  const f=plant({9:'c'});near(Math.abs(bank(f).vy),94*Math.sin(Math.PI/30));
  near(bank(f).vy,0);
});
test('sig_bomb:12:a',()=>assert.equal(plant({12:'a'}).o.fuseEndTick,246));
test('sig_bomb:12:b',()=>near(blast(plant({12:'b'})).power,.7*1.08));
test('sig_bomb:12:c',()=>{
  const f=plant({12:'c'});bat(f);near(bat(f,f.b).vx,-98);
});
test('sig_bomb:15:a',()=>assert.equal(plant({15:'a'}).s.ready,329));
test('sig_bomb:15:b',()=>{const f=plant({15:'b'});near(blast(f).push,.44*f.c.J);});
test('sig_bomb:15:c',()=>{
  const f=plant({15:'c'});bat(f);bat(f,f.b);near(blast(f).power,.7*1.08);
  near(blast(plant({15:'c'})).power,.7);
});
test('sig_bomb:16:a',()=>{
  const f=plant({},'a');bat(f);assert.equal(f.o.fuseEndTick,221);
  assert.equal(f.o.currentOwnerId,f.t.id);
});
test('sig_bomb:16:b',()=>{
  const f=plant({},'b'),[x,y]=f.s.bombs39;
  assert.equal(x.group.root,y.group.root);
  near(x.frozenPower+y.frozenPower,.7*f.c.D);
  assert.equal(y.fuseEndTick-x.fuseEndTick,9);
  near(x.r,.35*17);near(x.blast,2.48*17);near(x.vy,-y.vy);
});
test('sig_bomb:18:a',()=>assert.equal(plant({18:'a'},'a').o.fuseEndTick,246));
test('sig_bomb:18:b',()=>{
  near(blast(plant({18:'b'},'a')).power,.7*1.10);
  const f=plant({18:'b'},'a');f.b.sig.zone=null;
  near(blast(f).power,.7);
});
test('sig_bomb:18:c',()=>{
  const f=plant({18:'c'},'a');near(speed(f.o),172*1.10);near(bat(f).vx,-98);
});
test('sig_bomb:20:a',()=>{
  const f=plant({},null,'a');assert.equal(f.o.fuseEndTick,242);near(blast(f).power,.7*1.12);
});
test('sig_bomb:20:b',()=>{
  const f=plant({},null,'b');near(f.o.blast,2.45*17);
  const h=blast(f);near(h.power,.7*1.22);near(h.push,.56*f.c.J);
});
test('sig_bomb:20:c',()=>{
  const f=plant({},null,'c');near(bat(f).vx,-80*1.12);
  near(bat(f,f.b).vx,-80);near(blast(f).power,.7*1.15);
});

test('v39 normal hooks enforce the shared projectile cap and expire reservations',()=>{
  const f=fixture('bomb',{},'b','b');
  f.a.objects.push(...Array.from({length:5},()=>({owner:f.b})));
  f.contact();
  assert.equal(f.s.bombs39,undefined);assert.equal(f.c.ult,'b');
  f.a.objects.pop();f.contact();
  assert.equal(f.s.bombs39.length,2);assert.equal(f.c.ult,undefined);
  assert.equal(f.c.room(),false);f.run('end');
  assert.equal(normalObjects39(f.b).length,0);
  const g=punch();g.t.teleportedAt=g.a.tick;g.run('step');
  assert.equal(g.s.punch39,null);assert.equal(g.a.pending.length,0);
  const h=ride();h.b.flinchUntil=h.a.tick+1;h.run('before');assert.equal(h.s.rail39,null);
  const i=charge();i.a.tick=i.s.stored.until;i.run('before');assert.equal(i.s.stored,null);
});

test('v39 body solver separates contact episodes and stops future attacks on KO',()=>{
  const f=fixture('taichi');f.b.vx=172;f.t.vx=-172;
  stepArena(f.a);
  assert.equal(f.a.expansion.serial,1);near(f.s.stored.q,1);
  f.b.vx=172;f.t.vx=-172;
  stepArena(f.a);
  assert.equal(f.a.expansion.serial,1);near(f.s.stored.q,1);
  const g=fixture('bomb');
  g.b.vx=425;g.t.vx=-425;g.t.hp=.5;stepArena(g.a);
  assert.ok(g.a.done);
  assert.equal(g.a.tickEvents.filter(e=>e.kind==='bomb-spawn').length,1);
  assert.equal(normalObjects39(g.b).length,0);
  assert.equal(g.t.sig.state.punch39,null);
  const count=g.a.events.length;stepArena(g.a);assert.equal(g.a.events.length,count);
});

test('v39 axis and corner impacts launch one locked rail at the velocity cap',()=>{
  for(const corner of [false,true]){
    const f=fixture('rail');
    Object.assign(f.b,{x:18,y:corner?18:100,vx:corner?-300:-425,vy:corner?-300:0});
    f.t.x=200;f.t.y=175;
    for(let i=0;i<33;i++){
      stepArena(f.a);
      assert.ok(f.b.x>=17&&f.b.y>=17&&f.b.x<=227&&f.b.y<=227);
      assert.ok(speed(f.b)<=425+1e-6);
    }
    assert.equal(f.a.events.filter(e=>e.kind==='rail-launch').length,1);
  }
});

test('v39 mixed trajectories are replayable and only actual hits spend damage',()=>{
  function simulate(){
    const a=contactArena([build('P','brawler','acbacbc','b'),build('Q','bomb','cccabca','b')],
      {id:'fixed',seed:'v39-test'});
    const history=[];
    while(!a.done){
      stepArena(a);
      if(a.tick%30===0||a.done)history.push(JSON.stringify(arenaSnapshot(a)));
      for(const e of a.tickEvents){
        if(e.kind==='bomb-spawn'||e.kind==='brawler-start')assert.equal(e.damage,0);
        if(e.kind==='brawler-fist'&&!e.final)assert.equal(e.impulse,0);
        if(e.kind==='bomb-blast')assert.notEqual(e.sourceId,e.targetId);
      }
    }
    return history;
  }
  assert.deepEqual(simulate(),simulate());
});
