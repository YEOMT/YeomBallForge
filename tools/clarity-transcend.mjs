// Usage after tools/clarity-duels.mjs 20-mode runs
// node tools/clarity-transcend.mjs [pre20 transA trans transFresh]
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';

const stages=process.argv.length>2?process.argv.slice(2):['trans'];
const file='artifacts/v34-results/';
const out='docs/evidence-v3.4/';
const jobs=Object.keys(SIGNATURE_CLASSES);
mkdirSync(out,{recursive:true});
const rows=['stage,abilityId,matches,wins,casts,positiveHits,extraHitsAtSameRoot,matchesWithoutDamage,damageTenths'];
let control;
for(const stage of stages){
  const {info,results}=JSON.parse(readFileSync(file+stage+'.json','utf8'));
  assert.ok(info.mode==='20'||info.mode==='20fresh');
  const csv=readFileSync(file+stage+'.csv','utf8');
  const keys=csv.trim().split(/\r?\n/).slice(1)
    .map(r=>r.split(',').slice(0,11).join(','));
  assert.equal(keys.length,1088);
  assert.equal(keys.length,results.length);
  if(info.mode==='20'){
    if(control)assert.deepEqual(keys,control);
    control=keys;
  }else if(control){
    const seeds=new Set(control.map(r=>r.split(',')[6]));
    assert.ok(keys.every(r=>!seeds.has(r.split(',')[6])));
  }
  const groups=new Map(jobs.flatMap(job=>[...'abc'].map(d=>['v3:'+job+':20:'+d,[0,0,0,0,0,0,0]])));
  for(const r of results)for(const side of ['p','q']){
    const actor=r.stat[side];
    assert.equal(actor.level,20);
    const id='v3:'+actor.job+':20:'+actor.picks[20];
    const hits=actor.attacks[id];
    const values=groups.get(id);
    values[0]++;
    values[1]+=Number(r.side===side);
    values[2]+=actor.fired[id]||0;
    values[3]+=hits?.n||0;
    values[4]+=actor.groups[id]||0;
    values[5]+=Number(!hits);
    values[6]+=Math.round(10*(hits?.sum||0));
  }
  for(const [id,values] of groups){
    assert.ok(values[4]<=values[3]);
    rows.push([stage,id,...values].join(','));
  }
  if(info.mode==='20fresh')writeFileSync(out+'transcend-fresh.csv.gz',gzipSync(csv));
  console.log(stage,groups.size,'directions',info.digest);
}
writeFileSync(out+'transcend.csv',rows.join('\n')+'\n');
