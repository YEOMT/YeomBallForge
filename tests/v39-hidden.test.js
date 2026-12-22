import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena, stepArena, arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {applyHardControl} from '../packages/sim/hero-contracts.js';

const punch='sig_one_punch', balloon='sig_balloon', grip='sig_warlord';
const levels=[3,6,9,12,15,18,20];
function make(id,kind,lv=2,picks={},z='a') {
  const pattern=levels.map(l=>picks[l]??'c').join('');
  return {...signaturePreset(kind,lv-1,pattern,z),id,name:id};
}
function battle(kind, lv=2, picks={}, z='a', foe=make('foe','basic',1), seed='contact') {
  const a=createArena([make('owner',kind,lv,picks,z),foe],{id:'hidden',seed});
  for (const [i,b] of a.balls.entries()) {
    Object.assign(b,{x:100+34*i,y:120,vx:i?-88:88,vy:54,kx:0,ky:0});
  }
  // Use a passive target with the same health pool for full wall/KO
  // allocations. A Lv.1 victim now dies before the Lv.20 follow-up.
  if(foe.classId==='basic'){
    const [attacker,target]=a.balls;
    target.hp=target.maxHp=target.initialMaxHp=attacker.maxHp;
  }
  return a;
}
function advance(a,ticks=1) {
  for(let i=0;i<ticks;i++) stepArena(a);
}
const event=(a,kind,type='skill')=>a.events.find(e=>e.type===type && e.kind===kind && e.sourceId==='owner');
const near=(value,want,epsilon=1e-6)=>assert.ok(Math.abs(value-want)<=epsilon,value+' expected '+want);
function contact(kind,lv=2,picks={},z='a',foe) {
  const a=battle(kind,lv,picks,z,foe);
  a.tick=lv===20 ? 69 : lv>=16 ? 164 : 0;
  advance(a);
  const [b,t]=a.balls;
  const s=b.sig.state, J=b.sig.adapter.J, D=b.atk;
  const first=event(a,kind===punch ? 'punch-contact' : kind===balloon ? 'balloon-contact' : 'body','hit');
  return {a,b,t,s,J,D,first,delay:s.readyAt-a.tick,grip:a.sig.grip39};
}
function thrown(info) {
  const {a,grip}=info;
  advance(a,grip.duration);
  return event(a,'grab-release','hit');
}

// Each assertion uses a real solver contact in a build with the other tiers set
// to C, so A and B cannot depend on matching lower-tier picks. Damage checks
// allow for the public event feed's one-decimal rounding.
// Expected card contributions are in original units. Level bonuses do not scale H0.
const band=({b})=>b.classId===punch?(b.level===19?1.22:(b.level>=15?1.05:1)*.90):
  b.classId===balloon?(b.level===19?.575/.50:1)*(b.level>=15&&b.level<19?.91:.95):
  b.level===19?1.062/.90:1;
function grabScale(i){
  // Lv.20 A/C now cross the existing smooth 8D knee, shared by both halves.
  const amount=i.grip.budget*(i.b.sig.focus==='c'?1.08:1)+i.grip.extra,unit=i.b.sig.adapter.D;
  const excess=amount/unit-8;
  return excess>0?(8+.35*excess/(.35+excess))*unit/amount:1;
}
const strike=(i,scale)=>near(i.first.damage,i.D+i.b.sig.adapter.skillUnit*scale*band(i),.051);
const punchForce=(i,bonus)=>near((i.first.impulse+i.first.J_actual)/i.J,2.16+bonus);
const force=(i,weight)=>near(i.first.impulse/i.J,weight);
const recoil=i=>Math.hypot(i.b.kx,i.b.ky)*i.b.cl.mass/i.J;
const recovery=(i,delay)=>assert.equal(i.delay,delay);
const time=(i,window)=>near(i.s.rider.until-i.a.tick,window);
const grabTime=(i,ticks)=>assert.equal(thrown(i).tick-event(i.a,'grab-start').tick,ticks);
const toss=(i,fraction)=>near(thrown(i).damage,i.b.sig.adapter.skillUnit*.90*fraction*band(i)*grabScale(i),.051);
const tossPower=(i,power)=>near(thrown(i).impulse/i.J,power);
const follow=(i,scale)=>{
  advance(i.a,56);
  const wall=event(i.a,'wallslam','hit');
  assert.equal(wall.rootAttackId,i.first.rootAttackId);
  near(wall.damage,i.b.sig.adapter.skillUnit*scale*band(i)*(i.grip?grabScale(i):1),.051);
};
const selections=(kind,rows)=>{
  for (const [lv,checks] of Object.entries(rows)) {
    checks.forEach((check,n)=>{
      const l=Number(lv), dir=l===2 ? 'base' : 'abc'[n];
      test(kind+':'+lv+':'+dir,()=>{
        const setup=(other,foe)=>contact(kind,l,{[l]:other},l===16?other:'a',foe);
        const i=setup(dir);
        if (l===20) assert.equal(i.a.events.filter(e=>e.type==='signature'&&e.kind==='transcend').length,1);
        check(i,setup);
      });
    });
  }
};

