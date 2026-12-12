// Eight reproducible links, matched controls, and direction comparisons.
// Only a legal preset is used in the full runs. Isolated and removed cards
// are server test controls, not builds accepted by the game client.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';

const scenarios=[
  ['mace','aba',['submace','grit']],
  ['seed','abb',['sprout','pollen','petal']],
  ['cue_master','baa',['cue','chalk','doublebank']],
  ['scrap_mech','abb',['plate','magnet']],
  ['blade','cba',['sheath','fork','sabre','backswing']],
  ['portal','bca',['entrance','widegate','breach','warp-wake']],
  ['crystal','acb',['wing','release']],
  ['gravity','cab',['star','inward','repulsion','antigravity']]
];
const ids=Object.keys(SIGNATURE_CLASSES);
const preset=(id,cls,lv,pattern)=>({...signaturePreset(cls,lv-1,pattern,'a'),id,name:id});
const hash=()=>createHash('sha256');
const digest=h=>h.digest('hex').slice(0,24);
function play(cls,pattern,lv,seed,mode='full'){
  const rival=cls==='crimson'?'frost':'crimson';
  const a=createArena([preset('a',cls,lv,pattern),preset('b',rival,lv,'abc')],
    {seed,id:'link',outcomePolicy:'ranking'});
  const [b]=a.balls;
  if(mode==='isolated')b.sig.picks=b.sig.picks.filter(p=>p.level===lv);
  if(mode==='removed')b.sig.picks=b.sig.picks.filter(p=>p.level!==lv);
  const ids=b.sig.picks.map(p=>p.id);
  const top=b.sig.picks.find(p=>p.level===lv)?.id;
  const first={},shapes=new Set(),observed=new Set(),impact={},links=[],setup=[];
  const events=hash(),motion=hash();
  let damage=0;
  while(!a.done){
    stepArena(a);
    // Hash physical state and mechanics without IDs, messages or cosmetic events.
    if(a.tick%8===0||a.done)motion.update(JSON.stringify([
      a.balls.map(o=>[o.x,o.y,o.vx,o.vy,o.kx,o.ky,o.hp,o.sig.guard]),
      a.sig.objects.filter(o=>o.owner===b).map(o=>[o.x,o.y,o.x2,o.y2,o.r,o.vx,o.vy,
        o.damage,o.expires,o.knockback,o.pull,o.slow,o.orbit,o.bounces])
    ]));
    for(const o of a.sig.objects){
      if(o.owner!==b||observed.has(o.id))continue;
      observed.add(o.id);shapes.add(o.kind);
      if(o.abilityId===top&&setup.length<4)setup.push({kind:o.kind,tick:o.born,from:o.from,
        duration:o.expires-o.from,knockback:o.knockback,bounces:o.bounces});
    }
    for(const e of a.tickEvents){
      events.update(JSON.stringify([e.type,e.kind,e.tick,e.sourceId,e.targetId,e.abilityId,
        e.rootAttackId,e.x,e.y,e.damage,e.chain]));
      if(e.sourceId!=='a')continue;
      if(e.type==='signature'&&e.kind==='augment'){
        assert.ok(ids.includes(e.abilityId),'unequipped card '+e.abilityId);
        first[e.abilityId]??=e.tick;
        if(e.abilityId===top&&e.chain===3)links.push(e.tick);
      }
      if(e.type==='hit'&&e.damage>0){
        damage+=e.damage;
        if(e.abilityId&&ids.includes(e.abilityId)){
          const ledger=impact[e.abilityId]??={first:e.tick,hits:0,damage:0};
          ledger.hits++;ledger.damage+=e.damage;
        }
      }
    }
  }
  return {cls,pattern,lv,seed,mode,rival,ids,top,first,firstLink:links[0],links:links.length,
    shapes:[...shapes],setup,impact,damage,hp:a.balls.map(o=>o.hp),won:b.rank===1,
    ticks:a.tick,reason:a.reason,mechanics:digest(motion),events:digest(events)};
}

const matched=[];
for(const [ix,[cls,pattern,kinds]] of scenarios.entries()){
  let selected;
  // A conditional wall slam or successful recovery may not happen in a given
  // duel. Search for one reproducible trigger rather than forcing the hit.
  for(let n=0;n<18;n++){
    const args=[cls,pattern,9,31000+ix+n*100];
    const full=play(...args);
    if(!full.links||!full.ids.every(id=>full.first[id])||!kinds.every(k=>full.shapes.includes(k)))continue;
    const isolated=play(...args,'isolated');
    if(!isolated.first[isolated.top])continue;
    const removed=play(...args,'removed');
    assert.equal(isolated.links,0);
    assert.equal(isolated.ids.length,1);
    assert.equal(removed.ids.length,2);
    assert.ok(!(full.top in removed.first));
    assert.equal(new Set([full,isolated,removed].map(row=>row.mechanics)).size,3);
    for(const row of [full,isolated,removed])assert.deepEqual(row,play(...args,row.mode));
    selected={cls,pattern,attempt:n+1,full,isolated,removed};break;
  }
  assert.ok(selected,'No legal linked example for '+cls);
  matched.push(selected);
  console.log(cls,pattern,'seed',selected.full.seed,'first linked tick',selected.full.firstLink);
}
const comparisons=[];
for(const [index,cls] of ids.entries()){
  const rows=['aaa','bbb','ccc','abc','bca','cab'].map(pattern=>{
    const args=[cls,pattern,15,31500+index];
    const row=play(...args);
    assert.deepEqual(row,play(...args));
    return row;
  });
  const distinct=new Set(rows.map(r=>r.mechanics)).size;
  assert.equal(distinct,6,cls+' should change combat across all six paths');
  comparisons.push({cls,distinct,rows});
}
const linked=comparisons.flatMap(c=>c.rows).filter(row=>row.links).length;
const report={matched,comparisons,linked,
  scope:'Eight positive Lv.9 examples searched by deterministic seed. Same-seed absent-prerequisite and removed-Lv.9 controls. 15 x 6 legal Lv.15 builds, same opponent and seed per class. Replayed all retained trials. Hash includes body motion, HP, shields, shape geometry and mechanics sampled every eight ticks. Distinct state does not imply superior balance or player recognition.'};
await mkdir('docs/evidence-v3.1',{recursive:true});
await writeFile('docs/evidence-v3.1/synergy-matrix.json',JSON.stringify(report,null,2)+'\n');
console.log('PASS',matched.length,'matched scenarios and',comparisons.length*6,'Lv.15 comparisons;',linked,'linked Lv.15.');
