import fs from 'node:fs/promises';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {sourceFingerprint} from './source-fingerprint.mjs';
const source=await sourceFingerprint('.',{directories:['packages']}),out=process.env.GULPER_OUT??'artifacts/v23-gulper-activity.json',count=Number(process.env.GULPER_SEEDS??100),opponents=(process.env.GULPER_OPPONENTS??'cannon,sniper,returner').split(',');
const form=(id,classId)=>{const f=BALL_CATALOG.find(x=>x.classId===classId&&x.tier===5);if(!f)throw Error(classId);return {id,classId,level:15,ballId:f.id,path:f.path,element:f.element};};
const records=[],groups={};
for(const enemy of opponents)for(let seed=1;seed<=count;seed++)for(const swapped of [false,true]){
 const builds=[form('G','gulper'),form('O',enemy)];if(swapped)builds.reverse();const a=createArena(builds,{seed,id:'gulp-'+records.length,outcomePolicy:'ranking'}),g=a.index.get('G'),seen=new Set(),shots=new Map(),r={enemy,seed,swapped,mouths:0,captures:0,spits:0,fedSpits:0,spitHits:0,fedHits:0,growth:0,everResource2:false,shotAngles:[],samples:[]};let oldPhase='idle';
 while(!a.done){stepArena(a);if(g.hero.phase==='mouth'&&oldPhase!=='mouth')r.mouths++;oldPhase=g.hero.phase;r.everResource2||=g.hero.resource===2;
  for(const o of a.objects)if(o.owner===g&&o.kind==='hero-spit'&&!seen.has(o.id)){seen.add(o.id);shots.set(o.rootAttackId,{ateFood:o.ateFood,born:a.tick});r.spits++;if(o.ateFood)r.fedSpits++;const q=a.index.get('O');const d=Math.abs(Math.atan2(Math.sin(Math.atan2(q.y-o.y,q.x-o.x)-Math.atan2(o.vy,o.vx)),Math.cos(Math.atan2(q.y-o.y,q.x-o.x)-Math.atan2(o.vy,o.vx))));if(o.ateFood)r.shotAngles.push(d);}
  for(const e of a.tickEvents)if(e.sourceId==='G'){
   if(e.kind==='hero-gulp'&&e.captured){r.captures++;if(r.samples.length<8)r.samples.push({tick:e.tick,type:'capture',objectId:e.objectId});}
   if(e.type==='hit'&&e.kind==='hero-spit'&&e.damage>0){r.spitHits++;const fed=shots.get(e.rootAttackId)?.ateFood;if(fed)r.fedHits++;if(r.samples.length<8)r.samples.push({tick:e.tick,type:'spit-hit',root:e.rootAttackId,fed:fed??'NOT AVAILABLE',progress:g.hero.progress});}
  }
 }
 r.growth=g.hero.progress;r.stage=g.hero.stage;records.push(r);const sum=groups[enemy]??={matches:0,mouths:0,captures:0,spits:0,fedSpits:0,spitHits:0,fedHits:0,growth:0,stage1:0,stage2:0,everResource2:0,fedSpitsBackwards:0};sum.matches++;for(const k of ['mouths','captures','spits','fedSpits','spitHits','fedHits','growth'])sum[k]+=r[k];sum.stage1+=Number(r.stage>=1);sum.stage2+=Number(r.stage>=2);sum.everResource2+=Number(r.everResource2);sum.fedSpitsBackwards+=r.shotAngles.filter(x=>x>Math.PI/2).length;
}
const sourceStable=(await sourceFingerprint('.',{directories:['packages']})).sha256===source.sha256;const report={source,sourceStable,scope:'Natural legal T5, no state priming. Fed status read from actual created projectile and joined to actual hit root.',groups,records};await fs.writeFile(out,JSON.stringify(report)+'\n');console.log(JSON.stringify({out,sourceStable,groups},null,2));