selections(punch,{
  2:[i=>{
    strike(i,.75*1.10); recovery(i,390);
    assert.equal(i.first.tick,1);
    assert.equal(i.a.events.filter(e=>e.type==='hit' && e.sourceId==='owner').length,1);
    follow(i,.25*1.10);
  }],
  3:[i=>strike(i,.75*1.10*1.05),i=>punchForce(i,.13),i=>recovery(i,375)],
  6:[i=>strike(i,.83*1.10),i=>time(i,57),(i,setup)=>near(i.b.vx,setup('a').b.vx*.92)],
  9:[i=>strike(i,.75*1.10*1.06),i=>follow(i,.33*1.10),i=>recovery(i,360)],
  12:[i=>strike(i,.75*1.10*1.06),i=>punchForce(i,.15),(i,setup)=>near(i.b.vx,setup('a').b.vx*.86/.92)],
  15:[i=>strike(i,.83*1.10),i=>time(i,57),i=>recovery(i,342-24)],
  16:[i=>{punchForce(i,.25);follow(i,.35*1.10);},i=>{punchForce(i,.08);strike(i,.90*1.10*1.12);}],
  18:[i=>strike(i,.75*1.10),i=>punchForce(i,.35),i=>recovery(i,315-24)],
  20:[i=>strike(i,.75*1.10*1.20*1.06*1.08),i=>{
    // A protected body transfers the whole separation impulse. A large
    // J_actual floors the residual at zero before lane B adds its push.
    const residual=Math.max(0,2-i.first.J_actual/i.J);
    force(i,Math.min(1.4,residual+.25+.16));
    follow(i,.45*1.10*1.24*1.08);
  },i=>{
    strike(i,1.10*1.08*1.15*1.08);recovery(i,321-24);advance(i.a,56);
    assert.equal(event(i.a,'wallslam','hit'),undefined);
  }]
});

function bounce(i) {
  const {a,b}=i;
  Object.assign(b,{x:b.r+.1,vx:-145,vy:0,kx:-120,ky:0});
  advance(a);
  const e=event(a,'balloon-bounce');
  assert.equal(e.rootAttackId,i.first.rootAttackId);
  assert.equal(i.s.bounce,null);
  return b.vx+b.kx;
}

selections(balloon,{
  2:[i=>{
    near(i.b.r,17*1.12);near(i.b.cl.mass,.90);near(i.b.cl.speed,165.12);
    strike(i,.5);force(i,.45);near(recoil(i),.25);recovery(i,198);
    const hp=i.b.hp;
    bounce(i);near(i.b.hp,hp);near(i.b.r,17*1.12);
  }],
  3:[i=>{near(i.b.r,17*1.14);strike(i,.52);},i=>force(i,.51),i=>recovery(i,189)],
  6:[(i,setup)=>{
    strike(i,.525);strike(setup('a',make('foe',balloon)),.50);
  },i=>near(recoil(i),.31),(i,setup)=>{
    const normal=k=>{const {nx,ny}=event(k.a,'balloon-contact');return nx*k.b.vx+ny*k.b.vy;};
    near(normal(i),normal(setup('a'))*.94);
  }],
  9:[i=>near(i.b.r,17*1.14),(i,setup)=>assert.ok(bounce(i)>bounce(setup('c'))),i=>recovery(i,177)],
  12:[i=>strike(i,.54),i=>force(i,.53),i=>near(i.b.cl.speed,172*.99)],
  15:[i=>near(i.b.r,17*1.14),i=>{force(i,.51);near(recoil(i),.31);},i=>recovery(i,165-12)],
  16:[i=>{force(i,.60);near(recoil(i),.15);strike(i,.55);},(i,setup)=>{
    near(recoil(i),.40);assert.ok(bounce(i)>bounce(setup('a')));
  }],
  18:[i=>strike(i,.60),i=>force(i,.70),i=>recovery(i,139)],
  20:[i=>{force(i,.55);strike(i,.60);},i=>{
    force(i,.65);strike(i,.585);near(recoil(i),.35);bounce(i);assert.equal(event(i.a,'balloon-bounce').ultimate,'b');
  },i=>{strike(i,.59);force(i,.57);near(recoil(i),.10);recovery(i,139);}]
});

