// node tools/roster-trials-v392.mjs --job sig_pure_basic --out docs/evidence-v3.9.2/balance/pure.json
// One private module graph per variant. No test coefficients are passed to createArena.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {mkdirSync,writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';
import {play,totals,addTo} from './roster-metrics-v392.mjs';

const candidates={
  sig_vampire:[
    {fang:{"range":108,"cooldown":118,"warning":12,"power":[1.05,1.05,1.05,1.05],"rate":0.24,"cap":0.2}},
    {fang:{"range":116,"cooldown":114,"warning":11,"power":[1.35,1.95,2.35,3.95],"rate":0.24,"cap":0.2}},
    {fang:{"range":122,"cooldown":106,"warning":10,"power":[1.7,2.3,3.1,4.75],"rate":0.22,"cap":0.18}}
  ],
  sig_golden_spin:[
    {steel:{"cooldown":140,"speed":320,"warning":14,"curve":12,"bounces":1,"power":[1.15,1.15,1.15,1.15]}},
    {steel:{"cooldown":100,"speed":360,"warning":14,"curve":8,"bounces":1,"power":[1.8,2.5,3.6,5.2]}},
    {steel:{"cooldown":84,"speed":400,"warning":14,"curve":5,"bounces":1,"power":[2.3,3.6,4.7,6]}}
  ],
  sig_pure_basic:[
    {hpScale:1.28,bodyPower:1.48,mass:1.16,speed:176},
    {hpScale:1.46,bodyPower:1.72,mass:1.28,speed:180},
    {hpScale:1.62,bodyPower:1.90,mass:1.38,speed:185}
  ]
};
const steelTuned=[{"cooldown":133,"speed":345,"warning":14,"curve":10,"bounces":1,"power":[0.85,1.55,1.95,3.9]},{"cooldown":130,"speed":350,"warning":14,"curve":9,"bounces":1,"power":[0.91,1.71,2.16,4.1]},{"cooldown":127,"speed":355,"warning":14,"curve":8,"bounces":1,"power":[0.96,1.76,2.33,4.6]}].map(steel=>({steel}));
const steelSelected=[{steel:{"cooldown":133,"speed":345,"warning":14,"curve":10,"bounces":1,"power":[0.81,1.24,1.63,2.75]}}];
const steelFinal=[{"cooldown":133,"speed":345,"warning":14,"curve":10,"bounces":1,"power":[0.76,1.24,1.63,2.75]},{"cooldown":133,"speed":345,"warning":14,"curve":10,"bounces":1,"power":[0.81,1.33,1.74,3]},{"cooldown":133,"speed":345,"warning":14,"curve":10,"bounces":1,"power":[0.85,1.42,1.86,3.25]}].map(steel=>({steel}));
const fangTuned=[{"range":116,"cooldown":114,"warning":11,"power":[1.15,1.65,2.25,3.75],"rate":0.24,"cap":0.2},{"range":116,"cooldown":114,"warning":11,"power":[1.2,1.77,2.35,3.95],"rate":0.24,"cap":0.2},{"range":116,"cooldown":114,"warning":11,"power":[1.25,1.85,2.45,4.15],"rate":0.24,"cap":0.2}].map(fang=>({fang}));
const spawn={hpScale:1.34,bodyPower:1.54,mass:1.19,speed:177};
const growthTrials=[1.08,1.26,1.45].map(mass=>({spawn,hpScale:1.62,bodyPower:1.90,mass,speed:185}));
const finalTrials=[1.26,1.38,1.45].map(mass=>({spawn:{hpScale:1.39,bodyPower:1.61,mass:1.21,speed:180},
  hpScale:1.62,bodyPower:1.90,mass,speed:185}));
const opponents={range:['beam','prism','summoner'],contact:['mace','bolt','sig_brawler'],
  defense:['crystal','muhahan','scrap_mech']};
