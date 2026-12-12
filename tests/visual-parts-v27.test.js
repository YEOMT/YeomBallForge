import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {createArena, stepArena, arenaSnapshot, primeEvolutionDemo} from '../packages/sim/arena.js';
import {prepareSignatureFixture} from './domain-fixtures.js';
import {resolveBallVisual, partImage} from '../public/visual-assets.js';
import {drawVisualPart, drawVisualEventPart, drawCueBall} from '../public/visual-parts.js';
import {drawHeroObject} from '../public/hero-render.js';

function duel(classId,level=15){
  const players=[classId,'mace'].map((cl,i)=>{
    const b=BALL_CATALOG.find(x=>x.level===level&&x.classId===cl);
    return {id:'id'+i,name:'fixture'+i,level:b.level,ballId:b.id,classId:cl,path:b.path,element:b.element,traitId:null};
  });
  return createArena(players,{id:'test',mode:'duel',outcomePolicy:'ranking',seed:230001,limitTicks:2400});
}

function sample(classId,kind,event=false){
  const a=duel(classId);
  while(!a.done){
    stepArena(a);
    if(a.tick%6)continue;
    const f=arenaSnapshot(a),b=f.balls.find(x=>x.id==='id0');
    const o=event?f.events.find(e=>e.kind===kind&&e.type==='skill'&&e.sourceId===b.id)
                 :f.objects.find(o=>o.kind===kind&&o.ownerId===b.id);
    if(o)return {b,o,tick:f.tick};
  }
  assert.fail('Missing snapshot for '+classId+' / '+kind);
}

function recording(){
  const calls=[];
  const c={calls,of:name=>calls.filter(call=>call[0]===name).map(call=>call.slice(1))};
  for(const key of ['save','restore','beginPath','translate','rotate','arc','clip','drawImage','moveTo','lineTo','stroke','fill','setLineDash','fillRect']){
    c[key]=(...args)=>{calls.push([key,...args]);};
  }
  return c;
}

function image(owner,key){
  const src=resolveBallVisual(owner).parts[key];
  assert.ok(src&&existsSync(new URL(src)),owner.classId+'/'+key);
  return key;
}

test('v2.7 parts use the matching authority snapshot and a shipped sprite, without changing the replay',()=>{
  for(const [classId,kind,key] of [
    ['mace','mace','head'],['seed','seed','bud'],['cue_master','hero-cue','cue_ball'],
    ['scrap_mech','hero-scrap-blade','armor'],['blade','crescent','crescent'],
    ['prism','prism','shard'],['crystal','crystal','reflector'],['summoner','familiar','wisp']
  ]){
    const {b,o}=sample(classId,kind),before=structuredClone({b,o}),c=recording();
    const painted=kind==='hero-cue'?drawCueBall(c,o,b,image):drawVisualPart(c,o,b,false,image);
    assert.equal(painted,true,kind);
    assert.deepEqual({b,o},before);
    assert.equal(c.of('drawImage')[0][0],key);
    assert.equal(c.of('save').length,c.of('restore').length);
    const [x,y]=c.of('translate')[0],r=c.of('arc')[0][2];
    assert.ok(Math.hypot(x-o.x,y-o.y)+r<=o.r+1e-6);
    if(kind!=='crystal')assert.deepEqual([x,y],[o.x,o.y]);
    if(kind==='seed')assert.deepEqual(c.of('arc').slice(-2).map(a=>a.slice(0,3)),[[o.x,o.y,o.r],[o.x,o.y,o.dangerR]]);
    if(kind==='crystal'){
      assert.deepEqual(c.of('arc').at(-1),[o.x,o.y,o.r,o.angle-.99,o.angle+.99]);
      assert.equal(drawVisualPart(c,{...o,ready:false},b,false,image),false);
    }
    if(kind==='mace'){
      assert.ok(c.of('drawImage').some(([k])=>k==='chain'));
      const detached=recording();
      assert.equal(drawVisualPart(detached,o,b,true,image),true);
      assert.deepEqual(detached.of('drawImage').map(([k])=>k),['head']);
      assert.equal(detached.of('lineTo').length,0);
    }
  }
});

test('v2.7 accents require a matching skill event and its recorded phase and coordinates',()=>{
  for(const [classId,kind,key] of [['seed','bloom','bloom'],['beam','beamcharge','pulse'],['portal','portal','portal']]){
    const {b,o:e}=sample(classId,kind,true),c=recording(),before=structuredClone({b,e});
    assert.equal(drawVisualEventPart(c,e,b,.1,image),true,kind);
    assert.deepEqual({b,e},before);
    assert.deepEqual(c.of('translate'),kind==='portal'?[[e.fromX,e.fromY],[e.x,e.y]]:[[e.x,e.y]]);
    assert.ok(c.of('drawImage').every(([k])=>k===key));
    assert.equal(drawVisualEventPart(c,e,b,1,image),false);
    assert.equal(drawVisualEventPart(c,{...e,type:'hit'},b,.1,image),false);
    assert.equal(drawVisualEventPart(c,e,{...b,id:'different'},.1,image),false);
    if(kind==='beamcharge')assert.equal(drawVisualEventPart(c,e,{...b,charge:0},.1,image),false);
    if(kind==='portal')assert.equal(drawVisualEventPart(c,{...e,fromX:null},b,.1,image),false);
  }
});

test('v2.7 missing art, unknown objects, mismatched owners and warnings retain the legacy drawing path',()=>{
  const {o,b}=sample('mace','mace'),c=recording();
  for(const changes of [{ownerId:'different'},{warning:true},{kind:'drone'},{halfAngle:.5},{x2:30,y2:40},{r:0},{x:NaN}]){
    assert.equal(drawVisualPart(c,{...o,...changes},b,false,image),false);
  }
  assert.equal(drawVisualPart(c,o,{...b,classId:'seed'},false,image),false);
  assert.equal(drawVisualPart(c,o,null,false,image),false);
  assert.equal(drawVisualPart(c,o,b,false,()=>null),false);
  assert.equal(c.calls.length,0);
  c.drawImage=()=>{throw new Error('unavailable bitmap');};
  assert.equal(drawVisualPart(c,o,b,false,image),false);
  assert.equal(c.of('restore').length,c.of('save').length);
});

test('v2.7 cue image keeps its own health and route indicators, including during route warnings',async t=>{
  const a=duel('cue_master',19),owner=a.balls[0];
  primeEvolutionDemo(a,owner);
  prepareSignatureFixture(a,owner);
  owner.hero.next=a.tick+24;
  for(let i=0;i<25;i++)stepArena(a);
  const f=arenaSnapshot(a),b=f.balls[0],o=f.objects.find(o=>o.kind==='hero-cue');
  assert.ok(o.warning&&o.waypoints.length===3);
  const previous=globalThis.Image;
  t.after(()=>{if(previous===undefined)delete globalThis.Image;else globalThis.Image=previous;});
  globalThis.Image=class{
    naturalHeight=256;
    naturalWidth=256;
    set src(value){this.url=value;queueMicrotask(()=>this.onload());}
  };
  assert.equal(partImage(b,'cue_ball'),null);
  await new Promise(resolve=>setImmediate(resolve));
  const c=recording();
  assert.equal(drawHeroObject(c,o,b,f.tick),true);
  assert.equal(c.of('drawImage')[0][0].url,resolveBallVisual(b).parts.cue_ball);
  assert.deepEqual(c.of('lineTo'),o.waypoints.map(p=>[p.x,p.y]));
  assert.equal(c.of('fillRect').length,2);
  assert.equal(c.of('restore').length,c.of('save').length);
});
