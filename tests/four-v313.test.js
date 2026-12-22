import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
import {defendFour} from '../packages/sim/four313.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {shieldContact,guardRay,absorbShadow} from '../packages/sim/shadow313.js';
import {reboundPower} from '../packages/sim/rebound313.js';

const ids=['sig_twin_shadow','sig_daldong','sig_shooter','sig_rebound'];
const [shadow,pantry,scope,heat]=ids;
const approx=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);
function duel(job,lane='a',area='a',ult='a',enemy='sig_pure_basic'){
  const builds=[job,enemy].map((id,i)=>({...signaturePreset(id,19,lane.repeat(6)+ult,area,3,'b'),
    id:'p'+i,name:'P'+i}));
  const a=createArena(builds,{id:'v313',seed:313,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  return a.balls[0].sig.adapter;
}
function zone(c){
  c.s.zone={left:0,right:c.a.width,bottom:c.a.height,rightClosed:true};c.s.until=2000;
}
function contact(c){
  const e={body:{},rootAttackId:'episode-'+c.tick,J_actual:20,nx:1,ny:0};
  dispatch(c.b,'contact',e);
  assert.equal(e.body.signatureRoot.limit,e.body.signatureLimit);
  return e.body.signatureLimit;
}
function cross(b,x,y,px=x){
  Object.assign(b,{x,y,px,py:y});
}

test('the 92 contracts are unique server choices with matching IDs, owners, levels and titles',()=>{
  const csv=readFileSync(new URL('../spec/data/abilities-v313.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1);
  const all=[...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS].filter(c=>ids.includes(c.classId));
  assert.equal(all.length,92);assert.equal(csv.length,92);
  const index=new Map(all.map(c=>[c.id,c]));
  for(const row of csv){
    const [id,job,,lv,dir,name]=row.split(',');
    const c=index.get(id);
    assert.deepEqual([c.classId,c.level,c.direction,c.name],[job,+lv,dir,name]);
    index.delete(id);
  }
  assert.equal(index.size,0);
});

for(const id of ids)for(const area of 'ab')for(const ult of 'abc'){
  const run=()=>{
    const c=duel(id,ult,area,ult,ids[(ids.indexOf(id)+1)%4]),a=c.a;
    for(const lv of [3,6,9,12,15,18,20])assert.equal(c.p(lv),ult);
    assert.equal(c.s.public.awakeningPick,area);
    const hash=createHash('sha256');
    while(!a.done){
      stepArena(a);
      if(a.tick%6===0||a.done){
        const frame=arenaSnapshot(a);
        assert.ok(frame.balls.every(b=>b.four&&Number.isFinite(b.hp+b.x+b.y)));
        hash.update(JSON.stringify(frame));
      }
      hash.update(JSON.stringify(a.tickEvents));
      assert.ok(a.tick<=2400);
    }
    return [hash.digest('hex'),a.outcome];
  };
  test('Lv.23 replay · '+id+' '+area+ult,()=>assert.deepEqual(run(),run()));
}

test('shadow · proxy TOI, root deduplication, durability, discounts and finite budget',()=>{
  const c=duel(shadow),d=c.s.state.shadow,{b,t,a}=c;
  approx(d.r,b.r*.85*1.05);approx(d.max,b.initialMaxHp*.34);
  approx(d.budget,b.initialMaxHp*.66);
  assert.equal(a.balls.length,2);
  cross(b,210,150);cross(d,110,150);cross(t,160,150,40);
  zone(c);a.tick=2;
  shieldContact(c);assert.ok(d.saved>0);
  approx(d.max-d.life,d.saved*.7);
  const saved=d.saved;
  shieldContact(c);assert.equal(saved,d.saved);
  assert.equal(guardRay(b,350,150,30,150,1,4,'behind'),0);
  assert.equal(guardRay(b,10,150,300,150,1,4,'one'),4);
  assert.equal(guardRay(b,10,150,300,150,1,4,'one'),0);
  absorbShadow(c,1e6,'break');assert.equal(d.state,'broken');
  a.tick=d.until;dispatch(b,'before');
  assert.equal(d.state,'guard');
  const life=d.life;
  absorbShadow(c,1,'renew');approx(life-d.life,.65);
  d.budget=1;assert.equal(absorbShadow(c,10,'empty'),1);
  assert.equal(d.state,'echo');assert.equal(absorbShadow(c,1,'late'),0);
  assert.equal(b.hp,b.initialMaxHp);assert.equal(t.hp,t.initialMaxHp);
});

test('shadow · reform, return rate, first hit, repeat lock, echo and charge variants',()=>{
  const c=duel(shadow,'c','b','c'),d=c.s.state.shadow;
  assert.equal(d.lock,90);c.a.tick=1;absorbShadow(c,1e6,'break');assert.equal(d.until,373-36);
  c.a.tick=d.until;dispatch(c.b,'before');zone(c);
  cross(c.b,115,185);cross(d,115,80);d.heading=0;c.a.tick+=181;
  dispatch(c.b,'before');
  approx(d.heading,1.2*Math.PI/180);approx(Math.hypot(d.x-d.px,d.y-d.py),Math.min(425,c.b.cl.speed*.95*1.06)/60);
  c.s.charged=true;d.mergeAt=1;dispatch(c.b,'post');
  approx(d.bonus,.4);assert.equal(d.saved,0);
  const f=duel(shadow,'b','b','b'),e=f.s.state.shadow;
  zone(f);f.s.charged=true;f.a.tick=160;cross(e,f.b.x,f.b.y);
  shieldContact(f);dispatch(f.b,'post');
  assert.equal(e.until,160+120+30+36);approx(e.bonus,.31);
  const ratio=contact(f)/contact(f);approx(ratio,1.46/1.31);
  f.a.tick=e.until;dispatch(f.b,'before');assert.equal(e.lock,f.tick+36);
  f.a.tick=e.lock;cross(e,f.b.x,f.b.y);shieldContact(f);dispatch(f.b,'post');
  assert.equal(e.until,f.tick+90);assert.equal(e.first,false);
  const g=duel(shadow);g.a.tick=200;g.s.charged=true;g.s.state.shadow.mergeAt=0;
  dispatch(g.b,'post');assert.equal(g.s.state.shadow.until,416);approx(g.s.state.shadow.bonus,.35);
});

function collect(c,n){
  const d=c.s.state.pantry;
  cross(c.b,150,150);
  d.items.forEach((v,i)=>cross(v,i<n?150:300,150));
  dispatch(c.b,'post');
}
test('pantry · owner masks, multiple pickups, domain growth, no 15th damage or respawn',()=>{
  const c=duel(pantry,'a','a','a',pantry),d=c.s.state.pantry;
  assert.equal(d.items.length,14);
  assert.equal(new Set([...d.items,...c.t.sig.state.pantry.items].map(i=>i.x+'/'+i.y)).size,28);
  c.a.tick=1;zone(c);collect(c,14);
  assert.equal(d.count,14);assert.equal(d.mask,16383);assert.equal(d.completed,1);
  assert.equal(c.t.sig.state.pantry.count,0);
  c.a.tick=101;dispatch(c.b,'post');
  assert.equal(d.completed,1);assert.equal(d.items.length,0);
  assert.equal(c.t.hp,c.t.initialMaxHp);
  assert.equal(c.a.tickEvents.filter(e=>e.kind==='pantry-complete').length,1);
  c.s.charged=true;
  const unit=c.D*(1+14*.0295+.04+.68)*1.34;
  approx(contact(c),unit*((c.b.contactScale??1)+.05+.05+.35+.12));
  dispatch(c.b,'hit',{h:{reward317:'pantry'}});
  approx(contact(c),unit*((c.b.contactScale??1)+.05));
  assert.equal(duel(pantry).s.state.pantry.count,0);
});

test('pantry · actual movement to late ingredients, pickup reach, three portions, shields and impulse',()=>{
  const c=duel(pantry,'b','b','b'),d=c.s.state.pantry;
  c.a.tick=10;collect(c,10);dispatch(c.b,'before');approx(c.s.state.drive,1.05);
  c.a.tick=141;dispatch(c.b,'post');assert.equal(d.help==null,true);
  c.a.tick=142;dispatch(c.b,'post');
  assert.equal(d.help.from,160);
  c.a.tick=160;dispatch(c.b,'post');approx(d.items[0].x,300-45/60);
  assert.equal(d.count,10);
  zone(c);cross(d.items[0],c.b.x+c.b.r+14,150);dispatch(c.b,'post');
  assert.equal(d.count,11);
  collect(c,3);dispatch(c.b,'before');approx(c.s.state.drive,1.40);
  approx(c.b.cl.mass,c.b.baseCombat.mass*1.3);
  c.s.charged=true;const first=contact(c);
  approx(contact(c),first);approx(contact(c),first);approx(first-contact(c),.2*c.D*1.90*1.34);
  const f=duel(pantry,'c','a','c');zone(f);f.a.tick=4;collect(f,14);
  approx(f.b.cl.hpScale/c.b.cl.hpScale,1.05);approx(f.b.cl.kickFactor,.94);
  approx(defendFour(f.b,{},100),95-f.b.initialMaxHp*.025);
  const kicks=[];f.kick=(b,x,y,k)=>kicks.push(k);f.s.charged=true;
  approx(contact(f),1.984*f.D*1.34*((f.b.contactScale??1)+.2));
  approx(kicks[0],2);approx(kicks[1],21.6);
});

function install(c,charged=true){
  zone(c);c.a.tick=1;c.s.charged=charged;
  // Pin placement only. The real disc, entry and shot code stays in use.
  const seq=[.45,.5,.75,.5];
  c.a.random=()=>seq.shift()??.5;
  dispatch(c.b,'step');
  const d=c.s.state.scope,o=d.circles[0];
  cross(c.b,45,150);cross(c.t,335,150);o.x=175;o.y=150;
  return [d,o];
}
test('scope · preview, TOI vs teleport, late round, actual wall, ward and proxy occlusion',()=>{
  for(const block of ['wall','shadow','ward','none']){
    const c=duel(scope,'a','a','a',block==='ward'?'muhahan':shadow),[d,o]=install(c);
    const {a,t,b}=c;
    approx(o.r,21.6);approx(o.first,c.skillUnit*.54*1.19*1.18*1.35*1.16);
    const fired=[];c.hit=(...args)=>fired.push(args);
    if(block==='wall')a.mason311=[{x:73,y:150,tx:0,ty:1,ax:73,ay:90,bx:73,by:210,length:120,
      active:true,remainingDurability:2,thickness:10}];
    if(block==='ward')a.sig.objects.push({owner:t,follow:true,barrier:true,from:0,expires:900,r:130,hp:20,root:{id:"ward-root"}});
    else {
      cross(t.sig.state.shadow,82,block==='shadow'?150:50);
      shieldContact(t.sig.adapter);
    }
    cross(t,175,150);a.tick=o.from-1;dispatch(b,'step');assert.equal(d.trace,undefined);
    cross(t,232,150,118);a.tick=o.from+1;t.teleportedAt=a.tick;dispatch(b,'step');assert.equal(d.trace,undefined);
    a.tick=o.until-1;dispatch(b,'step');assert.equal(d.trace.blocked,block==='none'?null:block);
    assert.equal(fired.length,block==='none'?1:0);
    if(block!=='none')assert.ok(d.trace.endX<o.x-o.r);
    if(fired.length){approx(fired[0][2],o.first*1.06);approx(fired[0][3].push,c.J*.16);}
  }
});
test('scope · split budget, cross-scope single trigger, two misses, recovery and zone bonuses',()=>{
  const c=duel(scope,'b','b','b'),[d,o]=install(c);
  approx(o.r,Math.min(34,24*1.28*1.18));assert.equal(o.until-o.from,137);
  const shots=[];c.hit=(root,kind,amount)=>shots.push({root,amount});
  cross(c.t,175,150);c.a.tick=o.from;dispatch(c.b,'step');
  assert.equal(d.second,c.tick+10);c.a.tick+=10;dispatch(c.b,'step');
  assert.equal(shots.length,2);assert.equal(shots[0].root,shots[1].root);
  approx(shots[0].amount+shots[1].amount,c.skillUnit*.54*.92*1.5);
  const f=duel(scope,'c','a','c'),[u,v]=install(f);
  assert.equal(u.circles.length,2);assert.equal(v.from,19);
  f.a.tick=v.from;cross(f.t,175,150);dispatch(f.b,'step');
  assert.equal(u.circles.length,0);assert.equal(u.ready,f.tick+82);
  for(const cooldown of [80,72]){
    f.a.tick=u.ready;dispatch(f.b,'step');
    f.a.tick=u.circles[0].until;dispatch(f.b,'step');
    assert.equal(u.ready,f.tick+cooldown);
  }
  assert.equal(u.misses,0);
});
function walls(c,n){
  for(let i=0;i<n;i++){
    c.a.tick++;
    for(let axis=0;axis<2;axis++)dispatch(c.b,'wall',{x:0,y:0,speed:200});
  }
  dispatch(c.b,'before');
}
test('rebound · corner cap, real pre-spend heat, growth, mitigation, first wall and intangible proxy',()=>{
  const c=duel(heat,'a','a','a',shadow);
  walls(c,1);assert.equal(c.s.state.heat,1);
  walls(c,8);assert.equal(c.s.state.heat,6);assert.ok(!c.b.armor?.active);
  approx(c.s.state.drive,1.09+.065*6);approx(c.s.state.recovery,1.32);
  cross(c.b,130,150);cross(c.t,300,150);
  const proxy=c.t.sig.state.shadow;
  cross(proxy,130,150);proxy.state='echo';
  shieldContact(c.t.sig.adapter);assert.equal(c.s.state.heat,6);
  approx(contact(c),c.D*(c.b.contactScale??1)*(1+.396*1.18));assert.equal(c.s.state.heat,0);
  const f=duel(heat,'b','b','b');walls(f,6);
  approx(reboundPower(f),1.08+(.11+5*.1095*1.10)*1.18);
  const g=duel(heat,'c','b','c');walls(g,3);
  approx(g.b.cl.mass/c.b.cl.mass,1.06*1.05);approx(g.b.cl.hpScale/c.b.cl.hpScale,1.10);
  approx(defendFour(g.b,{kind:'body'},100),97);approx(defendFour(g.b,{kind:'spore311-dot'},100),100);
  contact(g);assert.equal(g.s.state.heat,0);
  walls(g,1);assert.equal(g.s.state.heat,2);
  walls(g,1);assert.equal(g.s.state.heat,3);
});
