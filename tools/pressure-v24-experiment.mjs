import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {sourceFingerprint} from './source-fingerprint.mjs';
const snapshot=path.resolve('artifacts/pressure-experiment-'+Date.now());
const start=await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']});
for(const id of ['control','candidate']){
  const root=path.join(snapshot,id);await fs.mkdir(root,{recursive:true});
  await fs.cp('packages',path.join(root,'packages'),{recursive:true});
  for(const file of ['package.json','package-lock.json'])await fs.copyFile(file,path.join(root,file));
}
if((await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']})).sha256!==start.sha256)throw new Error('Runtime changed while taking pressure experiment snapshot');
for(const [id,policy]of [['control','duelPressure: 30, finalPressure: 30, duelPressureBase: 10, duelPressureGrowth: 12'],['candidate','duelPressure: 32, finalPressure: 32, duelPressureBase: 3, duelPressureGrowth: 1.5']]){
  const file=path.join(snapshot,id,'packages/content/classes.js'),original=await fs.readFile(file,'utf8'),pattern=/duelPressure: [\d.]+, finalPressure: [\d.]+, duelPressureBase: [\d.]+, duelPressureGrowth: [\d.]+/;
  if(!pattern.test(original))throw new Error('Missing pressure policy');await fs.writeFile(file,original.replace(pattern,policy));
}
const result={source:start,scope:'Preregistered identical Lv16 legal forms, no-trait synthetic control; all77 versus8 representatives, seeds101/503 both input orders. Only pressure constants differ between immutable copies. No KO quota or winner correction.',runs:[]};
for(const id of ['control','candidate']){
  const root=path.join(snapshot,id),load=p=>import(pathToFileURL(path.join(root,p)));
  const [{createArena,stepArena},{BALL_CATALOG},{CLASSES}]=await Promise.all([load('packages/sim/index.js'),load('packages/content/balls.js'),load('packages/content/classes.js')]);
  const form=(id,p)=>{const f=BALL_CATALOG.find(x=>x.classId===p&&x.level===15);return {...f,id,name:p,ballId:f.id};};
  const rows=[],endings={};
  for(const p of Object.keys(CLASSES).filter(p=>p!=='basic'))for(const q of ['mace','blade','summoner','chain','symbiote','pendulum','one_punch','balloon_brawler'])for(const seed of [101,503])for(const reverse of [false,true]){
    const builds=[form('A',p),form('B',q)];if(reverse)builds.reverse();const a=createArena(builds,{seed,outcomePolicy:'ranking'});let damage=0,pressure=0,attackHits=0,last=[];
    while(!a.done){stepArena(a);last=a.tickEvents??[];for(const e of last)if(e.type==='hit'&&e.damage>0){damage+=e.damage;if(e.kind==='pressure')pressure+=e.damage;else if(e.sourceId!==e.targetId)attackHits++;}}
    const ko=last.filter(e=>e.type==='ko'),pressureKo=ko.some(e=>e.cause==='pressure'),attackKo=ko.some(e=>e.sourceId&&e.sourceId!==e.targetId&&e.cause!=='pressure');
    const ending=a.tick>=a.limitTicks?'timeout':a.outcome?.draw?'draw':pressureKo?(attackKo?'mixed':'pressure'):attackKo?'attack':'self';endings[ending]=(endings[ending]??0)+1;
    rows.push({p,q,seed,reverse,winner:a.outcome?.winnerId,ending,seconds:a.tick/60,pressureShare:pressure/(damage||1),attackHits});
  }
  result.runs.push({id,source:await sourceFingerprint(root,{directories:['packages'],excludeDirectories:['packages/replay']}),n:rows.length,endings,meanSeconds:rows.reduce((s,r)=>s+r.seconds,0)/rows.length,meanPressureShare:rows.reduce((s,r)=>s+r.pressureShare,0)/rows.length,meanAttackHits:rows.reduce((s,r)=>s+r.attackHits,0)/rows.length,rows});
  console.log(JSON.stringify({...result.runs.at(-1),rows:undefined}));
}
result.sourceAfter=await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']});
result.sourceStable=result.sourceAfter.sha256===start.sha256;
result.status=result.sourceStable?'COMPLETE':'SOURCE_CHANGED';
result.endingScope='Final KO-cause experiment categories; attack can include preceding or same-tick environmental damage. Use the final combat matrix for strict hostile/mixed classifications.';
await fs.writeFile('artifacts/v24-pressure-experiment.json',JSON.stringify(result));
if(!result.sourceStable)process.exitCode=1;