const levels=[3,9,16,18,19,20,22],seeds=[429137,429991,430081];
const builds=['a','b','c'],rivals=['bca','cab','abc'];
const round=n=>Number.isFinite(n)?+n.toFixed(4):null;
function stats(a,b){
  const n=a.games,ratio=(x,y)=>round(100*x/y);
  return {games:n,wins:a.wins,winPct:ratio(a.wins,n),seconds:round(a.ticks/60/n),ko:a.ko,koPct:ratio(a.ko,n),
    dps:round(60*(a.body+a.skill)/a.ticks),enemyDps:round(60*(b.body+b.skill)/a.ticks),
    hpLeftPct:ratio(a.hpShare,n),firstSec:round(a.firstTick/(n-a.noContact)/60),
    gap8:a.gap8,noContact:a.noContact,contacts:a.contacts,bodyHits:a.bodyHits,
    bodyPerGame:round(a.body/n),skillPerGame:round(a.skill/n),skillHits:a.skillHits,ults:a.ultimates,
    throws:a.throws,steelHits:a.steelHits,steelPct:ratio(a.steelHits,a.throws),
    ricochets:a.ricochets,steelDamage:round(a.steelDamage),steelImpulse:round(a.steelImpulse),
    spinBodyHits:a.spinBodyHits,spinBodyDamage:round(a.spinBodyDamage),spinEchoHits:a.spinEchoHits,
    warnings:a.warnings,fangHits:a.fangHits,fangPct:ratio(a.fangHits,a.warnings),fangDamage:round(a.fangDamage),
    heals:a.heals,healing:round(a.healing),healPerGame:round(a.healing/n),
    unhealed:a.fangHits-a.heals,maxMatchLeechPct:round(a.maxMatchLeechPct)};
}

async function run({job,variant,coefficients}){
  const {SIGNATURE_PROFILES}=await import('../packages/content/classes.js');
  const profile=SIGNATURE_PROFILES[job];
  Object.assign(profile,{spawn:null},coefficients);
  const {signaturePreset}=await import('../packages/content/signature-build.js');
  const {createArena,stepArena}=await import('../packages/sim/arena.js');
  const timer={hist:new Uint32Array(10001),ticks:0,us:0,maxEvents:0};
  const rows=new Map();
  for(const [family,roster] of Object.entries(opponents))for(const rival of roster)for(const level of levels){
    for(const [i,seed] of seeds.entries())for(const side of [0,1]){
      const arm=(cls,lane,seat)=>({...signaturePreset(cls,Math.min(19,level-1),lane,
        (levels.indexOf(level)+i+(cls===job?0:1))%2?'a':'b',Math.max(0,level-20)),id:String(seat),name:cls});
      const a=arm(job,builds[i],side),b=arm(rival,rivals[i],1-side);
      const s=totals(),other=totals();
      try{
        const arena=createArena(side?[b,a]:[a,b],{seed});
        assert.equal(arena.balls[side].classId,job);
        play(arena,stepArena,side?[other,s]:[s,other],timer,new Map());
      }catch(err){throw Error([job,variant,rival,level,seed,side,err.message].join(' '),{cause:err});}
      for(const key of ['all','lv'+level,family,'lane-'+builds[i],'seat-'+side,'vs-'+rival]){
        if(!rows.has(key))rows.set(key,[totals(),totals()]);
        const pair=rows.get(key);
        addTo(pair[0],s);addTo(pair[1],other);
      }
    }
  }
  assert.equal(rows.get('all')[0].games,378);
  return {variant,coefficients,maxEvents:timer.maxEvents,ticks:timer.ticks,
    ...Object.fromEntries([...rows].map(([k,data])=>[k,stats(...data)]))};
}
if(isMainThread){
  const {job,out,series}=parseArgs({options:{job:{type:'string'},out:{type:'string'},series:{type:'string'}}}).values;
  assert.ok(Object.hasOwn(candidates,job)&&out,'--job and --out required');
  const runs={
    sig_pure_basic:{growth:growthTrials,tuned:finalTrials},
    sig_golden_spin:{tuned:steelTuned,final:steelFinal,selected:steelSelected},
    sig_vampire:{tuned:fangTuned}
  };
  const suite=series??out.match(/-(growth|tuned|final|selected)\.json$/)?.[1]??'initial';
  const batch=suite==='initial'?candidates[job]:runs[job][suite];
  assert.ok(batch,'unknown job/series');
  const results=await Promise.all(batch.map((coefficients,i)=>new Promise((resolve,reject)=>{
    const thread=new Worker(new URL(import.meta.url),{workerData:{job,variant:'ABC'[i],coefficients}});
    thread.once('message',resolve);thread.once('error',reject);
    thread.once('exit',code=>{if(code!==0)reject(Error('worker exit '+code));});
  })));
  mkdirSync(dirname(out),{recursive:true});
  const note='Each seat uses the same preset and seed after swapping. Domain alternates by level index and seed index. DPS = paid hit sum / total seconds.';
  writeFileSync(out,JSON.stringify({job,levels,seeds,builds,rivals,opponents,note,results},null,2)+'\n');
  for(const r of results)console.log(job,r.variant,r.all.wins+'/'+r.all.games,r.all.winPct+'%',levels.map(l=>l+'='+r['lv'+l].winPct).join(' '));
}else parentPort.postMessage(await run(workerData));