selections(grip,{
  2:[i=>{recovery(i,312);grabTime(i,11);follow(i,.90*.65);}],
  3:[i=>toss(i,.35*1.05),i=>grabTime(i,10),i=>{thrown(i);time(i,57);}],
  6:[i=>toss(i,.43),(i,setup)=>{
    const j=setup('a');thrown(i);thrown(j);near(recoil(i),recoil(j)*.92);
  },i=>tossPower(i,.88)],
  9:[i=>tossPower(i,.96),i=>{
    const x=thrown(i).impulse/i.J;assert.ok(x>.88&&x<=.960001);
  },i=>{thrown(i);follow(i,.90*.73);}],
  12:[i=>toss(i,.27*1.08),i=>recovery(i,294),i=>{thrown(i);time(i,63+12);}],
  15:[(i,setup)=>{
    toss(i,.27);toss(setup('a',make('foe',balloon)),.27*1.06);
  },i=>grabTime(i,10),i=>tossPower(i,.98)],
  16:[i=>{assert.equal(i.grip.duration,9);tossPower(i,1.13);},i=>{
    assert.equal(i.grip.duration,13);toss(i,.55);
  }],
  18:[i=>toss(i,.45),i=>grabTime(i,8),i=>{thrown(i);follow(i,.90*(.65*1.08+.10));}],
  20:[i=>{assert.equal(i.grip.duration,9);toss(i,1.20*.60);},i=>{
    assert.equal(i.grip.duration,11);tossPower(i,1.13);near(recoil(i),.30);
  },i=>{tossPower(i,1.18);follow(i,.90*1.18*.68*1.08);}]
});

function forceWall(k) {
  const {t,a}=k;
  Object.assign(t,{x:a.width-t.r-.01,y:a.height/2,vx:300,vy:0,kx:0,ky:0});
  advance(a);
}

test('A ready fist cannot reach beyond the core, spend six waves or shorten its cooldown',()=>{
  const a=battle(punch,20,{20:'a'});
  const [b,t]=a.balls;
  for(let i=0;i<262;i++) {
    Object.assign(b,{x:90,y:125,vx:0,vy:172});
    Object.assign(t,{x:124.2,y:125,vx:0,vy:172});
    advance(a);
    if (a.tick===70) assert.equal(b.sig.charged,true);
  }
  assert.equal(b.sig.charged,true); // held past the former global warning at 262
  assert.equal(event(a,'punch-contact'),undefined);
  a.tick=289;
  Object.assign(b,{vx:120,vy:0});Object.assign(t,{vx:-120,vy:0});
  advance(a);
  const hit=event(a,'punch-contact','hit');
  assert.equal(hit.tick,290);
  assert.equal(b.sig.charged,false);
  const ready=b.sig.state.readyAt;
  assert.equal(ready,290+342-27-24); // also inside the Lv18 C domain
  advance(a,220);
  assert.equal(b.sig.charged,true);
  assert.equal(a.events.filter(e=>e.kind==='punch-contact'&&e.type==='hit').length,1);
});

test('Wall share requires the first eligible wall, sufficient speed and a live target',()=>{
  for (const reason of ['normal','slow','immune','miss','teleport']) {
    const i=contact(punch);
    if (reason==='slow') {
      Object.assign(i.t,{x:i.a.width-i.t.r-.01,vx:1,vy:161,kx:0,ky:0});
      advance(i.a);
    }
    if (reason==='miss') i.a.tick=i.s.rider.until;
    if (reason==='immune') i.t.invulnerableUntil=i.a.tick+2;
    if (reason==='teleport') i.t.teleportedAt=i.a.tick+1;
    forceWall(i);
    forceWall(i);
    const walls=i.a.events.filter(e=>e.type==='hit' && e.kind==='wallslam');
    assert.equal(walls.length,reason==='normal'?1:0,reason);
  }
});

test('A burning direct hit cannot pre-spend its wall share',()=>{
  for (const kind of [grip,punch]) {
    const a=battle(kind);
    a.tick=1830;advance(a);
    const [b,t]=a.balls;
    if (kind===grip) advance(a,a.sig.grip39.duration);
    const {root,wall}=b.sig.state.rider;
    near(root.limit-root.used,wall);
    forceWall({a,t});
    near(root.used,root.limit);
  }
});

test('A last-tick domain adds no extra wall share outside the active window',()=>{
  const a=battle(punch,18,{18:'a'});
  const [b,t]=a.balls;
  b.x=40;t.x=190;
  a.tick=164;advance(a);
  a.tick=643;
  Object.assign(b,{x:100,vx:115,vy:0});
  Object.assign(t,{x:134,vx:-115,vy:0});
  advance(a);
  assert.equal(b.sig.state.rider.z,'a');
  forceWall({a,t});
  assert.equal(b.sig.zone,null);
  near(event(a,'wallslam','hit').damage,b.sig.adapter.skillUnit*1.10*1.05*.25*.90,.051);
});

