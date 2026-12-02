import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {BALL_CATALOG,CONTENT_VERSION} from '../packages/content/balls.js';
import {HEROES} from '../packages/content/heroes.js';
import {createArena,stepArena,arenaSnapshot,primeEvolutionDemo} from '../packages/sim/arena.js';
import {heroBudgetUsage,heroContractMetrics} from '../packages/sim/hero-contracts.js';

const scenarios={
 mixed:{ids:Object.keys(HEROES),tier:5},
 mixedT1:{ids:Object.keys(HEROES),tier:1},
 tentacles:{ids:['symbiote'],tier:5},
 bombs:{ids:['fuse_bomber'],tier:5},
 turrets:{ids:['turret_engineer'],tier:5},
 parts:{ids:['symbiote','scrap_mech','turret_engineer','thread_puppet','iceberg_sculptor','cue_master'],tier:5},
 swaps:{ids:['room_surgeon'],tier:1},
 interactions:{ids:['magnet_lord','photon_disc','fuse_bomber','gulper','duel_guard','thread_puppet','star','captor','crystal','mason'],tier:5},
 preparedBombs:{ids:['fuse_bomber'],tier:1,prepared:true},
 preparedTentacles:{ids:['symbiote'],tier:1,prepared:true},
 preparedTurrets:{ids:['turret_engineer'],tier:1,prepared:true},
 preparedSwaps:{ids:['room_surgeon'],tier:1,prepared:true},
 preparedLegacyVolley:{ids:['trinity'],tier:1,prepared:true},
};
const count=Number(process.env.RUMBLE_SEEDS??3),out=process.env.RUMBLE_OUT??'artifacts/v23-rumble.json';
assert.ok(Number.isInteger(count)&&count>=1&&count<=30);
const source=await sourceFingerprint('.', {directories:['packages']});
const pct=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.min(xs.length-1,Math.floor(xs.length*p))]??0;
function run(name,seed){
 const s=scenarios[name],builds=Array.from({length:30},(_,i)=>{const f=BALL_CATALOG.find(f=>f.classId===s.ids[i%s.ids.length]&&f.tier===s.tier);assert.ok(f);return {id:'p'+i,name:'검사'+i,classId:f.classId,ballId:f.id,level:20-f.tier,path:f.path,element:f.element};});
 const before=JSON.stringify(builds),a=createArena(builds,{id:'rumble-'+name+'-'+seed,mode:'rumble',seed}),anomalies=new Set(),details=[],hash=createHash('sha256'),starts=new Map(),lastEvent={seq:0},cost=[],snapshotCost=[];
 const peaks={field:0,projectile:0,proxy:0,ownerField:0,ownerProjectile:0,ownerProxy:0,eventBuffer:0,frameBytes:0};
 let maxControl=0,events=0,budgetDamage=0;
 if(s.prepared)for(const b of a.balls){primeEvolutionDemo(a,b);if(b.classId==='trinity'){b.evolution.ready=false;b.evolution.value=0;b.evolution.activations=1;b.evolution.effects={};b.next=18;}}
 const initialReady=a.balls.filter(b=>b.awakeningState.ready).length;hash.update(JSON.stringify(arenaSnapshot(a)));lastEvent.seq=a.seq;
 while(!a.done&&a.tick<6000){
  const t=performance.now();stepArena(a);cost.push(performance.now()-t);
  const usage=heroBudgetUsage(a);for(const k of ['field','projectile','proxy'])peaks[k]=Math.max(peaks[k],usage.totals[k]);
  for(const own of usage.owners.values()){peaks.ownerField=Math.max(peaks.ownerField,own.field);peaks.ownerProjectile=Math.max(peaks.ownerProjectile,own.projectile);peaks.ownerProxy=Math.max(peaks.ownerProxy,own.proxy);}
  const fresh=a.tickEvents.filter(e=>e.seq>lastEvent.seq);if(a.eventOverflow||fresh.length&&fresh[0].seq!==lastEvent.seq+1){anomalies.add('authoritative-event-gap');if(details.length<8)details.push({tick:a.tick,lastSeq:lastEvent.seq,firstSeq:fresh[0]?.seq,newSeq:a.seq});}lastEvent.seq=a.seq;events+=fresh.length;hash.update(JSON.stringify(fresh));peaks.eventBuffer=Math.max(peaks.eventBuffer,a.events.length);peaks.authoritativeBatch=Math.max(peaks.authoritativeBatch??0,fresh.length);
  for(const b of a.balls){
   if(![b.x,b.y,b.hp,b.vx,b.vy,b.kx,b.ky,b.r,b.angle].every(Number.isFinite))anomalies.add('non-finite-body');
   if(b.alive&&(b.x<a.inset+b.r-1e-6||b.x>a.width-a.inset-b.r+1e-6||b.y<a.inset+b.r-1e-6||b.y>a.height-a.inset-b.r+1e-6)){anomalies.add('out-of-bounds');if(details.length<8)details.push({tick:a.tick,id:b.id,classId:b.classId,x:b.x,y:b.y,r:b.r,inset:a.inset,width:a.width,height:a.height});}
   if(b.awakeningState.actionCount>1)anomalies.add('repeat-awakening');if(b.awakeningState.used&&!starts.has(b.id))starts.set(b.id,b.awakeningState.startTick);
   const control=(b.heroControl?.intervals??[]).reduce((sum,i)=>sum+Math.max(0,Math.min(a.tick,i.end)-Math.max(a.tick-180,i.start)),0);maxControl=Math.max(maxControl,control);if(control>18)anomalies.add('control-window-cap');
  }
  for(const o of [...a.objects,...(a.heroProxies??[])])if(![o.x,o.y,o.r].every(Number.isFinite)||o.hp!==undefined&&!Number.isFinite(o.hp))anomalies.add('non-finite-object');
  for(const budget of a.heroBudgets?.values()??[])for(const [id,used]of budget.used){const target=a.index.get(id);if(!target||used>Math.min(budget.attack*2.75,target.initialMaxHp*.30)+1e-6)anomalies.add('awakening-owner-budget');budgetDamage=Math.max(budgetDamage,used);}
  if(a.tick%3===0){const t=performance.now(),text=JSON.stringify(arenaSnapshot(a));snapshotCost.push(performance.now()-t);peaks.frameBytes=Math.max(peaks.frameBytes,Buffer.byteLength(text));hash.update(text);}
 }
 if(before!==JSON.stringify(builds))anomalies.add('input-mutated');if(!a.done||a.results.length!==30)anomalies.add('results-incomplete');
 const ids=new Set(builds.map(b=>b.id));for(const r of a.results)if(!ids.has(r.id)||!Number.isInteger(r.rank)||r.rank<1||r.rank>30||r.killedById&&!ids.has(r.killedById))anomalies.add('result-identity');
 if(!a.results.some(r=>r.rank===1))anomalies.add('missing-first-rank');
 if(peaks.field>30||peaks.projectile>120||peaks.proxy>120||peaks.ownerField>3||peaks.ownerProjectile>6||peaks.ownerProxy>4||peaks.eventBuffer>128)anomalies.add('capacity-overflow');
 const metrics=heroContractMetrics(a),deniedCore=Object.entries(metrics.owners).filter(([id,m])=>m.requested>0&&!m.accepted&&a.balls.find(b=>b.id===id)?.elimTick>120).map(([id])=>id);
 if(deniedCore.length)anomalies.add('core-never-admitted');
 hash.update(JSON.stringify(a.results));
 return {name,seed,prepared:!!s.prepared,prerequisite:s.prepared?'Explicit prepared demo state; not a natural activation rate':'Natural legal roster start',initialReady,awakened:starts.size,starts:Object.fromEntries(starts),peakSameTick:Math.max(0,...[...new Set(starts.values())].map(t=>[...starts.values()].filter(x=>x===t).length)),seconds:a.tick/60,events,maxControl,budgetDamage,peaks,metrics,deniedCore,timing:{stepP50:pct(cost,.5),stepP95:pct(cost,.95),stepMax:Math.max(...cost),snapshotP95:pct(snapshotCost,.95)},resultHash:hash.digest('hex'),results:a.results,anomalies:[...anomalies],details};
}
const rows=[];
for(const name of process.env.RUMBLE_SCENARIOS?.split(',')??Object.keys(scenarios))for(let i=0;i<count;i++){const seed=2301+i;try{const first=run(name,seed),again=run(name,seed);first.deterministic=first.resultHash===again.resultHash;if(!first.deterministic)first.anomalies.push('nondeterministic');rows.push(first);console.log(JSON.stringify({name,seed,awakened:first.awakened,peaks:first.peaks,anomalies:first.anomalies,details:first.details}));}catch(e){const row={name,seed,prepared:!!scenarios[name].prepared,anomalies:['runtime-exception'],details:[e.stack]};rows.push(row);console.log(JSON.stringify(row));}}
const sourceStable=(await sourceFingerprint('.',{directories:['packages']})).sha256===source.sha256;
const report={version:CONTENT_VERSION,source,sourceStable,status:!sourceStable?'SOURCE_CHANGED':rows.some(r=>r.anomalies.length)?'FAIL':'PASS',scope:'Local accelerated shared simulator; repeated every seed with snapshots/events/results hash. Timing is observational, not quiet server/device capacity.',naturalRuns:rows.filter(r=>!r.prepared).length,preparedRuns:rows.filter(r=>r.prepared).length,repeats:rows.length,rows};
await mkdir(dirname(out),{recursive:true});await writeFile(out,JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,out,runs:rows.length}));if(report.status!=='PASS')process.exitCode=1;
