// Separate the effect of launch distance from the opponent mix. Each
// projectile, including the delayed twin, is one trial. No extrapolation.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
const dir='docs/evidence-v3.9.2/balance/';
const {job,levels,seeds,builds,rivals,opponents,results}=JSON.parse(readFileSync(dir+'gold-selected.json'));
const bins=new Map();
for(const [family,team] of Object.entries(opponents))for(const opponent of team)
  for(const [n,lv] of levels.entries())for(const [i,seed] of seeds.entries())for(const side of [0,1]){
    const pair=[job,opponent].map((k,j)=>({...signaturePreset(k,Math.min(19,lv-1),j?rivals[i]:builds[i],
      (n+i+j)%2?'a':'b',Math.max(0,lv-20)),id:String(j^side),name:k}));
    const a=createArena(side?pair.reverse():pair,{seed});
    // Observe the exact projectile while its swept hit is being queued.
    // A KO can remove both twins, so disappearance is not a hit signal.
    const active=new Map(),queue=[];
    const c=a.balls[side].sig.adapter,hit=c.hit;
    c.hit=(root,kind,damage,options)=>{
      if(kind==='steelball-impact'){
        const objects=c.s.state.steel.filter(o=>o.cast.root===root&&o.x===options.x&&o.y===options.y);
        assert.equal(objects.length,1);
        queue.push(objects[0].id);
      }
      return hit(root,kind,damage,options);
    };
    while(!a.done){
      stepArena(a);
      for(const e of a.tickEvents){
        if(e.sourceId!==String(side))continue;
        if(e.kind==='steelball-release'){
          const key=family+','+(e.distance<80?'[0;80)':e.distance<160?'[80;160)':'[160;+inf)');
          if(!bins.has(key))bins.set(key,{shots:0,hits:0,walls:0,damage:0});
          const bin=bins.get(key);bin.shots++;
          active.set(e.objectId,bin);
        }
        if(e.kind==='steelball-wall')active.get(e.objectId).walls++;
      }
      const live=new Set(a.balls[side].sig.state.steel.map(o=>o.id));
      for(const e of a.tickEvents){
        if(e.sourceId!==String(side)||e.kind!=='steelball-impact')continue;
        const key=queue.shift();
        assert.ok(key.startsWith(e.rootAttackId+'/'));
        if(e.damage){const bin=active.get(key);bin.hits++;bin.damage+=e.damage;}
      }
      assert.equal(queue.length,0);
      for(const key of active.keys())if(!live.has(key))active.delete(key);
    }
  }
const sum=field=>[...bins.values()].reduce((n,r)=>n+r[field],0);
assert.equal(sum('shots'),results[0].all.throws);
assert.equal(sum('hits'),results[0].all.steelHits);
const rows=['family,distance,shots,hits,hitPct,walls,damage'];
for(const [k,b] of [...bins].sort())rows.push([k,b.shots,b.hits,(100*b.hits/b.shots).toFixed(2),b.walls,b.damage.toFixed(2)].join(','));
writeFileSync(dir+'distance.csv',rows.join('\n')+'\n');
console.log(rows.join('\n'));