test('Large balloon colliders stay round through corners and do not heal',()=>{
  const picks={3:'a',9:'a',15:'a'};
  const a=battle(balloon,20,picks,'a',make('foe',balloon,20,picks));
  const [b,t]=a.balls;
  for (const [i,orb] of [b,t].entries()) Object.assign(orb,{x:20.1+40.2*i,y:20.1,vx:i?-286:286,vy:-286});
  let hp=[b.hp,t.hp];
  for (let tick=0;tick<850 && !a.done;tick++) {
    advance(a);
    for(const [i,orb] of a.balls.entries()) {
      near(orb.r,17*1.18);
      assert.ok(orb.x>=orb.r && orb.y>=orb.r && orb.x<=a.width-orb.r && orb.y<=a.height-orb.r);
      assert.ok(orb.hp<=hp[i]);hp[i]=orb.hp;
    }
  }
});

test('Only one grappler wins the same episode, with seeded priority',()=>{
  const winners = new Set();
  for (let i=0;i<18;i++) {
    const a=battle(grip,2,{},'a',make('foe',grip),'tie-'+i);
    advance(a);
    const starts=a.events.filter(e=>e.kind==='grab-start');
    assert.equal(starts.length,1);
    winners.add(starts[0].sourceId);
    advance(a,11);
    assert.equal(a.sig.grip39,undefined);
    assert.equal(a.events.filter(e=>e.kind==='grab-release' && e.type==='hit').length,1);
    for(const b of a.balls) assert.ok(b.grabImmuneUntil>=a.tick+66);
  }
  assert.equal(winners.size,2);
});

test('No grab after contact KO, invulnerability or active control, shields alone allow grips',()=>{
  for (const reason of ['ko','immune','invulnerable','frozen','shield']) {
    const a=battle(grip);
    const t=a.balls[1];
    if (reason==='ko') t.hp=.1;
    if (reason==='immune') t.controlImmuneUntil=20;
    if (reason==='invulnerable') t.invulnerableUntil=20;
    if (reason==='frozen') applyHardControl(a,t,{duration:8});
    if (reason==='shield') Object.assign(t.sig,{guard:20,guardUntil:55,guards:[{hp:20,id:'test',root:'s'}]});
    advance(a);
    assert.equal(Boolean(a.sig.grip39),reason==='shield',reason);
    if (reason==='shield') near(t.hp,t.maxHp-a.balls[0].atk*.22);
  }
});

test('An in-progress grip is released on either KO, blink, immunity, time freeze or match end',()=>{
  for(const reason of ['loss','victory','warp','owner-warp','immune','invuln','freeze','end']) {
    const i=contact(grip);
    const {a,b,t}=i;
    advance(a,4);
    if (reason==='loss') b.hp=0;
    if (reason==='victory') t.hp=0;
    if (reason==='warp') t.teleportedAt=a.tick+1;
    if (reason==='owner-warp') b.teleportedAt=a.tick+1;
    if (reason==='immune') t.controlImmuneUntil=a.tick+2;
    if (reason==='invuln') t.invulnerableUntil=a.tick+2;
    if (reason==='freeze') applyHardControl(a,b,{duration:5});
    if (reason==='end') a.limitTicks=a.tick+1;
    advance(a);
    assert.equal(a.sig.grip39,undefined,reason);
    assert.ok(event(a,'grab-cancel').cancelReason);
    advance(a,48);
    assert.equal(event(a,'grab-release'),undefined);
    assert.equal(event(a,'wallslam','hit'),undefined);
  }
});

test('Rotating grips preserve corner distances and the fixed launch angle even on a giant',()=>{
  for(const radius of [17,32]) {
    const a=battle(grip,18,{18:'b'},'b');
    const [b,t]=a.balls;
    Object.assign(b,{x:17.1,y:50,vx:150,vy:-50});
    Object.assign(t,{x:17.1+b.r+radius,y:50,vx:-150,vy:-50,r:radius,baseRadius:radius});
    a.tick=164;advance(a);
    const g=a.sig.grip39;
    const launch=g.angle+g.turn;
    assert.ok(g.duration>=7&&g.duration<=18);
    for(let i=0;i<g.duration;i++) {
      const before=arenaSnapshot(a);
      assert.deepEqual(arenaSnapshot(a),before);
      advance(a);
      near(Math.hypot(t.x-b.x,t.y-b.y),b.r+t.r+.01);
      for(const orb of [b,t]) {
        assert.ok(orb.x>=orb.r && orb.y>=orb.r && orb.x<=a.width-orb.r && orb.y<=a.height-orb.r);
      }
    }
    const {nx,ny}=event(a,'grab-release');
    near(nx,Math.cos(launch));near(ny,Math.sin(launch));
    assert.equal(a.sig.grip39,undefined);
  }
});
