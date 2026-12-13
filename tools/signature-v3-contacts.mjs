// Contact fixtures for damage shapes with zero attributed hits in the v3.0
// Lv.19 sample. This isolates eligibility and collision, not hit probability.
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES,signaturePick} from '../packages/content/signature-v3.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {DOMAIN_TIMING} from '../packages/sim/signature-domains.js';
import {pointDistance} from '../packages/sim/signature-primitives.js';

const {start,duration}=DOMAIN_TIMING;
const closing=start+duration-20;
const fixtures=[
  ['crimson',6,'c','jet',33,112,71,155],
  ['frost',18,'c','coronet',start,85,126,160,-.099],
  ['bolt',18,'a','charge',start,85,127,160],
  ['mace',3,'b','spin',1,86,127,160,-.606],
  ['seed',18,'c','harvest',closing,184,140,-155],
  ['portal',18,'a','gate',start,125,39,-156],
  ['summoner',18,'a','oldest',start,170,81,-155],
  ['crystal',18,'b','lastshard',closing,85,127,160],
  // A slower incoming rival can be repelled by the white ball before the burst.
  ['cue_master',18,'a','rail',start,125,50,-295],
  ['scrap_mech',18,'b','weld',start,170,87,155]
];
const round=n=>Math.round(n*100)/100;
const pose=(b,x,y,vx,angle=0)=>Object.assign(b,{x,px:x,y,py:y,vx,vy:0,kx:0,ky:0,
  heading:Math.atan2(0,vx),angle,next:900,hp:b.maxHp*.73});
function trial([id,level,d,shape,tick,x,ex,evx,angle],armed){
  const pick=signaturePick(id,level,d);
  const a=createArena([{...signaturePreset(id,level-1,d,'a'),id:'owner',name:'owner'},
    {rulesetId:'signature-v3',classId:'basic',level:0,id:'rival',name:'rival'}],
    {id:'contact',seed:30073,outcomePolicy:'ranking'});
  const [b,e]=a.balls,s=b.sig,y=a.height/2;
  s.picks=armed?[pick]:[];
  if(shape==='rail'){
    // Use a real white ball created by the base skill, on a cushion.
    const cue=()=>a.objects.find(o=>o.owner===b&&o.kind==='hero-cue');
    while(!cue()&&a.tick<tick-1)stepArena(a);
    assert.ok(cue(),'white ball');
    Object.assign(cue(),{x:10.3,y,vx:2,vy:0});
  }
  a.tick=tick-1;
  if(tick===closing)Object.assign(s,{status:'active',until:start+duration,startedAt:start});
  pose(b,x,y,160,angle);pose(e,ex,y,evx);
  assert.ok(Math.abs(x-ex)>b.r+e.r);
  if(shape==='oldest'||shape==='weld'){
    s.state.augments={path:[],trail:[],ready:{},hits:0,hit:-999,hurt:-999};
    if(shape==='oldest')s.state.augments.path.push({x:a.width/4,y});
    else {
      b.hero.resource=2;
      Object.assign(s.state.augments,{piece:{x:39,y},armor:2});
    }
  }
  const events=[];
  let contact=null;
  for(let i=0;i<19;i++){
    const hp=e.hp;
    const before=new Map(a.sig.objects.map(o=>[o.id,{x:o.x,y:o.y}]));
    stepArena(a);
    for(const v of a.tickEvents){
      if(v.abilityId!==pick.id)continue;
      events.push(v);
      if(v.type!=='hit'||!(v.damage>0)||contact)continue;
      const object=a.sig.objects.find(o=>o.abilityId===pick.id&&o.kind===shape&&o.next>a.tick&&o.from<=a.tick);
      assert.ok(object,shape);
      const spawn=events.find(v=>v.type==='signature-spawn'&&v.objectId===object.id);
      assert.ok(spawn);
      const p=before.get(object.id)??spawn;
      const distance=pointDistance(object,e,p.x,p.y);
      assert.ok(distance<=object.r+e.r+.1,shape);
      assert.equal(v.kind,'signature-'+shape);
      assert.equal(v.sourceId,b.id);assert.equal(v.targetId,e.id);assert.equal(v.procDepth,1);
      assert.equal(v.rootAttackId,spawn.rootAttackId);
      assert.ok(hp>e.hp);
      contact={tick:a.tick,spawn:spawn.tick,activeFrom:object.from,rootAttackId:v.rootAttackId,
        x:round(object.x),y:round(object.y),x2:object.x2,y2:object.y2,
        targetX:round(e.x),targetY:round(e.y),distance:round(distance),
        sumRadii:object.r+e.r,damage:v.damage,totalHpLostOnTick:round(hp-e.hp)};
    }
  }
  if(!armed)assert.equal(events.length,0);
  if(armed)assert.ok(contact,'No contact for '+pick.id);
  return {id:pick.id,shape,fixture:{tick,x,ex,evx,angle},events:events.length,contact};
}
const rows=fixtures.map(f=>{
  const armed=trial(f,true),control=trial(f,false);
  assert.deepEqual(armed,trial(f,true));
  return {...armed,controlEvents:control.events};
});
const hits=rows.filter(row=>row.contact).length;
assert.equal(hits,10);
// The v3.1 fixed sample gave Crystal 18B zero direct hits. Keep this
// separate from that sample. Use one legal, unmodified duel per other class.
const rivals=Object.keys(SIGNATURE_CLASSES).filter(id=>id!=='crystal');
const supplemental=[];
for(const [i,cls] of rivals.entries()){
  const seed=31700+i;
  const left={...signaturePreset('crystal',18,'b','b'),id:'a',name:'a'};
  const right={...signaturePreset(cls,18,'abc','a'),id:'b',name:'b'};
  const a=createArena([left,right],{seed,id:'lastshard',outcomePolicy:'ranking'});
  const row={seed,cls,hits:0};
  while(!a.done){
    stepArena(a);
    for(const e of a.tickEvents)if(e.abilityId==='v3:crystal:18:b'&&e.sourceId==='a'){
      if(e.type==='signature')row.cast=e.tick;
      if(e.type==='hit'&&e.damage>0){row.hits++;row.tick=e.tick;row.damage=e.damage;}
    }
  }
  supplemental.push(row);
}

console.log('Additional Crystal 18B hits:',supplemental.reduce((n,row)=>n+row.hits,0));
await mkdir('docs/evidence-v3.4',{recursive:true});
await writeFile('docs/evidence-v3.4/contacts.json',JSON.stringify({
  scope:'Single-pick controlled contacts, seeded arena, forced pre-contact poses/clock and prerequisite history. Normal stepArena and hit ledger, identical armed rerun and no-pick control. Not natural hit rates.',
  hits,rows,crystalCheck:{
    scope:'Supplement only. Crystal Lv.19 B/B against each other class Lv.19 ABC/A. No forced position, clock or prerequisite history.',
    rows:supplemental
  }
},null,2)+'\n');
console.log('Confirmed contacts:',hits);
