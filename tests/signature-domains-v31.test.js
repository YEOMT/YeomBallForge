import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {runDomain,updateZones,DOMAIN_TIMING} from '../packages/sim/signature-domains.js';
import {advanceSignatures,makeContext} from '../packages/sim/signature-primitives.js';
import {ULTIMATE_RULES} from '../packages/sim/signature-finishers.js';

function setup(id,direction='a',split=false){
  const p={...signaturePreset(id,15,'abc',direction),id:'p',name:'A'};
  const q={...signaturePreset('blade',split?15:8,'abc','b'),id:'q',name:'B'};
  const a=createArena([p,q],{seed:27,id:'sensor'});
  const [b,e]=a.balls;
  const emitted=[],hits=[];
  const m={emit(_a,type,kind,_self,_other,x,y,extra){emitted.push({type,kind,x,y,...extra});},
    hit(_a,_self,_other,kind){hits.push(kind);}};
  a.tick=DOMAIN_TIMING.start;
  updateZones(a,m);
  function tick(age,...events){
    a.tick=DOMAIN_TIMING.start+age;
    updateZones(a,m);
    runDomain(makeContext(a,b,e,m).select(b.sig.domain),b.sig.domain,b.sig,events);
  }
  return {a,b,e,m,hits,emitted,tick,objects:()=>a.sig.objects};
}

test('split domains clip old beams at half-open centre and reject contact on the opposite side',()=>{
  const {a,b,e,m,hits,tick,objects}=setup('beam','a',true);
  const left=b.sig.zone.left===0;
  const mid=a.width/2;
  tick(24,{kind:'skill',attack:'beam',x:1,y:a.height/2,endX:a.width-1,endY:a.height/2});
  const ray=objects()[0];
  assert.equal(ray.kind,'beam-trace');
  assert.equal(left?ray.x2:ray.x,mid);
  e.x=left?mid+1:mid-1;e.y=a.height/2;
  a.tick=ray.from;advanceSignatures(a,m);
  assert.equal(hits.length,0);
  e.x=left?mid-1:mid+1;
  a.tick++;advanceSignatures(a,m);
  assert.deepEqual(hits,['signature-beam-trace']);
});

test('mace rebound needs enemy wall contact and the stored fault requires a second hit',()=>{
  const {b,e,tick,objects}=setup('mace');
  e.x=e.r;
  tick(8,{kind:'hit',x:e.x,y:e.y});
  assert.equal(objects().length,0);
  tick(9,{kind:'enemy-wall',wallX:0,wallY:e.y});
  assert.ok(b.sig.field.rebounded);
  tick(45,{kind:'enemy-wall',wallX:0,wallY:e.y});
  assert.equal(objects().length,1);
  const f=setup('mace','b');
  f.tick(5,{kind:'hit',x:60,y:92});
  f.tick(8);
  assert.deepEqual(f.objects().map(o=>o.kind),['fault']);
  f.tick(20,{kind:'hit',x:125,y:96});
  const [fault,up]=f.objects();
  assert.deepEqual([up.kind,up.x,up.y],['uplift',60,92]);
  assert.equal(up.root,fault.root);
});

test('crystal mirror only consumes an actual inbound projectile once',()=>{
  const {a,e,tick,objects}=setup('crystal');
  tick(12);
  tick(18,{kind:'hurt',damage:16});
  assert.ok(!objects().some(o=>o.kind==='castle-mirror'));
  const bullet={id:'test',owner:e,kind:'ember',x:8,y:98,r:4,vx:155,vy:0,field:false};
  a.objects.push(bullet);
  tick(19);
  assert.ok(!bullet.cancelled);
  bullet.vx=-155;bullet.reflected=true;
  tick(20);
  assert.ok(!bullet.cancelled);
  bullet.reflected=false;
  tick(21);
  assert.ok(bullet.cancelled);
  const o=objects().find(o=>o.kind==='castle-mirror');
  assert.ok(o?.reflected&&o.vx>0);
  a.objects.push({...bullet,cancelled:false});
  tick(22);
  assert.ok(!a.objects[1].cancelled);
});

test('cue charges only on distinct, observed cushion contacts',()=>{
  const {a,b,tick,emitted}=setup('cue_master');
  const o={id:'test',owner:b,kind:'hero-cue',r:10,x:10,y:80,bounces:0};
  a.objects.push(o);tick(12);tick(15);
  assert.equal(b.sig.field.energy,undefined);
  o.bounces++;tick(16);o.bounces++;tick(31);
  assert.equal(b.sig.field.energy,1);
  o.x=a.width-o.r;o.bounces++;tick(60);
  assert.equal(b.sig.field.energy,2);
  assert.deepEqual(emitted.filter(v=>v.type==='signature-cue').map(v=>[v.count,v.x]),[[1,0],[2,a.width]]);
});

test('robot hangar cannot give armour before the returning piece touches its owner',()=>{
  const {a,b,tick,objects}=setup('scrap_mech','b');
  b.hero.resource=2;
  b.x=62;b.y=100;
  a.objects.push({id:'part',owner:b,kind:'hero-scrap-blade',x:128,y:112,r:7});
  tick(12);tick(18);
  assert.equal(b.hero.resource,2);
  assert.equal(b.sig.guard,0);
  const o=objects().find(p=>p.kind==='recall-armor');
  Object.assign(o,{x:b.x,y:b.y});
  tick(19);
  assert.equal(b.hero.resource,3);
  assert.ok(b.sig.guard>0&&o.retired);
  assert.ok(objects().some(p=>p.kind==='reassembly'&&p.root===o.root));
});

test('an ultimate can miss a real target after the line is committed',()=>{
  const p={...signaturePreset('beam',19,'a'),id:'p',name:'A'};
  const q={...signaturePreset('mace',18,'b'),id:'q',name:'B'};
  const trial=dodge=>{
    const a=createArena([p,q],{seed:44,id:'dodge'});
    const [b,e]=a.balls;
    b.sig.picks=[];e.sig.picks=[];
    let hit=0;
    while(a.tick<122){
      for(const [ball,x,y] of [[b,40,70],[e,166,dodge&&a.tick>=71?185:70]]){
        Object.assign(ball,{x,y,px:x,py:y,vx:80,vy:0,kx:0,ky:0,next:888});
      }
      stepArena(a);
      for(const ev of a.tickEvents)if(ev.type==='hit'&&ev.abilityId==='v3:beam:20:a'){
        assert.ok(ev.tick>=ULTIMATE_RULES.first+ULTIMATE_RULES.windup+ULTIMATE_RULES.minLead);
        hit+=ev.damage;
      }
    }
    return hit;
  };
  assert.ok(trial(false)>0);
  assert.equal(trial(true),0);
});
